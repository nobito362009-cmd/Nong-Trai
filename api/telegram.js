import { pool } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

  const { message, callback_query } = req.body;
  const BOT_TOKEN = process.env.BOT_TOKEN;
  const ADMIN_ID = process.env.ADMIN_TELEGRAM_ID;

  // Hàm gọi Telegram API
  async function callTg(method, payload) {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  // ==========================================
  // 1. XỬ LÝ LỆNH TỪ TIN NHẮN (MESSAGE)
  // ==========================================
  if (message && message.text) {
    const text = message.text;
    const chatId = message.chat.id;
    const senderId = message.from.id.toString();
    
    // Lệnh /start (Giữ nguyên cho người chơi)
    if (text.startsWith('/start')) {
      const parts = text.split(' ');
      const payload = parts[1];
      if (payload?.startsWith('ref_')) {
        const inviterTgId = payload.replace('ref_', '');
        try {
          await pool.query(`UPDATE users SET coins = coins + 1000, feeds = feeds + 50 WHERE id = $1`, [inviterTgId]);
        } catch (error) { console.error('Referral error:', error); }
      }
      return res.status(200).json({ ok: true });
    }

    // ==========================================
    // CÁC LỆNH DÀNH RIÊNG CHO ADMIN
    // ==========================================
    if (senderId === ADMIN_ID) {
      
      // Lệnh tạo Giftcode tự động: /taocode [Số Xu] [Số Lượt]
      if (text.startsWith('/taocode')) {
        const parts = text.split(' ');
        const amount = parseInt(parts[1]) || 100; // Nếu không nhập thì mặc định 100 Xu
        const maxUses = parseInt(parts[2]) || 100; // Mặc định 100 lượt nhập

        // Tự động tạo mã ngẫu nhiên 6 ký tự (Ví dụ: A7K2P9)
        const newCode = Math.random().toString(36).substring(2, 8).toUpperCase();
        
        try {
          await pool.query(
            'INSERT INTO giftcodes (code, amount, max_uses) VALUES ($1, $2, $3)',
            [newCode, amount, maxUses]
          );
          await callTg('sendMessage', { 
            chat_id: chatId, 
            text: `🎁 <b>TẠO GIFTCODE THÀNH CÔNG!</b>\n\n🔑 Mã: <code>${newCode}</code>\n💰 Phần thưởng: ${amount} Xu\n👥 Giới hạn: ${maxUses} lượt nhập\n\n(Bạn có thể copy mã này để phát cho người chơi)`,
            parse_mode: 'HTML'
          });
        } catch (err) {
          await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi khi tạo mã: ${err.message}` });
        }
        return res.status(200).json({ ok: true });
      }

      // Lệnh mở khóa Acc: /unban 123456789
      if (text.startsWith('/unban ')) {
        const targetId = text.split(' ')[1];
        if (targetId) {
          await pool.query(`UPDATE users SET is_banned = FALSE WHERE id = $1`, [targetId]);
          await callTg('sendMessage', { chat_id: chatId, text: `🔓 Đã MỞ KHÓA tài khoản: ${targetId}` });
        }
        return res.status(200).json({ ok: true });
      }
    }
  }

  // ==========================================
  // 2. XỬ LÝ KHI BẤM NÚT (DUYỆT / TỪ CHỐI / BAN)
  // ==========================================
  if (callback_query) {
    const senderId = callback_query.from.id.toString();
    const data = callback_query.data;
    const chatId = callback_query.message.chat.id;
    const messageId = callback_query.message.message_id;

    if (senderId !== ADMIN_ID) {
      await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Bạn không có quyền!', show_alert: true });
      return res.status(200).json({ ok: true });
    }

    const parts = data.split('_');
    const action = parts[0];
    const reqId = parts[1];
    const userId = parts[2];
    const amountXu = parseInt(parts[3]);

    // 1. NÚT DUYỆT
    if (action === 'approve') {
      await pool.query(`UPDATE withdraw_requests SET status = 'approved', updated_at = NOW() WHERE id = $1`, [reqId]);
      await callTg('editMessageText', {
        chat_id: chatId, message_id: messageId,
        text: callback_query.message.text + `\n\n✅ <b>ĐÃ DUYỆT</b>`,
        parse_mode: 'HTML'
      });
      await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Đã duyệt thành công!' });

    // 2. NÚT TỪ CHỐI & HOÀN XU
    } else if (action === 'reject') {
      await pool.query(`UPDATE withdraw_requests SET status = 'rejected', updated_at = NOW() WHERE id = $1`, [reqId]);
      await pool.query(`UPDATE users SET coins = coins + $1 WHERE id = $2`, [amountXu, userId]);
      await callTg('editMessageText', {
        chat_id: chatId, message_id: messageId,
        text: callback_query.message.text + `\n\n❌ <b>ĐÃ TỪ CHỐI (Đã hoàn ${amountXu} Xu)</b>`,
        parse_mode: 'HTML'
      });
      await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Đã từ chối và hoàn Xu!' });

    // 3. NÚT KHÓA ACC (BAN)
    } else if (action === 'ban') {
      await pool.query(`UPDATE users SET is_banned = TRUE WHERE id = $1`, [userId]);
      await pool.query(`UPDATE withdraw_requests SET status = 'rejected', updated_at = NOW() WHERE id = $1`, [reqId]);
      await callTg('editMessageText', {
        chat_id: chatId, message_id: messageId,
        text: callback_query.message.text + `\n\n🔒 <b>ĐÃ KHÓA TÀI KHOẢN (Tịch thu ${amountXu} Xu)</b>`,
        parse_mode: 'HTML'
      });
      await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Đã khóa tài khoản người chơi!' });
    }
  }

  res.status(200).json({ ok: true });
}
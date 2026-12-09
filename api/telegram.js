import { pool } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

  const { message, callback_query } = req.body;
  const BOT_TOKEN = process.env.BOT_TOKEN;
  const ADMIN_ID = process.env.ADMIN_TELEGRAM_ID;
  const BANK_CHANNEL = '@nongtraivitbank'; 

  async function callTg(method, payload) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!data.ok) console.error(`Telegram API Error (${method}):`, data.description);
      return data;
    } catch (e) {
      console.error(`Fetch Error (${method}):`, e.message);
      return { ok: false, error: e.message };
    }
  }

  try {
    function maskName(name) {
      if (!name) return '***';
      const parts = name.trim().split(/\s+/);
      return parts.map(p => p.length > 1 ? p[0] + '*'.repeat(p.length - 1) : p).join(' ');
    }

    function maskAccount(acc) {
      if (!acc) return '***';
      const str = acc.toString();
      if (str.length <= 6) return str.slice(0, 2) + '***';
      return str.slice(0, 3) + '***' + str.slice(-3);
    }

    if (message && message.text) {
      const text = message.text;
      const chatId = message.chat.id;
      const senderId = message.from.id.toString();
      
      if (text.startsWith('/start')) {
        return res.status(200).json({ ok: true });
      }

      if (senderId === ADMIN_ID) {
        
        // LỆNH BAN TÀI KHOẢN
        if (text.startsWith('/ban ')) {
          const targetId = text.split(' ')[1];
          if (targetId) {
            try {
              await pool.query(`UPDATE users SET is_banned = TRUE WHERE id = $1`, [targetId]);
              await callTg('sendMessage', { chat_id: chatId, text: `🔒 Đã KHÓA tài khoản: ${targetId}` });
            } catch (err) {
              await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` });
            }
          } else {
            await callTg('sendMessage', { chat_id: chatId, text: `⚠️ Vui lòng nhập ID cần khóa. VD: /ban 123456789` });
          }
          return res.status(200).json({ ok: true });
        }

        // LỆNH UNBAN TÀI KHOẢN
        if (text.startsWith('/unban ')) {
          const targetId = text.split(' ')[1];
          if (targetId) {
            try {
              await pool.query(`UPDATE users SET is_banned = FALSE WHERE id = $1`, [targetId]);
              await callTg('sendMessage', { chat_id: chatId, text: `🔓 Đã MỞ KHÓA tài khoản: ${targetId}` });
            } catch (err) {
              await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` });
            }
          }
          return res.status(200).json({ ok: true });
        }

        // 1. LỆNH QUÉT VÀ KHÓA TỰ ĐỘNG
        if (text.startsWith('/quétqc') || text.startsWith('/quetqc')) {
          const parts = text.split(' ');
          const totalValidMonetag = parseInt(parts[1]);
          
          if (isNaN(totalValidMonetag)) {
            await callTg('sendMessage', { chat_id: chatId, text: `⚠️ Vui lòng nhập tổng số QC hợp lệ trên Monetag hôm nay.\nVD: /quétqc 1810` });
            return res.status(200).json({ ok: true });
          }

          try {
            const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
            const resUsers = await pool.query(
              `SELECT id, username, first_name, ads_watched_today 
               FROM users 
               WHERE last_ad_date = $1 AND ads_watched_today > 0 
               ORDER BY ads_watched_today DESC`,
              [today]
            );

            const users = resUsers.rows;
            let flaggedUsers = [];
            let totalGameAds = 0;

            users.forEach(u => {
              totalGameAds += u.ads_watched_today;
              // THUẬT TOÁN: Chỉ khóa nếu xem > 500 QC/ngày (vượt giới hạn)
              const isSuspicious = (u.ads_watched_today > 500);
                                   
              if (isSuspicious) {
                flaggedUsers.push(u);
              }
            });

            if (flaggedUsers.length === 0) {
              await callTg('sendMessage', { 
                chat_id: chatId, 
                text: `✅ <b>KẾT QUẢ QUÉT</b>\n\nTổng QC Game: <b>${totalGameAds}</b>\nQC Monetag: <b>${totalValidMonetag}</b>\n\nKhông phát hiện tài khoản nào vượt mức 500 QC/ngày!`,
                parse_mode: 'HTML'
              });
              return res.status(200).json({ ok: true });
            }

            let msg = `🚨 <b>PHÁT HIỆN GIAN LẬN - ĐÃ TỰ ĐỘNG KHÓA!</b>\n\n`;
            msg += `Tổng QC Game: <b>${totalGameAds}</b> | Monetag: <b>${totalValidMonetag}</b>\n\n`;
            
            for (let u of flaggedUsers) {
              await pool.query('UPDATE users SET is_banned = TRUE WHERE id = $1', [u.id]);
              const name = u.username ? `@${u.username}` : (u.first_name || 'Không tên');
              msg += `🔒 <b>${name}</b> (ID: <code>${u.id}</code>)\n`;
              msg += `└ Xem hôm nay: <b>${u.ads_watched_today}</b> QC\n\n`;
            }

            msg += `<i>*Đã khóa tự động. Dùng /unban [ID] để mở.</i>`;
            await callTg('sendMessage', { chat_id: chatId, text: msg, parse_mode: 'HTML' });

          } catch (error) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        // 2. LỆNH XEM TOP NGHI VẤN
        if (text.startsWith('/topcheat')) {
          try {
            const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
            
            const resTop = await pool.query(
              `SELECT id, username, first_name, ads_watched_today 
               FROM users 
               WHERE last_ad_date = $1 AND ads_watched_today > 0 
               ORDER BY ads_watched_today DESC LIMIT 10`,
              [today]
            );

            const resTotal = await pool.query(
              `SELECT SUM(ads_watched_today) as total FROM users WHERE last_ad_date = $1`,
              [today]
            );
            const totalAllUsers = parseInt(resTotal.rows[0].total || 0);

            if (resTop.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: 'Hôm nay chưa có ai xem QC.' });
              return res.status(200).json({ ok: true });
            }

            let msg = `🕵️‍♂️ <b>TOP 10 NGHI VẤN XEM QC NHIỀU NHẤT HÔM NAY</b>\n\n`;
            let sumTop10 = 0;

            resTop.rows.forEach((row, index) => {
              sumTop10 += row.ads_watched_today;
              const name = row.username ? `@${row.username}` : (row.first_name || 'Không tên');
              msg += `${index + 1}. <b>${name}</b> (ID: <code>${row.id}</code>): <b>${row.ads_watched_today}</b> QC\n`;
            });
            
            msg += `\n📊 <b>TỔNG HỢP ĐỐI SOÁT:</b>\n`;
            msg += `- Tổng Top 10: <b>${sumTop10.toLocaleString('vi-VN')}</b> QC\n`;
            msg += `- <b>Tổng TẤT CẢ người chơi: ${totalAllUsers.toLocaleString('vi-VN')} QC</b>\n\n`;
            msg += `<i>(Đối soát với Monetag để quyết định khóa)</i>`;
            
            await callTg('sendMessage', { chat_id: chatId, text: msg, parse_mode: 'HTML' });
          } catch (error) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/checkqc')) {
          const parts = text.split(' ');
          const targetId = parts[1];
          
          if (!targetId || isNaN(parseInt(targetId))) {
            await callTg('sendMessage', { chat_id: chatId, text: `⚠️ Vui lòng nhập ID Telegram của người chơi.\nVD: /checkqc 123456789` });
            return res.status(200).json({ ok: true });
          }

          try {
            const userRes = await pool.query(
              `SELECT username, first_name, coins, eggs, total_ads_watched, ads_watched_today, last_ad_date, is_banned, joined_group 
               FROM users WHERE id = $1`, 
              [targetId]
            );
            
            const user = userRes.rows[0];
            if (!user) {
              await callTg('sendMessage', { chat_id: chatId, text: `❌ Không tìm thấy người chơi có ID: <code>${targetId}</code>`, parse_mode: 'HTML' });
              return res.status(200).json({ ok: true });
            }

            const nameStr = user.username ? `@${user.username}` : (user.first_name || 'Không tên');
            let lastAdDateStr = 'Chưa từng xem';
            if (user.last_ad_date) {
              lastAdDateStr = new Date(user.last_ad_date).toLocaleDateString('vi-VN');
            }

            const msg = `🕵️‍♂️ <b>THÔNG TIN NGƯỜI CHƠI</b>\n\n` +
                        `🆔 ID: <code>${targetId}</code>\n` +
                        `👤 Tên: <b>${nameStr}</b>\n` +
                        `💰 Xu: <b>${Number(user.coins).toLocaleString('vi-VN')}</b> | 🥚 Trứng: <b>${user.eggs}</b>\n` +
                        `🚫 Bị khóa: <b>${user.is_banned ? 'CÓ 🔴' : 'KHÔNG 🟢'}</b>\n` +
                        `👥 Tham gia nhóm: <b>${user.joined_group ? 'Rồi' : 'Chưa'}</b>\n\n` +
                        `📺 <b>THỐNG KÊ QUẢNG CÁO</b>\n` +
                        `- Tổng lượt xem: <b>${user.total_ads_watched || 0}</b>\n` +
                        `- Xem hôm nay: <b>${user.ads_watched_today || 0}</b>\n` +
                        `- Ngày xem gần nhất: ${lastAdDateStr}\n\n` +
                        `<i>(Hãy đối soát số "Xem hôm nay" với Dashboard Monetag)</i>`;

            await callTg('sendMessage', { chat_id: chatId, text: msg, parse_mode: 'HTML' });
          } catch (error) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/topads')) {
          try {
            const topRes = await pool.query('SELECT username, id, total_ads_watched FROM users WHERE total_ads_watched > 0 ORDER BY total_ads_watched DESC LIMIT 10');
            
            if (topRes.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: 'Chưa có ai xem quảng cáo cả!' });
            } else {
              let msg = `🏆 <b>TOP 10 NGƯỜI XEM QUẢNG CÁO NHIỀU NHẤT (CẢ ĐỜI)</b>\n\n`;
              topRes.rows.forEach((row, index) => {
                const name = row.username ? `@${row.username}` : `ID: ${row.id}`;
                msg += `${index + 1}. ${name}: <b>${row.total_ads_watched}</b> lần\n`;
              });
              await callTg('sendMessage', { chat_id: chatId, text: msg, parse_mode: 'HTML' });
            }
          } catch (error) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/thongke')) {
          try {
            const userRes = await pool.query('SELECT COUNT(*) as total, COUNT(CASE WHEN is_banned = TRUE THEN 1 END) as banned, SUM(coins) as total_coins, SUM(total_ads_watched) as total_ads FROM users');
            const totalUsers = parseInt(userRes.rows[0].total);
            const bannedUsers = parseInt(userRes.rows[0].banned || 0);
            const totalCoins = parseInt(userRes.rows[0].total_coins || 0);
            const totalAds = parseInt(userRes.rows[0].total_ads || 0);
            
            const withdrawRes = await pool.query("SELECT COUNT(*) as pending FROM withdraw_requests WHERE status = 'pending'");
            const pendingWithdraws = parseInt(withdrawRes.rows[0].pending);

            const msg = `📊 <b>THỐNG KÊ HỆ THỐNG</b>\n\n` +
                        `👥 Tổng người chơi: <b>${totalUsers.toLocaleString('vi-VN')}</b>\n` +
                        `🔒 Tài khoản bị khóa: <b>${bannedUsers.toLocaleString('vi-VN')}</b>\n` +
                        `💰 Tổng Xu đang lưu hành: <b>${totalCoins.toLocaleString('vi-VN')}</b>\n` +
                        `📺 Tổng lượt xem QC: <b>${totalAds.toLocaleString('vi-VN')}</b>\n` +
                        `💸 Yêu cầu rút đang chờ: <b>${pendingWithdraws.toLocaleString('vi-VN')}</b>`;
            
            await callTg('sendMessage', { chat_id: chatId, text: msg, parse_mode: 'HTML' });
          } catch (error) {
             await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi khi lấy thống kê: ${error.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/taocode')) {
          const parts = text.split(' ');
          const amount = parseInt(parts[1]) || 100;
          const maxUses = parseInt(parts[2]) || 100;
          const newCode = Math.random().toString(36).substring(2, 8).toUpperCase();
          
          try {
            await pool.query('INSERT INTO giftcodes (code, amount, max_uses) VALUES ($1, $2, $3)', [newCode, amount, maxUses]);
            await callTg('sendMessage', { 
              chat_id: chatId, 
              text: `🎁 <b>TẠO GIFTCODE THÀNH CÔNG!</b>\n\n🔑 Mã: <code>${newCode}</code>\n💰 Phần thưởng: ${amount} Xu\n👥 Giới hạn: ${maxUses} lượt nhập`,
              parse_mode: 'HTML'
            });
          } catch (err) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/xoacode ')) {
          const codeToDelete = text.split(' ')[1].toUpperCase();
          if (!codeToDelete) {
            await callTg('sendMessage', { chat_id: chatId, text: `Vui lòng nhập mã cần xóa. VD: /xoacode NGAY05` });
            return res.status(200).json({ ok: true });
          }
          try {
            const result = await pool.query('DELETE FROM giftcodes WHERE code = $1', [codeToDelete]);
            if (result.rowCount > 0) {
               await callTg('sendMessage', { chat_id: chatId, text: `🗑 Đã xóa vĩnh viễn mã: <code>${codeToDelete}</code>`, parse_mode: 'HTML' });
            } else {
               await callTg('sendMessage', { chat_id: chatId, text: `⚠️ Không tìm thấy mã <code>${codeToDelete}</code>.`, parse_mode: 'HTML' });
            }
          } catch (err) {
             await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/baotri')) {
          const parts = text.split(' ');
          const action = parts[1];
          
          try {
            if (action === 'on') {
              await pool.query("UPDATE game_settings SET value = 'true' WHERE key = 'maintenance'");
              await callTg('sendMessage', { chat_id: chatId, text: '🔧 Đã BẬT chế độ bảo trì.' });
            } else if (action === 'off') {
              await pool.query("UPDATE game_settings SET value = 'false' WHERE key = 'maintenance'");
              await callTg('sendMessage', { chat_id: chatId, text: '✅ Đã TẮT chế độ bảo trì.' });
            } else {
              const result = await pool.query("SELECT value FROM game_settings WHERE key = 'maintenance'");
              const isOn = result.rows[0]?.value === 'true';
              await callTg('sendMessage', { 
                chat_id: chatId, 
                text: `Trạng thái bảo trì: <b>${isOn ? 'ĐANG BẬT 🔴' : 'ĐANG TẮT 🟢'}</b>\n\nCách dùng:\n/baotri on\n/baotri off`,
                parse_mode: 'HTML'
              });
            }
          } catch (err) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` });
          }
          return res.status(200).json({ ok: true });
        }
      }
    }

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

      if (action === 'approve') {
        const updateRes = await pool.query(`UPDATE withdraw_requests SET status = 'approved', updated_at = NOW() WHERE id = $1 AND status = 'pending' RETURNING id`, [reqId]);
        
        if (updateRes.rowCount === 0) {
          await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Yêu cầu này đã được xử lý rồi!', show_alert: true });
          return res.status(200).json({ ok: true });
        }

        const reqRes = await pool.query('SELECT method, account, name, amount_vnd FROM withdraw_requests WHERE id = $1', [reqId]);
        const reqData = reqRes.rows[0];

        if (reqData) {
          const channelMsg = `🎉 <b>Nông Trại Vịt 🦆</b>\n<b>ĐÃ THANH TOÁN THÀNH CÔNG</b>\n\n` +
                             `💸 <b>Số tiền:</b> ${Number(reqData.amount_vnd).toLocaleString('vi-VN')} VNĐ\n` +
                             `🏦 <b>Ngân hàng:</b> ${reqData.method}\n` +
                             `👤 <b>Tên:</b> ${maskName(reqData.name)}\n` +
                             `💳 <b>STK:</b> ${maskAccount(reqData.account)}`;
          await callTg('sendMessage', { chat_id: BANK_CHANNEL, text: channelMsg, parse_mode: 'HTML' }).catch(() => {});
        }

        await callTg('editMessageText', {
          chat_id: chatId, message_id: messageId,
          text: callback_query.message.text + `\n\n✅ <b>ĐÃ DUYỆT & ĐÃ ĐĂNG LÊN KÊNH</b>`,
          parse_mode: 'HTML'
        });
        await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Đã duyệt!' });

      } else if (action === 'reject') {
        const updateRes = await pool.query(`UPDATE withdraw_requests SET status = 'rejected', updated_at = NOW() WHERE id = $1 AND status = 'pending' RETURNING id`, [reqId]);
        
        if (updateRes.rowCount === 0) {
          await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Yêu cầu này đã được xử lý rồi!', show_alert: true });
          return res.status(200).json({ ok: true });
        }

        await pool.query(`UPDATE users SET coins = coins + $1 WHERE id = $2`, [amountXu, userId]);
        await callTg('editMessageText', {
          chat_id: chatId, message_id: messageId,
          text: callback_query.message.text + `\n\n❌ <b>ĐÃ TỪ CHỐI (Đã hoàn ${amountXu.toLocaleString('vi-VN')} Xu)</b>`,
          parse_mode: 'HTML'
        });
        await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Đã từ chối và hoàn Xu!' });

      } else if (action === 'ban') {
        const updateRes = await pool.query(`UPDATE withdraw_requests SET status = 'rejected', updated_at = NOW() WHERE id = $1 AND status = 'pending' RETURNING id`, [reqId]);
        
        if (updateRes.rowCount === 0) {
          await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Yêu cầu này đã được xử lý rồi!', show_alert: true });
          return res.status(200).json({ ok: true });
        }

        await pool.query(`UPDATE users SET is_banned = TRUE WHERE id = $1`, [userId]);
        await callTg('editMessageText', {
          chat_id: chatId, message_id: messageId,
          text: callback_query.message.text + `\n\n🔒 <b>ĐÃ KHÓA TÀI KHOẢN (Tịch thu ${amountXu.toLocaleString('vi-VN')} Xu)</b>`,
          parse_mode: 'HTML'
        });
        await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Đã khóa tài khoản!' });
      }
    }

    res.status(200).json({ ok: true });

  } catch (error) {
    console.error('Webhook Error:', error);
    const chatId = message?.chat?.id || callback_query?.message?.chat?.id || ADMIN_ID;
    if (BOT_TOKEN && chatId) {
        await callTg('sendMessage', { chat_id: chatId, text: `🚨 <b>LỖI HỆ THỐNG BOT:</b>\n<code>${error.message}</code>`, parse_mode: 'HTML' }).catch(()=>{});
    }
    return res.status(200).json({ ok: true });
  }
}
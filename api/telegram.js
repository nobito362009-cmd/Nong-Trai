import { pool } from './_lib.js';

// Hàm lấy tên hiển thị
function getDisplayName(row) {
  if (row.username) return `@${row.username}`;
  if (row.first_name && row.first_name !== 'Người chơi') return row.first_name;
  const idStr = String(row.id);
  return `Người chơi #${idStr.slice(0, 3)}***${idStr.slice(-2)}`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

  const { message, callback_query } = req.body;
  const BOT_TOKEN = process.env.BOT_TOKEN;
  const ADMIN_ID = process.env.ADMIN_TELEGRAM_ID;
  const BANK_CHANNEL = '@nongtraivitbank'; 

  async function callTg(method, payload) {
    return fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  }

  // Hàm gửi tin nhắn dài (tự động cắt nhỏ nếu quá 4000 ký tự)
  async function sendLongMessage(chatId, text) {
    const MAX_LEN = 4000;
    if (text.length <= MAX_LEN) {
      await callTg('sendMessage', { chat_id: chatId, text: text, parse_mode: 'HTML' });
      return;
    }
    let currentText = '';
    const lines = text.split('\n');
    for (const line of lines) {
      if ((currentText + line).length > MAX_LEN) {
        await callTg('sendMessage', { chat_id: chatId, text: currentText, parse_mode: 'HTML' });
        currentText = line + '\n';
      } else {
        currentText += line + '\n';
      }
    }
    if (currentText.trim()) {
      await callTg('sendMessage', { chat_id: chatId, text: currentText, parse_mode: 'HTML' });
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
      
      // LỆNH START
      if (text.startsWith('/start')) {
        return res.status(200).json({ ok: true });
      }

      // =======================================================
      // LỆNH DÀNH CHO MỌI NGƯỜI (USER)
      // =======================================================
      if (text.startsWith('/topadstuan')) {
        try {
          const resAll = await pool.query(
            `SELECT id, username, first_name, weekly_ads 
             FROM users 
             WHERE weekly_ads > 0 
             ORDER BY weekly_ads DESC`
          );

          const resTotal = await pool.query(`SELECT SUM(weekly_ads) as total FROM users WHERE weekly_ads > 0`);
          const totalAllUsers = parseInt(resTotal.rows[0].total || 0);

          if (resAll.rows.length === 0) {
            await callTg('sendMessage', { chat_id: chatId, text: 'Tuần này chưa có ai xem quảng cáo.' });
            return res.status(200).json({ ok: true });
          }

          let msg = `🏆 <b>THỐNG KÊ TOÀN BỘ XEM QC (TUẦN NÀY)</b>\n\n`;
          msg += `📺 Tổng toàn Server: <b>${totalAllUsers.toLocaleString('vi-VN')}</b> QC\n`;
          msg += `👥 Tổng số người đã xem: <b>${resAll.rows.length}</b> người\n\n`;

          resAll.rows.forEach((row, index) => {
            const name = getDisplayName(row);
            msg += `${index + 1}. <b>${name}</b> (ID: <code>${row.id}</code>): <b>${row.weekly_ads}</b> QC\n`;
          });
          
          msg += `\n<i>(Tự động reset vào 0h Thứ 2 hàng tuần)</i>`;
          
          await sendLongMessage(chatId, msg);
        } catch (error) {
          await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi database: ${error.message}` });
        }
        return res.status(200).json({ ok: true });
      }

      // =======================================================
      // LỆNH DÀNH CHO ADMIN
      // =======================================================
      if (senderId === ADMIN_ID) {
        
        // LỆNH /topcheat (Hiển thị TẤT CẢ + Tổng QC)
        if (text.startsWith('/topcheat')) {
          try {
            const topRes = await pool.query(
              `SELECT username, id, first_name, ads_watched_today 
               FROM users 
               WHERE ads_watched_today > 0 
                 AND last_ad_date = (NOW() + INTERVAL '7 hours')::date 
               ORDER BY ads_watched_today DESC`
            );
            
            const totalRes = await pool.query(
              `SELECT SUM(ads_watched_today) as total_qc FROM users 
               WHERE last_ad_date = (NOW() + INTERVAL '7 hours')::date`
            );
            const totalQC = parseInt(totalRes.rows[0].total_qc || 0);

            if (topRes.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: 'Hôm nay chưa có ai xem quảng cáo.' });
            } else {
              let msg = `🕵️‍♂️ <b>TOP XEM QC HÔM NAY (CHECK CHEAT)</b>\n`;
              msg += `<i>(Tự động reset vào 0h hàng ngày)</i>\n\n`;
              msg += `📺 Tổng toàn Server: <b>${totalQC.toLocaleString('vi-VN')}</b> lượt QC\n`;
              msg += `👥 Tổng số người xem: <b>${topRes.rows.length}</b> người\n\n`;

              topRes.rows.forEach((row, index) => {
                const name = getDisplayName(row);
                msg += `${index + 1}. ${name} (ID: <code>${row.id}</code>): <b>${row.ads_watched_today}</b> lượt\n`;
              });
              
              await sendLongMessage(chatId, msg);
            }
          } catch (error) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        // LỆNH /checkqc [ID] (MỚI: Xem thông tin của 1 người chơi cụ thể)
        if (text.startsWith('/checkqc')) {
          const parts = text.split(' ');
          const targetId = parts[1];

          if (!targetId) {
            await callTg('sendMessage', { chat_id: chatId, text: '⚠️ Vui lòng nhập ID người chơi cần check. VD: <code>/checkqc 8271929809</code>', parse_mode: 'HTML' });
            return res.status(200).json({ ok: true });
          }

          try {
            const res = await pool.query('SELECT id, username, first_name, ads_watched_today, total_ads_watched, coins, is_banned FROM users WHERE id = $1', [targetId]);
            
            if (res.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: `❌ Không tìm thấy người chơi có ID: <code>${targetId}</code>`, parse_mode: 'HTML' });
            } else {
              const u = res.rows[0];
              let msg = `🕵️‍♂️ <b>THÔNG TIN NGƯỜI CHƠI</b>\n\n`;
              msg += `👤 Tên: <b>${u.first_name || 'N/A'}</b> (@${u.username || 'N/A'})\n`;
              msg += `🆔 ID: <code>${u.id}</code>\n`;
              msg += `📺 Xem hôm nay: <b>${u.ads_watched_today || 0}</b> lượt\n`;
              msg += `📺 Xem tổng cả đời: <b>${u.total_ads_watched || 0}</b> lượt\n`;
              msg += `💰 Số Xu hiện tại: <b>${Number(u.coins).toLocaleString('vi-VN')}</b>\n`;
              msg += `🔒 Trạng thái: <b>${u.is_banned ? 'ĐANG BỊ KHÓA 🔴' : 'Bình thường 🟢'}</b>\n`;
              
              await callTg('sendMessage', { chat_id: chatId, text: msg, parse_mode: 'HTML' });
            }
          } catch (error) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        // LỆNH /quetqc [Tổng_Monetag] (Tự động khóa acc > 20%)
        if (text.startsWith('/quetqc') || text.startsWith('/quétqc')) {
          const parts = text.split(' ');
          const totalMonetag = parseInt(parts[1]) || 0;

          if (totalMonetag <= 0) {
            await callTg('sendMessage', { chat_id: chatId, text: '⚠️ Vui lòng nhập tổng số QC Monetag. VD: <code>/quetqc 1500</code>', parse_mode: 'HTML' });
            return res.status(200).json({ ok: true });
          }

          const limit = Math.floor(totalMonetag * 0.2); // 20% giới hạn
          try {
            const res = await pool.query(
              `SELECT id, username, first_name, ads_watched_today FROM users WHERE ads_watched_today > $1 AND is_banned = FALSE`, 
              [limit]
            );

            if (res.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: `✅ Không có ai vượt mức 20% (Trên ${limit} lượt) hôm nay. An toàn!` });
            } else {
              const idsToBan = res.rows.map(r => r.id);
              await pool.query(`UPDATE users SET is_banned = TRUE WHERE id = ANY($1)`, [idsToBan]);
              
              let msg = `🚫 <b>ĐÃ TỰ ĐỘNG KHÓA ${res.rows.length} ACC VƯỢT MỨC 20% (${limit} lượt)!</b>\n\n`;
              res.rows.forEach(r => {
                const name = getDisplayName(r);
                msg += `- ${name} (ID: <code>${r.id}</code>): <b>${r.ads_watched_today}</b> lượt\n`;
              });
              await sendLongMessage(chatId, msg);
            }
          } catch (error) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        // LỆNH /topads (Hiển thị TẤT CẢ người xem hôm nay + Tổng QC)
        if (text.startsWith('/topads')) {
          try {
            const topRes = await pool.query(
              `SELECT username, id, first_name, ads_watched_today 
               FROM users 
               WHERE ads_watched_today > 0 
                 AND last_ad_date = (NOW() + INTERVAL '7 hours')::date 
               ORDER BY ads_watched_today DESC`
            );
            
            const totalRes = await pool.query(
              `SELECT SUM(ads_watched_today) as total_qc FROM users 
               WHERE last_ad_date = (NOW() + INTERVAL '7 hours')::date`
            );
            const totalQC = parseInt(totalRes.rows[0].total_qc || 0);

            if (topRes.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: 'Hôm nay chưa có ai xem quảng cáo!' });
            } else {
              let msg = `🏆 <b>THỐNG KÊ XEM QC HÔM NAY</b>\n`;
              msg += `<i>(Tự động reset vào 0h hàng ngày)</i>\n\n`;
              msg += `📺 Tổng toàn Server: <b>${totalQC.toLocaleString('vi-VN')}</b> lượt QC\n`;
              msg += `👥 Tổng số người xem: <b>${topRes.rows.length}</b> người\n\n`;

              topRes.rows.forEach((row, index) => {
                const name = getDisplayName(row);
                msg += `${index + 1}. ${name} (ID: <code>${row.id}</code>): <b>${row.ads_watched_today}</b> lần\n`;
              });
              
              await sendLongMessage(chatId, msg);
            }
          } catch (error) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        // LỆNH /thongke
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

        // LỆNH /taocode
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

        // LỆNH /xoacode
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

        // LỆNH /ban
        if (text.startsWith('/ban ')) {
          const targetId = text.split(' ')[1];
          if (targetId) {
            try {
              const result = await pool.query(`UPDATE users SET is_banned = TRUE WHERE id = $1`, [targetId]);
              if (result.rowCount > 0) {
                await callTg('sendMessage', { chat_id: chatId, text: `🔒 Đã KHÓA tài khoản: ${targetId}` });
              } else {
                await callTg('sendMessage', { chat_id: chatId, text: `⚠️ Không tìm thấy tài khoản: ${targetId}` });
              }
            } catch (err) {
              await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` });
            }
          } else {
            await callTg('sendMessage', { chat_id: chatId, text: `Vui lòng nhập ID cần khóa. VD: /ban 123456789` });
          }
          return res.status(200).json({ ok: true });
        }

        // LỆNH /unban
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

        // LỆNH /baotri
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

    // XỬ LÝ NÚT BẤM (CALLBACK QUERY) DUYỆT RÚT TIỀN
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
        await pool.query(`UPDATE withdraw_requests SET status = 'approved', updated_at = NOW() WHERE id = $1`, [reqId]);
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
        await pool.query(`UPDATE withdraw_requests SET status = 'rejected', updated_at = NOW() WHERE id = $1`, [reqId]);
        await pool.query(`UPDATE users SET coins = coins + $1 WHERE id = $2`, [amountXu, userId]);
        await callTg('editMessageText', {
          chat_id: chatId, message_id: messageId,
          text: callback_query.message.text + `\n\n❌ <b>ĐÃ TỪ CHỐI (Đã hoàn ${amountXu.toLocaleString('vi-VN')} Xu)</b>`,
          parse_mode: 'HTML'
        });
        await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Đã từ chối và hoàn Xu!' });

      } else if (action === 'ban') {
        await pool.query(`UPDATE users SET is_banned = TRUE WHERE id = $1`, [userId]);
        await pool.query(`UPDATE withdraw_requests SET status = 'rejected', updated_at = NOW() WHERE id = $1`, [reqId]);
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
    return res.status(200).json({ error: error.message });
  }
}
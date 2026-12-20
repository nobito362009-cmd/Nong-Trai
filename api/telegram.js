import { pool } from './_lib.js';

const WEB_APP_URL = 'https://nong-trai-omega.vercel.app/';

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
      const chatType = message.chat.type;

      if (text.startsWith('/start')) {
        const payload = text.replace('/start', '').trim();
        const BOT_USER = process.env.BOT_USERNAME || 'nongtravit_game_bot';
        let inviteText = '';
        let replyMarkup;

        if (payload.startsWith('ref_')) {
          const inviterId = payload.replace('ref_', '');
          const directLink = `https://t.me/${BOT_USER}/Play?startapp=ref_${inviterId}`;
          inviteText = `\n🎁 Bạn được mời bởi ID <code>${inviterId}</code>.\nNhấn nút bên dưới để vào game và nhận quà tân thủ nhé!`;
          replyMarkup = { inline_keyboard: [[ { text: '🦆 Vào Nông Trại Vịt', url: directLink } ]] };
        } else {
          replyMarkup = { inline_keyboard: [[ { text: '🦆 Mở Nông Trại Vịt', url: `https://t.me/${BOT_USER}/Play` } ]] };
        }

        await callTg('sendMessage', {
          chat_id: chatId,
          text: `🐣 <b>Chào mừng đến Nông Trại Vịt!</b>\n\nNuôi vịt đẻ trứng, kiếm Xu và đổi thưởng hấp dẫn!${inviteText}`,
          parse_mode: 'HTML',
          reply_markup: replyMarkup
        });
        return res.status(200).json({ ok: true });
      }

      // ✅ LỆNH /topadstuan — CHỈ CHO PHÉP TRONG CHAT RIÊNG (PRIVATE)
      if (text.startsWith('/topadstuan')) {
        // Nếu gõ trong nhóm/supergroup thì im lặng, không phản hồi
        if (chatType !== 'private') {
          return res.status(200).json({ ok: true });
        }
        try {
          const resAll = await pool.query(`SELECT id, username, first_name, weekly_ads FROM users WHERE weekly_ads > 0 ORDER BY weekly_ads DESC`);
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

      if (senderId === ADMIN_ID) {
        if (text.startsWith('/traothuongtuan')) {
          try {
            await callTg('sendMessage', { chat_id: chatId, text: '⏳ Đang quét Bảng Xếp Hạng và trao thưởng...' });

            const topRes = await pool.query(
              `SELECT id, username, first_name, weekly_ads FROM users WHERE weekly_ads > 0 ORDER BY weekly_ads DESC LIMIT 3`
            );

            if (topRes.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: 'Tuần này không có ai xem QC nên không có ai được thưởng.' });
              return res.status(200).json({ ok: true });
            }

            const rewards = [500, 250, 50];
            const medals = ['🥇', '🥈', '🥉'];
            let adminMsg = `🏆 <b>ĐÃ TRAO THƯỞNG TOP TUẦN THÀNH CÔNG!</b>\n\n`;
            let groupMsg = `🏆 <b>VINH DANH TOP XEM QUẢNG CÁO TUẦN VỪA QUA!</b>\n\n`;

            for (let i = 0; i < topRes.rows.length; i++) {
              const u = topRes.rows[i];
              const prize = rewards[i];
              const medal = medals[i] || `Top ${i + 1}`;

              await pool.query('UPDATE users SET coins = coins + $1 WHERE id = $2', [prize, u.id]);

              const name = getDisplayName(u);
              const mention = `<a href="tg://user?id=${u.id}">${name}</a>`;

              adminMsg += `Top ${i + 1}: <b>${name}</b> (ID: <code>${u.id}</code>) - ${u.weekly_ads} QC -> Thưởng <b>+${prize} Xu</b>\n`;
              groupMsg += `${medal} <b>${mention}</b> — <b>${u.weekly_ads}</b> QC ➔ Thưởng <b>+${prize} Xu</b>\n`;

              callTg('sendMessage', {
                chat_id: u.id,
                text: `🎉 <b>CHÚC MỪNG BẠN!</b>\n\nBạn đã xuất sắc đạt <b>Top ${i + 1}</b> Xem Quảng Cáo Nhiều Nhất Tuần Vừa Qua (${u.weekly_ads} QC).\n\nPhần thưởng <b>+${prize} Xu</b> đã được cộng vào tài khoản của bạn. Hãy tiếp tục cày cuốc trong tuần này nhé!`,
                parse_mode: 'HTML'
              }).catch(()=>{});
            }

            await pool.query('UPDATE users SET weekly_ads = 0');
            adminMsg += `\n🔄 <i>Bảng xếp hạng tuần đã được reset về 0.</i>`;
            groupMsg += `\nChúc mừng các bạn xuất sắc nhất đã nhận được phần thưởng Xu. Bảng xếp hạng tuần mới đã bắt đầu, hãy tiếp tục bứt phá nhé!`;

            await callTg('sendMessage', { chat_id: chatId, text: adminMsg, parse_mode: 'HTML' });

            const GROUP_CHAT_ID = '@nongtraivitchat';
            callTg('sendMessage', {
              chat_id: GROUP_CHAT_ID,
              text: groupMsg,
              parse_mode: 'HTML'
            }).catch(()=>{});

          } catch (error) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi trao thưởng: ${error.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/topcheat')) {
          try {
            const topRes = await pool.query(`SELECT username, id, first_name, ads_watched_today FROM users WHERE ads_watched_today > 0 AND last_ad_date = (NOW() - INTERVAL '5 hours')::date ORDER BY ads_watched_today DESC`);
            const totalRes = await pool.query(`SELECT SUM(ads_watched_today) as total_qc FROM users WHERE last_ad_date = (NOW() - INTERVAL '5 hours')::date`);
            const totalQC = parseInt(totalRes.rows[0].total_qc || 0);

            if (topRes.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: 'Hôm nay chưa có ai xem quảng cáo.' });
            } else {
              let msg = `🕵️‍♂️ <b>TOP XEM QC HÔM NAY (CHECK CHEAT)</b>\n<i>(Tự động reset vào 12h trưa hàng ngày)</i>\n\n`;
              msg += `📺 Tổng toàn Server: <b>${totalQC.toLocaleString('vi-VN')}</b> lượt QC\n`;
              msg += `👥 Tổng số người xem: <b>${topRes.rows.length}</b> người\n\n`;
              topRes.rows.forEach((row, index) => {
                msg += `${index + 1}. ${getDisplayName(row)} (ID: <code>${row.id}</code>): <b>${row.ads_watched_today}</b> lượt\n`;
              });
              await sendLongMessage(chatId, msg);
            }
          } catch (error) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/checkqc')) {
          const targetId = text.split(' ')[1];
          if (!targetId) {
            await callTg('sendMessage', { chat_id: chatId, text: '⚠️ Vui lòng nhập ID người chơi cần check. VD: <code>/checkqc 8271929809</code>', parse_mode: 'HTML' });
            return res.status(200).json({ ok: true });
          }
          try {
            const res = await pool.query('SELECT id, username, first_name, ads_watched_today, task_ads_today, total_ads_watched, coins, is_banned FROM users WHERE id = $1', [targetId]);
            if (res.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: `❌ Không tìm thấy người chơi có ID: <code>${targetId}</code>`, parse_mode: 'HTML' });
            } else {
              const u = res.rows[0];
              let msg = `🕵️‍♂️ <b>THÔNG TIN NGƯỜI CHƠI</b>\n\n👤 Tên: <b>${u.first_name || 'N/A'}</b> (@${u.username || 'N/A'})\n🆔 ID: <code>${u.id}</code>\n📺 Xem hôm nay: <b>${u.ads_watched_today || 0}</b> lượt\n📋 Nhiệm vụ hôm nay: <b>${u.task_ads_today || 0}</b> lượt\n📺 Xem cả đời: <b>${u.total_ads_watched || 0}</b> lượt\n💰 Số Xu: <b>${Number(u.coins).toLocaleString('vi-VN')}</b>\n🔒 Trạng thái: <b>${u.is_banned ? 'ĐANG BỊ KHÓA 🔴' : 'Bình thường 🟢'}</b>\n`;
              await callTg('sendMessage', { chat_id: chatId, text: msg, parse_mode: 'HTML' });
            }
          } catch (error) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/quetqc') || text.startsWith('/quétqc')) {
          const totalMonetag = parseInt(text.split(' ')[1]) || 0;
          if (totalMonetag <= 0) {
            await callTg('sendMessage', { chat_id: chatId, text: '⚠️ Vui lòng nhập tổng số QC Monetag. VD: <code>/quetqc 1500</code>', parse_mode: 'HTML' });
            return res.status(200).json({ ok: true });
          }
          const limit = Math.floor(totalMonetag * 0.2);
          try {
            const res = await pool.query(`SELECT id, username, first_name, ads_watched_today FROM users WHERE ads_watched_today > $1 AND is_banned = FALSE`, [limit]);
            if (res.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: `✅ Không có ai vượt mức 20% (Trên ${limit} lượt) hôm nay. An toàn!` });
            } else {
              const idsToBan = res.rows.map(r => r.id);
              await pool.query(`UPDATE users SET is_banned = TRUE WHERE id = ANY($1)`, [idsToBan]);
              let msg = `🚫 <b>ĐÃ TỰ ĐỘNG KHÓA ${res.rows.length} ACC VƯỢT MỨC 20% (${limit} lượt)!</b>\n\n`;
              res.rows.forEach(r => { msg += `- ${getDisplayName(r)} (ID: <code>${r.id}</code>): <b>${r.ads_watched_today}</b> lượt\n`; });
              await sendLongMessage(chatId, msg);
            }
          } catch (error) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/topads')) {
          try {
            const topRes = await pool.query(`SELECT username, id, first_name, ads_watched_today FROM users WHERE ads_watched_today > 0 AND last_ad_date = (NOW() - INTERVAL '5 hours')::date ORDER BY ads_watched_today DESC`);
            const totalRes = await pool.query(`SELECT SUM(ads_watched_today) as total_qc FROM users WHERE last_ad_date = (NOW() - INTERVAL '5 hours')::date`);
            const totalQC = parseInt(totalRes.rows[0].total_qc || 0);

            if (topRes.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: 'Hôm nay chưa có ai xem quảng cáo!' });
            } else {
              let msg = `🏆 <b>THỐNG KÊ XEM QC HÔM NAY</b>\n<i>(Tự động reset vào 12h trưa hàng ngày)</i>\n\n`;
              msg += `📺 Tổng toàn Server: <b>${totalQC.toLocaleString('vi-VN')}</b> lượt QC\n👥 Tổng số người xem: <b>${topRes.rows.length}</b> người\n\n`;
              topRes.rows.forEach((row, index) => { msg += `${index + 1}. ${getDisplayName(row)} (ID: <code>${row.id}</code>): <b>${row.ads_watched_today}</b> lần\n`; });
              await sendLongMessage(chatId, msg);
            }
          } catch (error) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/dsrut') || text.startsWith('/duyet') || text.startsWith('/pending')) {
          try {
            const pendingRes = await pool.query(
              `SELECT w.id, w.tg_id, w.method, w.account, w.name, w.amount_xu, w.amount_vnd, w.created_at, u.username
               FROM withdraw_requests w
               LEFT JOIN users u ON u.id = w.tg_id
               WHERE w.status = 'pending'
               ORDER BY w.created_at ASC`
            );

            if (pendingRes.rows.length === 0) {
              await callTg('sendMessage', { chat_id: chatId, text: '✅ Không có yêu cầu rút tiền nào đang chờ duyệt.' });
              return res.status(200).json({ ok: true });
            }

            await callTg('sendMessage', {
              chat_id: chatId,
              text: `⏳ Có <b>${pendingRes.rows.length}</b> yêu cầu rút tiền đang chờ duyệt. Bot gửi lại từng yêu cầu kèm nút bấm ngay bên dưới:`,
              parse_mode: 'HTML'
            });

            for (const r of pendingRes.rows) {
              const createdAt = new Date(r.created_at);
              const dateStr = createdAt.toLocaleDateString('vi-VN') + ' ' + createdAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
              const msg = `🔔 <b>YÊU CẦU RÚT TIỀN #${r.id}</b>\n\n` +
                          `👤 User: @${r.username || r.tg_id}\n` +
                          `💰 Rút: <b>${Number(r.amount_xu).toLocaleString('vi-VN')} Xu</b> (${Number(r.amount_vnd).toLocaleString('vi-VN')} VNĐ)\n` +
                          `🏦 Phương thức: ${r.method}\n` +
                          `🔢 STK: <code>${r.account}</code>\n` +
                          `📛 Tên: ${r.name}\n` +
                          `🕐 Thời gian: ${dateStr}`;

              await callTg('sendMessage', {
                chat_id: chatId,
                text: msg,
                parse_mode: 'HTML',
                reply_markup: { inline_keyboard: [[
                  { text: '✅ Duyệt', callback_data: `approve_${r.id}_${r.tg_id}_${r.amount_xu}` },
                  { text: '❌ Từ chối & Hoàn Xu', callback_data: `reject_${r.id}_${r.tg_id}_${r.amount_xu}` }
                ], [
                  { text: '🔒 Khóa Acc', callback_data: `ban_${r.id}_${r.tg_id}_${r.amount_xu}` }
                ]] }
              });
              await new Promise(r2 => setTimeout(r2, 150));
            }
          } catch (err) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/resetqc')) {
          try {
            const result = await pool.query(
              `UPDATE users SET ads_watched_today = 0, task_ads_today = 0, ad_progress = 0, last_ad_watch_at = 0, last_bonus_ad_watch_at = 0, last_ad_date = NULL`
            );
            await callTg('sendMessage', {
              chat_id: chatId,
              text: `✅ <b>ĐÃ RESET QC TOÀN BỘ!</b>\n\n👥 Số người chơi bị ảnh hưởng: <b>${result.rowCount.toLocaleString('vi-VN')}</b>\n\n<i>(Chỉ admin dùng khi cần reset thủ công. Bình thường hệ thống tự reset vào 12h trưa hàng ngày.)</i>`,
              parse_mode: 'HTML'
            });
          } catch (err) {
            await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` });
          }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/thongke')) {
          try {
            const userRes = await pool.query('SELECT COUNT(*) as total, COUNT(CASE WHEN is_banned = TRUE THEN 1 END) as banned, SUM(coins) as total_coins, SUM(total_ads_watched) as total_ads FROM users');
            const withdrawRes = await pool.query("SELECT COUNT(*) as pending FROM withdraw_requests WHERE status = 'pending'");

            const msg = `📊 <b>THỐNG KÊ HỆ THỐNG</b>\n\n` +
                        `👥 Tổng người chơi: <b>${parseInt(userRes.rows[0].total).toLocaleString('vi-VN')}</b>\n` +
                        `🔒 Tài khoản bị khóa: <b>${parseInt(userRes.rows[0].banned || 0).toLocaleString('vi-VN')}</b>\n` +
                        `💰 Tổng Xu đang lưu hành: <b>${parseInt(userRes.rows[0].total_coins || 0).toLocaleString('vi-VN')}</b>\n` +
                        `📺 Tổng lượt xem QC: <b>${parseInt(userRes.rows[0].total_ads || 0).toLocaleString('vi-VN')}</b>\n` +
                        `💸 Yêu cầu rút đang chờ: <b>${parseInt(withdrawRes.rows[0].pending).toLocaleString('vi-VN')}</b>\n\n` +
                        `<i>Gõ /dsrut để xem danh sách yêu cầu rút đang chờ.</i>`;
            await callTg('sendMessage', { chat_id: chatId, text: msg, parse_mode: 'HTML' });
          } catch (error) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/taocode')) {
          const parts = text.split(' ');
          const amount = parseInt(parts[1]) || 100;
          const maxUses = parseInt(parts[2]) || 100;
          const newCode = Math.random().toString(36).substring(2, 8).toUpperCase();
          try {
            await pool.query('INSERT INTO giftcodes (code, amount, max_uses) VALUES ($1, $2, $3)', [newCode, amount, maxUses]);
            await callTg('sendMessage', { chat_id: chatId, text: `🎁 <b>TẠO GIFTCODE THÀNH CÔNG!</b>\n\n🔑 Mã: <code>${newCode}</code>\n💰 Phần thưởng: ${amount} Xu\n👥 Giới hạn: ${maxUses} lượt nhập`, parse_mode: 'HTML' });
          } catch (err) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/xoacode ')) {
          const codeToDelete = text.split(' ')[1]?.toUpperCase();
          if (!codeToDelete) return res.status(200).json({ ok: true });
          try {
            const result = await pool.query('DELETE FROM giftcodes WHERE code = $1', [codeToDelete]);
            if (result.rowCount > 0) await callTg('sendMessage', { chat_id: chatId, text: `🗑 Đã xóa vĩnh viễn mã: <code>${codeToDelete}</code>`, parse_mode: 'HTML' });
            else await callTg('sendMessage', { chat_id: chatId, text: `⚠️ Không tìm thấy mã <code>${codeToDelete}</code>.`, parse_mode: 'HTML' });
          } catch (err) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/ban ')) {
          const targetId = text.split(' ')[1];
          if (!targetId) return res.status(200).json({ ok: true });
          try {
            const result = await pool.query(`UPDATE users SET is_banned = TRUE WHERE id = $1`, [targetId]);
            if (result.rowCount > 0) await callTg('sendMessage', { chat_id: chatId, text: `🔒 Đã KHÓA tài khoản: ${targetId}` });
            else await callTg('sendMessage', { chat_id: chatId, text: `⚠️ Không tìm thấy tài khoản: ${targetId}` });
          } catch (err) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/unban ')) {
          const targetId = text.split(' ')[1];
          if (!targetId) return res.status(200).json({ ok: true });
          try {
            await pool.query(`UPDATE users SET is_banned = FALSE WHERE id = $1`, [targetId]);
            await callTg('sendMessage', { chat_id: chatId, text: `🔓 Đã MỞ KHÓA tài khoản: ${targetId}` });
          } catch (err) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/addcoin ')) {
          const parts = text.split(' ');
          const targetId = parts[1];
          const amount = parseInt(parts[2]);
          if (!targetId || !amount) {
            await callTg('sendMessage', { chat_id: chatId, text: 'Cách dùng: <code>/addcoin 123456789 5000</code>', parse_mode: 'HTML' });
            return res.status(200).json({ ok: true });
          }
          try {
            const result = await pool.query('UPDATE users SET coins = coins + $1 WHERE id = $2 RETURNING id', [amount, targetId]);
            if (result.rowCount > 0) await callTg('sendMessage', { chat_id: chatId, text: `✅ Đã cộng <b>${amount.toLocaleString()} Xu</b> cho ID: <code>${targetId}</code>`, parse_mode: 'HTML' });
            else await callTg('sendMessage', { chat_id: chatId, text: `⚠️ Không tìm thấy người chơi ID: ${targetId}` });
          } catch (err) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/addegg ')) {
          const parts = text.split(' ');
          const targetId = parts[1];
          const amount = parseInt(parts[2]);
          if (!targetId || !amount) {
            await callTg('sendMessage', { chat_id: chatId, text: 'Cách dùng: <code>/addegg 123456789 50</code>', parse_mode: 'HTML' });
            return res.status(200).json({ ok: true });
          }
          try {
            const result = await pool.query('UPDATE users SET eggs = eggs + $1 WHERE id = $2 RETURNING id', [amount, targetId]);
            if (result.rowCount > 0) await callTg('sendMessage', { chat_id: chatId, text: `✅ Đã cộng <b>${amount} Trứng</b> cho ID: <code>${targetId}</code>`, parse_mode: 'HTML' });
            else await callTg('sendMessage', { chat_id: chatId, text: `⚠️ Không tìm thấy người chơi ID: ${targetId}` });
          } catch (err) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/tygia')) {
          const arg = (text.split(' ')[1] || '').replace(',', '.');
          try {
            if (arg) {
              const rate = parseFloat(arg);
              if (!(rate > 0 && rate <= 10)) {
                await callTg('sendMessage', { chat_id: chatId, text: '⚠️ Tỷ giá không hợp lệ. VD: /tygia 0.5' });
                return res.status(200).json({ ok: true });
              }
              await pool.query("INSERT INTO game_settings (key, value) VALUES ('rate_vnd', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [String(rate)]);
              await callTg('sendMessage', { chat_id: chatId, text: `✅ Đã đặt tỷ giá: <b>1 Xu = ${rate} VNĐ</b>`, parse_mode: 'HTML' });
            } else {
              const r = await pool.query("SELECT value FROM game_settings WHERE key = 'rate_vnd'");
              const cur = parseFloat(r.rows[0]?.value) || 0.5;
              await callTg('sendMessage', { chat_id: chatId, text: `💱 Tỷ giá hiện tại: <b>1 Xu = ${cur} VNĐ</b>\n\nCách dùng:\n/tygia 0.5`, parse_mode: 'HTML' });
            }
          } catch (err) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` }); }
          return res.status(200).json({ ok: true });
        }

        if (text.startsWith('/baotri')) {
          const action = text.split(' ')[1];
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
              await callTg('sendMessage', { chat_id: chatId, text: `Trạng thái bảo trì: <b>${isOn ? 'ĐANG BẬT 🔴' : 'ĐANG TẮT 🟢'}</b>\n\nCách dùng:\n/baotri on\n/baotri off`, parse_mode: 'HTML' });
            }
          } catch (err) { await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${err.message}` }); }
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
        await pool.query(`UPDATE withdraw_requests SET status = 'approved', updated_at = NOW() WHERE id = $1`, [reqId]);
        const reqRes = await pool.query('SELECT method, account, name, amount_vnd FROM withdraw_requests WHERE id = $1', [reqId]);
        const reqData = reqRes.rows[0];
        if (reqData) {
          const channelMsg = `🎉 <b>Nông Trại Vịt 🦆</b>\n<b>ĐÃ THANH TOÁN THÀNH CÔNG</b>\n\n💸 <b>Số tiền:</b> ${Number(reqData.amount_vnd).toLocaleString('vi-VN')} VNĐ\n🏦 <b>Ngân hàng:</b> ${reqData.method}\n👤 <b>Tên:</b> ${maskName(reqData.name)}\n💳 <b>STK:</b> ${maskAccount(reqData.account)}`;
          await callTg('sendMessage', { chat_id: BANK_CHANNEL, text: channelMsg, parse_mode: 'HTML' }).catch(() => {});
        }
        await callTg('editMessageText', { chat_id: chatId, message_id: messageId, text: callback_query.message.text + `\n\n✅ <b>ĐÃ DUYỆT & ĐÃ ĐĂNG LÊN KÊNH</b>`, parse_mode: 'HTML' });
        await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Đã duyệt!' });

      } else if (action === 'reject') {
        await pool.query(`UPDATE withdraw_requests SET status = 'rejected', updated_at = NOW() WHERE id = $1`, [reqId]);
        await pool.query(`UPDATE users SET coins = coins + $1 WHERE id = $2`, [amountXu, userId]);
        await callTg('editMessageText', { chat_id: chatId, message_id: messageId, text: callback_query.message.text + `\n\n❌ <b>ĐÃ TỪ CHỐI (Đã hoàn ${amountXu.toLocaleString('vi-VN')} Xu)</b>`, parse_mode: 'HTML' });
        await callTg('answerCallbackQuery', { callback_query_id: callback_query.id, text: 'Đã từ chối và hoàn Xu!' });

      } else if (action === 'ban') {
        await pool.query(`UPDATE users SET is_banned = TRUE WHERE id = $1`, [userId]);
        await pool.query(`UPDATE withdraw_requests SET status = 'rejected', updated_at = NOW() WHERE id = $1`, [reqId]);
        await callTg('editMessageText', { chat_id: chatId, message_id: messageId, text: callback_query.message.text + `\n\n🔒 <b>ĐÃ KHÓA TÀI KHOẢN (Tịch thu ${amountXu.toLocaleString('vi-VN')} Xu)</b>`, parse_mode: 'HTML' });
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
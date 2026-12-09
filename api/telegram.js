import { pool } from './_lib.js';

// ==========================================
// CÁC HÀM PHỤ TRỢ (BẮT BUỘC PHẢI CÓ)
// ==========================================

async function callTg(method, body) {
  const BOT_TOKEN = process.env.BOT_TOKEN;
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return res.json();
}

async function sendLongMessage(chatId, text) {
  const MAX_LEN = 4000; // Giới hạn của Telegram là 4096, để 4000 cho an toàn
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
  if (currentText) {
    await callTg('sendMessage', { chat_id: chatId, text: currentText, parse_mode: 'HTML' });
  }
}

function getDisplayName(row) {
  if (row.username) return `@${row.username}`;
  if (row.first_name && row.first_name !== 'Người chơi') return row.first_name;
  const idStr = String(row.id);
  return `Người chơi #${idStr.slice(0, 3)}***${idStr.slice(-2)}`;
}

// ==========================================
// HÀM XỬ LÝ CHÍNH CỦA VERCEL
// ==========================================

export default async function handler(req, res) {
  // Chỉ nhận method POST từ Telegram
  if (req.method !== 'POST') {
    return res.status(200).send('Bot is running!');
  }

  try {
    const body = req.body;
    
    // Nếu không có tin nhắn thì bỏ qua
    if (!body || !body.message || !body.message.text) {
      return res.status(200).json({ ok: true });
    }

    const text = body.message.text;
    const chatId = body.message.chat.id;

    // 1. LỆNH /topadstuan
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
        msg += `Tổng toàn Server: <b>${totalAllUsers.toLocaleString('vi-VN')}</b> QC\n`;
        msg += `Tổng số người đã xem: <b>${resAll.rows.length}</b> người\n\n`;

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

    // ==========================================
    // BẠN CÓ THỂ THÊM CÁC LỆNH KHÁC Ở DƯỚI NÀY
    // Ví dụ:
    // if (text.startsWith('/start')) { ... }
    // ==========================================

    // Nếu không khớp lệnh nào
    return res.status(200).json({ ok: true });

  } catch (error) {
    console.error("Lỗi Webhook Telegram:", error);
    return res.status(500).json({ error: error.message });
  }
}
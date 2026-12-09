import { pool } from './_lib.js'; // Đảm bảo bạn đã import pool

// (Các hàm phụ trợ của bạn như callTg, sendLongMessage, getDisplayName... hãy để ở đây)

export default async function handler(req, res) {
  // Chỉ nhận method POST từ Telegram
  if (req.method !== 'POST') {
    return res.status(405).send('Method Not Allowed');
  }

  try {
    const body = req.body;
    // Kiểm tra an toàn để tránh lỗi undefined
    if (!body || !body.message || !body.message.text) {
      return res.status(200).json({ ok: true });
    }

    const text = body.message.text;
    const chatId = body.message.chat.id;

    // ==========================================
    // 3. LỆNH XEM TOÀN BỘ NGƯỜI CHƠI XEM QC TUẦN NÀY
    // ==========================================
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
          await callTg('sendMessage', { chat_id: chatId, text: 'Tuần này chưa có ai xem QC.' });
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
        await callTg('sendMessage', { chat_id: chatId, text: `❌ Lỗi: ${error.message}` });
      }
      // Return này bây giờ hợp lệ vì nó nằm trong hàm handler
      return res.status(200).json({ ok: true });
    }

    // ==========================================
    // CÁC LỆNH KHÁC CỦA BẠN ĐỂ Ở DƯỚI NÀY...
    // ==========================================

    // Nếu không khớp lệnh nào
    return res.status(200).json({ ok: true });

  } catch (error) {
    console.error("Webhook Error:", error);
    return res.status(500).json({ error: error.message });
  }
}
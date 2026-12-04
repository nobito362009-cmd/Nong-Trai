import { pool } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');
  const { message } = req.body;

  if (message?.text?.startsWith('/start')) {
    const parts = message.text.split(' ');
    const payload = parts[1];
    if (payload?.startsWith('ref_')) {
      const inviterTgId = payload.replace('ref_', '');
      try {
        await pool.query(`UPDATE "User" SET xu = xu + 1000, rice = rice + 50 WHERE "telegramId" = $1`, [inviterTgId]);
      } catch (error) {
        console.error('Referral error:', error);
      }
    }
  }
  res.status(200).json({ ok: true });
}
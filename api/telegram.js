
// api/telegram.js
import { prisma } from './_lib.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).send('Method Not Allowed');

  const { message } = req.body;

  // Xử lý lệnh /start với referral code
  if (message?.text?.startsWith('/start')) {
    const parts = message.text.split(' ');
    const payload = parts[1]; // Ví dụ: ref_123456

    if (payload?.startsWith('ref_')) {
      const inviterTgId = BigInt(payload.replace('ref_', ''));
      
      // Cộng thưởng cho người mời
      try {
        await prisma.user.update({
          where: { telegramId: inviterTgId },
          data: { xu: { increment: 1000 }, rice: { increment: 50 } },
        });
      } catch (error) {
        console.error('Referral error:', error);
      }
    }
  }

  res.status(200).json({ ok: true });
}
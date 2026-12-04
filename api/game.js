// api/game.js
import { prisma, getUserFromRequest, buildState } from './_lib.js';

export default async function handler(req, res) {
  try {
    const user = await getUserFromRequest(req);
    const url = new URL(req.url, `http://${req.headers.host}`);
    const path = url.pathname.replace('/api/game', '');

    // --- GET /state ---
    if (req.method === 'GET' && (path === '/state' || path === '/')) {
      const state = await buildState(user);
      return res.status(200).json(state);
    }

    // --- POST /feed ---
    if (req.method === 'POST' && path === '/feed') {
      if (user.rice < 1) return res.status(400).json({ error: 'Hết lúa' });
      if (user.eggs >= user.storageCap) return res.status(400).json({ error: 'Kho đầy' });

      const updated = await prisma.user.update({
        where: { id: user.id },
        data: { rice: { decrement: 1 }, eggs: { increment: 5 } },
        include: { ducks: true },
      });

      const state = await buildState(updated);
      return res.status(200).json({ message: '+5 trứng', state });
    }

    // --- POST /sell-eggs ---
    if (req.method === 'POST' && path === '/sell-eggs') {
      if (user.eggs === 0) return res.status(400).json({ error: 'Không có trứng' });
      const gain = user.eggs * 3; // 1 trứng = 3 xu

      await prisma.user.update({
        where: { id: user.id },
        data: { xu: { increment: gain }, eggs: 0 },
      });

      const updated = await prisma.user.findUnique({ where: { id: user.id }, include: { ducks: true } });
      const state = await buildState(updated);
      return res.status(200).json({ message: `+${gain} xu`, state });
    }

    // --- POST /buy-duck ---
    if (req.method === 'POST' && path === '/buy-duck') {
      if (user.xu < 200) return res.status(400).json({ error: 'Không đủ xu' });

      await prisma.$transaction([
        prisma.user.update({ where: { id: user.id }, data: { xu: { decrement: 200 } } }),
        prisma.duck.create({ data: { userId: user.id, level: 1 } }),
      ]);

      const updated = await prisma.user.findUnique({ where: { id: user.id }, include: { ducks: true } });
      const state = await buildState(updated);
      return res.status(200).json({ message: 'Đã mua vịt', state });
    }

    // --- POST /upgrade-storage ---
    if (req.method === 'POST' && path === '/upgrade-storage') {
      if (user.xu < 500) return res.status(400).json({ error: 'Không đủ xu' });

      await prisma.user.update({
        where: { id: user.id },
        data: { xu: { decrement: 500 }, storageCap: { increment: 50 } },
      });

      const updated = await prisma.user.findUnique({ where: { id: user.id }, include: { ducks: true } });
      const state = await buildState(updated);
      return res.status(200).json({ message: 'Kho +50', state });
    }

    // Nếu không khớp route nào
    return res.status(404).json({ error: 'Not Found' });

  } catch (error) {
    console.error('Game API Error:', error.message);
    const status = error.message.includes('Unauthorized') ? 401 : 500;
    return res.status(status).json({ error: error.message });
  }
}
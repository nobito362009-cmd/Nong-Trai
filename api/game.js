import { pool, getUserFromRequest, buildState } from './_lib.js';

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
      if (user.feeds < 1) return res.status(400).json({ error: 'Hết lúa' });
      
      const updateRes = await pool.query(
        `UPDATE users SET feeds = feeds - 1, eggs = eggs + 5 WHERE id = $1 RETURNING *`, 
        [user.id]
      );
      
      const state = await buildState(updateRes.rows[0]);
      return res.status(200).json({ message: '+5 trứng', state });
    }

    // --- POST /sell-eggs ---
    if (req.method === 'POST' && path === '/sell-eggs') {
      if (user.eggs === 0) return res.status(400).json({ error: 'Không có trứng' });
      const gain = user.eggs * 3;

      const updateRes = await pool.query(
        `UPDATE users SET coins = coins + $1, eggs = 0 WHERE id = $2 RETURNING *`, 
        [gain, user.id]
      );

      const state = await buildState(updateRes.rows[0]);
      return res.status(200).json({ message: `+${gain} xu`, state });
    }

    // --- POST /buy-duck ---
    if (req.method === 'POST' && path === '/buy-duck') {
      if (user.coins < 200) return res.status(400).json({ error: 'Không đủ xu' });

      const updateRes = await pool.query(
        `UPDATE users SET coins = coins - 200, ducks = ducks + 1 WHERE id = $1 RETURNING *`, 
        [user.id]
      );
      
      const state = await buildState(updateRes.rows[0]);
      return res.status(200).json({ message: 'Đã mua vịt', state });
    }

    // --- POST /upgrade-storage ---
    if (req.method === 'POST' && path === '/upgrade-storage') {
      if (user.coins < 500) return res.status(400).json({ error: 'Không đủ xu' });

      const updateRes = await pool.query(
        `UPDATE users SET coins = coins - 500, egg_storage_level = egg_storage_level + 1 WHERE id = $1 RETURNING *`, 
        [user.id]
      );
      
      const state = await buildState(updateRes.rows[0]);
      return res.status(200).json({ message: 'Nâng cấp kho thành công', state });
    }

    return res.status(404).json({ error: 'Not Found' });
  } catch (error) {
    console.error('Game API Error:', error.message);
    return res.status(error.message.includes('Unauthorized') ? 401 : 500).json({ error: error.message });
  }
}
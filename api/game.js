import { pool, getUserFromRequest, buildState } from './_lib.js';

export default async function handler(req, res) {
  try {
    const user = await getUserFromRequest(req);
    const url = new URL(req.url, `http://${req.headers.host}`);
    const path = url.pathname.replace('/api/game', '');

    if (req.method === 'GET' && (path === '/state' || path === '/')) {
      const state = await buildState(user);
      return res.status(200).json(state);
    }

    if (req.method === 'POST' && path === '/feed') {
      if (user.rice < 1) return res.status(400).json({ error: 'Hết lúa' });
      if (user.eggs >= user.storageCap) return res.status(400).json({ error: 'Kho đầy' });
      const updateRes = await pool.query(`UPDATE "User" SET rice = rice - 1, eggs = eggs + 5 WHERE id = $1 RETURNING *`, [user.id]);
      const updatedUser = updateRes.rows[0];
      updatedUser.ducks = user.ducks;
      const state = await buildState(updatedUser);
      return res.status(200).json({ message: '+5 trứng', state });
    }

    if (req.method === 'POST' && path === '/sell-eggs') {
      if (user.eggs === 0) return res.status(400).json({ error: 'Không có trứng' });
      const gain = user.eggs * 3;
      const updateRes = await pool.query(`UPDATE "User" SET xu = xu + $1, eggs = 0 WHERE id = $2 RETURNING *`, [gain, user.id]);
      const updatedUser = updateRes.rows[0];
      updatedUser.ducks = user.ducks;
      const state = await buildState(updatedUser);
      return res.status(200).json({ message: `+${gain} xu`, state });
    }

    if (req.method === 'POST' && path === '/buy-duck') {
      if (user.xu < 200) return res.status(400).json({ error: 'Không đủ xu' });
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('UPDATE "User" SET xu = xu - 200 WHERE id = $1', [user.id]);
        await client.query('INSERT INTO "Duck" ("userId", level) VALUES ($1, 1)', [user.id]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
      const freshUser = await getUserFromRequest(req); 
      const state = await buildState(freshUser);
      return res.status(200).json({ message: 'Đã mua vịt', state });
    }

    if (req.method === 'POST' && path === '/upgrade-storage') {
      if (user.xu < 500) return res.status(400).json({ error: 'Không đủ xu' });
      const updateRes = await pool.query(`UPDATE "User" SET xu = xu - 500, "storageCap" = "storageCap" + 50 WHERE id = $1 RETURNING *`, [user.id]);
      const updatedUser = updateRes.rows[0];
      updatedUser.ducks = user.ducks;
      const state = await buildState(updatedUser);
      return res.status(200).json({ message: 'Kho +50', state });
    }

    return res.status(404).json({ error: 'Not Found' });
  } catch (error) {
    console.error('Game API Error:', error.message);
    return res.status(error.message.includes('Unauthorized') ? 401 : 500).json({ error: error.message });
  }
}
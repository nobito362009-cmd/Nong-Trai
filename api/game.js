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

    // ==========================================
    // BỔ SUNG TÍNH NĂNG MỚI TẠI ĐÂY
    // ==========================================

    // --- POST /withdraw (Rút tiền) ---
    if (req.method === 'POST' && path === '/withdraw') {
      const { method, account, name, amount } = req.body;
      // Gọi hàm request_withdraw có sẵn trong Database Neon của bạn
      const result = await pool.query(
        'SELECT request_withdraw($1, $2, $3, $4, $5, $6) as res',
        [user.id, method, account, name, amount, Math.floor(amount * 0.8)]
      );
      const data = result.rows[0].res;
      
      if (!data.ok) {
        return res.status(400).json({ error: data.error }); 
      }
      return res.status(200).json({ message: 'Gửi yêu cầu rút thành công', req_id: data.req_id });
    }

    // --- POST /giftcode (Nhập mã) ---
    if (req.method === 'POST' && path === '/giftcode') {
      const { code } = req.body;
      // Gọi hàm redeem_giftcode có sẵn trong Database Neon của bạn
      const result = await pool.query(
        'SELECT redeem_giftcode($1, $2) as res',
        [user.id, code]
      );
      const data = result.rows[0].res;

      if (!data.ok) {
        return res.status(400).json({ error: data.error });
      }
      
      const freshUser = await getUserFromRequest(req);
      const state = await buildState(freshUser);
      return res.status(200).json({ message: `+${data.amount} Xu`, state });
    }

    // Nếu không khớp API nào
    return res.status(404).json({ error: 'Not Found' });
  } catch (error) {
    console.error('Game API Error:', error.message);
    return res.status(error.message.includes('Unauthorized') ? 401 : 500).json({ error: error.message });
  }
}
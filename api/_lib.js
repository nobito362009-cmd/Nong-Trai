import crypto from 'crypto';
import pg from 'pg';

const { Pool } = pg;

const globalForPg = globalThis;
export const pool = globalForPg.pgPool || new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

if (process.env.NODE_ENV !== 'production') globalForPg.pgPool = pool;

export function verifyTelegramInitData(initData, botToken) {
  if (!initData) return { valid: false, error: 'Missing initData' };
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  params.delete('hash');
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calculatedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (calculatedHash !== hash) return { valid: false, error: 'Invalid signature' };
  const authDate = parseInt(params.get('auth_date'), 10);
  if (Math.floor(Date.now() / 1000) - authDate > 86400) return { valid: false, error: 'InitData expired' };
  const user = JSON.parse(params.get('user'));
  return { valid: true, user };
}

// Lấy user theo Schema MỚI CỦA BẠN (bảng users, cột coins, feeds, ducks)
export async function getUserFromRequest(req) {
  const initData = req.headers['x-telegram-init-data'] || req.headers['authorization']?.replace('tma ', '');
  const botToken = process.env.BOT_TOKEN;
  const auth = verifyTelegramInitData(initData, botToken);
  if (!auth.valid) throw new Error(auth.error || 'Unauthorized');

  const tgIdStr = auth.user.id.toString();
  
  // Tìm user trong bảng 'users'
  let userRes = await pool.query('SELECT * FROM users WHERE id = $1', [tgIdStr]);
  let user = userRes.rows[0];

  // Nếu chưa có thì tạo mới
  if (!user) {
    const insertRes = await pool.query(
      `INSERT INTO users (id, username) VALUES ($1, $2) RETURNING *`,
      [tgIdStr, auth.user.username || null]
    );
    user = insertRes.rows[0];
  }

  return user;
}

// Tính toán trứng dựa trên số lượng vịt (cột ducks)
export async function buildState(user) {
  // Vì schema của bạn dùng cột last_feed_collect_at, ta tính thời gian trôi qua
  const now = Date.now();
  const lastCollect = parseInt(user.last_feed_collect_at, 10) || now;
  const elapsedMinutes = (now - lastCollect) / 60000;
  
  // Giả sử mỗi con vịt đẻ 1 trứng / phút
  const gained = Math.floor(elapsedMinutes * user.ducks);
  const newEggs = Math.min(500, user.eggs + gained); // Giới hạn kho 500 trứng

  if (newEggs > user.eggs) {
    await pool.query('UPDATE users SET eggs = $1, last_feed_collect_at = $2 WHERE id = $3', 
      [newEggs, now, user.id]);
    user.eggs = newEggs;
  }

  const canCheckin = !user.last_checkin || new Date(user.last_checkin).toDateString() !== new Date().toDateString();

  return {
    xu: Number(user.coins), // Đổi tên coins thành xu cho Frontend dễ hiểu
    eggs: user.eggs,
    rice: user.feeds,       // Đổi tên feeds thành rice (lúa)
    ducks: user.ducks,      
    storageCap: 500,        // Tạm fix cứng, hoặc tính theo egg_storage_level
    eggRate: user.ducks,    
    canCheckin: canCheckin,
    checkinStreak: 1
  };
}
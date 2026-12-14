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
  if (!initData) return { valid: false, error: 'Unauthorized: Missing initData' };
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  params.delete('hash');
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calculatedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (calculatedHash !== hash) return { valid: false, error: 'Unauthorized: Invalid signature' };

  const authDate = parseInt(params.get('auth_date'), 10);
  // Gia hạn 7 ngày để tránh lỗi khi user mở app lâu (24h như cũ quá ngắn)
  if (Math.floor(Date.now() / 1000) - authDate > 7 * 86400) {
    return { valid: false, error: 'Unauthorized: InitData expired' };
  }
  const user = JSON.parse(params.get('user'));
  return { valid: true, user, params };
}

export async function getUserFromRequest(req) {
  const initData = req.headers['x-telegram-init-data'] || req.headers['authorization']?.replace('tma ', '');
  const botToken = process.env.BOT_TOKEN;
  const auth = verifyTelegramInitData(initData, botToken);
  if (!auth.valid) throw new Error(auth.error || 'Unauthorized');

  const tgIdStr = auth.user.id.toString();
  const currentUsername = auth.user.username || null;
  const currentFirstName = auth.user.first_name || 'Người chơi';

  let userRes = await pool.query('SELECT * FROM users WHERE id = $1', [tgIdStr]);
  let user = userRes.rows[0];

  if (!user) {
    const insertRes = await pool.query(
      `INSERT INTO users (id, username, first_name, feeds, coins) VALUES ($1, $2, $3, 100, 100) RETURNING *`,
      [tgIdStr, currentUsername, currentFirstName]
    );
    user = insertRes.rows[0];

    const startParam = auth.params.get('start_param');
    if (startParam && startParam.startsWith('ref_')) {
      const inviterTgId = startParam.replace('ref_', '');
      if (inviterTgId !== tgIdStr) {
        try {
          await pool.query(
            'UPDATE users SET coins = coins + 100, eggs = eggs + 5, invited_friends = invited_friends + 1 WHERE id = $1',
            [inviterTgId]
          );
        } catch (error) {
          console.error('Lỗi cộng tiền ref:', error);
        }
      }
    }
  } else {
    if (user.username !== currentUsername || user.first_name !== currentFirstName) {
      await pool.query(
        'UPDATE users SET username = $1, first_name = $2 WHERE id = $3',
        [currentUsername, currentFirstName, tgIdStr]
      );
      user.username = currentUsername;
      user.first_name = currentFirstName;
    }
  }

  if (user.is_banned) throw new Error('Unauthorized: Tài khoản đã bị khóa');

  return user;
}

export function buildState(user) {
  return {
    xu: Number(user.coins),
    eggs: user.eggs,
    feeds: user.feeds,
    ducks: user.ducks,
    eat_start_time: Number(user.eat_start_time),
    egg_storage_level: user.egg_storage_level,
    feed_storage_level: user.feed_storage_level,
    rice_field_level: user.rice_field_level,
    last_feed_collect_at: Number(user.last_feed_collect_at),
    last_checkin: user.last_checkin,
    ads_watched_today: user.ads_watched_today || 0,
    task_ads_today: user.task_ads_today || 0,
    ad_progress: user.ad_progress || 0,
    last_ad_watch_at: Number(user.last_ad_watch_at) || 0,
    last_bonus_ad_watch_at: Number(user.last_bonus_ad_watch_at) || 0,
    joined_group: user.joined_group || false,
    invited_friends: user.invited_friends || 0
  };
}
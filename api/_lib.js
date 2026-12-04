import crypto from 'crypto';
import pg from 'pg';

const { Pool } = pg;

const globalForPg = globalThis;
export const pool = globalForPg.pgPool || new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false } // Bắt buộc cho Supabase/Neon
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

export async function getUserFromRequest(req) {
  const initData = req.headers['x-telegram-init-data'] || req.headers['authorization']?.replace('tma ', '');
  const botToken = process.env.BOT_TOKEN;
  const auth = verifyTelegramInitData(initData, botToken);
  if (!auth.valid) throw new Error(auth.error || 'Unauthorized');

  const tgIdStr = auth.user.id.toString();
  let userRes = await pool.query('SELECT * FROM "User" WHERE "telegramId" = $1', [tgIdStr]);
  let user = userRes.rows[0];

  if (!user) {
    const insertRes = await pool.query(
      `INSERT INTO "User" ("telegramId", username) VALUES ($1, $2) RETURNING *`,
      [tgIdStr, auth.user.username || null]
    );
    user = insertRes.rows[0];
  }

  const ducksRes = await pool.query('SELECT * FROM "Duck" WHERE "userId" = $1', [user.id]);
  user.ducks = ducksRes.rows;
  return user;
}

export function calculateEggs(user, ducks) {
  if (!user.lastSync) return user.eggs;
  const elapsedMinutes = (Date.now() - new Date(user.lastSync).getTime()) / 60000;
  const rate = ducks.reduce((sum, duck) => sum + duck.level, 0);
  const gained = Math.floor(elapsedMinutes * rate);
  return Math.min(user.storageCap, user.eggs + gained);
}

export async function buildState(user) {
  const newEggs = calculateEggs(user, user.ducks);
  if (newEggs > user.eggs) {
    await pool.query('UPDATE "User" SET eggs = $1, "lastSync" = NOW() WHERE id = $2', [newEggs, user.id]);
  }
  const eggRate = user.ducks.reduce((sum, duck) => sum + duck.level, 0);
  const canCheckin = !user.lastCheckin || new Date(user.lastCheckin).toDateString() !== new Date().toDateString();
  return { xu: user.xu, eggs: newEggs, rice: user.rice, ducks: user.ducks.length, storageCap: user.storageCap, eggRate: eggRate, canCheckin: canCheckin, checkinStreak: user.checkinStreak };
}
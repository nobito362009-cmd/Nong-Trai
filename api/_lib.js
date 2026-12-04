import { neon } from '@neondatabase/serverless';
import crypto from 'crypto';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) throw new Error('DATABASE_URL chưa cấu hình');

export const sql = neon(url);

export function verifyTelegramInitData(initData) {
  const botToken = process.env.BOT_TOKEN;
  if (!botToken || !initData) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  params.delete('signature');

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');

  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
  if (calc !== hash) return null;

  try { return JSON.parse(params.get('user')); }
  catch { return null; }
}

export function getTgUser(req) {
  return verifyTelegramInitData(req.headers['x-init-data']);
}

export function normalizeUser(u) {
  return {
    id: Number(u.id), username: u.username,
    coins: Number(u.coins) || 0, eggs: Number(u.eggs) || 0, feeds: Number(u.feeds) || 0,
    ducks: Math.max(1, Number(u.ducks) || 1),
    eat_start_time: Number(u.eat_start_time) || 0,
    egg_storage_level: Number(u.egg_storage_level) || 1,
    feed_storage_level: Number(u.feed_storage_level) || 1,
    rice_field_level: Number(u.rice_field_level) || 1,
    last_checkin: u.last_checkin ? String(u.last_checkin).slice(0, 10) : null,
  };
}

export const GAME = {
  EGG_HATCH_MS: 3600000, EGGS_PER_DUCK: 25, EGG_PRICE: 3, FEED_PER_DUCK: 5, MAX_DUCKS: 10,
  DUCK_PRICES: [3000,16000,29000,42000,55000,68000,81000,94000,107000,120000],
  EGG_BASE_CAP: 25, FEED_BASE_CAP: 180, RICE_BASE_RATE: 40, RICE_RATE_PER_LVL: 10, MAX_LEVEL: 50,
};

export const eggCap = lvl => GAME.EGG_BASE_CAP * lvl;
export const feedCap = lvl => GAME.FEED_BASE_CAP * lvl;
export const duckPrice = owned => GAME.DUCK_PRICES[Math.min(owned, GAME.MAX_DUCKS) - 1];
export const eggStorageCost = lvl => 5000 * lvl;
export const feedStorageCost = lvl => 5000 * lvl;
export const riceFieldCost = lvl => 10000 * lvl;
export const riceRate = lvl => GAME.RICE_BASE_RATE + (lvl - 1) * GAME.RICE_RATE_PER_LVL;

// --- TELEGRAM HELPERS ---
export async function sendTelegram(method, body) {
  const token = process.env.BOT_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return await res.json();
  } catch (e) { return null; }
}

export async function answerCallback(cbId, text) {
  return sendTelegram('answerCallbackQuery', { callback_query_id: cbId, text, show_alert: false });
}

export async function editMessage(chatId, messageId, text, replyMarkup) {
  return sendTelegram('editMessageText', {
    chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML',
    reply_markup: replyMarkup || { inline_keyboard: [] },
  });
}

export async function notifyAdminNewWithdraw(req) {
  const adminId = process.env.ADMIN_CHAT_ID;
  if (!adminId) return;
  const text = `💰 <b>YÊU CẦU RÚT TIỀN MỚI</b>\n\n👤 <b>Người chơi:</b> ${req.username || 'Khách'}\n🆔 <b>ID:</b> <code>${req.tg_id}</code>\n💳 <b>PT:</b> ${req.method}\n🏦 <b>STK:</b> <code>${req.account}</code>\n📝 <b>Chủ TK:</b> ${req.name}\n💰 <b>Rút:</b> ${Number(req.amount_xu).toLocaleString('vi-VN')} xu = <b>${Number(req.amount_vnd).toLocaleString('vi-VN')} VNĐ</b>`;
  return sendTelegram('sendMessage', {
    chat_id: adminId, text, parse_mode: 'HTML',
    reply_markup: { inline_keyboard: [[{ text: '✅ Duyệt', callback_data: `approve:${req.id}` }, { text: '❌ Từ chối', callback_data: `reject:${req.id}` }]] },
  });
}

export async function notifyPlayer(tgId, text) {
  return sendTelegram('sendMessage', { chat_id: tgId, text, parse_mode: 'HTML' });
                }

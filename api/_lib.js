// api/_lib.js
import crypto from 'crypto';
import { PrismaClient } from '@prisma/client';

// --- 1. QUẢN LÝ PRISMA CLIENT (SINGLETON) ---
const globalForPrisma = globalThis;

export const prisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    // Giới hạn connection cho môi trường serverless
    datasources: {
      db: {
        url: process.env.DATABASE_URL,
      },
    },
  });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

// --- 2. XÁC THỰC TELEGRAM INIT DATA ---
export function verifyTelegramInitData(initData, botToken) {
  if (!initData) return { valid: false, error: 'Missing initData' };

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  params.delete('hash');

  // Tạo chuỗi data-check-string theo đúng chuẩn Telegram
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');

  // Tính toán hash
  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();
  const calculatedHash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  // So sánh an toàn (timing-safe)
  if (!crypto.timingSafeEqual(Buffer.from(calculatedHash, 'hex'), Buffer.from(hash, 'hex'))) {
    return { valid: false, error: 'Invalid signature' };
  }

  // Kiểm tra thời gian hết hạn (mặc định Telegram khuyến nghị 24h)
  const authDate = parseInt(params.get('auth_date'), 10);
  const now = Math.floor(Date.now() / 1000);
  if (now - authDate > 86400) {
    return { valid: false, error: 'InitData expired' };
  }

  const user = JSON.parse(params.get('user'));
  return { valid: true, user };
}

// --- 3. LẤY USER TỪ REQUEST ---
export async function getUserFromRequest(req) {
  const initData = req.headers['x-telegram-init-data'] || req.headers['authorization']?.replace('tma ', '');
  const botToken = process.env.BOT_TOKEN;

  const auth = verifyTelegramInitData(initData, botToken);
  if (!auth.valid) {
    throw new Error(auth.error || 'Unauthorized');
  }

  // Tìm hoặc tạo user trong DB
  let user = await prisma.user.findUnique({
    where: { telegramId: BigInt(auth.user.id) },
    include: { ducks: true },
  });

  if (!user) {
    user = await prisma.user.create({
      data: {
        telegramId: BigInt(auth.user.id),
        username: auth.user.username || null,
      },
      include: { ducks: true },
    });
  }

  return user;
}

// --- 4. TÍNH TOÁN TRỨNG THEO THỜI GIAN ---
export function calculateEggs(user, ducks) {
  if (!user.lastSync) return user.eggs;
  const now = Date.now();
  const elapsedMinutes = (now - new Date(user.lastSync).getTime()) / 60000;
  
  // Tốc độ: 1 trứng / phút / vịt (cấp 1)
  const rate = ducks.reduce((sum, duck) => sum + duck.level, 0);
  const gained = Math.floor(elapsedMinutes * rate);
  
  return Math.min(user.storageCap, user.eggs + gained);
}

// --- 5. ĐÓNG GÓI STATE TRẢ VỀ FRONTEND ---
export async function buildState(user) {
  const newEggs = calculateEggs(user, user.ducks);
  
  // Cập nhật lại DB nếu có trứng mới
  if (newEggs > user.eggs) {
    await prisma.user.update({
      where: { id: user.id },
      data: { eggs: newEggs, lastSync: new Date() },
    });
  }

  const eggRate = user.ducks.reduce((sum, duck) => sum + duck.level, 0);
  const canCheckin = !user.lastCheckin || new Date(user.lastCheckin).toDateString() !== new Date().toDateString();

  return {
    xu: user.xu,
    eggs: newEggs,
    rice: user.rice,
    ducks: user.ducks.length,
    storageCap: user.storageCap,
    eggRate: eggRate,
    canCheckin: canCheckin,
    checkinStreak: user.checkinStreak,
  };
}
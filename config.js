// ==========================================
// FILE CẤU HÌNH - Nông Trại Vịt
// ==========================================

// Tên bot Telegram (không có @) - dùng tạo link mời bạn
const BOT_USERNAME = "ten_bot_cua_ban";

// Hiển thị thôi (chưa rút thật cho tới khi có backend)
const RATE_VND = 0.8;
const MIN_WITHDRAW_XU = 2500;

// Giftcode — lưu ý: client đọc được, chỉ dùng tạm
const VALID_CODES = {
  "TET2024": 5000,
  "DUCK100": 1000,
  "WELCOME": 500,
};

// Key localStorage
const STORAGE_KEY = "duckfarm_v1";

// Hằng số game
const GAME = {
  EGG_HATCH_MS: 3600000,
  EGGS_PER_DUCK: 25,
  EGG_PRICE: 3,
  FEED_PER_DUCK: 5,
  MAX_DUCKS: 10,
  DUCK_PRICES: [3000,16000,29000,42000,55000,68000,81000,94000,107000,120000],
  EGG_BASE_CAP: 25,
  FEED_BASE_CAP: 180,
  RICE_BASE_RATE: 40,
  RICE_RATE_PER_LVL: 10,
  MAX_LEVEL: 50,
};
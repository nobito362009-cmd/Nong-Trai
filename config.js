// ==========================================
// FILE CẤU HÌNH - Nông Trại Vịt
// ==========================================

// Tên bot Telegram của bạn (BẮT BUỘC PHẢI SỬA - không có @)
// Ví dụ bot của bạn tên là @kaka_shi_bot thì điền "kaka_shi_bot"
const BOT_USERNAME = "ten_bot_cua_ban"; 

// Hiển thị thôi (chưa rút thật cho tới khi có backend)
const RATE_VND = 0.8;
const MIN_WITHDRAW_XU = 2500;

// Đã xóa VALID_CODES ở đây vì Giftcode giờ được quản lý bảo mật ở Database (Neon)

// Key localStorage
const STORAGE_KEY = "duckfarm_v1";

// Hằng số game
const GAME = {
  EGG_HATCH_MS: 3600000, // 1 giờ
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
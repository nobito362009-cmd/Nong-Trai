// ==========================================
// FILE CẤU HÌNH - Nông Trại Vịt
// ==========================================

// Tên bot Telegram (không có @)
const BOT_USERNAME = "nongtravit_game_bot"; 

// Tỷ giá: 10.000 Xu = 5.000 VNĐ (1 Xu = 0,5 VNĐ)
let RATE_VND = 0.5;
const WITHDRAW_FEE_RATE = 0.05; // Phí rút 5%
const MIN_WITHDRAW_XU = 10000; // Rút tối thiểu 10.000 Xu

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
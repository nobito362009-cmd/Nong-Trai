// ==========================================
// FILE CẤU HÌNH
// ==========================================
const RATE_VND = 0.8;
const MIN_WITHDRAW_VND = 2000;
const MIN_WITHDRAW_XU = Math.ceil(MIN_WITHDRAW_VND / RATE_VND);

// Điền username bot của bạn (không có @) để tạo link mời bạn bè
const BOT_USERNAME = "ten_bot_cua_ban";

// KHÔNG đặt BOT_TOKEN ở frontend để tránh bị lộ token.
// Nếu cần gửi thông báo Telegram, hãy gọi qua Supabase Edge Function.

const VALID_CODES = {
  "TET2024": 5000,
  "DUCK100": 1000
};

// CẤU HÌNH SUPABASE
const SUPABASE_URL = "https://auipoitkszkdodlmthqq.supabase.co";
const SUPABASE_KEY = "sb_publishable_DjzMblSJLl0uROPPKyU4FQ_NRVWQxY6";

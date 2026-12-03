// ==========================================
// FILE CẤU HÌNH
// ==========================================

const RATE_VND = 0.8; 
const MIN_WITHDRAW_VND = 2000; 
const MIN_WITHDRAW_XU = Math.ceil(MIN_WITHDRAW_VND / RATE_VND); 

// 1. Cấu hình Bot Token (Điền Token MỚI của bạn vào đây)
const BOT_TOKEN = "ĐIỀN_TOKEN_MỚI_VÀO_ĐÂY"; 
const ADMIN_CHAT_ID = "8859900707"; // ID Telegram của bạn

// 2. CẤU HÌNH GIFTCODE
const VALID_CODES = {
    "TET2024": 5000,
    "DUCK100": 1000,
    "VIPGAME": 20000,
    "MUNGXUAN": 8888
};
// ==========================================
// FILE CẤU HÌNH
// ==========================================

const RATE_VND = 0.8; 
const MIN_WITHDRAW_VND = 2000; 
const MIN_WITHDRAW_XU = Math.ceil(MIN_WITHDRAW_VND / RATE_VND); 

// 1. Cấu hình Bot Token và Chat ID
const BOT_TOKEN = "8929787461:AAHHZOJxsA5gaqgy-591dAqy08A8FgTk5G4"; 
const ADMIN_CHAT_ID = "8859900707"; 

// 2. CẤU HÌNH GIFTCODE
const VALID_CODES = {
    "TET2024": 5000,
    "DUCK100": 1000,
    "VIPGAME": 20000,
    "MUNGXUAN": 8888
};
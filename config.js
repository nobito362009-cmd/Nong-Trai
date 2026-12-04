// ==========================================
// FILE CẤU HÌNH
// ==========================================
const RATE_VND = 0.8; 
const MIN_WITHDRAW_VND = 2000; 
const MIN_WITHDRAW_XU = Math.ceil(MIN_WITHDRAW_VND / RATE_VND); 

const BOT_TOKEN = "8929787461:AAHHZOJxsA5gaqgy-591dAqy08A8FgTk5G4"; 
const ADMIN_CHAT_ID = "8859900707"; 

const VALID_CODES = {
    "TET2024": 5000,
    "DUCK100": 1000
};

// CẤU HÌNH SUPABASE
const SUPABASE_URL = "https://auipoitkszkdodlmthqq.supabase.co"; 
const SUPABASE_KEY = "sb_publishable_DjzMblSJLl0uROPPKyU4FQ_NRVWQxY6"; 
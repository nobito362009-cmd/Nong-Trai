// ==========================================
// FILE CẤU HÌNH - BẠN CHỈ CẦN SỬA FILE NÀY
// ==========================================

// 1. Cấu hình Tỷ lệ rút tiền
const RATE_VND = 0.8; // 1 xu = 0.8 VNĐ
const MIN_WITHDRAW_VND = 2000; // Rút tối thiểu 2000 VNĐ
const MIN_WITHDRAW_XU = Math.ceil(MIN_WITHDRAW_VND / RATE_VND); // (Tự động tính = 2500 xu)

// 2. Cấu hình Admin nhận thông báo rút tiền
// Điền Username Telegram của bạn vào đây (Nhớ có chữ @)
const ADMIN_TELEGRAM_USERNAME = "@your_username"; 

// 3. CẤU HÌNH GIFTCODE (Thêm/Sửa/Xóa mã ở đây)
const VALID_CODES = {
    "TET2024": 5000,
    "DUCK100": 1000,
    "VIPGAME": 20000,
    "MUNGXUAN": 8888,
    "HOMNAY": 500
};
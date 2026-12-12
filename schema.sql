-- ==========================================
-- 1. BẢNG NGƯỜI CHƠI
-- ==========================================
CREATE TABLE IF NOT EXISTS users (
  id BIGINT PRIMARY KEY,
  username TEXT,
  coins BIGINT NOT NULL DEFAULT 0,
  eggs INT NOT NULL DEFAULT 0,
  feeds INT NOT NULL DEFAULT 0,
  ducks INT NOT NULL DEFAULT 1,
  eat_start_time BIGINT NOT NULL DEFAULT 0,
  egg_storage_level INT NOT NULL DEFAULT 1,
  feed_storage_level INT NOT NULL DEFAULT 1,
  rice_field_level INT NOT NULL DEFAULT 1,
  last_feed_collect_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW())*1000)::BIGINT,
  last_checkin DATE,
  referred_by BIGINT,
  ads_watched_today INT DEFAULT 0,
  last_ad_date DATE,
  last_ad_watch_at BIGINT DEFAULT 0,
  last_bonus_ad_watch_at BIGINT DEFAULT 0,
  is_banned BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Thêm các cột mới cho tính năng Tuần và các tính năng khác
ALTER TABLE users ADD COLUMN IF NOT EXISTS joined_group BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ad_progress INT DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS total_ads_watched INT DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invited_friends INT DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_bonus_ad_watch_at BIGINT DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS weekly_ads INT DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_week_reset DATE;

-- ==========================================
-- 2. BẢNG VÉ XEM QUẢNG CÁO (CHỐNG TOOL)
-- ==========================================
CREATE TABLE IF NOT EXISTS ad_tickets (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL,
  ticket_code TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_used BOOLEAN NOT NULL DEFAULT FALSE
);

-- ==========================================
-- 3. BẢNG YÊU CẦU RÚT TIỀN
-- ==========================================
CREATE TABLE IF NOT EXISTS withdraw_requests (
  id BIGSERIAL PRIMARY KEY,
  tg_id BIGINT NOT NULL,
  username TEXT,
  method TEXT NOT NULL,
  account TEXT NOT NULL,
  name TEXT NOT NULL,
  amount_xu BIGINT NOT NULL,
  amount_vnd BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wr_user ON withdraw_requests (tg_id, status);

-- ==========================================
-- 4. BẢNG GIFTCODE
-- ==========================================
CREATE TABLE IF NOT EXISTS giftcodes (
  code TEXT PRIMARY KEY,
  amount BIGINT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  max_uses INT,
  uses INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS giftcode_redemptions (
  user_id BIGINT NOT NULL,
  code TEXT NOT NULL,
  redeemed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, code)
);

-- ==========================================
-- 5. BẢNG CÀI ĐẶT GAME
-- ==========================================
CREATE TABLE IF NOT EXISTS game_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT INTO game_settings (key, value) VALUES ('maintenance', 'false') ON CONFLICT DO NOTHING;

-- ==========================================
-- 6. HÀM XỬ LÝ RÚT TIỀN
-- ==========================================
CREATE OR REPLACE FUNCTION request_withdraw(
  p_user_id BIGINT, p_method TEXT, p_account TEXT, p_name TEXT,
  p_amount_xu BIGINT, p_amount_vnd BIGINT
) RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE 
  v_user users; 
  v_id BIGINT;
  v_today_total BIGINT;
  v_today DATE := (NOW() + INTERVAL '7 hours')::date;
BEGIN
  SELECT COALESCE(SUM(amount_xu), 0) INTO v_today_total 
  FROM withdraw_requests 
  WHERE tg_id = p_user_id AND status IN ('pending', 'approved') AND created_at >= v_today;

  IF v_today_total + p_amount_xu > 50000 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Vượt hạn mức rút trong ngày (Tối đa 50.000 Xu/ngày)!');
  END IF;

  SELECT * INTO v_user FROM users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'user_not_found'); END IF;
  IF v_user.coins < p_amount_xu THEN
    RETURN jsonb_build_object('ok', false, 'error', 'insufficient_balance');
  END IF;
  
  UPDATE users SET coins = coins - p_amount_xu WHERE id = p_user_id;
  
  INSERT INTO withdraw_requests (tg_id, username, method, account, name, amount_xu, amount_vnd)
  VALUES (p_user_id, v_user.username, p_method, p_account, p_name, p_amount_xu, p_amount_vnd)
  RETURNING id INTO v_id;
  
  RETURN jsonb_build_object('ok', true, 'req_id', v_id);
END $$;

-- ==========================================
-- 7. HÀM XỬ LÝ GIFTCODE
-- ==========================================
CREATE OR REPLACE FUNCTION redeem_giftcode(p_user_id BIGINT, p_code TEXT)
RETURNS JSONB LANGUAGE plpgsql AS $$
DECLARE v_gc giftcodes;
BEGIN
  SELECT * INTO v_gc FROM giftcodes WHERE code = p_code AND is_active = TRUE FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'invalid_code'); END IF;
  IF v_gc.max_uses IS NOT NULL AND v_gc.uses >= v_gc.max_uses THEN
    RETURN jsonb_build_object('ok', false, 'error', 'code_exhausted');
  END IF;
  BEGIN
    INSERT INTO giftcode_redemptions (user_id, code) VALUES (p_user_id, p_code);
  EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_used');
  END;
  UPDATE giftcodes SET uses = uses + 1 WHERE code = p_code;
  UPDATE users SET coins = coins + v_gc.amount WHERE id = p_user_id;
  RETURN jsonb_build_object('ok', true, 'amount', v_gc.amount);
END $$;

-- ==========================================
-- 8. MÃ GIẢM GIÁ MẶC ĐỊNH (Nếu chưa có)
-- ==========================================
INSERT INTO giftcodes (code, amount) VALUES ('TET2024', 5000), ('DUCK100', 1000)
ON CONFLICT (code) DO NOTHING;
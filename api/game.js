import { pool, getUserFromRequest, buildState } from './_lib.js';

const AD_COOLDOWN_MS = 30 * 1000;
const BONUS_AD_COOLDOWN_MS = 30 * 1000;
const MAX_BONUS_ADS_PER_DAY = 500;

// Hàm lấy ngày Thứ 2 của tuần hiện tại (định dạng YYYY-MM-DD)
function getStartOfWeek() {
  const now = new Date(Date.now() + 7 * 3600 * 1000); // Múi giờ VN
  const day = now.getUTCDay() || 7; // 1 là Thứ 2, 7 là Chủ Nhật
  now.setUTCDate(now.getUTCDate() - day + 1); // Lùi về Thứ 2
  return now.toISOString().slice(0, 10);
}

export default async function handler(req, res) {
  try {
    const settingRes = await pool.query("SELECT value FROM game_settings WHERE key = 'maintenance'");
    if (settingRes.rows[0]?.value === 'true') {
        return res.status(503).json({ error: 'Hệ thống đang bảo trì để nâng cấp. Vui lòng quay lại sau ít phút!' });
    }

    const user = await getUserFromRequest(req);
    const url = new URL(req.url, `http://${req.headers.host}`);
    const action = url.searchParams.get('action') || 'state';

    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (e) {}
    }

    // 0. BẢNG XẾP HẠNG
    if (req.method === 'GET' && action === 'leaderboard') {
      const type = url.searchParams.get('type') || 'coins';
      let orderBy = 'coins DESC';
      
      if (type === 'invites') {
        orderBy = 'invited_friends DESC';
      } else if (type === 'ads') {
        orderBy = `CASE WHEN last_ad_date = (NOW() + INTERVAL '7 hours')::date THEN ads_watched_today ELSE 0 END DESC`;
      } else if (type === 'weekly') {
        orderBy = 'weekly_ads DESC'; // Xếp hạng theo tuần
      }

      const result = await pool.query(
        `SELECT username, first_name, id, coins, invited_friends, total_ads_watched, weekly_ads,
                CASE 
                    WHEN last_ad_date = (NOW() + INTERVAL '7 hours')::date THEN ads_watched_today
                    ELSE 0
                END as ads_today
         FROM users 
         WHERE is_banned = FALSE 
         ORDER BY ${orderBy} LIMIT 10`
      );
      return res.status(200).json(result.rows);
    }

    // 1. TRẠNG THÁI
    if (req.method === 'GET' && action === 'state') {
      const now = Date.now();
      const vnDate = new Date(now + 7 * 3600 * 1000).toISOString().slice(0, 10);
      const startOfWeek = getStartOfWeek();
      
      let lastAdStr = user.last_ad_date ? new Date(user.last_ad_date).toISOString().slice(0, 10) : '';
      let lastWeekResetStr = user.last_week_reset ? new Date(user.last_week_reset).toISOString().slice(0, 10) : '';

      // Reset ngày
      if (lastAdStr !== vnDate && user.ads_watched_today > 0) {
        await pool.query('UPDATE users SET ads_watched_today = 0, ad_progress = 0, last_ad_watch_at = 0, last_bonus_ad_watch_at = 0 WHERE id = $1', [user.id]);
        user.ads_watched_today = 0;
        user.ad_progress = 0;
        user.last_ad_watch_at = 0;
        user.last_bonus_ad_watch_at = 0;
      }

      // Reset tuần (Nếu tuần hiện tại khác tuần lưu trong DB)
      if (lastWeekResetStr !== startOfWeek) {
        await pool.query('UPDATE users SET weekly_ads = 0, last_week_reset = $1 WHERE id = $2', [startOfWeek, user.id]);
        user.weekly_ads = 0;
        user.last_week_reset = startOfWeek;
      }

      const rate = 40 + (user.rice_field_level - 1) * 10;
      const lastCollect = Number(user.last_feed_collect_at) || now;
      const gained = Math.floor(rate * (now - lastCollect) / 3600000);
      
      if (gained > 0) {
        const maxFeeds = 180 * user.feed_storage_level;
        const newFeeds = Math.min(maxFeeds, user.feeds + gained);
        
        const updateRes = await pool.query(
          'UPDATE users SET feeds = $1, last_feed_collect_at = $2 WHERE id = $3 AND last_feed_collect_at = $4', 
          [newFeeds, now, user.id, lastCollect]
        );
        
        if (updateRes.rowCount > 0) {
          user.feeds = newFeeds;
          user.last_feed_collect_at = now;
        } else {
          const freshUser = await pool.query('SELECT * FROM users WHERE id = $1', [user.id]);
          if (freshUser.rows[0]) user = freshUser.rows[0];
        }
      }
      return res.status(200).json(buildState(user));
    }

    // 2. CHO ĂN
    if (req.method === 'POST' && action === 'feed') {
      const cost = user.ducks * 5;
      if (user.feeds < cost) return res.status(400).json({ error: `Cần ${cost} lúa, bạn không đủ!` });
      
      const result = await pool.query(
        'UPDATE users SET feeds = feeds - $1, eat_start_time = $2 WHERE id = $3 AND feeds >= $1 AND (eat_start_time = 0 OR eat_start_time IS NULL)', 
        [cost, Date.now(), user.id]
      );
      if (result.rowCount === 0) return res.status(400).json({ error: 'Thao tác không hợp lệ (Vịt đang ăn hoặc bạn thiếu lúa)!' });
      return res.status(200).json({ message: 'Đã cho ăn' });
    }

    // 3. THU HOẠCH TRỨNG
    if (req.method === 'POST' && action === 'harvest') {
      const now = Date.now();
      const startTime = Number(user.eat_start_time);
      
      if (!startTime || now - startTime < 3600000) {
        return res.status(400).json({ error: 'Chưa đến giờ thu hoạch!' });
      }
      
      const baseRate = 25;
      const addedEggs = Math.floor(baseRate + (user.ducks - 1) * (baseRate * 0.5));
      const maxEggs = 25 * user.egg_storage_level;
      const newEggs = Math.min(maxEggs, user.eggs + addedEggs);
      
      const result = await pool.query(
        'UPDATE users SET eggs = $1, eat_start_time = 0 WHERE id = $2 AND eat_start_time = $3', 
        [newEggs, user.id, startTime]
      );
      
      if (result.rowCount === 0) return res.status(400).json({ error: 'Lỗi xác thực thời gian (Spam bị chặn)!' });
      return res.status(200).json({ message: 'Thu hoạch thành công' });
    }

    // 4. BÁN TRỨNG
    if (req.method === 'POST' && action === 'sell-eggs') {
      if (user.eggs <= 0) return res.status(400).json({ error: 'Không có trứng!' });
      const earned = user.eggs * 3;
      const result = await pool.query('UPDATE users SET coins = coins + $1, eggs = 0 WHERE id = $2 AND eggs = $3', [earned, user.id, user.eggs]);
      if (result.rowCount === 0) return res.status(400).json({ error: 'Lỗi giao dịch, vui lòng thử lại!' });
      return res.status(200).json({ message: `Bán thành công +${earned} xu` });
    }

    // 5. MUA VỊT
    if (req.method === 'POST' && action === 'buy-duck') {
      const prices = [3000,16000,29000,42000,55000,68000,81000,94000,107000,120000];
      if (user.ducks >= 10) return res.status(400).json({ error: 'Đã đạt giới hạn' });
      const cost = prices[user.ducks - 1] || 3000;
      
      const result = await pool.query(
        'UPDATE users SET coins = coins - $1, ducks = ducks + 1 WHERE id = $2 AND coins >= $1 AND ducks < 10', 
        [cost, user.id]
      );
      if (result.rowCount === 0) return res.status(400).json({ error: 'Giao dịch thất bại (Không đủ tiền hoặc đã max)!' });
      return res.status(200).json({ message: 'Mua vịt thành công' });
    }

    // 6. NÂNG CẤP
    if (req.method === 'POST' && action === 'upgrade') {
      const { type } = body;
      let cost = 0, field = '';
      if (type === 'egg') { cost = 5000 * user.egg_storage_level; field = 'egg_storage_level'; }
      else if (type === 'feed') { cost = 5000 * user.feed_storage_level; field = 'feed_storage_level'; }
      else if (type === 'rice') { cost = 10000 * user.rice_field_level; field = 'rice_field_level'; }
      else return res.status(400).json({ error: 'Loại nâng cấp không hợp lệ' });

      const result = await pool.query(
        `UPDATE users SET coins = coins - $1, ${field} = ${field} + 1 WHERE id = $2 AND coins >= $1`, 
        [cost, user.id]
      );
      if (result.rowCount === 0) return res.status(400).json({ error: 'Không đủ Xu!' });
      return res.status(200).json({ message: 'Nâng cấp thành công' });
    }

    // 7. ĐIỂM DANH
    if (req.method === 'POST' && action === 'checkin') {
      const vnDate = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
      let lastCheckinStr = '';
      if (user.last_checkin) {
          lastCheckinStr = new Date(user.last_checkin).toISOString().slice(0, 10);
      }
      if (lastCheckinStr === vnDate) {
        return res.status(400).json({ error: 'Hôm nay đã điểm danh rồi!' });
      }
      
      const result = await pool.query(
        'UPDATE users SET coins = coins + 25, last_checkin = $1 WHERE id = $2 AND (last_checkin IS NULL OR last_checkin != $1)', 
        [vnDate, user.id]
      );
      if (result.rowCount === 0) return res.status(400).json({ error: 'Lỗi điểm danh (Spam bị chặn)!' });
      return res.status(200).json({ message: 'Điểm danh thành công' });
    }

    // 8. THAM GIA NHÓM
    if (req.method === 'POST' && action === 'join_group') {
      const BOT_TOKEN = process.env.BOT_TOKEN;
      const GROUP_USERNAME = '@nongtraivitchat'; 
      
      try {
        const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${GROUP_USERNAME}&user_id=${user.id}`);
        const tgData = await tgRes.json();

        if (tgData.ok && ['member', 'administrator', 'creator'].includes(tgData.result?.status)) {
          const result = await pool.query(
            'UPDATE users SET joined_group = TRUE, coins = coins + 50, eggs = eggs + 10 WHERE id = $1 AND joined_group = FALSE RETURNING id',
            [user.id]
          );
          if (result.rowCount === 0) {
            return res.status(400).json({ error: 'Bạn đã nhận thưởng tham gia nhóm rồi!' });
          }
          return res.status(200).json({ message: 'Tham gia thành công! +50 Xu và +10 Trứng', state: buildState(await getUserFromRequest(req)) });
        } else {
          return res.status(400).json({ error: 'Bạn chưa tham gia nhóm hoặc đã out nhóm!' });
        }
      } catch (error) {
        return res.status(500).json({ error: 'Lỗi kết nối máy chủ, vui lòng thử lại sau!' });
      }
    }

    // 9. GIFTCODE
    if (req.method === 'POST' && action === 'giftcode') {
      const { code } = body;
      if (!code) return res.status(400).json({ error: 'Chưa nhập mã' });
      const result = await pool.query('SELECT redeem_giftcode($1, $2) as res', [user.id, code]);
      const data = result.rows[0].res;
      
      if (!data.ok) return res.status(400).json({ error: data.error });
      
      user.coins = Number(user.coins) + Number(data.amount);
      return res.status(200).json({ message: `+${data.amount} Xu`, state: buildState(user) });
    }

    // 10. RÚT TIỀN
    if (req.method === 'POST' && action === 'withdraw') {
      const { method, account, name, amount } = body;
      
      if (!method || !account || !name || !amount) return res.status(400).json({ error: 'Vui lòng nhập đủ thông tin' });
      if (!/^[a-zA-Z0-9\s()À-ỹ]+$/.test(name)) return res.status(400).json({ error: 'Tên chủ tài khoản không hợp lệ' });
      if (!/^[0-9]+$/.test(account)) return res.status(400).json({ error: 'Số tài khoản chỉ được chứa số' });
      if (amount < 7500) return res.status(400).json({ error: 'Số Xu rút tối thiểu là 7.500 (Tương đương 6.000 VNĐ)' });

      const DAILY_LIMIT = 50000;
      const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
      const todayWithdrawals = await pool.query(
          "SELECT SUM(amount_xu) as total FROM withdraw_requests WHERE tg_id = $1 AND status IN ('pending', 'approved') AND created_at >= $2",
          [user.id, today]
      );
      const totalToday = Number(todayWithdrawals.rows[0].total || 0);
      if (totalToday + amount > DAILY_LIMIT) {
          return res.status(400).json({ error: `Vượt hạn mức rút trong ngày (Tối đa ${DAILY_LIMIT.toLocaleString()} Xu/ngày)!` });
      }

      const vnd = Math.floor(amount * 0.8);
      const result = await pool.query(
        'SELECT request_withdraw($1, $2, $3, $4, $5, $6) as res',
        [user.id, method, account, name, amount, vnd]
      );
      
      const data = result.rows[0].res;
      if (!data.ok) {
        const errorMsg = data.error === 'insufficient_balance' ? 'Số dư không đủ' : data.error;
        return res.status(400).json({ error: errorMsg });
      }

      const ADMIN_ID = process.env.ADMIN_TELEGRAM_ID;
      const BOT_TOKEN = process.env.BOT_TOKEN;
      if (ADMIN_ID && BOT_TOKEN) {
        const msg = `🔔 <b>CÓ YÊU CẦU RÚT TIỀN MỚI!</b>\n\n👤 User: @${user.username || user.id}\n💰 Rút: <b>${amount} Xu</b> (${vnd.toLocaleString()} VNĐ)\n🏦 Phương thức: ${method}\n🔢 STK: <code>${account}</code>\n📛 Tên: ${name}`;
        fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: ADMIN_ID, text: msg, parse_mode: 'HTML',
            reply_markup: { inline_keyboard: [[
              { text: '✅ Duyệt', callback_data: `approve_${data.req_id}_${user.id}_${amount}` },
              { text: '❌ Từ chối & Hoàn Xu', callback_data: `reject_${data.req_id}_${user.id}_${amount}` }
            ], [
              { text: '🔒 Khóa Acc', callback_data: `ban_${data.req_id}_${user.id}_${amount}` }
            ]] }
          })
        }).catch(err => console.error('Lỗi gửi Telegram:', err));
      }
      return res.status(200).json({ message: 'Gửi yêu cầu thành công', state: buildState(await getUserFromRequest(req)) });
    }

    // 11. LỊCH SỬ RÚT TIỀN
    if (req.method === 'GET' && action === 'history') {
      const result = await pool.query(
        'SELECT id, amount_xu, amount_vnd, status, created_at FROM withdraw_requests WHERE tg_id = $1 ORDER BY created_at DESC LIMIT 10',
        [user.id]
      );
      return res.status(200).json(result.rows);
    }

    // 12. NHIỆM VỤ: XEM QUẢNG CÁO (3 video)
    if (req.method === 'POST' && action === 'watch_ad') {
      if ((user.ads_watched_today || 0) >= 20) {
        return res.status(400).json({ error: 'Đã đạt giới hạn xem quảng cáo hôm nay (20 lần)!' });
      }

      const now = Date.now();
      const lastWatch = Number(user.last_ad_watch_at) || 0;
      const elapsed = now - lastWatch;

      if (lastWatch > 0 && elapsed < AD_COOLDOWN_MS) {
        const remain = Math.ceil((AD_COOLDOWN_MS - elapsed) / 1000);
        return res.status(400).json({ 
          error: `Vui lòng chờ ${remain} giây nữa mới được xem tiếp!`,
          cooldown_remaining: remain
        });
      }

      const vnDate = new Date(now + 7 * 3600 * 1000).toISOString().slice(0, 10);
      const startOfWeek = getStartOfWeek();
      
      await pool.query(
        `UPDATE users SET 
           ads_watched_today = CASE WHEN last_ad_date = $2 THEN ads_watched_today + 1 ELSE 1 END,
           ad_progress = CASE WHEN last_ad_date = $2 THEN ad_progress + 1 ELSE 1 END,
           total_ads_watched = total_ads_watched + 1,
           weekly_ads = CASE WHEN last_week_reset = $4 THEN weekly_ads + 1 ELSE 1 END,
           last_week_reset = $4,
           last_ad_date = $2,
           last_ad_watch_at = $3
         WHERE id = $1`,
        [user.id, vnDate, now, startOfWeek]
      );
      
      return res.status(200).json({ message: 'Đã ghi nhận', state: buildState(await getUserFromRequest(req)) });
    }

    // 13. NHẬN THƯỞNG QUẢNG CÁO (sau 3 video)
    if (req.method === 'POST' && action === 'claim_ad_reward') {
      const result = await pool.query(
        'UPDATE users SET coins = coins + 25, ad_progress = 0 WHERE id = $1 AND ad_progress >= 3 RETURNING id',
        [user.id]
      );
      if (result.rowCount === 0) {
        return res.status(400).json({ error: 'Chưa xem đủ 3 quảng cáo trong đợt này!' });
      }
      return res.status(200).json({ message: 'Nhận thành công 25 Xu', state: buildState(await getUserFromRequest(req)) });
    }

    // 14. XEM QUẢNG CÁO TỰ DO (Giới hạn 500 lần/ngày, Random 1-10 Xu hoặc 1-5 Trứng)
    if (req.method === 'POST' && action === 'watch_bonus_ad') {
      if ((user.ads_watched_today || 0) >= MAX_BONUS_ADS_PER_DAY) {
        return res.status(400).json({ error: `Bạn đã đạt giới hạn ${MAX_BONUS_ADS_PER_DAY} lượt xem quảng cáo tự do hôm nay!` });
      }

      const now = Date.now();
      const lastBonusWatch = Number(user.last_bonus_ad_watch_at) || 0;

      if (lastBonusWatch > 0 && (now - lastBonusWatch) < BONUS_AD_COOLDOWN_MS) {
        const remain = Math.ceil((BONUS_AD_COOLDOWN_MS - (now - lastBonusWatch)) / 1000);
        return res.status(400).json({ 
          error: `Vui lòng chờ ${remain} giây để xem tiếp!`,
          cooldown_remaining: remain
        });
      }

      const isCoin = Math.random() < 0.5;
      let rewardAmount = 0;
      let rewardMsg = '';
      const vnDate = new Date(now + 7 * 3600 * 1000).toISOString().slice(0, 10);
      const startOfWeek = getStartOfWeek();
      
      if (isCoin) {
        rewardAmount = Math.floor(Math.random() * 10) + 1;
        rewardMsg = `+${rewardAmount} Xu`;
        
        await pool.query(
          `UPDATE users SET 
             coins = coins + $1, 
             total_ads_watched = total_ads_watched + 1, 
             ads_watched_today = CASE WHEN last_ad_date = $2 THEN ads_watched_today + 1 ELSE 1 END,
             weekly_ads = CASE WHEN last_week_reset = $4 THEN weekly_ads + 1 ELSE 1 END,
             last_week_reset = $4,
             last_ad_date = $2,
             last_bonus_ad_watch_at = $3 
           WHERE id = $5`, 
          [rewardAmount, vnDate, now, startOfWeek, user.id]
        );
      } else {
        rewardAmount = Math.floor(Math.random() * 5) + 1;
        rewardMsg = `+${rewardAmount} Trứng`;
        
        await pool.query(
          `UPDATE users SET 
             eggs = eggs + $1, 
             total_ads_watched = total_ads_watched + 1, 
             ads_watched_today = CASE WHEN last_ad_date = $2 THEN ads_watched_today + 1 ELSE 1 END,
             weekly_ads = CASE WHEN last_week_reset = $4 THEN weekly_ads + 1 ELSE 1 END,
             last_week_reset = $4,
             last_ad_date = $2,
             last_bonus_ad_watch_at = $3 
           WHERE id = $5`, 
          [rewardAmount, vnDate, now, startOfWeek, user.id]
        );
      }

      return res.status(200).json({ message: rewardMsg, isCoin, state: buildState(await getUserFromRequest(req)) });
    }

    return res.status(404).json({ error: 'Hành động không hợp lệ' });
  } catch (error) {
    console.error('API Error:', error.message);
    return res.status(error.message.includes('Unauthorized') || error.message.includes('khóa') ? 401 : 500).json({ error: error.message });
  }
}
import { pool, getUserFromRequest, buildState } from './_lib.js';

const AD_COOLDOWN_MS = 30 * 1000;
const MAX_BONUS_ADS_PER_DAY = 250;
const MAX_TASK_ADS_PER_DAY = 30;
const MIN_WITHDRAW_XU = 10000; // Tối thiểu 10.000 Xu = 5.000 VNĐ
const WITHDRAW_FEE_RATE = 0.05; // Phí rút 5%
const WEB_APP_URL = 'https://nong-trai-omega.vercel.app/';

// Cấu hình chống buff ref
const MAX_REF_PER_DAY = 30;
const REF_MIN_ADS = 3;
const REF_REWARD_COINS = 100;
const REF_REWARD_EGGS = 5;

function getBonusCooldown(lastWatchTime) {
  if (!lastWatchTime || lastWatchTime === 0) return 30 * 1000;
  const randomSecs = 30 + (Number(lastWatchTime) % 31);
  return randomSecs * 1000;
}

function getStartOfWeek() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const day = now.getUTCDay() || 7;
  now.setUTCDate(now.getUTCDate() - day + 1);
  return now.toISOString().slice(0, 10);
}

function getVnDateStr(ts = Date.now()) {
  return new Date(ts + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

// Ngày reset quảng cáo: mốc 12h trưa giờ VN (UTC+7) => UTC-5
function getAdDateStr(ts = Date.now()) {
  return new Date(ts - 5 * 3600 * 1000).toISOString().slice(0, 10);
}

function dateOnlyToStr(val) {
  if (!val) return '';
  if (typeof val === 'string') return val.slice(0, 10);
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const dateToVnStr = dateOnlyToStr;
const dateToAdStr = dateOnlyToStr;

const DEFAULT_RATE_VND = 0.5; // 1 Xu = 0,5 VNĐ (10.000 Xu = 5.000 VNĐ)

async function getRateVnd() {
  try {
    const r = await pool.query("SELECT value FROM game_settings WHERE key = 'rate_vnd'");
    const v = parseFloat(r.rows[0]?.value);
    return v > 0 ? v : DEFAULT_RATE_VND;
  } catch (e) { return DEFAULT_RATE_VND; }
}

// Thưởng ref sau khi user mới hoạt động thật (xem đủ 3 QC)
async function tryRewardReferral(userId) {
  try {
    const res = await pool.query('SELECT id, referred_by, ref_rewarded, total_ads_watched FROM users WHERE id = $1', [userId]);
    const u = res.rows[0];
    if (!u || !u.referred_by || u.ref_rewarded) return;
    if ((u.total_ads_watched || 0) < REF_MIN_ADS) return;

    const inviterId = u.referred_by;
    const today = getVnDateStr();

    const inviterRes = await pool.query('SELECT ref_count_today, last_ref_date FROM users WHERE id = $1', [inviterId]);
    const inviter = inviterRes.rows[0];
    let countToday = 0;
    if (inviter && inviter.last_ref_date && dateOnlyToStr(inviter.last_ref_date) === today) {
      countToday = inviter.ref_count_today || 0;
    }

    if (countToday >= MAX_REF_PER_DAY) {
      await pool.query('UPDATE users SET ref_rewarded = TRUE WHERE id = $1', [u.id]);
      return;
    }

    await pool.query(
      `UPDATE users SET coins = coins + $1, eggs = eggs + $2, invited_friends = invited_friends + 1,
         ref_count_today = CASE WHEN last_ref_date = $3 THEN COALESCE(ref_count_today, 0) + 1 ELSE 1 END,
         last_ref_date = $3
       WHERE id = $4`,
      [REF_REWARD_COINS, REF_REWARD_EGGS, today, inviterId]
    );
    await pool.query('UPDATE users SET ref_rewarded = TRUE WHERE id = $1', [u.id]);
  } catch (e) {
    console.error('Lỗi thưởng ref:', e.message);
  }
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

    if (req.method === 'GET' && action === 'get_ad_ticket') {
      const type = url.searchParams.get('type') || 'other';

      if (type === 'bonus') {
        const rewardWatchedToday = (user.ads_watched_today || 0) - (user.task_ads_today || 0);
        if (rewardWatchedToday >= MAX_BONUS_ADS_PER_DAY) {
          return res.status(400).json({ error: `Đạt giới hạn ${MAX_BONUS_ADS_PER_DAY} lượt/ngày!` });
        }
        const lastBonusWatch = Number(user.last_bonus_ad_watch_at) || 0;
        if (lastBonusWatch > 0) {
          const requiredCooldown = getBonusCooldown(lastBonusWatch);
          if (Date.now() - lastBonusWatch < requiredCooldown) {
            const remain = Math.ceil((requiredCooldown - (Date.now() - lastBonusWatch)) / 1000);
            return res.status(400).json({ error: `Vui lòng chờ ${remain} giây để xem tiếp!` });
          }
        }
      } else if (type === 'task') {
        if ((user.task_ads_today || 0) >= MAX_TASK_ADS_PER_DAY) {
          return res.status(400).json({ error: `Đã đạt giới hạn nhiệm vụ hôm nay (${MAX_TASK_ADS_PER_DAY} lần)!` });
        }
        const lastWatch = Number(user.last_ad_watch_at) || 0;
        if (lastWatch > 0 && (Date.now() - lastWatch) < AD_COOLDOWN_MS) {
          const remain = Math.ceil((AD_COOLDOWN_MS - (Date.now() - lastWatch)) / 1000);
          return res.status(400).json({ error: `Vui lòng chờ ${remain} giây nữa!` });
        }
      }

      await pool.query(`DELETE FROM ad_tickets WHERE user_id = $1 AND created_at < NOW() - INTERVAL '30 minutes'`, [user.id]);
      const ticketCode = Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
      await pool.query(`INSERT INTO ad_tickets (user_id, ticket_code) VALUES ($1, $2)`, [user.id, ticketCode]);
      return res.status(200).json({ ticket: ticketCode });
    }

    if (req.method === 'GET' && action === 'leaderboard') {
      const type = url.searchParams.get('type') || 'coins';
      let orderBy = 'coins DESC';

      if (type === 'invites') orderBy = 'invited_friends DESC';
      else if (type === 'ads') orderBy = `CASE WHEN last_ad_date = (NOW() - INTERVAL '5 hours')::date THEN ads_watched_today ELSE 0 END DESC`;
      else if (type === 'weekly') orderBy = 'weekly_ads DESC';

      const result = await pool.query(
        `SELECT username, first_name, id, coins, invited_friends, total_ads_watched, weekly_ads,
                CASE WHEN last_ad_date = (NOW() - INTERVAL '5 hours')::date THEN ads_watched_today ELSE 0 END as ads_today
         FROM users WHERE is_banned = FALSE ORDER BY ${orderBy} LIMIT 10`
      );
      return res.status(200).json(result.rows);
    }

    if (req.method === 'GET' && action === 'state') {
      const now = Date.now();
      const adDate = getAdDateStr(now);
      const startOfWeek = getStartOfWeek();

      const lastAdStr = dateToAdStr(user.last_ad_date);
      const lastWeekResetStr = dateToVnStr(user.last_week_reset);

      if (lastAdStr !== adDate && ((user.ads_watched_today || 0) > 0 || (user.task_ads_today || 0) > 0 || (user.ad_progress || 0) > 0)) {
        await pool.query('UPDATE users SET ads_watched_today = 0, task_ads_today = 0, ad_progress = 0, last_ad_watch_at = 0, last_bonus_ad_watch_at = 0 WHERE id = $1', [user.id]);
        user.ads_watched_today = 0; user.task_ads_today = 0; user.ad_progress = 0; user.last_ad_watch_at = 0; user.last_bonus_ad_watch_at = 0;
      }

      if (lastWeekResetStr !== startOfWeek) {
        await pool.query('UPDATE users SET weekly_ads = 0, last_week_reset = $1 WHERE id = $2', [startOfWeek, user.id]);
        user.weekly_ads = 0; user.last_week_reset = startOfWeek;
      }

      const rate = 40 + (user.rice_field_level - 1) * 10;
      const lastCollect = Number(user.last_feed_collect_at) || now;
      const gained = Math.floor(rate * (now - lastCollect) / 3600000);

      if (gained > 0) {
        const maxFeeds = 180 * user.feed_storage_level;
        const newFeeds = Math.min(maxFeeds, user.feeds + gained);
        await pool.query('UPDATE users SET feeds = $1, last_feed_collect_at = $2 WHERE id = $3 AND last_feed_collect_at = $4', [newFeeds, now, user.id, lastCollect]);
        user.feeds = newFeeds; user.last_feed_collect_at = now;
      }

      if (user.referred_by && !user.ref_rewarded && (user.total_ads_watched || 0) >= REF_MIN_ADS) {
        await tryRewardReferral(user.id);
      }

      return res.status(200).json({ ...buildState(user), rate_vnd: await getRateVnd(), withdraw_fee: WITHDRAW_FEE_RATE });
    }

    if (req.method === 'POST' && action === 'feed') {
      const cost = user.ducks * 5;
      if (user.feeds < cost) return res.status(400).json({ error: `Cần ${cost} lúa, bạn không đủ!` });
      const result = await pool.query('UPDATE users SET feeds = feeds - $1, eat_start_time = $2 WHERE id = $3 AND feeds >= $1 AND (eat_start_time = 0 OR eat_start_time IS NULL)', [cost, Date.now(), user.id]);
      if (result.rowCount === 0) return res.status(400).json({ error: 'Thao tác không hợp lệ!' });

      const BOT_TOKEN = process.env.BOT_TOKEN;
      if (BOT_TOKEN) {
        const finishTime = new Date(Date.now() + 3600000).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' });
        fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: user.id,
            text: `🦆 <b>ĐÃ CHO VỊT ĂN!</b>\n\nVịt của bạn sẽ đẻ trứng xong vào lúc <b>${finishTime}</b>.\nNhớ quay lại thu hoạch đúng giờ để tránh bị tràn kho nhé!`,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [[
                { text: '🏡 Mở Nông Trại', web_app: { url: WEB_APP_URL } }
              ]]
            }
          })
        }).catch(err => console.error('Lỗi gửi thông báo ăn:', err));
      }

      return res.status(200).json({ message: 'Đã cho ăn' });
    }

    if (req.method === 'POST' && action === 'harvest') {
      const now = Date.now(); const startTime = Number(user.eat_start_time);
      if (!startTime || now - startTime < 3600000) return res.status(400).json({ error: 'Chưa đến giờ thu hoạch!' });

      const addedEggs = Math.floor(25 + (user.ducks - 1) * 12.5);
      const maxEggs = 25 * user.egg_storage_level;

      let newEggs = user.eggs + addedEggs;
      let overflowEggs = 0;
      let bonusCoins = 0;
      let message = 'Thu hoạch thành công';

      if (newEggs > maxEggs) {
        overflowEggs = newEggs - maxEggs;
        newEggs = maxEggs;
        bonusCoins = overflowEggs * 3;
        message = `Thu hoạch thành công (Kho đầy, tự động bán ${overflowEggs} trứng dư được +${bonusCoins} Xu)`;
      }

      const result = await pool.query(
        'UPDATE users SET eggs = $1, coins = coins + $2, eat_start_time = 0 WHERE id = $3 AND eat_start_time = $4',
        [newEggs, bonusCoins, user.id, startTime]
      );

      if (result.rowCount === 0) return res.status(400).json({ error: 'Lỗi xác thực!' });

      return res.status(200).json({ message: message, overflowEggs: overflowEggs, bonusCoins: bonusCoins, state: buildState(await getUserFromRequest(req)) });
    }

    if (req.method === 'POST' && action === 'sell-eggs') {
      if (user.eggs <= 0) return res.status(400).json({ error: 'Không có trứng!' });
      const earned = user.eggs * 3;
      const result = await pool.query('UPDATE users SET coins = coins + $1, eggs = 0 WHERE id = $2 AND eggs = $3', [earned, user.id, user.eggs]);
      if (result.rowCount === 0) return res.status(400).json({ error: 'Lỗi giao dịch!' });
      return res.status(200).json({ message: `Bán thành công +${earned} xu` });
    }

    if (req.method === 'POST' && action === 'buy-duck') {
      const prices = [3000,16000,29000,42000,55000,68000,81000,94000,107000,120000];
      if (user.ducks >= 10) return res.status(400).json({ error: 'Đã đạt giới hạn' });
      const cost = prices[user.ducks - 1] || 3000;
      const result = await pool.query('UPDATE users SET coins = coins - $1, ducks = ducks + 1 WHERE id = $2 AND coins >= $1 AND ducks < 10', [cost, user.id]);
      if (result.rowCount === 0) return res.status(400).json({ error: 'Giao dịch thất bại!' });
      return res.status(200).json({ message: 'Mua vịt thành công' });
    }

    if (req.method === 'POST' && action === 'upgrade') {
      const { type } = body;
      let cost = 0, field = '';
      if (type === 'egg') { cost = 5000 * user.egg_storage_level; field = 'egg_storage_level'; }
      else if (type === 'feed') { cost = 5000 * user.feed_storage_level; field = 'feed_storage_level'; }
      else if (type === 'rice') { cost = 10000 * user.rice_field_level; field = 'rice_field_level'; }
      else return res.status(400).json({ error: 'Loại không hợp lệ' });
      const result = await pool.query(`UPDATE users SET coins = coins - $1, ${field} = ${field} + 1 WHERE id = $2 AND coins >= $1`, [cost, user.id]);
      if (result.rowCount === 0) return res.status(400).json({ error: 'Không đủ Xu!' });
      return res.status(200).json({ message: 'Nâng cấp thành công' });
    }

    if (req.method === 'POST' && action === 'checkin') {
      const vnDate = getVnDateStr();
      const lastCheckinStr = dateToVnStr(user.last_checkin);
      if (lastCheckinStr === vnDate) return res.status(400).json({ error: 'Hôm nay đã điểm danh rồi!' });
      const result = await pool.query('UPDATE users SET coins = coins + 25, last_checkin = $1 WHERE id = $2 AND (last_checkin IS NULL OR last_checkin != $1)', [vnDate, user.id]);
      if (result.rowCount === 0) return res.status(400).json({ error: 'Lỗi điểm danh!' });
      return res.status(200).json({ message: 'Điểm danh thành công' });
    }

    if (req.method === 'POST' && action === 'join_group') {
      if (user.joined_group) return res.status(400).json({ error: 'Bạn đã nhận thưởng rồi!' });
      const BOT_TOKEN = process.env.BOT_TOKEN;
      const GROUP_USERNAME = '@nongtraivitchat';
      try {
        const tgRes = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getChatMember?chat_id=${GROUP_USERNAME}&user_id=${user.id}`);
        const tgData = await tgRes.json();
        if (tgData.ok && ['member', 'administrator', 'creator'].includes(tgData.result?.status)) {
          await pool.query('UPDATE users SET joined_group = TRUE, coins = coins + 50, eggs = eggs + 10 WHERE id = $1', [user.id]);
          return res.status(200).json({ message: 'Tham gia thành công! +50 Xu và +10 Trứng' });
        } else {
          return res.status(400).json({ error: 'Bạn chưa tham gia nhóm!' });
        }
      } catch (error) { return res.status(500).json({ error: 'Lỗi kết nối máy chủ!' }); }
    }

    if (req.method === 'POST' && action === 'giftcode') {
      const { code } = body;
      if (!code) return res.status(400).json({ error: 'Chưa nhập mã' });
      const result = await pool.query('SELECT redeem_giftcode($1, $2) as res', [user.id, code]);
      const data = result.rows[0].res;
      if (!data.ok) return res.status(400).json({ error: data.error });
      return res.status(200).json({ message: `+${data.amount} Xu`, state: buildState(await getUserFromRequest(req)) });
    }

    if (req.method === 'POST' && action === 'withdraw') {
      const { method, account, name, amount } = body;
      if (!method || !account || !name || !amount) return res.status(400).json({ error: 'Nhập đủ thông tin' });
      if (!/^[a-zA-Z0-9\s()À-ỹ]+$/.test(name)) return res.status(400).json({ error: 'Tên không hợp lệ' });
      if (!/^[0-9]+$/.test(account)) return res.status(400).json({ error: 'STK chỉ chứa số' });
      if (amount < MIN_WITHDRAW_XU) return res.status(400).json({ error: `Tối thiểu ${MIN_WITHDRAW_XU.toLocaleString('vi-VN')} Xu` });

      const DAILY_LIMIT = 50000;
      const today = getVnDateStr();
      const todayWithdrawals = await pool.query("SELECT SUM(amount_xu) as total FROM withdraw_requests WHERE tg_id = $1 AND status IN ('pending', 'approved') AND created_at >= $2", [user.id, today]);
      const totalToday = Number(todayWithdrawals.rows[0].total || 0);
      if (totalToday + amount > DAILY_LIMIT) return res.status(400).json({ error: `Vượt hạn mức ${DAILY_LIMIT.toLocaleString()} Xu/ngày!` });

      const rateVnd = await getRateVnd();
      const grossVnd = Math.floor(amount * rateVnd);
      const feeVnd = Math.floor(grossVnd * WITHDRAW_FEE_RATE);
      const vnd = grossVnd - feeVnd;

      const result = await pool.query('SELECT request_withdraw($1, $2, $3, $4, $5, $6) as res', [user.id, method, account, name, amount, vnd]);

      const data = result.rows[0].res;
      if (!data.ok) return res.status(400).json({ error: data.error === 'insufficient_balance' ? 'Số dư không đủ' : data.error });

      const ADMIN_ID = process.env.ADMIN_TELEGRAM_ID;
      const BOT_TOKEN = process.env.BOT_TOKEN;

      if (BOT_TOKEN) {
        if (ADMIN_ID) {
          const adminMsg = `🔔 <b>CÓ YÊU CẦU RÚT TIỀN MỚI!</b>\n\n👤 User: @${user.username || user.id}\n💰 Rút: <b>${amount} Xu</b>\n💵 Gốc: ${grossVnd.toLocaleString('vi-VN')} VNĐ | Phí 5%: ${feeVnd.toLocaleString('vi-VN')} VNĐ\n✅ Thực nhận: <b>${vnd.toLocaleString('vi-VN')} VNĐ</b>\n🏦 Phương thức: ${method}\n🔢 STK: <code>${account}</code>\n📛 Tên: ${name}`;
          fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: ADMIN_ID, text: adminMsg, parse_mode: 'HTML',
              reply_markup: { inline_keyboard: [[
                { text: '✅ Duyệt', callback_data: `approve_${data.req_id}_${user.id}_${amount}` },
                { text: '❌ Từ chối & Hoàn Xu', callback_data: `reject_${data.req_id}_${user.id}_${amount}` }
              ], [
                { text: '🔒 Khóa Acc', callback_data: `ban_${data.req_id}_${user.id}_${amount}` }
              ]] }
            })
          }).catch(err => console.error('Lỗi gửi Admin:', err));
        }

        const userMsg = `⏳ <b>ĐÃ GỬI YÊU CẦU RÚT TIỀN!</b>\n\n💰 Số Xu: <b>${amount}</b>\n💵 Gốc: ${grossVnd.toLocaleString('vi-VN')} VNĐ\n➖ Phí rút 5%: ${feeVnd.toLocaleString('vi-VN')} VNĐ\n✅ Thực nhận: <b>${vnd.toLocaleString('vi-VN')} VNĐ</b>\n🏦 Phương thức: ${method}\n\n<i>Yêu cầu đang chờ Admin xét duyệt. Vui lòng chờ trong ít phút nhé!</i>`;
        fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: user.id,
            text: userMsg,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [[
                { text: '🏡 Mở Nông Trại', web_app: { url: WEB_APP_URL } }
              ]]
            }
          })
        }).catch(err => console.error('Lỗi gửi User:', err));
      }
      return res.status(200).json({ message: 'Gửi yêu cầu thành công', state: buildState(await getUserFromRequest(req)) });
    }

    if (req.method === 'GET' && action === 'history') {
      const result = await pool.query('SELECT id, amount_xu, amount_vnd, status, created_at FROM withdraw_requests WHERE tg_id = $1 ORDER BY created_at DESC LIMIT 10', [user.id]);
      return res.status(200).json(result.rows);
    }

    if (req.method === 'POST' && action === 'watch_ad') {
      const { ticket } = body;
      if (!ticket) return res.status(400).json({ error: 'Lỗi xác thực (Thiếu vé)!' });

      const ticketCheck = await pool.query(
        `SELECT id FROM ad_tickets 
         WHERE user_id = $1 AND ticket_code = $2 AND is_used = FALSE 
         AND created_at > NOW() - INTERVAL '15 minutes'
         AND created_at <= NOW() - INTERVAL '5 seconds'`,
        [user.id, ticket]
      );
      if (ticketCheck.rows.length === 0) return res.status(400).json({ error: 'Quảng cáo chưa hoàn tất hoặc vé đã hết hạn!' });
      await pool.query(`UPDATE ad_tickets SET is_used = TRUE WHERE id = $1`, [ticketCheck.rows[0].id]);

      if ((user.task_ads_today || 0) >= MAX_TASK_ADS_PER_DAY) {
        return res.status(400).json({ error: `Đã đạt giới hạn nhiệm vụ hôm nay (${MAX_TASK_ADS_PER_DAY} lần)!` });
      }

      const now = Date.now();
      if (Number(user.last_ad_watch_at) > 0 && (now - Number(user.last_ad_watch_at)) < AD_COOLDOWN_MS) {
        return res.status(400).json({ error: 'Chờ chút để xem tiếp!' });
      }

      const adDate = getAdDateStr(now);
      const startOfWeek = getStartOfWeek();

      await pool.query(
        `UPDATE users SET 
           ads_watched_today = CASE WHEN last_ad_date = $2 THEN COALESCE(ads_watched_today, 0) + 1 ELSE 1 END,
           task_ads_today = CASE WHEN last_ad_date = $2 THEN COALESCE(task_ads_today, 0) + 1 ELSE 1 END,
           ad_progress = CASE WHEN last_ad_date = $2 THEN COALESCE(ad_progress, 0) + 1 ELSE 1 END,
           total_ads_watched = COALESCE(total_ads_watched, 0) + 1,
           weekly_ads = CASE WHEN last_week_reset = $4 THEN COALESCE(weekly_ads, 0) + 1 ELSE 1 END,
           last_week_reset = $4, last_ad_date = $2, last_ad_watch_at = $3
         WHERE id = $1`,
        [user.id, adDate, now, startOfWeek]
      );

      await tryRewardReferral(user.id);

      return res.status(200).json({ message: 'Đã ghi nhận', state: buildState(await getUserFromRequest(req)) });
    }

    if (req.method === 'POST' && action === 'claim_ad_reward') {
      const result = await pool.query('UPDATE users SET coins = coins + 25, ad_progress = 0 WHERE id = $1 AND COALESCE(ad_progress, 0) >= 3 RETURNING id', [user.id]);
      if (result.rowCount === 0) return res.status(400).json({ error: 'Chưa đủ 3 video!' });
      return res.status(200).json({ message: 'Nhận thành công 25 Xu', state: buildState(await getUserFromRequest(req)) });
    }

    if (req.method === 'POST' && action === 'watch_bonus_ad') {
      const { ticket } = body;
      if (!ticket) return res.status(400).json({ error: 'Lỗi xác thực (Thiếu vé)!' });

      const ticketCheck = await pool.query(
        `SELECT id FROM ad_tickets 
         WHERE user_id = $1 AND ticket_code = $2 AND is_used = FALSE 
         AND created_at > NOW() - INTERVAL '15 minutes'
         AND created_at <= NOW() - INTERVAL '5 seconds'`,
        [user.id, ticket]
      );
      if (ticketCheck.rows.length === 0) return res.status(400).json({ error: 'Quảng cáo chưa hoàn tất hoặc vé đã hết hạn!' });
      await pool.query(`UPDATE ad_tickets SET is_used = TRUE WHERE id = $1`, [ticketCheck.rows[0].id]);

      const rewardWatchedToday = (user.ads_watched_today || 0) - (user.task_ads_today || 0);
      if (rewardWatchedToday >= MAX_BONUS_ADS_PER_DAY) {
        return res.status(400).json({ error: `Đạt giới hạn ${MAX_BONUS_ADS_PER_DAY} lượt/ngày!` });
      }

      const now = Date.now();
      const lastBonusWatch = Number(user.last_bonus_ad_watch_at) || 0;

      if (lastBonusWatch > 0) {
        const requiredCooldown = getBonusCooldown(lastBonusWatch);
        if ((now - lastBonusWatch) < requiredCooldown) {
          return res.status(400).json({ error: 'Chưa hết thời gian chờ!' });
        }
      }

      const isCoin = Math.random() < 0.5;
      const rewardAmount = isCoin ? (Math.floor(Math.random() * 10) + 1) : (Math.floor(Math.random() * 5) + 1);
      const rewardMsg = isCoin ? `+${rewardAmount} Xu` : `+${rewardAmount} Trứng`;
      const adDate = getAdDateStr(now);
      const startOfWeek = getStartOfWeek();

      if (isCoin) {
        await pool.query(
          `UPDATE users SET coins = coins + $1, total_ads_watched = COALESCE(total_ads_watched, 0) + 1, 
             ads_watched_today = CASE WHEN last_ad_date = $2 THEN COALESCE(ads_watched_today, 0) + 1 ELSE 1 END,
             weekly_ads = CASE WHEN last_week_reset = $4 THEN COALESCE(weekly_ads, 0) + 1 ELSE 1 END,
             last_week_reset = $4, last_ad_date = $2, last_bonus_ad_watch_at = $3 WHERE id = $5`,
          [rewardAmount, adDate, now, startOfWeek, user.id]
        );
      } else {
        await pool.query(
          `UPDATE users SET eggs = eggs + $1, total_ads_watched = COALESCE(total_ads_watched, 0) + 1, 
             ads_watched_today = CASE WHEN last_ad_date = $2 THEN COALESCE(ads_watched_today, 0) + 1 ELSE 1 END,
             weekly_ads = CASE WHEN last_week_reset = $4 THEN COALESCE(weekly_ads, 0) + 1 ELSE 1 END,
             last_week_reset = $4, last_ad_date = $2, last_bonus_ad_watch_at = $3 WHERE id = $5`,
          [rewardAmount, adDate, now, startOfWeek, user.id]
        );
      }

      await tryRewardReferral(user.id);

      return res.status(200).json({ message: rewardMsg, isCoin, state: buildState(await getUserFromRequest(req)) });
    }

    return res.status(404).json({ error: 'Hành động không hợp lệ' });
  } catch (error) {
    const msg = error.message || 'Unknown error';
    const isAuth = msg.includes('Unauthorized') || msg.includes('khóa') || msg.includes('initData') || msg.includes('signature') || msg.includes('expired');
    if (isAuth) console.warn('Auth Error:', msg);
    else console.error('API Error:', msg);
    return res.status(isAuth ? 401 : 500).json({ error: msg });
  }
}
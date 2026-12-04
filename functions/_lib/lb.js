// 排行榜共用邏輯（score.js 與 top.js 共用）。綁定：env.SCORES（KV）
//
// KV 資料結構（不掃全表）：
//   top:<0..9>   該關前 KEEP 名 JSON 陣列 [{h,n,s,st}]，依分數高到低（h＝裝置 id 雜湊前 16 碼，不外洩 cid）
//   top:all      總榜前 KEEP 名 [{h,n,s(各關最佳加總),lv(完成關數)}]
//   p:<h>        玩家紀錄 {n:暱稱, b:[10 關 [分數,星數] 或 null]}，是「最佳成績」的唯一真相
//   ri:<ipHash>  同 IP 最近一次寫入時間（TTL 60 秒），10 秒冷卻
//   rc:<h>:<小時>  同裝置每小時寫入次數（TTL 約 1 小時）
// 競態說明：top:* 是讀改寫，沒有交易；兩個請求同一瞬間寫同一關，後寫者可能蓋掉前者的那一筆。
//   因為 p:<h> 才是真相，且每次提交（即使沒刷新最佳）都會把玩家的最佳成績補回榜單，所以掉的筆會自癒。
// KV 最終一致性：寫入後同一個資料中心立刻讀得到，其他地區最久約 60 秒才看到；名次是用寫入當下讀到的榜單算的，
//   榜單排行可能落後數十秒，對遊戲可接受。

export const KEEP = 200; // 每個榜單最多保留幾筆
export const TOP_N = 50; // API 回傳筆數（Steve 2026-12-04：只要前 50 名）
export const LEVELS = 10;

// 保守髒話清單，易擴充：直接往陣列加字串即可（比對前會轉小寫、去掉空白與符號、全形轉半形）
export const BAD_SUBSTR = [
  // 繁中
  '幹你娘', '幹你媽', '幹林', '幹您', '操你', '操妳', '肏', '他媽的', '他媽', '媽的', '你媽', '你娘', '三小', '靠北', '靠邀', '靠腰',
  '機掰', '雞掰', '雞巴', '雞雞', '屌', '幹死', '去死', '白目仔', '智障', '腦殘', '低能', '婊子', '妓女', '賤人', '賤貨',
  '王八蛋', '混蛋', '操死', '馬的', '馬勒', '小雞雞', '強姦', '性交', '做愛', '色情', '陰莖', '陰道', '奶子',
  '支那', '台巴子', '賣淫', '嫖',
  // 簡體常見
  '傻逼', '傻b', '妈的', '他妈', '操你妈', '草泥马', '我操', '卧槽', '臥槽', '尼玛', '你妈',
  // 英文
  'fuck', 'fxck', 'shit', 'bitch', 'asshole', 'cunt', 'nigger', 'nigga', 'faggot', 'whore', 'slut', 'porn',
  'pussy', 'penis', 'vagina', 'nazi', 'hitler', 'wtf', 'stfu', 'bastard',
];
// 太短、容易誤傷正常字的詞只比對「整個暱稱就是它」
export const BAD_EXACT = ['rape', 'cock', 'sex', 'dick', 'ass', 'tit', 'tits', 'gay', '幹', '操', '肏', '屄', '逼', '尻', '懶叫', '懶趴', '87', '白癡', '白痴'];

const CTRL = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]/g;
const ALLOWED = /^[\p{L}\p{N}\p{M}\p{Extended_Pictographic}‍️ _\-.!?~*+&()（）！？～、。，：♥♡★☆♪]+$/u;
const TLD = '(?:com|net|org|edu|gov|tw|cn|cc|io|me|co|info|biz|xyz|top|app|dev|tv|ly|gg|jp|us|uk|hk|ru|site|online|link|shop)';

export function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}
export const fail = (error, status = 400) => json({ ok: false, error }, status);

// 清理暱稱：回傳清理後字串，或 null（不合格）
export function cleanName(raw) {
  if (typeof raw !== 'string') return null;
  let s = raw.normalize('NFKC').replace(CTRL, '').replace(/\s+/g, ' ').trim();
  const len = [...s].length;
  if (len < 1 || len > 12) return null;
  if (!ALLOWED.test(s)) return null;
  if (isBadName(s)) return null;
  return s;
}

export function isBadName(s) {
  const low = s.toLowerCase();
  // 網址、email
  if (/https?:|www\.|:\/\/|@/i.test(low)) return true;
  if (new RegExp('[a-z0-9-]+\\.' + TLD + '(?![a-z])', 'i').test(low)) return true;
  if (/(?:^|[^a-z])(?:line|ig|fb|tg|wechat|微信|賴|加賴)[:：@ ]?\s*[a-z0-9_.-]{4,}/i.test(low) && /\d{3}/.test(low)) return true;
  // 電話：去掉分隔符後 9 碼以上連續數字（也擋被空白、橫線隔開的）
  if (/\d{9,}/.test(low.replace(/[\s\-.()_]/g, ''))) return true;
  // 髒話：去掉空白與符號再比對，並還原常見換字（0→o、1→i、@→a、$→s）
  const flat = low.replace(/[\s\-.!?~*+&()（）！？～、。，：_♥♡★☆♪]/g, '');
  const leet = flat.replace(/0/g, 'o').replace(/[1!|]/g, 'i').replace(/\$/g, 's').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's');
  for (const w of BAD_SUBSTR) {
    const x = w.toLowerCase();
    if (flat.includes(x) || leet.includes(x)) return true;
  }
  for (const w of BAD_EXACT) if (flat === w || leet === w) return true;
  return false;
}

// 前端公式：score = 1000*stars + correct*20 + maxCombo*10 + lives*30 + wave*40
// （wave 是撐到第幾波，輸掉的局也算分，所以「不管幾分都能上榜」；沒帶 wave 的舊版前端視為 0）
export function maxScore(b) {
  return 1000 * b.stars + b.correct * 20 + b.maxCombo * 10 + b.lives * 30 + (b.wave || 0) * 40;
}

const isInt = (v) => Number.isInteger(v);
export function validate(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return 'format';
  if (typeof b.cid !== 'string' || !/^[A-Za-z0-9_-]{8,40}$/.test(b.cid)) return 'format';
  if (typeof b.name !== 'string') return 'format';
  for (const k of ['level', 'score', 'stars', 'correct', 'answered', 'maxCombo', 'lives']) if (!isInt(b[k])) return 'format';
  if (b.wave === undefined) b.wave = 0;
  if (!isInt(b.wave)) return 'format';
  if (b.mode === undefined) b.mode = 'e';           // e 高手模式（原本的流暢模式）、n 正常模式（新節奏）；兩種模式分開排行
  if (b.mode !== 'e' && b.mode !== 'n') return 'format';
  return null;
}
export function checkRange(b) {
  if (b.level < 0 || b.level >= LEVELS) return false;
  if (b.score < 0 || b.score > 25000) return false;
  if (b.wave < 0 || b.wave > 20) return false;
  if (b.stars < 0 || b.stars > 3) return false;
  if (b.correct < 0 || b.answered < 0 || b.correct > b.answered || b.answered > 500) return false;
  if (b.maxCombo < 0 || b.maxCombo > b.answered) return false;
  if (b.lives < 0 || b.lives > 40) return false;
  if (b.score > maxScore(b)) return false;
  return true;
}

export async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// 把玩家放進榜單（同玩家只留一筆），排序後截斷；回傳名次（1 起算，不在榜內為 KEEP+1）
function upsert(list, entry) {
  const i = list.findIndex((e) => e.h === entry.h);
  if (i >= 0) list.splice(i, 1);
  list.push(entry);
  // 同分先到者在前：sort 為穩定排序，新的放最後
  list.sort((a, b) => b.s - a.s);
  if (list.length > KEEP) list.length = KEEP;
  const r = list.findIndex((e) => e.h === entry.h);
  return r >= 0 ? r + 1 : KEEP + 1;
}

async function readList(kv, key) {
  const v = await kv.get(key, { type: 'json' });
  return Array.isArray(v) ? v : [];
}

// 處理一次提交。ctx 內含已清理的值；回傳 API 結果物件
export async function recordScore(kv, h, name, b) {
  const field = b.mode === 'n' ? 'nm' : 'b';         // 高手模式沿用 p.b 與 top:N；正常模式用 p.nm 與 top:nN（p.n 是暱稱，不能用）
  const prefix = b.mode === 'n' ? 'top:n' : 'top:';
  const p = (await kv.get('p:' + h, { type: 'json' })) || { n: name, b: new Array(LEVELS).fill(null) };
  if (!Array.isArray(p.b) || p.b.length !== LEVELS) p.b = new Array(LEVELS).fill(null);
  if (!Array.isArray(p[field]) || p[field].length !== LEVELS) p[field] = new Array(LEVELS).fill(null);
  p.n = name;
  const old = p[field][b.level];
  const best = !old || b.score > old[0];
  if (best) p[field][b.level] = [b.score, b.stars];
  await kv.put('p:' + h, JSON.stringify(p));

  const mine = p[field][b.level];
  const lvKey = prefix + b.level;
  const lvList = await readList(kv, lvKey);
  const rank = upsert(lvList, { h, n: name, s: mine[0], st: mine[1] });
  await kv.put(lvKey, JSON.stringify(lvList));

  const total = p[field].reduce((a, e) => a + (e ? e[0] : 0), 0);
  const lv = p[field].filter(Boolean).length;
  const allList = await readList(kv, prefix + 'all');
  const totalRank = upsert(allList, { h, n: name, s: total, lv });
  await kv.put(prefix + 'all', JSON.stringify(allList));

  return { ok: true, level: b.level, best, rank, total_rank: totalRank };
}

// 速率限制：回傳 true 表示通過
export async function rateOk(kv, ip, h) {
  const now = Date.now();
  const ipKey = 'ri:' + (await sha('math-td|' + ip)).slice(0, 24);
  const last = Number(await kv.get(ipKey));
  if (last && now - last < 1500) return false;
  const hKey = 'rc:' + h + ':' + Math.floor(now / 3600000);
  const cnt = Number(await kv.get(hKey)) || 0;
  if (cnt >= 30) return false;
  await kv.put(ipKey, String(now), { expirationTtl: 60 });
  await kv.put(hKey, String(cnt + 1), { expirationTtl: 3700 });
  return true;
}

// POST /api/score  送出成績，合約見 math-td 進度說明
import { json, fail, cleanName, validate, checkRange, sha, rateOk, recordScore } from '../_lib/lb.js';

export async function onRequestPost({ request, env }) {
  try {
    if (!env.SCORES) return fail('server', 500);
    const ct = request.headers.get('content-type') || '';
    if (!ct.includes('json')) return fail('format');
    const len = Number(request.headers.get('content-length') || 0);
    if (len > 2048) return fail('format');
    let b;
    try {
      const text = await request.text();
      if (text.length > 2048) return fail('format');
      b = JSON.parse(text);
    } catch (e) {
      return fail('format');
    }
    if (validate(b)) return fail('format');
    const name = cleanName(b.name);
    if (name === null) return fail('name');
    if (!checkRange(b)) return fail('range');

    const h = (await sha('cid|' + b.cid)).slice(0, 16);
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!(await rateOk(env.SCORES, ip, h))) return fail('rate', 429);

    return json(await recordScore(env.SCORES, h, name, b));
  } catch (e) {
    return fail('server', 500); // 不洩漏堆疊
  }
}

export async function onRequest({ request }) {
  // POST 由 onRequestPost 處理；其他方法一律 405
  return new Response(JSON.stringify({ ok: false, error: 'method' }), {
    status: 405,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Allow: 'POST' },
  });
}

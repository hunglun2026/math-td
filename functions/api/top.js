// GET /api/top?level=0..9|all  排行榜前 20 名
import { json, fail, TOP_N, LEVELS } from '../_lib/lb.js';

export async function onRequestGet({ request, env }) {
  try {
    if (!env.SCORES) return fail('server', 500);
    const q = new URL(request.url).searchParams.get('level');
    let key, level;
    if (q === 'all') {
      key = 'top:all';
      level = 'all';
    } else if (q !== null && /^\d{1,2}$/.test(q) && Number(q) < LEVELS) {
      level = Number(q);
      key = 'top:' + level;
    } else {
      return fail('range');
    }
    const raw = await env.SCORES.get(key, { type: 'json' });
    const arr = Array.isArray(raw) ? raw.slice(0, TOP_N) : [];
    const list = arr.map((e) =>
      level === 'all' ? { name: e.n, score: e.s, levels: e.lv } : { name: e.n, score: e.s, stars: e.st }
    );
    return json({ ok: true, level, list });
  } catch (e) {
    return fail('server', 500);
  }
}

export async function onRequest() {
  return new Response(JSON.stringify({ ok: false, error: 'method' }), {
    status: 405,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Allow: 'GET' },
  });
}

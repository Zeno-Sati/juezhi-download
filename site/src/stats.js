// 下载计数（Owner 2026-12-30）：每天、每个版本的下载次数，和下载页打开次数。只存加总数字，不存是谁、什么手机、什么地址。
// 计数出错绝不能影响下载：只在 waitUntil 里跑，错误只写日志。
const REPEAT_SECONDS = 120; // 浏览器和手机的下载管理器会各要一次同一个文件；同一处两分钟内只算一次
const ROBOT = /bot|spider|crawl|curl|wget|python|headless|preview|monitor|go-http|java\/|node|okhttp|scrapy/i;

export const beijingDay = (now = Date.now()) => new Date(now + 8 * 3600e3).toISOString().slice(0, 10);

const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

// 看统计页的手机留一个标记，Owner 自己的下载不算。
const isOwner = (request) => /(?:^|;\s*)juezhi_mine=1(?:;|$)/.test(request.headers.get('Cookie') || '');

export function shouldCount(request) {
  if (request.method !== 'GET' && request.method !== 'POST') return false;
  const agent = request.headers.get('User-Agent') || '';
  if (!agent || ROBOT.test(agent)) return false;
  const range = /^bytes=(\d+)-/.exec(request.headers.get('Range') || '');
  return !(range && Number(range[1]) > 0); // 断了接着下，不是新的一次
}

export async function count(request, env, kind, version = '') {
  try {
    if (!env.STATS || !env.STATS_KEY || !shouldCount(request)) return;
    // 只在缓存里放两分钟的乱码标记，用来认出重复，不写进数据库。
    const mark = await sha256(`${env.STATS_KEY}|${kind}|${version}|${request.headers.get('CF-Connecting-IP') || ''}`);
    const key = new Request(`https://cache.internal/juezhi-seen/${mark}`);
    if (await caches.default.match(key)) return;
    await caches.default.put(key, new Response('1', {headers: {'Cache-Control': `max-age=${REPEAT_SECONDS}`}}));
    if (isOwner(request)) return;
    await env.STATS.prepare(
      'INSERT INTO counts (day, kind, version, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, kind, version) DO UPDATE SET n = n + 1',
    ).bind(beijingDay(), kind, version).run();
  } catch (error) {
    console.error('count failed', String(error));
  }
}

export async function statsJson(request, env) {
  const given = await sha256((request.headers.get('Authorization') || '').replace(/^Bearer /, ''));
  if (!env.STATS_KEY || given !== await sha256(env.STATS_KEY)) {
    return Response.json({error: '打不开'}, {status: 403, headers: {'Cache-Control': 'no-store'}});
  }
  const {results} = await env.STATS.prepare('SELECT day, kind, version, n FROM counts ORDER BY day DESC').all();
  return Response.json({today: beijingDay(), rows: results}, {headers: {
    'Cache-Control': 'no-store',
    'Set-Cookie': 'juezhi_mine=1; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Lax',
  }});
}

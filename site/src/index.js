// 觉知下载页：页面和安装说明图是静态文件；/juezhi.apk 和 /info.json 取 GitHub 上最新发布的那个版本。
// 安装包经 Cloudflare 转一道并缓存，国内手机不用直接连 GitHub。发新版只要在 GitHub 发布，这里不用改。
import {count, statsJson} from './stats.js';

const REPO = 'Zeno-Sati/juezhi-download';
const ASSET = 'juezhi.apk';
// Owner's try-out build: pre-release tagged "test" (never "latest", so /juezhi.apk and the page are unchanged).
// Not linked from the page; replaced each time. Not cached, so a new upload is served at once.
const TEST_TAG = 'test';

// No GitHub API (it limits lookups from shared servers): the public "latest" link redirects to
// /releases/download/<tag>/juezhi.apk, which names the version; one HEAD on that file gives its size.
async function latestRelease(ctx) {
  const cache = caches.default;
  const key = new Request('https://cache.internal/juezhi-latest-release-v2');
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const hop = await fetch(`https://github.com/${REPO}/releases/latest/download/${ASSET}`, {redirect: 'manual'});
  const location = hop.headers.get('Location') || '';
  const match = location.match(/\/releases\/download\/([^/]+)\//);
  if (!match) throw new Error(`GitHub ${hop.status}`);
  const url = new URL(location, 'https://github.com').toString();
  const head = await fetch(url, {method: 'HEAD'});
  const info = {
    version: decodeURIComponent(match[1]).replace(/^v/, ''),
    date: head.headers.get('Last-Modified') ? new Date(head.headers.get('Last-Modified')).toISOString() : '',
    size: Number(head.headers.get('Content-Length') || 0),
    url,
  };
  ctx.waitUntil(cache.put(key, new Response(JSON.stringify(info), {headers: {'Cache-Control': 'max-age=300'}})));
  return info;
}

// 介绍视频：静态文件不支持按段取（Range），苹果手机的播放器没有它就不播。这里按段切给它（2026-12-19）。
async function videoWithRange(request, env) {
  const file = await env.ASSETS.fetch(new Request(new URL('/intro.mp4', request.url)));
  if (!file.ok) return file;
  const body = await file.arrayBuffer();
  const total = body.byteLength;
  const headers = new Headers({'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=86400'});
  const match = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') || '');
  if (!match || (match[1] === '' && match[2] === '')) {
    headers.set('Content-Length', String(total));
    return new Response(request.method === 'HEAD' ? null : body, {status: 200, headers});
  }
  let start = match[1] === '' ? Math.max(0, total - Number(match[2])) : Number(match[1]);
  let end = match[1] === '' || match[2] === '' ? total - 1 : Math.min(Number(match[2]), total - 1);
  if (start >= total || start > end) {
    headers.set('Content-Range', `bytes */${total}`);
    return new Response(null, {status: 416, headers});
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${total}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(request.method === 'HEAD' ? null : body.slice(start, end + 1), {status: 206, headers});
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/info.json') {
      try {
        const {version, date, size} = await latestRelease(ctx);
        return Response.json({version, date, size}, {headers: {'Cache-Control': 'max-age=300'}});
      } catch (error) {
        return Response.json({error: String(error.message || error)}, {status: 502});
      }
    }
    if (url.pathname === '/seen' && request.method === 'POST') {
      ctx.waitUntil(count(request, env, 'view'));
      return new Response(null, {status: 204});
    }
    if (url.pathname === '/stats.json') return statsJson(request, env);
    if (url.pathname === '/test.apk') {
      const upstream = await fetch(`https://github.com/${REPO}/releases/download/${TEST_TAG}/${ASSET}`, {cf: {cacheTtl: 0}});
      if (!upstream.ok) return new Response('现在没有测试版', {status: 404, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
      ctx.waitUntil(count(request, env, 'test'));
      const headers = new Headers();
      headers.set('Content-Type', 'application/vnd.android.package-archive');
      headers.set('Content-Disposition', 'attachment; filename="juezhi-test.apk"');
      const length = upstream.headers.get('Content-Length');
      if (length) headers.set('Content-Length', length);
      headers.set('Cache-Control', 'no-store');
      return new Response(upstream.body, {status: 200, headers});
    }
    if (url.pathname === '/juezhi.apk' || url.pathname === '/download') {
      let info;
      try {
        info = await latestRelease(ctx);
      } catch (error) {
        return Response.redirect(`https://github.com/${REPO}/releases/latest/download/${ASSET}`, 302);
      }
      if (!info.url) return new Response('还没有可下载的版本', {status: 404});
      // Same version → same URL → Cloudflare keeps a copy, so most downloads never reach GitHub.
      const upstream = await fetch(info.url, {cf: {cacheEverything: true, cacheTtl: 86400}});
      ctx.waitUntil(count(request, env, 'download', info.version));
      if (!upstream.ok) return Response.redirect(info.url, 302);
      const headers = new Headers();
      headers.set('Content-Type', 'application/vnd.android.package-archive');
      headers.set('Content-Disposition', `attachment; filename="${ASSET}"`);
      const length = upstream.headers.get('Content-Length');
      if (length) headers.set('Content-Length', length);
      headers.set('Cache-Control', 'public, max-age=3600');
      return new Response(upstream.body, {status: 200, headers});
    }
    if (url.pathname === '/intro.mp4') return videoWithRange(request, env);
    return env.ASSETS.fetch(request);
  },
};

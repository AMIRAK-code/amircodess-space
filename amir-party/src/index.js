// amir.party Worker: serves the bundled game and a cached /api/repos endpoint with Amir's top GitHub repos.
import assets from './assets.js';

const USER = 'AMIRAK-code';
const TTL = 3600; // seconds

async function topRepos(env) {
  const headers = { 'user-agent': 'amir.party', accept: 'application/vnd.github+json' };
  if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com/users/${USER}/repos?per_page=100&type=owner`, { headers });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const repos = await res.json();
  return repos
    .filter((r) => !r.fork && !r.archived && r.name.toLowerCase() !== USER.toLowerCase())
    .sort((a, b) => b.stargazers_count - a.stargazers_count || new Date(b.pushed_at) - new Date(a.pushed_at))
    .slice(0, 10)
    .map((r) => ({
      name: r.name,
      description: r.description || '',
      language: r.language || '',
      stars: r.stargazers_count,
      url: r.html_url,
      homepage: r.homepage || '',
      pushed: r.pushed_at,
    }));
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.hostname === 'www.amir.party') {
      url.hostname = 'amir.party';
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname !== '/api/repos') {
      const file = assets[url.pathname === '/' ? '/index.html' : url.pathname];
      if (!file) return new Response('Not found', { status: 404 });
      return new Response(file.body, {
        headers: {
          'content-type': file.type,
          'cache-control': 'public, max-age=300',
          'x-content-type-options': 'nosniff',
        },
      });
    }

    const cache = caches.default;
    const key = new Request(`${url.origin}/api/repos`);
    const hit = await cache.match(key);
    if (hit) return hit;
    try {
      const body = JSON.stringify({ user: USER, repos: await topRepos(env), at: new Date().toISOString() });
      const res = new Response(body, {
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${TTL}` },
      });
      ctx.waitUntil(cache.put(key, res.clone()));
      return res;
    } catch (err) {
      return new Response(JSON.stringify({ error: String(err.message || err) }), {
        status: 502,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      });
    }
  },
};

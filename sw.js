/* 강의 자료실 서비스 워커
 * l/<slug>/app/<경로> 요청을 가로채, 암호화된 파일(l/<slug>/f/<id>.enc)을 받아 브라우저 안에서 풀어 돌려준다.
 * 열쇠는 잠금 화면(lock.js)이 입장 코드로 만들어 IndexedDB에 넣어 둔다(꺼낼 수 없는 CryptoKey).
 * state.json이 그 강의를 잠김·숨김으로 바꾸면 열쇠를 지우고 잠금 화면으로 돌려보낸다. */
const ROOT = new URL('./', self.registration.scope).pathname;
const RAW_STATE = 'https://raw.githubusercontent.com/qksrhrrltnf-ctrl/lectures/main/state.json';
const ST_TTL = 20000, MAN_TTL = 60000;
let stCache = null, stAt = 0;
const MEM = new Map();

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => { if (e.data && e.data.forget) { MEM.delete(e.data.forget); } });

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('lecture-keys', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function kget(slug) {
  const db = await idb();
  return new Promise(res => { const q = db.transaction('k').objectStore('k').get(slug); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
}
async function kdel(slug) {
  MEM.delete(slug);
  const db = await idb();
  return new Promise(res => { const t = db.transaction('k', 'readwrite'); t.objectStore('k').delete(slug); t.oncomplete = res; t.onerror = res; });
}
async function state() {
  if (stCache && Date.now() - stAt < ST_TTL) return stCache;
  const get = u => fetch(u + '?t=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw 0; return r.json(); });
  /* 저장소 원본(raw)은 ?t=를 무시하고 5분까지 캐시하고, Pages 사본은 커밋 뒤 20~60초에 새로 만들어진다. 둘 다 읽어 updated가 최근인 쪽을 쓴다. */
  const r = await Promise.allSettled([get(RAW_STATE), get(ROOT + 'state.json')]);
  const ok = r.filter(x => x.status === 'fulfilled').map(x => x.value).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
  if (ok.length) stCache = ok[0];   // 네트워크가 끊기면 마지막 값을 쓴다
  stAt = Date.now(); return stCache;
}
async function dec(key, buf) {
  const b = new Uint8Array(buf);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12));
}
async function lecture(slug) {
  const m = MEM.get(slug); if (m && Date.now() - m.at < MAN_TTL) return m;
  const rec = await kget(slug); if (!rec) return null;
  const r = await fetch(`${ROOT}l/${slug}/m.enc`, { cache: 'no-cache' }); if (!r.ok) return m || null;
  try {
    const man = JSON.parse(new TextDecoder().decode(await dec(rec.key, await r.arrayBuffer())));
    const o = { key: rec.key, man, at: Date.now() }; MEM.set(slug, o); return o;
  } catch (_) { await kdel(slug); return null; }   // 코드가 바뀌었으면 예전 열쇠는 버린다
}
const TYPES = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8',
  md: 'text/plain; charset=utf-8', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', pdf: 'application/pdf' };
const DOWNLOAD = /\.(zip|hwpx?|docx?|xlsx?|pptx?|ps1|sb3|hex)$/i;
const ext = p => (p.split('.').pop() || '').toLowerCase();
const encPath = p => p.split('/').map(encodeURIComponent).join('/');

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || !u.pathname.startsWith(ROOT + 'l/')) return;
  const m = decodeURIComponent(u.pathname.slice(ROOT.length)).match(/^l\/([a-z0-9-]+)\/app\/(.*)$/);
  if (!m) return;
  e.respondWith(serve(m[1], m[2].normalize('NFC'), u, e.request));
});

async function serve(slug, rel, u, req) {
  const toLock = () => Response.redirect(new URL(`${ROOT}l/${slug}/?next=${encodeURIComponent(rel)}`, location.origin).href, 302);
  const st = await state(); const s = st && st.s && st.s[slug];
  if (st && (!s || s.st === 'locked' || s.st === 'hidden')) { await kdel(slug); return req.mode === 'navigate' ? toLock() : new Response('', { status: 403 }); }
  const L = await lecture(slug);
  if (!L) return req.mode === 'navigate' ? toLock() : new Response('', { status: 403 });
  if (rel === '') return Response.redirect(new URL(`${ROOT}l/${slug}/app/${encPath(L.man.entry)}`, location.origin).href, 302);
  if (rel.endsWith('/')) rel += 'index.html';
  const id = L.man.files[rel];
  if (!id) return new Response('없는 파일입니다: ' + rel, { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const r = await fetch(`${ROOT}l/${slug}/f/${id}.enc`);
  if (!r.ok) return new Response('파일을 받지 못했습니다. 네트워크를 확인해 주십시오.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  const body = await dec(L.key, await r.arrayBuffer());
  const h = { 'content-type': TYPES[ext(rel)] || 'application/octet-stream', 'cache-control': 'no-store' };
  if (DOWNLOAD.test(rel) || u.searchParams.has('dl')) h['content-disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(rel.split('/').pop())}`;
  return new Response(body, { headers: h });
}

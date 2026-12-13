/* 강의 자료실 관리: state.json을 GitHub API로 고친다. 입장 코드는 관리 비밀번호로 풀어서 본다. */
(async () => {
  const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TK = 'lecture-hub-token';
  const get = u => fetch(u + (u.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const cat = await get('catalog.json');
  const API = `https://api.github.com/repos/${cat.site.owner}/${cat.site.repo}/contents/state.json`;
  const token = () => localStorage.getItem(TK) || '';
  const hdr = () => ({ Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
  const logs = []; const log = m => { logs.unshift(new Date().toLocaleTimeString('ko-KR') + '  ' + m); $('#aLog').textContent = logs.slice(0, 30).join('\n'); };
  const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
  let codes = null, state = null, sha = null, busy = false, pub = null;
  /* 저장소 원본(raw)은 ?t=를 무시하고 5분까지 캐시하고, Pages 사본은 커밋 뒤 20~60초에 새로 만들어진다. 둘 다 읽어 updated가 최근인 쪽을 쓴다. */
  const live = async () => { const r = await Promise.allSettled([get(cat.raw_state), get('state.json')]); const ok = r.filter(x => x.status === 'fulfilled').map(x => x.value).sort((a, b) => String(b.updated).localeCompare(String(a.updated))); if (!ok.length) throw new Error('net'); return ok[0]; };

  const STATES = [['open', '공개', '코드 없이 누구나'], ['code', '연수 중', '입장 코드로'], ['locked', '닫힘', '카드만 보이고 못 엶'], ['hidden', '숨김', '목록에서 빠짐']];

  async function load() {
    if (token()) {
      try { const r = await fetch(API + '?ref=main&t=' + Date.now(), { headers: hdr(), cache: 'no-store' }); if (!r.ok) throw new Error(r.status); const j = await r.json(); sha = j.sha; state = JSON.parse(unb64(j.content)); }
      catch (e) { log('저장소에서 상태를 읽지 못했습니다(' + e.message + '). 토큰 권한을 확인해 주십시오.'); state = null; }
    }
    try { pub = await live(); } catch (_) {}
    if (!state) state = pub;
    draw();
  }
  function draw() {
    $('#aTkS').textContent = token() ? '저장됨 · 이 기기에서만 씀' : '상태를 바꾸려면 · 이 기기에만 저장';
    const S = (state && state.s) || {}, P = (pub && pub.s) || {};
    $('#aList').innerHTML = cat.lectures.map(l => {
      const cur = (S[l.slug] || {}).st || 'locked', live = (P[l.slug] || {}).st;
      const opts = l.kind === 'link' ? STATES.filter(x => x[0] !== 'code') : STATES;
      const code = l.kind === 'deck' ? (codes ? `<button class="code" data-copy="${esc(codes[l.slug] || '')}" title="눌러서 복사">${esc(codes[l.slug] || '—')}</button>` : '<span class="code mute">코드 ●●●●●●</span>') : '<span class="code mute">외부 링크</span>';
      return `<div class="adm-row" style="--c:${esc(l.color || '#c8ff3e')}">
        <div class="adm-info"><b>${esc(l.title)}</b><span>${esc(l.date)} · ${esc(l.slug)}${live && live !== cur ? ` · <em>사이트 반영 기다리는 중 (지금 ${esc(live)})</em>` : ''}</span></div>
        ${code}
        <div class="seg">${opts.map(([k, t, d]) => `<button class="${k === cur ? 'on' : ''}" data-s="${l.slug}" data-k="${k}" title="${d}">${t}</button>`).join('')}</div>
        ${l.kind === 'deck' ? `<a class="open" href="${esc(l.href)}" target="_blank">열어 보기 ↗</a>` : `<a class="open" href="${esc(l.url)}" target="_blank">↗</a>`}
      </div>`;
    }).join('');
    $('#aList').querySelectorAll('.seg button').forEach(b => b.onclick = () => change(b.dataset.s, b.dataset.k));
    $('#aList').querySelectorAll('[data-copy]').forEach(b => b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => log('코드를 복사했습니다.')));
  }
  async function change(slug, k) {
    if (busy) return;
    if (!token()) { log('GitHub 토큰을 먼저 저장해 주십시오.'); $('#aTk').focus(); return; }
    if (k === 'open' && cat.lectures.find(l => l.slug === slug).kind === 'deck' && !codes) { log('「공개」는 입장 코드를 상태 파일에 적어 코드 없이 열리게 합니다. 관리 비밀번호를 먼저 넣어 주십시오.'); $('#aPw').focus(); return; }
    busy = true; document.body.classList.add('busy');
    try {
      const r0 = await fetch(API + '?ref=main&t=' + Date.now(), { headers: hdr(), cache: 'no-store' });
      const j = await r0.json(); sha = j.sha; state = JSON.parse(unb64(j.content));
      state.s[slug] = k === 'open' && codes && codes[slug] ? { st: k, code: codes[slug] } : { st: k };
      state.updated = new Date().toISOString();
      const r = await fetch(API, { method: 'PUT', headers: hdr(), body: JSON.stringify({ message: `${slug} → ${k}`, content: b64(JSON.stringify(state, null, 1)), sha, branch: 'main', ...(cat.site.committer ? { committer: cat.site.committer } : {}) }) });
      if (!r.ok) throw new Error((await r.json()).message || r.status);
      sha = (await r.json()).content.sha;
      log(`${slug} → ${k}: 저장소에 적었습니다. 사이트 반영을 기다립니다…`); draw(); watch(slug, k, Date.now());
    } catch (e) { log('바꾸지 못했습니다: ' + e.message); }
    busy = false; document.body.classList.remove('busy');
  }
  async function watch(slug, k, t0) {
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 6000));
      try { pub = await live(); } catch (_) { continue; }
      if (((pub.s || {})[slug] || {}).st === k) { log(`${slug} → ${k}: 사이트에 반영됐습니다 (${Math.round((Date.now() - t0) / 1000)}초).`); draw(); return; }
    }
    log(`${slug}: 4분이 지나도 반영되지 않았습니다. 새로고침해 확인해 주십시오.`);
  }
  $('#aPwB').onclick = async () => {
    try {
      const a = await get('admin.json'); const pw = $('#aPw').value;
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
      const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: Uint8Array.from(atob(a.salt), c => c.charCodeAt(0)), iterations: a.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const b = Uint8Array.from(atob(a.data), c => c.charCodeAt(0));
      codes = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12)))).codes;
      log('입장 코드를 열었습니다. 코드를 누르면 복사됩니다.'); draw();
    } catch (_) { log('관리 비밀번호가 맞지 않습니다.'); }
  };
  $('#aPw').onkeydown = e => { if (e.key === 'Enter') $('#aPwB').click(); };
  $('#aTkB').onclick = () => { const v = $('#aTk').value.trim(); if (!v) return; localStorage.setItem(TK, v); $('#aTk').value = ''; log('토큰을 이 기기에 저장했습니다.'); load(); };
  $('#aTkD').onclick = () => { localStorage.removeItem(TK); log('토큰을 지웠습니다.'); state = null; load(); };
  await load(); setInterval(() => { if (!document.hidden && !busy) live().then(p => { pub = p; draw(); }).catch(() => {}); }, 30000);
})();

/* 강의 자료실 관리: state.json(열고 닫기)과 입장 코드를 GitHub API로 고친다. 입장 코드는 관리 비밀번호로 풀어서 본다.
 * 입장 코드 바꾸기: 내용 열쇠(admin.json 안의 cks)를 새 코드로 감싼 l/<slug>/k.json과, 새 코드를 적은 admin.json을 올린다.
 * 파일은 다시 암호화하지 않는다. PC의 hub.py는 다음 build·codes 때 admin.json에서 새 코드를 받아 간다. */
(async () => {
  const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TK = 'lecture-hub-token';
  const get = u => fetch(u + (u.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const cat = await get('catalog.json');
  const REPO = `https://api.github.com/repos/${cat.site.owner}/${cat.site.repo}/contents/`;
  const token = () => localStorage.getItem(TK) || '';
  const hdr = () => ({ Authorization: 'Bearer ' + token(), Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
  const logs = []; const log = m => { logs.unshift(new Date().toLocaleTimeString('ko-KR') + '  ' + m); $('#aLog').textContent = logs.slice(0, 30).join('\n'); };
  const b64 = s => { const u = new TextEncoder().encode(s); let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); };
  const unb64 = s => new TextDecoder().decode(bytes(s.replace(/\n/g, '')));
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const tob64 = u => btoa(String.fromCharCode(...new Uint8Array(u)));
  let adm = null, akey = null, state = null, busy = false, pub = null, editing = null;
  /* 저장소 원본(raw)은 ?t=를 무시하고 5분까지 캐시하고, Pages 사본은 커밋 뒤 20~60초에 새로 만들어진다. 둘 다 읽어 updated가 최근인 쪽을 쓴다. */
  const live = async () => { const r = await Promise.allSettled([get(cat.raw_state), get('state.json')]); const ok = r.filter(x => x.status === 'fulfilled').map(x => x.value).sort((a, b) => String(b.updated).localeCompare(String(a.updated))); if (!ok.length) throw new Error('net'); return ok[0]; };

  /* 저장소 파일 읽기·쓰기(GitHub Contents API). 쓰기 직전에 최신 sha를 받아 남의 변경을 덮지 않는다. */
  async function ghGet(path) {
    const r = await fetch(REPO + path + '?ref=main&t=' + Date.now(), { headers: hdr(), cache: 'no-store' });
    if (r.status === 404) return { sha: null, text: null };
    if (!r.ok) throw new Error('읽기 ' + r.status);
    const j = await r.json(); return { sha: j.sha, text: unb64(j.content) };
  }
  async function ghPut(path, text, message, sha) {
    const r = await fetch(REPO + path, { method: 'PUT', headers: hdr(), body: JSON.stringify({ message, content: b64(text), branch: 'main', ...(sha ? { sha } : {}), ...(cat.site.committer ? { committer: cat.site.committer } : {}) }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || r.status);
    return (await r.json()).content.sha;
  }

  const STATES = [['open', '공개', '코드 없이 누구나'], ['code', '코드 입장', '입장 코드를 넣어야 열림'], ['locked', '닫힘', '카드만 보이고 못 엶 · 들어와 있던 브라우저도 끊김'], ['hidden', '숨김', '목록에서 빠짐']];

  async function load() {
    if (token()) {
      try { const f = await ghGet('state.json'); state = JSON.parse(f.text); }
      catch (e) { log('저장소에서 상태를 읽지 못했습니다(' + e.message + '). 토큰 권한을 확인해 주십시오.'); state = null; }
    }
    try { pub = await live(); } catch (_) {}
    if (!state) state = pub;
    draw();
  }
  function codeCell(l) {
    if (l.kind !== 'deck') return '<span class="code mute">외부 링크</span>';
    if (!adm) return '<span class="code mute">코드 ●●●●●●</span>';
    const c = (adm.codes || {})[l.slug] || '';
    if (editing === l.slug) return `<div class="cedit"><input id="cIn" value="${esc(c)}" maxlength="12" autocomplete="off" spellcheck="false" aria-label="새 입장 코드"><button data-act="save">저장</button><button class="g" data-act="rand" title="무작위 6자리">🎲</button><button class="g" data-act="cancel">취소</button></div>`;
    return `<div class="cbox"><button class="code" data-copy="${esc(c)}" title="눌러서 복사">${esc(c || '—')}</button><button class="cchg" data-edit="${esc(l.slug)}">코드 바꾸기</button></div>`;
  }
  function draw() {
    $('#aTkS').textContent = token() ? '저장됨 · 이 기기에서만 씀' : '상태·코드를 바꾸려면 · 이 기기에만 저장';
    const S = (state && state.s) || {}, P = (pub && pub.s) || {};
    $('#aList').innerHTML = cat.lectures.map(l => {
      const cur = (S[l.slug] || {}).st || 'locked', live = (P[l.slug] || {}).st;
      const opts = l.kind === 'link' ? STATES.filter(x => x[0] !== 'code') : STATES;
      return `<div class="adm-row" style="--c:${esc(l.color || '#c8ff3e')}" data-slug="${esc(l.slug)}">
        <div class="adm-info"><b>${esc(l.title)}</b><span>${esc(l.date)} · ${esc(l.slug)}${live && live !== cur ? ` · <em>사이트 반영 기다리는 중 (지금 ${esc(live)})</em>` : ''}</span></div>
        ${codeCell(l)}
        <div class="seg">${opts.map(([k, t, d]) => `<button class="${k === cur ? 'on' : ''}" data-s="${l.slug}" data-k="${k}" title="${d}">${t}</button>`).join('')}</div>
        ${l.kind === 'deck' ? `<a class="open" href="${esc(l.href)}" target="_blank">열어 보기 ↗</a>` : `<a class="open" href="${esc(l.url)}" target="_blank">↗</a>`}
      </div>`;
    }).join('');
    $('#aList').querySelectorAll('.seg button').forEach(b => b.onclick = () => change(b.dataset.s, b.dataset.k));
    $('#aList').querySelectorAll('[data-copy]').forEach(b => b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => log('코드를 복사했습니다.')));
    $('#aList').querySelectorAll('[data-edit]').forEach(b => b.onclick = () => { editing = b.dataset.edit; draw(); const i = $('#cIn'); i.focus(); i.select(); });
    const ce = $('.cedit');
    if (ce) {
      const i = $('#cIn');
      ce.querySelector('[data-act=save]').onclick = () => setCode(editing, i.value.trim());
      ce.querySelector('[data-act=rand]').onclick = () => { i.value = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0'); i.focus(); };
      ce.querySelector('[data-act=cancel]').onclick = () => { editing = null; draw(); };
      i.onkeydown = e => { if (e.key === 'Enter') setCode(editing, i.value.trim()); if (e.key === 'Escape') { editing = null; draw(); } };
    }
  }
  function lockUi(on) { busy = on; document.body.classList.toggle('busy', on); }

  async function change(slug, k) {
    if (busy) return;
    if (!token()) { log('GitHub 토큰을 먼저 저장해 주십시오.'); $('#aTk').focus(); return; }
    if (k === 'open' && cat.lectures.find(l => l.slug === slug).kind === 'deck' && !adm) { log('「공개」는 입장 코드를 상태 파일에 적어 코드 없이 열리게 합니다. 관리 비밀번호를 먼저 넣어 주십시오.'); $('#aPw').focus(); return; }
    lockUi(true);
    try {
      const f = await ghGet('state.json'); state = JSON.parse(f.text);
      state.s[slug] = k === 'open' && adm && adm.codes[slug] ? { st: k, code: adm.codes[slug] } : { st: k };
      state.updated = new Date().toISOString();
      await ghPut('state.json', JSON.stringify(state, null, 1), `${slug} → ${k}`, f.sha);
      log(`${slug} → ${k}: 저장소에 적었습니다. 사이트 반영을 기다립니다…`); draw(); watch(slug, k, Date.now());
    } catch (e) { log('바꾸지 못했습니다: ' + e.message); }
    lockUi(false);
  }
  async function watch(slug, k, t0) {
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 6000));
      try { pub = await live(); } catch (_) { continue; }
      if (((pub.s || {})[slug] || {}).st === k) { log(`${slug} → ${k}: 사이트에 반영됐습니다 (${Math.round((Date.now() - t0) / 1000)}초).`); draw(); return; }
    }
    log(`${slug}: 4분이 지나도 반영되지 않았습니다. 새로고침해 확인해 주십시오.`);
  }

  /* 관리 비밀번호로 admin.json 풀기·잠그기 */
  async function adminKey(pw, a) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(a.salt), iterations: a.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function openAdmin(a) { const b = bytes(a.data); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, akey, b.slice(12)))); }
  async function sealAdmin(a, d) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, akey, new TextEncoder().encode(JSON.stringify(d))));
    const b = new Uint8Array(12 + ct.length); b.set(iv); b.set(ct, 12);
    return JSON.stringify({ salt: a.salt, iter: a.iter, data: tob64(b) });
  }

  async function setCode(slug, code) {
    if (busy) return;
    if (!/^[A-Za-z0-9]{4,12}$/.test(code)) { log('입장 코드는 영문·숫자 4~12자로 정해 주십시오.'); return; }
    if (!token()) { log('코드를 바꾸려면 GitHub 토큰을 먼저 저장해 주십시오.'); $('#aTk').focus(); return; }
    if (code === adm.codes[slug]) { editing = null; draw(); return; }
    lockUi(true);
    try {
      // 1) 저장소의 최신 admin.json을 받아 푼다(다른 기기에서 바꾼 코드를 덮지 않게)
      const af = await ghGet('admin.json'); const a = JSON.parse(af.text); const d = await openAdmin(a);
      if (!d.cks || !d.cks[slug]) throw new Error('이 강의의 내용 열쇠가 admin.json에 없습니다. PC에서 hub.py build·push를 한 번 해 주십시오');
      // 2) 내용 열쇠를 새 코드로 감싼다
      const salt = crypto.getRandomValues(new Uint8Array(16)), iter = a.iter;
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
      const kek = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, bytes(d.cks[slug])));
      const w = new Uint8Array(12 + ct.length); w.set(iv); w.set(ct, 12);
      const at = new Date().toISOString();
      // 3) admin.json(진짜 기록) 먼저, 그다음 k.json. k.json이 실패해도 PC에서 build하면 admin.json대로 다시 만든다
      d.codes[slug] = code; d.salts[slug] = tob64(salt); d.code_at[slug] = at;
      await ghPut('admin.json', await sealAdmin(a, d), `${slug}: 입장 코드 바꿈`, af.sha);
      adm = d;
      const kf = await ghGet(`l/${slug}/k.json`);
      await ghPut(`l/${slug}/k.json`, JSON.stringify({ v: 1, salt: tob64(salt), iter, at, w: tob64(w) }), `${slug}: 입장 코드 바꿈`, kf.sha);
      // 4) 「공개」 중이면 상태 파일의 코드도 새 코드로
      const sf = await ghGet('state.json'); const st = JSON.parse(sf.text);
      if ((st.s[slug] || {}).st === 'open') { st.s[slug].code = code; st.updated = new Date().toISOString(); await ghPut('state.json', JSON.stringify(st, null, 1), `${slug}: 공개 코드 바꿈`, sf.sha); state = st; }
      editing = null; draw();
      log(`${slug}: 입장 코드를 ${code}(으)로 바꿨습니다. 1분쯤 뒤부터 새 코드로 열립니다. 이미 들어와 있던 브라우저는 그대로 열립니다(모두 내보내려면 「닫힘」).`);
      watchCode(slug, at, Date.now());
    } catch (e) { log('코드를 바꾸지 못했습니다: ' + e.message); }
    lockUi(false);
  }
  async function watchCode(slug, at, t0) {
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 6000));
      try { if ((await get(`l/${slug}/k.json`)).at === at) { log(`${slug}: 새 입장 코드가 사이트에 반영됐습니다 (${Math.round((Date.now() - t0) / 1000)}초).`); return; } } catch (_) {}
    }
    log(`${slug}: 4분이 지나도 새 코드가 사이트에 반영되지 않았습니다. 잠시 뒤 새 코드로 직접 열어 확인해 주십시오.`);
  }

  $('#aPwB').onclick = async () => {
    try {
      const a = await get('admin.json'); akey = await adminKey($('#aPw').value, a);
      adm = await openAdmin(a); $('#aPw').value = '';
      log(adm.cks ? '입장 코드를 열었습니다. 코드를 누르면 복사되고, 「코드 바꾸기」로 바꿀 수 있습니다.' : '입장 코드를 열었습니다. 코드를 바꾸려면 PC에서 hub.py build·push를 한 번 해 주십시오.'); draw();
    } catch (_) { akey = null; log('관리 비밀번호가 맞지 않습니다.'); }
  };
  $('#aPw').onkeydown = e => { if (e.key === 'Enter') $('#aPwB').click(); };
  $('#aTkB').onclick = () => { const v = $('#aTk').value.trim(); if (!v) return; localStorage.setItem(TK, v); $('#aTk').value = ''; log('토큰을 이 기기에 저장했습니다.'); load(); };
  $('#aTkD').onclick = () => { localStorage.removeItem(TK); log('토큰을 지웠습니다.'); state = null; load(); };
  await load(); setInterval(() => { if (!document.hidden && !busy && !editing) live().then(p => { pub = p; draw(); }).catch(() => {}); }, 30000);
})();

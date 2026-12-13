/* 강의 잠금 화면: 상태를 읽고, 입장 코드로 열쇠를 만들어 IndexedDB에 넣은 뒤 강의(app/)로 보낸다. */
(async () => {
  const L = window.LECT, $ = s => document.querySelector(s);
  const ROOT = new URL('../../', location.href).pathname;
  const box = $('#lkBox'), next = new URLSearchParams(location.search).get('next') || '';
  document.documentElement.style.setProperty('--accent', L.color || '#c8ff3e');
  $('#lkSub').textContent = L.sub || '';
  const msg = (h, cls) => { box.innerHTML = `<p class="lk-msg ${cls || ''}">${h}</p>`; };
  if (!('serviceWorker' in navigator) || !window.crypto || !crypto.subtle || !window.indexedDB) {
    msg('이 브라우저에서는 열 수 없습니다. 크롬이나 엣지 최신판으로 열어 주십시오. (시크릿 창에서는 열리지 않을 수 있습니다)', 'bad'); return;
  }
  const reg = navigator.serviceWorker.register(ROOT + 'sw.js', { scope: ROOT }).catch(() => null);

  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('lecture-keys', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const kput = async (k) => { const db = await idb(); return new Promise((res, rej) => { const t = db.transaction('k', 'readwrite'); t.objectStore('k').put({ key: k, at: Date.now() }, L.slug); t.oncomplete = res; t.onerror = () => rej(t.error); }); };
  const kget = async () => { const db = await idb(); return new Promise(res => { const q = db.transaction('k').objectStore('k').get(L.slug); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); };
  const kdel = async () => { const db = await idb(); return new Promise(res => { const t = db.transaction('k', 'readwrite'); t.objectStore('k').delete(L.slug); t.oncomplete = res; t.onerror = res; }); };

  const get = u => fetch(u + '?t=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw 0; return r.json(); });
  let cat = null;
  async function getState() {
    try { cat = await get(ROOT + 'catalog.json'); } catch (_) {}
    /* 저장소 원본(raw)은 ?t=를 무시하고 5분까지 캐시하고, Pages 사본은 커밋 뒤 20~60초에 새로 만들어진다. 둘 다 읽어 updated가 최근인 쪽을 쓴다. */
    const r = await Promise.allSettled([cat ? get(cat.raw_state) : Promise.reject(), get(ROOT + 'state.json')]);
    const ok = r.filter(x => x.status === 'fulfilled').map(x => x.value).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
    return ok[0] || null;
  }
  let man = null;
  async function manifest() { if (!man) { const r = await fetch('m.enc', { cache: 'no-cache' }); if (!r.ok) throw new Error('net'); man = await r.arrayBuffer(); } return man; }
  async function tryKey(key) {
    const b = new Uint8Array(await manifest());
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12));
    return key;
  }
  /* k.json: 입장 코드로 감싼 내용 열쇠. 관리 페이지가 코드를 바꾸면 이 파일만 바뀐다.
     Pages 사본과 저장소 원본(raw) 둘 다 읽어, 새 코드는 바로 되고 옛 코드는 캐시가 풀리는 몇 분 뒤 막히게 한다. */
  async function wraps() {
    const us = ['k.json']; if (cat && cat.raw_state) us.push(cat.raw_state.replace(/state\.json$/, `l/${L.slug}/k.json`));
    const r = await Promise.allSettled(us.map(get)), seen = new Set();
    const ok = r.filter(x => x.status === 'fulfilled').map(x => x.value).sort((a, b) => String(b.at).localeCompare(String(a.at))).filter(k => !seen.has(k.w) && seen.add(k.w));
    if (!ok.length) throw new Error('net');
    return ok;
  }
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function fromCode(code) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
    for (const k of await wraps()) {
      let raw;
      try {
        const kek = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(k.salt), iterations: k.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
        const w = bytes(k.w); raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: w.slice(0, 12) }, kek, w.slice(12));
      } catch (_) { continue; }   // 이 코드로 감싼 것이 아님
      return tryKey(await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']));
    }
    throw new Error('code');
  }
  async function enter(key) {
    await kput(key);
    msg('여는 중…');
    await reg; await navigator.serviceWorker.ready;
    const p = next ? next.split('/').map(encodeURIComponent).join('/') : '';
    if (/\.(zip|hwpx?|docx?|xlsx?|pptx?|pdf)$/i.test(next)) {
      location.href = 'app/' + p;
      box.innerHTML = `<p class="lk-msg ok">내려받기를 시작했습니다.</p><p class="lk-note"><a href="app/">교안 열기 →</a> · <a href="../../">자료실로 →</a></p>`;
      return;
    }
    location.replace('app/' + p);
  }

  /* 학번: 학번을 받는 강의(L.sid)면 이 브라우저에 기억해 두고, 교안의 화면 맞추기가 교사에게 암호화해 알린다.
     잘못 넣었으면 주소 끝에 ?sid 를 붙여 열면 다시 묻는다. */
  const SID = 'lecture-student-id', SID_RE = /^[0-9A-Za-z가-힣]{1,12}$/;
  const sid = () => { try { return localStorage.getItem(SID) || ''; } catch (_) { return ''; } };
  const needSid = () => L.sid && (!sid() || new URLSearchParams(location.search).has('sid'));
  const sidRow = () => L.sid ? `<label for="lkS">학번</label><div class="lk-row"><input id="lkS" maxlength="12" placeholder="예: 10305" value="${sid().replace(/"/g, '')}" autocomplete="off"></div>` : '';
  function takeSid() {   // 학번 칸 확인·저장. 틀리면 false
    if (!L.sid) return true;
    const v = $('#lkS').value.trim();
    if (!SID_RE.test(v)) { $('#lkE').textContent = '학번을 숫자·글자로 12자 안에서 넣어 주십시오(빈칸 없이).'; $('#lkS').focus(); return false; }
    try { localStorage.setItem(SID, v); } catch (_) {}
    return true;
  }
  function askSid(go) {
    box.innerHTML = `<form class="lk-form" id="lkF" autocomplete="off">${sidRow()}<p class="lk-err" id="lkE"></p><div class="lk-row"><button type="submit">들어가기</button></div></form>`;
    $('#lkS').focus();
    $('#lkF').onsubmit = e => { e.preventDefault(); if (takeSid()) go(); };
  }

  const st = await getState();
  const s = st && st.s ? st.s[L.slug] : null;
  if (st && (!s || s.st === 'locked' || s.st === 'hidden')) {
    await kdel();
    msg('지금은 닫혀 있습니다.<br><small>연수 때 강사가 열어 드립니다.</small>', 'shut'); return;
  }
  // 이미 이 브라우저에 열쇠가 있으면 그대로 들어간다(학번이 없으면 학번만 묻는다)
  const had = await kget();
  if (had) { try { await tryKey(had.key); return needSid() ? askSid(() => enter(had.key)) : enter(had.key); } catch (_) { await kdel(); } }
  if (s && s.st === 'open' && s.code) {
    const go = async () => { msg('여는 중…'); try { await enter(await fromCode(s.code)); } catch (_) { msg('열지 못했습니다. 잠시 뒤 새로고침해 주십시오.', 'bad'); } };
    return needSid() ? askSid(go) : go();
  }
  // 코드 입력
  box.innerHTML = `<form class="lk-form" id="lkF" autocomplete="off">
    ${sidRow()}
    <label for="lkC">입장 코드</label>
    <div class="lk-row"><input id="lkC" inputmode="numeric" maxlength="12" placeholder="강사가 알려 준 코드"><button type="submit">열기</button></div>
    <p class="lk-err" id="lkE"></p></form>
    <p class="lk-note">코드를 한 번 넣으면 이 브라우저에서는 다시 묻지 않습니다. 연수가 끝나 닫히면 저절로 잠깁니다.</p>`;
  (L.sid && !sid() ? $('#lkS') : $('#lkC')).focus();
  $('#lkF').onsubmit = async e => {
    e.preventDefault(); $('#lkE').textContent = '';
    if (!takeSid()) return;
    const c = $('#lkC').value.trim(); if (!c) { $('#lkC').focus(); return; }
    const b = $('#lkF button'); b.disabled = true; b.textContent = '확인 중…';
    try { const k = await fromCode(c); enter(k); }
    catch (err) { b.disabled = false; b.textContent = '열기'; $('#lkE').textContent = String(err && err.message) === 'net' ? '파일을 받지 못했습니다. 인터넷을 확인해 주십시오.' : '코드가 맞지 않습니다.'; $('#lkC').select(); }
  };
})();

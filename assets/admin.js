/* 강의 자료실 관리: state.json(열고 닫기)과 입장 코드를 GitHub API로 고친다. 입장 코드는 관리 비밀번호로 풀어서 본다.
 * 입장 코드 바꾸기: 내용 열쇠(admin.json 안의 cks)를 새 코드로 감싼 l/<slug>/k.json과, 새 코드를 적은 admin.json을 올린다.
 * 파일은 다시 암호화하지 않는다. PC의 hub.py는 다음 build·codes 때 admin.json에서 새 코드를 받아 간다. */
(async () => {
  const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TK = 'lecture-hub-token';
  const get = u => fetch(u + (u.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  const cat = await get('catalog.json');
  const REPO = `https://api.github.com/repos/${cat.site.owner}/${cat.site.repo}/contents/`;
  const token = () => (adm && adm.token) || localStorage.getItem(TK) || '';   // 토큰은 admin.json 안(관리 비밀번호로 잠김). 옛 방식(이 기기 저장)도 읽음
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
    const S = (state && state.s) || {}, P = (pub && pub.s) || {};
    $('#aList').innerHTML = cat.lectures.map(l => {
      const cur = (S[l.slug] || {}).st || 'locked', live = (P[l.slug] || {}).st;
      const opts = l.kind === 'link' ? STATES.filter(x => x[0] !== 'code') : STATES;
      return `<div class="adm-row" style="--c:${esc(l.color || '#c8ff3e')}" data-slug="${esc(l.slug)}">
        <div class="adm-info"><b>${esc(l.title)}</b><span>${esc(l.date)} · ${esc(l.slug)}${live && live !== cur ? ` · <em>사이트 반영 기다리는 중 (지금 ${esc(live)})</em>` : ''}</span>${adm && adm.rooms && adm.rooms[l.slug] ? `<button class="whob" data-who="${esc(l.slug)}">${whoOpen.has(l.slug) ? '접속 학생 접기 ▲' : '접속 학생 보기 ▼'}</button>` : ''}</div>
        ${codeCell(l)}
        <div class="seg">${opts.map(([k, t, d]) => `<button class="${k === cur ? 'on' : ''}" data-s="${l.slug}" data-k="${k}" title="${d}">${t}</button>`).join('')}</div>
        ${l.kind === 'deck' ? `<a class="open" href="${esc(l.href)}" target="_blank">열어 보기 ↗</a>` : `<a class="open" href="${esc(l.url)}" target="_blank">↗</a>`}
      </div>${whoOpen.has(l.slug) ? `<div class="adm-who" data-whop="${esc(l.slug)}">${whoHtml(l.slug)}</div>` : ''}`;
    }).join('');
    $('#aList').querySelectorAll('[data-who]').forEach(b => b.onclick = () => { const s = b.dataset.who; if (whoOpen.has(s)) whoOpen.delete(s); else { whoOpen.add(s); whoWatch(s); } draw(); });
    whoBind();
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

  /* ---------- 접속 학생 명단 ----------
     학생 교안(화면 맞추기)이 중계 서버에 학번마다 한 칸씩 남긴 보관 메시지를 읽는다. 학번은 명단 열쇠(admin.json의 att)로만 풀린다. */
  const whoOpen = new Set(), who = {}, conns = {};
  let attKey = null, whoClear = null;
  const pk = (h, parts) => { let n = 0; for (const p of parts) n += p.length; const len = []; let r = n; do { let d = r % 128; r = Math.floor(r / 128); if (r) d |= 128; len.push(d); } while (r); const o = new Uint8Array(1 + len.length + n); o[0] = h; o.set(len, 1); let at = 1 + len.length; for (const p of parts) { o.set(p, at); at += p.length; } return o; };
  const s16 = s => { const b = new TextEncoder().encode(s), o = new Uint8Array(2 + b.length); o[0] = b.length >> 8; o[1] = b.length & 255; o.set(b, 2); return o; };
  function mqConn(url, filter, onPub) {   // 중계 서버 하나에 붙어 filter를 구독(끊기면 다시 붙음)
    const me = { ws: null, up: false, stop: false };
    const open = () => {
      if (me.stop) return;
      let buf = new Uint8Array(0); const w = new WebSocket(url, 'mqtt'); me.ws = w; w.binaryType = 'arraybuffer';
      w.onopen = () => w.send(pk(0x10, [s16('MQTT'), Uint8Array.of(4, 2, 0, 60), s16('lhadm' + Math.random().toString(36).slice(2, 10))]));
      w.onmessage = ev => {
        const a = new Uint8Array(ev.data), m = new Uint8Array(buf.length + a.length); m.set(buf); m.set(a, buf.length); buf = m;
        for (;;) {
          if (buf.length < 2) return;
          let i = 1, mul = 1, len = 0, d; do { if (i >= buf.length) return; d = buf[i++]; len += (d & 127) * mul; mul *= 128; } while (d & 128);
          if (buf.length < i + len) return;
          const h = buf[0], body = buf.slice(i, i + len); buf = buf.slice(i + len);
          if (h >> 4 === 2) { me.up = true; w.send(pk(0x82, [Uint8Array.of(0, 1), s16(filter), Uint8Array.of(0)])); }
          else if (h >> 4 === 3) { const tl = (body[0] << 8) | body[1], at = 2 + tl + ((h & 6) ? 2 : 0); onPub(new TextDecoder().decode(body.subarray(2, 2 + tl)), body.subarray(at)); }
        }
      };
      w.onclose = () => { me.up = false; if (!me.stop) setTimeout(open, 3000); };
      w.onerror = () => { try { w.close(); } catch (_) {} };
    };
    me.clear = t => { if (me.up) try { me.ws.send(pk(0x31, [s16(t)])); } catch (_) {} };   // 빈 보관 메시지 = 그 칸 지우기
    setInterval(() => { if (me.up) try { me.ws.send(Uint8Array.of(0xC0, 0)); } catch (_) {} }, 25000);
    open(); return me;
  }
  async function whoOpenMsg(bytes) {
    const m = JSON.parse(new TextDecoder().decode(bytes));
    const k = await crypto.subtle.deriveKey({ name: 'ECDH', public: await crypto.subtle.importKey('raw', bytes0(m.p), { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, attKey, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const b = bytes0(m.e); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, k, b.slice(12))));
  }
  const bytes0 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  let whoT = 0;
  async function whoWatch(slug) {
    if (conns[slug] || !adm || !adm.rooms || !adm.att) return;
    if (!attKey) attKey = await crypto.subtle.importKey('pkcs8', bytes(adm.att), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
    who[slug] = who[slug] || new Map();
    conns[slug] = adm.brokers.map(u => mqConn(u, `lecthub/${adm.rooms[slug]}/w/+`, async (t, b) => {
      const M = who[slug];
      if (!b.length) { M.delete(t); } else {
        if (b.length > 2000) return;
        let r; try { r = await whoOpenMsg(b); } catch (_) { return; }
        if (!r || typeof r.t !== 'number') return;
        const old = M.get(t); if (old && old.t >= r.t) return;   // 두 중계 서버 가운데 더 최근 것
        M.set(t, { id: String(r.id || '').slice(0, 12), t0: +r.t0 || r.t, t: r.t, st: String(r.st || ''), f: !!r.f });
      }
      clearTimeout(whoT); whoT = setTimeout(whoPaint, 200);
    }));
  }
  const hm = t => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  function whoState(r) {
    if (r.st === 'left' || Date.now() - r.t > 150000) return ['gone', '나감'];
    if (r.st === 'away') return ['away', '다른 창'];
    if (r.st === 'wander') return ['wander', '다른 쪽'];
    return ['ok', r.f ? '보는 중(따라가는 중)' : '보는 중'];
  }
  function whoRows(slug) { return [...((who[slug] || new Map()).entries())].map(([t, r]) => ({ t: t, ...r, s: whoState(r) })).sort((a, b) => String(a.id).localeCompare(String(b.id), 'ko', { numeric: true })); }
  function whoHtml(slug) {
    const rows = whoRows(slug), on = rows.filter(r => r.s[0] !== 'gone').length, away = rows.filter(r => r.s[0] === 'away').length;
    const live = (conns[slug] || []).some(c => c.up);
    return `<div class="who-h"><b>접속 학생 ${rows.length}명</b><span>지금 ${on}명${away ? ` · <em>${away}명 다른 창</em>` : ''}${live ? '' : ' · 중계 서버에 붙는 중…'}</span>
      <button class="g" data-csv="${esc(slug)}">CSV 내려받기</button><button class="g" data-clr="${esc(slug)}">${whoClear === slug ? '한 번 더 누르면 비웁니다' : '명단 비우기'}</button></div>` +
      (rows.length ? `<table><tr><th>학번</th><th>지금</th><th>처음 접속</th><th>마지막 소식</th></tr>${rows.map(r => `<tr class="${r.s[0]}"><td>${esc(r.id || '(학번 없음)')}</td><td>${r.s[1]}</td><td>${hm(r.t0)}</td><td>${hm(r.t)}</td></tr>`).join('')}</table>`
        : '<p class="who-e">아직 기록이 없습니다. 학생이 학번을 넣고 교안을 열면 여기에 나타납니다(1분 안).</p>');
  }
  function whoPaint() { whoOpen.forEach(s => { const el = document.querySelector(`[data-whop="${s}"]`); if (el) { el.innerHTML = whoHtml(s); } }); whoBind(); }
  function whoBind() {
    document.querySelectorAll('[data-csv]').forEach(b => b.onclick = () => {
      const s = b.dataset.csv, rows = whoRows(s);
      const csv = '﻿학번,지금,처음 접속,마지막 소식\n' + rows.map(r => [r.id, r.s[1], hm(r.t0), hm(r.t)].map(x => `"${String(x).replace(/"/g, '""')}"`).join(',')).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `${s}-접속학생-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    });
    document.querySelectorAll('[data-clr]').forEach(b => b.onclick = () => {
      const s = b.dataset.clr;
      if (whoClear !== s) { whoClear = s; whoPaint(); setTimeout(() => { if (whoClear === s) { whoClear = null; whoPaint(); } }, 4000); return; }
      whoClear = null; const M = who[s] || new Map();
      M.forEach((_, t) => (conns[s] || []).forEach(c => c.clear(t))); M.clear();
      log(`${s}: 접속 학생 명단을 비웠습니다.`); whoPaint();
    });
  }
  setInterval(() => { if (whoOpen.size) whoPaint(); }, 15000);

  async function change(slug, k) {
    if (busy) return;
    if (!token()) { log(adm ? 'GitHub 토큰 칸에 토큰을 한 번 넣어 두십시오.' : 'PIN이나 관리 비밀번호로 먼저 여십시오.'); return; }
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
    if (!token()) { log('코드를 바꾸려면 GitHub 토큰 칸에 토큰을 한 번 넣어 두십시오.'); return; }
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

  /* 로그인: 관리 비밀번호(기기마다 처음 한 번) → 원하면 이 기기에 PIN으로 기억.
     기억 = 관리 비밀번호를 PIN 열쇠로 한 번, 이 기기에서만 쓰는 꺼낼 수 없는 열쇠로 또 한 번 잠가 이 브라우저에 둔다.
     공개 파일(admin.json)은 지금처럼 긴 관리 비밀번호로만 풀린다(PIN은 공개 파일과 상관없음). */
  const PK = 'lecture-hub-pin', PF = 'lecture-hub-pin-fail';
  const ddb = () => new Promise((res, rej) => { const r = indexedDB.open('lecture-hub-admin', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const dget = async () => { const db = await ddb(); return new Promise(res => { const q = db.transaction('k').objectStore('k').get('dev'); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); };
  const dput = async k => { const db = await ddb(); return new Promise((res, rej) => { const t = db.transaction('k', 'readwrite'); t.objectStore('k').put(k, 'dev'); t.oncomplete = res; t.onerror = () => rej(t.error); }); };
  const gcm = async (key, data) => { const iv = crypto.getRandomValues(new Uint8Array(12)); const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data)); const o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return o; };
  const ungcm = (key, b) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12));
  const pinKey = async (pin, salt) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 300000 }, await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  async function remember(pw, pin) {
    let dev = await dget();
    if (!dev) { dev = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await dput(dev); }
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const inner = await gcm(await pinKey(pin, salt), new TextEncoder().encode(pw));
    localStorage.setItem(PK, JSON.stringify({ salt: tob64(salt), data: tob64(await gcm(dev, inner)) })); localStorage.removeItem(PF);
  }
  async function recall(pin) {
    const s = JSON.parse(localStorage.getItem(PK) || 'null'), dev = await dget();
    if (!s || !dev) throw new Error('none');
    const inner = new Uint8Array(await ungcm(dev, bytes(s.data)));
    return new TextDecoder().decode(await ungcm(await pinKey(pin, bytes(s.salt)), inner));
  }
  function forget() { localStorage.removeItem(PK); localStorage.removeItem(PF); }

  async function unlock(pw) {
    const a = await get('admin.json'); akey = await adminKey(pw, a); adm = await openAdmin(a);
    // 옛 방식으로 이 기기에 저장해 둔 토큰이 있으면 저장소 쪽(admin.json)으로 옮긴다
    if (!adm.token && localStorage.getItem(TK)) { try { await putToken(localStorage.getItem(TK)); } catch (e) { log('이 기기에 있던 토큰을 옮기지 못했습니다: ' + e.message); } }
    if (adm.token) localStorage.removeItem(TK);
    afterLogin();
  }
  function afterLogin() {
    $('#aPinBox').hidden = true; $('#aPwBox').hidden = true; $('#aTkBox').hidden = !!token();
    $('#aWho').hidden = false; $('#aWho').innerHTML = `<b>관리 중</b><span>${token() ? '상태와 입장 코드를 바꿀 수 있습니다.' : '상태·코드를 바꾸려면 GitHub 토큰 칸에 토큰을 한 번 넣어 두십시오.'}</span><button class="g" id="aOut">나가기</button>`;
    $('#aOut').onclick = () => location.reload();
    log(adm.cks ? '열었습니다. 코드를 누르면 복사되고, 「코드 바꾸기」로 바꿀 수 있습니다.' : '열었습니다. 코드를 바꾸려면 PC에서 hub.py build·push를 한 번 해 주십시오.');
    load();
  }
  /* 토큰을 관리 비밀번호로 잠가 admin.json 안에 넣는다(그 토큰으로 직접 올림) */
  async function putToken(t) {
    const prev = adm.token; adm.token = t;
    try {
      const af = await ghGet('admin.json'); const a = JSON.parse(af.text); const d = await openAdmin(a);
      d.token = t; await ghPut('admin.json', await sealAdmin(a, d), '관리 페이지 토큰 넣어 둠', af.sha); adm = d;
      log('토큰을 관리 비밀번호로 잠가 저장소에 넣어 두었습니다. 다른 기기에서는 토큰을 다시 넣지 않습니다.');
    } catch (e) { adm.token = prev; throw e; }
  }

  $('#aPwB').onclick = async () => {
    const pw = $('#aPw').value, pin = $('#aPinNew').value.trim();
    if (pin && !/^[A-Za-z0-9]{4,12}$/.test(pin)) { log('PIN은 숫자·영문 4~12자로 정해 주십시오.'); return; }
    try { await unlock(pw); } catch (_) { akey = null; adm = null; log('관리 비밀번호가 맞지 않습니다.'); return; }
    if (pin) { await remember(pw, pin); log('이 기기에 PIN을 기억했습니다. 다음부터는 PIN만 넣으면 됩니다.'); }
    $('#aPw').value = ''; $('#aPinNew').value = '';
  };
  $('#aPw').onkeydown = e => { if (e.key === 'Enter') $('#aPwB').click(); };
  $('#aPinNew').onkeydown = e => { if (e.key === 'Enter') $('#aPwB').click(); };
  $('#aPinB').onclick = async () => {
    const pin = $('#aPin').value.trim(); if (!pin) return;
    let pw; try { pw = await recall(pin); } catch (_) {
      const n = +(localStorage.getItem(PF) || 0) + 1;
      if (n >= 5) { forget(); log('PIN을 5번 틀려 이 기기의 기억을 지웠습니다. 관리 비밀번호로 다시 여십시오.'); $('#aPinBox').hidden = true; $('#aPwBox').hidden = false; return; }
      localStorage.setItem(PF, n); log(`PIN이 맞지 않습니다 (${n}/5).`); $('#aPin').select(); return;
    }
    localStorage.removeItem(PF); $('#aPin').value = '';
    try { await unlock(pw); } catch (_) { forget(); log('관리 비밀번호가 바뀌어 기억이 맞지 않습니다. 새 관리 비밀번호로 다시 여십시오.'); $('#aPinBox').hidden = true; $('#aPwBox').hidden = false; }
  };
  $('#aPin').onkeydown = e => { if (e.key === 'Enter') $('#aPinB').click(); };
  $('#aForget').onclick = e => { e.preventDefault(); forget(); log('이 기기의 PIN 기억을 지웠습니다.'); $('#aPinBox').hidden = true; $('#aPwBox').hidden = false; };
  $('#aTkB').onclick = async () => {
    const v = $('#aTk').value.trim(); if (!v || !adm) return;
    try { await putToken(v); $('#aTk').value = ''; afterLogin(); } catch (e) { log('토큰을 넣어 두지 못했습니다(' + e.message + '). 토큰 권한(lectures · Contents 읽기·쓰기)을 확인해 주십시오.'); }
  };
  if (localStorage.getItem(PK)) { $('#aPinBox').hidden = false; $('#aPwBox').hidden = true; setTimeout(() => $('#aPin').focus(), 0); }
  await load(); setInterval(() => { if (!document.hidden && !busy && !editing) live().then(p => { pub = p; draw(); }).catch(() => {}); }, 30000);
})();

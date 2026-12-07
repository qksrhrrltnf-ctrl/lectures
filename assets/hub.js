/* 강의 자료실 첫 화면: catalog.json(목록) + state.json(열림·잠김)을 읽어 카드를 그린다. 30초마다 상태를 다시 읽는다. */
(async () => {
  const $ = s => document.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const ROOT = new URL('./', location.href).pathname;
  if ('serviceWorker' in navigator) navigator.serviceWorker.register(ROOT + 'sw.js', { scope: ROOT }).catch(() => {});
  const get = u => fetch(u + (u.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw 0; return r.json(); });
  let cat; try { cat = await get('catalog.json'); } catch (_) { $('#grid').innerHTML = '<p class="empty">목록을 읽지 못했습니다. 새로고침해 주십시오.</p>'; return; }
  $('#lead').textContent = cat.site.lead; $('#maker').textContent = '만든 사람 · ' + cat.site.maker;
  let tag = '전체', state = null;
  const LABEL = { open: '공개', code: '연수 중 · 코드', locked: '닫힘' };
  const tags = ['전체', ...new Set(cat.lectures.flatMap(l => l.tags || []))];

  function drawTags(vis) {
    const used = new Set(vis.flatMap(l => l.tags || []));
    $('#tags').innerHTML = tags.filter(t => t === '전체' || used.has(t)).map(t => `<button class="${t === tag ? 'on' : ''}" data-t="${esc(t)}">${esc(t)}</button>`).join('');
    $('#tags').querySelectorAll('button').forEach(b => b.onclick = () => { tag = b.dataset.t; draw(); });
  }
  function draw() {
    const S = (state && state.s) || {};
    const vis = cat.lectures.filter(l => (S[l.slug] || {}).st !== 'hidden' && (state || l.kind === 'link'));
    drawTags(vis);
    const list = vis.filter(l => tag === '전체' || (l.tags || []).includes(tag));
    // 열린 것 → 연수 중 → 닫힌 것, 같은 무리 안에서는 최근 것부터
    const rank = { code: 0, open: 1, locked: 2 };
    list.sort((a, b) => (rank[(S[a.slug] || {}).st] ?? 1) - (rank[(S[b.slug] || {}).st] ?? 1) || String(b.date).localeCompare(String(a.date)));
    $('#grid').innerHTML = list.map((l, i) => {
      const st = (S[l.slug] || {}).st || (l.kind === 'link' ? 'open' : 'locked');
      const shut = st === 'locked';
      const href = l.kind === 'link' ? l.url : l.href;
      const dl = !shut && l.download ? `<a class="card-dl" href="${esc(l.download)}">실습 파일 받기 ↓</a>` : '';
      return `<article class="card st-${st}" style="--c:${esc(l.color || '#c8ff3e')};--i:${i}">
        ${shut ? '<div class="card-a">' : `<a class="card-a" href="${esc(href)}"${l.kind === 'link' ? ' target="_blank" rel="noopener"' : ''}>`}
          <div class="card-top"><span class="card-date">${esc(String(l.date).replace('-', '. '))}</span><span class="chip">${shut ? '🔒 ' : st === 'code' ? '🔑 ' : ''}${LABEL[st]}</span></div>
          <h2>${esc(l.title)}</h2><p>${esc(l.sub || '')}</p>
          <div class="card-tags">${(l.tags || []).map(t => `<span>${esc(t)}</span>`).join('')}${l.kind === 'link' ? '<span class="ext">새 창 ↗</span>' : ''}</div>
        ${shut ? '</div>' : '</a>'}${dl}
      </article>`;
    }).join('') || '<p class="empty">지금 열려 있는 자료가 없습니다.</p>';
  }
  async function poll() {
    /* 저장소 원본(raw)은 ?t=를 무시하고 5분까지 캐시하고, Pages 사본은 커밋 뒤 20~60초에 새로 만들어진다. 둘 다 읽어 updated가 최근인 쪽을 쓴다. */
    const r = await Promise.allSettled([get(cat.raw_state), get('state.json')]);
    const ok = r.filter(x => x.status === 'fulfilled').map(x => x.value).sort((a, b) => String(b.updated).localeCompare(String(a.updated)));
    if (ok.length) state = ok[0];
    $('#live').classList.toggle('ok', !!state);
    $('#live').lastChild.textContent = state ? '상태 실시간 반영' : '상태를 읽지 못함';
    draw();
  }
  await poll(); setInterval(() => { if (!document.hidden) poll(); }, 30000);
})();

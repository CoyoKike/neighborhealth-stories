(async () => {
  const $ = id => document.getElementById(id);
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // CSV reader that handles quotes, commas and line breaks inside a story
  const parse = t => {
    const rows = []; let r = [], c = '', q = false;
    t = t.replace(/^\uFEFF/, '');
    for (let i = 0; i < t.length; i++) {
      const ch = t[i];
      if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { r.push(c); c = ''; }
      else if (ch === '\n') { r.push(c); rows.push(r); r = []; c = ''; }
      else if (ch !== '\r') c += ch;
    }
    if (c || r.length) { r.push(c); rows.push(r); }
    const h = rows.shift().map(x => x.trim().toLowerCase());
    return rows.map(v => Object.fromEntries(h.map((k, i) => [k, (v[i] || '').trim()]))).filter(o => o.story);
  };
  let stories = [];
  if (window.STORY_ENDPOINT) {
    try { const r = await (await fetch(window.STORY_ENDPOINT)).json(); if (r.ok && r.stories) stories = r.stories; }
    catch (e) { console.error('Stories could not load', e); }
  }
  if (!stories.length && window.SHOW_SAMPLES) stories = parse(window.SAMPLE_CSV);
  else $('sampleNote').hidden = true;
  // quotes already public on neighborhealth.com take every other place at the start
  (window.FEATURED || []).forEach((s, k) => stories.splice(k * 2, 0, s));
  if (!stories.length) { document.querySelector('.wall').hidden = true; }

  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
  const who = s => s.name || 'Recovery Services patient';
  const quote = t => '\u201C' + t + '\u201D';
  const cut = (t, n) => t.length <= n ? t : t.slice(0, t.lastIndexOf(' ', n)).replace(/[.,;:]$/, '') + '\u2026';
  const open = s => { $('dlgQ').textContent = quote(s.story); $('dlgN').textContent = who(s); $('dlg').showModal(); };
  $('dlgX').onclick = () => $('dlg').close();
  $('dlg').onclick = e => { if (e.target === $('dlg')) $('dlg').close(); };

  // quilt of square tiles
  const colors = ['c1', 'c0', 'c2', 'c0', 'c3', 'c0', 'c2', 'c0', 'c1'];
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .15 });
  // each tile sits in a cell; scrolling moves and fades the cell, so the tile keeps its own landing and hover moves
  const cells = [], put = x => { const d = el('div', 'cell'); d.append(x); $('quilt').append(d); cells.push(d); io.observe(x); };
  // each word gets its own delay, so a story writes itself in as the tile lands
  const words = (p, text) => text.split(' ').forEach((w, k) => { const x = el('span', 'w', w); x.style.transitionDelay = 350 + Math.min(k, 40) * 28 + 'ms'; p.append(x, ' '); });
  const photos = [['img/desk.webp', 'A staff member laughs while talking on the phone at the front desk'], ['https://www.neighborhealth.com/wp-content/uploads/2025/08/2025-04-10-NeighborHealth_0048.jpg', 'A patient smiles while a staff member checks his blood pressure'], ['img/care.webp', 'A staff member checks a patient’s blood pressure by a sunny window', 'pair'], ['img/ribbon.webp', 'Staff and neighbors cheer at a ribbon cutting'], ['img/speaker.webp', 'A staff member speaks at a NeighborHealth podium']];
  const photo = () => {
    if (!photos.length) return;
    const [f, alt, crop = ''] = photos.shift(), d = el('div', ('pic ' + crop).trim()), im = el('img');
    im.src = f; im.alt = alt; im.loading = 'lazy'; d.append(im); put(d);
  };
  // Nine stories at a time, always in full rows of three. The first set carries three photos,
  // and community photos fill whatever is missing from the last row.
  const PAGE = 9; let shown = 0, refresh = () => {};
  const tile = (s, n, col) => {
    const t = el('blockquote', 'tile ' + colors[n % colors.length] + (s.story.length <= 110 ? ' short' : '')), short = s.photo ? s.story : cut(s.story, 150), f = el('footer'), by = el('span', 'by');
    t.style.setProperty('--turn', [-5, 4, 5][col] + 'deg'); t.style.setProperty('--from', [-60, 0, 60][col] + 'px');
    if (s.photo) { const im = el('img'); im.src = s.photo; im.alt = ''; by.append(im); }
    by.append(who(s));
    const p = el('p'); words(p, quote(short)); t.append(p, f); f.append(by);
    if (short !== s.story) { const b = el('button', '', 'Read full story'); b.type = 'button'; b.onclick = () => open(s); f.append(b); }
    return t;
  };
  const add = () => {
    const set = stories.slice(shown, shown + PAGE), slots = shown ? [] : [1, 3, 8];
    const size = Math.ceil((set.length + slots.length) / 3) * 3, gap = size - set.length - slots.length;
    if (gap === 1) slots.push(size - 2); else if (gap === 2) slots.push(size - 3, size - 1);
    for (let k = 0, n = 0; k < size; k++) {
      if (n >= set.length || slots.includes(k)) { photo(); continue; }
      const t = tile(set[n], shown + n, k % 3); put(t);
      if (shown && !n) { t.tabIndex = -1; t.focus({ preventScroll: true }); }
      n++;
    }
    shown += set.length;
    $('more').hidden = shown >= stories.length;
    refresh();
  };
  $('more').onclick = add; if (stories.length) add();

  // scroll effects: the middle column drifts and lines up again at the end, tiles fade in from below and out under the header.
  // Columns stay still on phones, and everything is off for people who turn motion down
  if (!still) {
    const drift = [...document.querySelectorAll('[data-drift]')], unit = x => Math.max(0, Math.min(1, x)), wide = matchMedia('(min-width: 821px)');
    let busy = false;
    const move = () => {
      busy = false; const mid = innerHeight / 2;
      drift.forEach(d => { const r = d.parentElement.getBoundingClientRect(); const lim = r.height * .075; d.style.transform = `translate3d(0,${Math.max(-lim, Math.min(lim, (r.top + r.height / 2 - mid) * -d.dataset.drift))}px,0)`; });
      const q = $('quilt').getBoundingClientRect(), past = unit((innerHeight - q.top) / (innerHeight + q.height)), top = 72;
      const drop = k => wide.matches && k % 3 === 1 ? (1 - past) * 90 : 0;
      // read every position first, then write
      const at = cells.map((d, k) => [q.top + d.offsetTop + drop(k), d.offsetHeight]);
      cells.forEach((d, k) => {
        const [y, h] = at[k], enter = unit((innerHeight - y) / (innerHeight * .24)), leave = unit((y + h - top) / (h * .6));
        d.style.opacity = Math.min(enter, leave);
        d.style.transform = `translate3d(0,${drop(k) + (1 - enter) * 80 + (1 - leave) * 50}px,0) scale(${.92 + .08 * Math.min(enter, leave)})`;
        const im = d.querySelector('.pic img'); if (im) im.style.translate = `0 ${Math.max(-7, Math.min(7, (y + h / 2 - mid) / innerHeight * -14))}%`;
      });
    };
    const ask = () => { if (!busy) { busy = true; requestAnimationFrame(move); } };
    addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); refresh = move; move();
  }
})();

(function () {
  const COLORS = [0, 1, 2, 3, 4, 5, 6].map(i => `var(--c${i})`);
  const C = i => COLORS[i % COLORS.length];
  const fmtD = (opts, s) => new Intl.DateTimeFormat('it', Object.assign({ timeZone: 'UTC' }, opts)).format(new Date(s + 'T00:00:00Z'));
  const dayShort = s => fmtD({ weekday: 'short', day: 'numeric' }, s);
  const dayNum = s => fmtD({ day: 'numeric' }, s);
  const dayLong = s => fmtD({ weekday: 'long', day: 'numeric', month: 'long' }, s);
  const n0 = new Intl.NumberFormat('it', { maximumFractionDigits: 0 });
  const n1 = new Intl.NumberFormat('it', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const int = v => n0.format(+v), dec = v => n1.format(+v);
  const n3 = new Intl.NumberFormat('it', { maximumFractionDigits: 3 });
  const kg = g => n3.format(g / 1000) + ' kg';
  const MET = { poppate: { label: 'poppate', c: 0, k: 'pop' }, ml: { label: 'ml', c: 0, k: 'pop' }, pipi: { label: 'pipì', c: 3, k: 'pann' }, cacca: { label: 'cacca', c: 4, k: 'pann' } };
  const state = { metric: 'ml', data: null, pesi: [], tummy: [], imp: null, fase: 1, trofei: [], registrati: null, pronto: false, openDays: new Set(), shown: 3, tab: 'registra', editing: null, group: null };
  const $ = id => document.getElementById(id);
  // fase dell'ultima visita, per non far comparire e sparire il tummy time al primo caricamento
  try { if (localStorage.getItem('diario-fase') === '2') { state.fase = 2; $('app').classList.add('lx-f2'); } } catch (e) { /* va bene lo stesso */ }

  function axisText(g, x, y, txt, anchor) {
    return g.append('text').attr('x', x).attr('y', y).attr('text-anchor', anchor || 'middle').attr('font-size', 11).attr('fill', 'var(--muted)').text(txt);
  }
  function mkTip(el) { const t = document.createElement('div'); t.className = 'lx-tt'; el.append(t); return t; }
  function showTip(el, t, cx, title, lines) {
    t.replaceChildren();
    const h = document.createElement('div'); h.className = 'lx-tt-h'; h.textContent = title; t.append(h);
    lines.forEach(l => { const d = document.createElement('div'); if (l.c != null) { const s = document.createElement('i'); s.className = 'lx-sw'; s.style.background = C(l.c); d.append(s); } d.append(document.createTextNode(l.text)); t.append(d); });
    t.style.opacity = 1;
    const W = el.clientWidth, w = t.offsetWidth;
    t.style.left = Math.max(0, Math.min(W - w, cx - w / 2)) + 'px'; t.style.top = '-8px'; t.style.transform = 'translateY(-100%)';
  }

  function barChart(el, o) {
    el.replaceChildren();
    const w = Math.max(300, el.clientWidth || 300), h = o.h || 230, m = { t: 20, r: 6, b: 24, l: 32 };
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${w} ${h}`).attr('role', 'img').attr('aria-label', o.label);
    const keys = o.rows.map(r => String(r[o.key]));
    const x = d3.scaleBand().domain(keys).range([m.l, w - m.r]).padding(o.pad || .3);
    const val = (r, k) => +r[k];
    const tot = r => o.series.reduce((s, k) => s + val(r, k.key), 0);
    const max = Math.max(o.stacked ? d3.max(o.rows, tot) : d3.max(o.rows, r => d3.max(o.series, k => val(r, k.key))), o.target || 0);
    const y = d3.scaleLinear().domain([0, max || 1]).nice().range([h - m.b, m.t]);
    const gg = svg.append('g');
    y.ticks(4).forEach(tk => { gg.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(tk)).attr('y2', y(tk)).attr('stroke', 'var(--grid)'); axisText(gg, m.l - 6, y(tk) + 4, int(tk), 'end'); });
    keys.forEach((k, i) => { const lab = o.xLab(k, i); if (lab) axisText(gg, x(k) + x.bandwidth() / 2, h - 6, lab); });
    const bars = svg.append('g');
    o.rows.forEach(r => {
      const k = String(r[o.key]);
      if (o.stacked) {
        let acc = 0;
        o.series.forEach(s => { const v = val(r, s.key); if (v > 0) bars.append('rect').attr('x', x(k)).attr('width', x.bandwidth()).attr('y', y(acc + v)).attr('height', y(acc) - y(acc + v)).attr('rx', 2).attr('fill', C(s.c)).attr('stroke', 'var(--panel)').attr('stroke-width', 1.5); acc += v; });
        if (o.totals && acc > 0) axisText(bars, x(k) + x.bandwidth() / 2, y(acc) - 5, int(acc));
      } else {
        const x1 = d3.scaleBand().domain(o.series.map(s => s.key)).range([x(k), x(k) + x.bandwidth()]).padding(.12);
        o.series.forEach(s => { const v = val(r, s.key); bars.append('rect').attr('x', x1(s.key)).attr('width', x1.bandwidth()).attr('y', y(v)).attr('height', Math.max(0, y(0) - y(v))).attr('rx', 2).attr('fill', C(s.c)); if (o.totals && v > 0) axisText(bars, x1(s.key) + x1.bandwidth() / 2, y(v) - 4, int(v)); });
      }
    });
    // riferimento tratteggiato e sottile, sopra le barre: nessun colore diverso per chi ci sta sotto
    if (o.target) svg.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(o.target)).attr('y2', y(o.target))
      .attr('stroke', 'var(--fg)').attr('stroke-opacity', .45).attr('stroke-width', 1.5).attr('stroke-dasharray', '5 5').attr('pointer-events', 'none');
    const t = mkTip(el), hit = svg.append('g');
    o.rows.forEach(r => {
      const k = String(r[o.key]);
      hit.append('rect').attr('x', x(k) - (x.step() - x.bandwidth()) / 2).attr('y', m.t).attr('width', x.step()).attr('height', h - m.t - m.b).attr('fill', 'transparent')
        .on('pointermove pointerenter', () => showTip(el, t, x(k) + x.bandwidth() / 2, o.tipTitle(k), o.series.map(s => ({ c: s.c, text: `${s.name}: ${int(val(r, s.key))}${o.unit || ''}` }))))
        .on('pointerleave', () => { t.style.opacity = 0; });
    });
  }

  function heat(el, orario) {
    el.replaceChildren();
    const M = MET[state.metric];
    const rows = orario.map(r => ({ d: r.data, h: +r.ora, v: +r[state.metric] }));
    const days = Array.from(new Set(rows.map(r => r.d)));
    const w = Math.max(300, el.clientWidth || 300), m = { t: 20, r: 2, b: 4, l: 46 };
    const cw = (w - m.l - m.r) / 24, ch = 26, h = m.t + days.length * ch + m.b;
    const max = d3.max(rows, r => r.v) || 1;
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${w} ${h}`).attr('role', 'img').attr('aria-label', `Mappa di ${M.label} per giorno e ora`);
    for (let hr = 0; hr < 24; hr += 3) axisText(svg, m.l + hr * cw + cw / 2, m.t - 6, String(hr).padStart(2, '0'));
    days.forEach((d, i) => axisText(svg, m.l - 8, m.t + i * ch + ch / 2 + 4, dayShort(d), 'end'));
    const t = mkTip(el);
    rows.forEach(r => {
      const i = days.indexOf(r.d), cx = m.l + r.h * cw, cy = m.t + i * ch;
      const rect = svg.append('rect').attr('x', cx + 1).attr('y', cy + 1).attr('width', Math.max(1, cw - 2)).attr('height', ch - 2).attr('rx', 3);
      if (r.v > 0) rect.attr('fill', C(M.c)).attr('fill-opacity', .18 + .62 * r.v / max); else rect.attr('fill', 'var(--line)').attr('fill-opacity', .4);
      if (r.v > 0 && cw >= 17) svg.append('text').attr('x', cx + cw / 2).attr('y', cy + ch / 2 + 4).attr('text-anchor', 'middle').attr('font-size', 10).attr('fill', 'var(--fg)').attr('pointer-events', 'none').text(int(r.v));
      rect.on('pointermove pointerenter', () => showTip(el, t, cx + cw / 2, `${dayLong(r.d)}, ${String(r.h).padStart(2, '0')}:00`, [{ c: M.c, text: `${int(r.v)} ${M.label}` }])).on('pointerleave', () => { t.style.opacity = 0; });
    });
  }

  const mediaN = n => `Media ${int(n)} ${n === 1 ? 'giorno' : 'giorni'}`;
  // Latte cumulato: oggi (fino a adesso), ieri e media, sull'asse delle 24 ore
  function cumChart(el, L, nowMin) {
    el.replaceChildren();
    const w = Math.max(300, el.clientWidth || 300), h = 220, m = { t: 14, r: 8, b: 24, l: 40 };
    const P = L.passo, cut = Math.floor(nowMin / P) + 1;
    const series = [
      { name: 'Ieri', v: L.ieri, stroke: 'var(--c0)', op: .35, wd: 2.5 },
      L.media && { name: mediaN(L.giorni_media), v: L.media, ogni: 60, stroke: 'var(--muted)', op: 1, wd: 2 },
      { name: 'Oggi', v: L.oggi.slice(0, cut), stroke: 'var(--c0)', op: 1, wd: 3 }].filter(Boolean);
    const x = d3.scaleLinear().domain([0, 1440]).range([m.l, w - m.r]);
    const y = d3.scaleLinear().domain([0, d3.max(series, s => d3.max(s.v)) || 100]).nice().range([h - m.b, m.t]);
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${w} ${h}`).attr('role', 'img').attr('aria-label', 'Latte bevuto cumulato: oggi, ieri e media');
    y.ticks(4).forEach(tk => { svg.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(tk)).attr('y2', y(tk)).attr('stroke', 'var(--grid)'); axisText(svg, m.l - 6, y(tk) + 4, int(tk), 'end'); });
    for (let hr = 0; hr <= 24; hr += 3) axisText(svg, x(hr * 60), h - 6, pad(hr % 24), hr === 0 ? 'start' : hr === 24 ? 'end' : 'middle');
    // Linea continua: unisce i momenti in cui il totale cresce (ogni biberon), più inizio e fine, senza gradini.
    // La media cresce a piccoli passi (i biberon di tutti i giorni): basta un punto ogni ora.
    const punti = (v, ogni) => v.map((val, i) => [i * P, val]).filter((p, i) => i === 0 || i === v.length - 1 || (ogni ? (i * P) % ogni === 0 : v[i] !== v[i - 1]));
    const line = d3.line().x(p => x(p[0])).y(p => y(p[1])).curve(d3.curveMonotoneX);
    series.forEach(s => svg.append('path').attr('d', line(punti(s.v, s.ogni))).attr('fill', 'none').attr('stroke', s.stroke).attr('stroke-opacity', s.op).attr('stroke-width', s.wd).attr('stroke-linejoin', 'round'));
    if (cut > 0 && cut <= L.oggi.length) {
      const last = L.oggi[cut - 1];
      svg.append('circle').attr('cx', x((cut - 1) * P)).attr('cy', y(last)).attr('r', 4).attr('fill', 'var(--c0)');
      axisText(svg, x((cut - 1) * P), y(last) - 9, `${int(last)} ml`).attr('fill', 'var(--fg)').attr('font-weight', 600).attr('stroke', 'var(--panel)').attr('stroke-width', 4).attr('paint-order', 'stroke');
    }
    const t = mkTip(el), guide = svg.append('line').attr('y1', m.t).attr('y2', h - m.b).attr('stroke', 'var(--muted)').attr('stroke-opacity', 0);
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', w - m.l - m.r).attr('height', h - m.t - m.b).attr('fill', 'transparent')
      .on('pointermove pointerenter', ev => {
        const px = d3.pointer(ev)[0], i = Math.max(0, Math.min(L.oggi.length - 1, Math.round(x.invert(px) / P))), mn = i * P;
        guide.attr('x1', x(mn)).attr('x2', x(mn)).attr('stroke-opacity', .5);
        showTip(el, t, px * el.clientWidth / w, `Fino alle ${pad(Math.floor(mn / 60) % 24)}:${pad(mn % 60)}`, series.slice().reverse().filter(s => i < s.v.length).map(s => ({ text: `${s.name}: ${int(s.v[i])} ml` })));
      })
      .on('pointerleave', () => { t.style.opacity = 0; guide.attr('stroke-opacity', 0); });
  }

  // Peso: pesate come punti uniti da una linea, più la retta di tendenza tratteggiata
  function pesoChart(el, pesi, tr) {
    el.replaceChildren();
    if (!pesi.length) { const p = document.createElement('p'); p.className = 'lx-fail'; p.textContent = 'Ancora nessuna pesata: registrala dalla scheda Today.'; el.append(p); return; }
    const w = Math.max(300, el.clientWidth || 300), h = 230, m = { t: 16, r: 12, b: 24, l: 44 };
    const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${w} ${h}`).attr('role', 'img').attr('aria-label', 'Andamento del peso nel tempo');
    const T = p => new Date(p.ts * 60000);
    let [t0, t1] = d3.extent(pesi, T);
    if (+t1 - +t0 < 2 * 86400000) { t0 = new Date(+t0 - 86400000); t1 = new Date(+t1 + 86400000); }
    const x = d3.scaleUtc().domain([t0, t1]).range([m.l + 8, w - m.r - 8]);
    const lo = d3.min(pesi, p => p.grammi), hi = d3.max(pesi, p => p.grammi), padY = Math.max(100, (hi - lo) * .15);
    const y = d3.scaleLinear().domain([lo - padY, hi + padY]).nice().range([h - m.b, m.t]);
    const gg = svg.append('g');
    y.ticks(4).forEach(tk => { gg.append('line').attr('x1', m.l).attr('x2', w - m.r).attr('y1', y(tk)).attr('y2', y(tk)).attr('stroke', 'var(--grid)'); axisText(gg, m.l - 6, y(tk) + 4, n1.format(tk / 1000), 'end'); });
    axisText(gg, m.l - 6, m.t - 4, 'kg', 'end');
    x.ticks(Math.max(2, Math.min(6, Math.floor(w / 90)))).forEach(d => axisText(gg, x(d), h - 6, fmtD({ day: 'numeric', month: 'short' }, d.toISOString().slice(0, 10))));
    if (tr) {
      const at = t => x(new Date(t * 86400000));
      svg.append('line').attr('x1', at(tr.da.t)).attr('x2', at(tr.a.t)).attr('y1', y(tr.da.g)).attr('y2', y(tr.a.g))
        .attr('stroke', 'var(--fg)').attr('stroke-opacity', .55).attr('stroke-width', 2).attr('stroke-dasharray', '6 5').attr('stroke-linecap', 'round');
    }
    svg.append('path').attr('d', d3.line().x(p => x(T(p))).y(p => y(p.grammi))(pesi)).attr('fill', 'none').attr('stroke', C(5)).attr('stroke-width', 2.5).attr('stroke-linejoin', 'round');
    const t = mkTip(el);
    pesi.forEach((p, i) => {
      const cx = x(T(p)), cy = y(p.grammi), prev = pesi[i - 1];
      svg.append('circle').attr('cx', cx).attr('cy', cy).attr('r', 4.5).attr('fill', C(5)).attr('stroke', 'var(--panel)').attr('stroke-width', 2);
      const lines = [{ c: 5, text: kg(p.grammi) }];
      if (prev) { const d = p.grammi - prev.grammi; lines.push({ text: `${d >= 0 ? '+' : '−'}${int(Math.abs(d))} g dalla pesata prima` }); }
      svg.append('circle').attr('cx', cx).attr('cy', cy).attr('r', 16).attr('fill', 'transparent')
        .on('pointermove pointerenter', () => showTip(el, t, cx, `${dayLong(p.data)}, ${p.ora}`, lines)).on('pointerleave', () => { t.style.opacity = 0; });
    });
  }

  // ---------- util ----------
  const pad = n => String(n).padStart(2, '0');
  function adesso() {
    const d = new Date();
    return { data: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, ora: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
      ts: Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) / 60000 };
  }
  function fa(min) {
    if (min < 0) return 'più tardi';
    if (min < 1) return 'adesso';
    if (min < 60) return `${min} min fa`;
    if (min < 48 * 60) { const h = Math.floor(min / 60), m = min % 60; return m ? `${h} h ${m} min fa` : `${h} h fa`; }
    return `${Math.floor(min / 1440)} giorni fa`;
  }
  const bind = (k, v) => document.querySelectorAll(`[data-b="${k}"]`).forEach(e => { e.textContent = v; });
  let toastT;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('lx-on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('lx-on'), 2200); }

  async function call(path, method, body) {
    const r = await fetch(path, { method: method || 'GET', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    let j = null; try { j = await r.json(); } catch (e) { /* risposta senza JSON */ }
    if (r.status === 401 && path !== '/api/session') { showLogin(); throw new Error('Sessione scaduta, rientra.'); }
    if (!r.ok) throw new Error((j && j.error) || 'Errore ' + r.status);
    return j;
  }

  // ---------- descrizione di un evento ----------
  const REAZ = { sereno: '😊 sereno', protesta: '😤 protesta', stanco: '😴 stanco' };
  function durata(sec) {
    sec = Math.round(sec);
    if (sec < 60) return `${sec} s`;
    const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    return h ? `${h} h ${m} min` : s ? `${m} min ${s} s` : `${m} min`;
  }
  const minTxt = v => `${int(v)} min`;
  const isTummy = e => e.secondi != null && !e.evento;
  const apiOf = e => e.grammi ? '/api/pesi' : isTummy(e) ? '/api/tummy' : '/api/events';
  function descr(e) {
    if (e.grammi) return 'Peso: ' + kg(e.grammi);
    if (isTummy(e)) return 'Tummy time: ' + [durata(e.secondi), REAZ[e.reazione] || ''].filter(Boolean).join(', ');
    if (e.evento === 'Pannolino') {
      const p = [];
      if (e.pipi > 0) p.push(e.pipi > 1 ? `pipì ×${e.pipi}` : 'pipì');
      if (e.cacca > 0) p.push(e.cacca > 1 ? `cacca ×${e.cacca}` : 'cacca');
      return 'Pannolino: ' + (p.length ? p.join(' e ') : 'vuoto');
    }
    if (e.evento === 'Poppata') {
      if (e.latte === 'Coccola') return 'Coccola al seno' + (e.fine ? `, fino alle ${e.fine}` : '');
      return 'Poppata: ' + [e.latte.toLowerCase(), e.ml > 0 ? `${int(e.ml)} ml` : '', e.fine ? `fino alle ${e.fine}` : ''].filter(Boolean).join(', ');
    }
    return e.evento;
  }
  const breve = e => e.evento === 'Poppata' ? [e.latte.toLowerCase(), e.ml > 0 ? `${int(e.ml)} ml` : ''].filter(Boolean).join(', ') : descr(e).replace('Pannolino: ', '');

  // ---------- scheda Today (id interno: registra) ----------
  function renderRegistra() {
    const D = state.data, now = adesso();
    const log = D ? D.log : [];
    const lastOf = f => { for (let i = log.length - 1; i >= 0; i--) if (f(log[i])) return log[i]; return null; };
    const lp = lastOf(r => r.evento === 'Poppata' && r.latte !== 'Coccola'), ln = lastOf(r => r.evento === 'Pannolino');
    $('last-poppata').textContent = lp ? `${fa(now.ts - lp.ts)} · ${lp.ora}, ${breve(lp)}` : 'nessuna registrata';
    $('last-pannolino').textContent = ln ? `${fa(now.ts - ln.ts)} · ${ln.ora}, ${breve(ln)}` : 'nessuno registrato';

    const u = D && D.ultimo && D.ultimo.data === now.data ? D.ultimo : { poppate: 0, ml_totali: 0, pipi: 0, cacca: 0 };
    const pe = state.pesi[state.pesi.length - 1];
    $('last-peso').textContent = pe ? `${kg(pe.grammi)} · ${pe.data === now.data ? 'oggi' : dayShort(pe.data)}` : 'da registrare';
    renderObiettivi(u, pe, now);
    renderTummyOggi(now);

    const list = $('list'); list.replaceChildren();
    const all = log.concat(state.pesi, state.fase === 2 ? state.tummy : []).sort((a, b) => a.ts - b.ts);
    if (!all.length) { const p = document.createElement('p'); p.className = 'lx-fail'; p.textContent = 'Ancora nessuna registrazione.'; list.append(p); $('more').hidden = true; return; }
    // si mostrano giorni interi: i primi state.shown giorni, i più recenti
    const days = Array.from(new Set(all.map(e => e.data))).sort().reverse(), keep = new Set(days.slice(0, state.shown));
    const rows = all.slice().reverse().filter(e => keep.has(e.data));
    // Oggi resta aperto; ogni giorno precedente è chiuso in una tendina (che resta aperta se l'hai aperta, anche al ricaricamento dei dati)
    const perDay = new Map(); all.forEach(e => perDay.set(e.data, (perDay.get(e.data) || 0) + 1));
    let day = null, box = list;
    rows.forEach(e => {
      if (e.data !== day) {
        day = e.data;
        if (day === now.data) { const h = document.createElement('p'); h.className = 'lx-day'; h.textContent = 'oggi'; list.append(h); box = list; }
        else {
          const d = document.createElement('details'), s = document.createElement('summary'), k = day, n = perDay.get(k);
          d.className = 'lx-dayacc'; d.open = state.openDays.has(k);
          const dl = dayLong(k); s.textContent = dl.charAt(0).toUpperCase() + dl.slice(1); const c = document.createElement('span'); c.className = 'lx-dayacc-n'; c.textContent = n === 1 ? '1 registrazione' : `${n} registrazioni`; s.append(c);
          d.addEventListener('toggle', () => { if (d.open) state.openDays.add(k); else state.openDays.delete(k); });
          d.append(s); list.append(d); box = d;
        }
      }
      const b = document.createElement('button'); b.type = 'button'; b.className = 'lx-ev';
      const h = document.createElement('span'); h.className = 'lx-ev-h'; h.textContent = e.ora;
      const t = document.createElement('span'); t.className = 'lx-ev-t'; t.textContent = descr(e);
      b.append(h, t);
      if (e.nota) { const n = document.createElement('span'); n.className = 'lx-ev-n'; n.textContent = e.nota; b.append(n); }
      b.addEventListener('click', () => openForm(e.grammi ? 'Peso' : isTummy(e) ? 'Tummy' : e.evento, e));
      box.append(b);
    });
    $('more').hidden = days.length <= state.shown;
  }

  // Barre di avanzamento: latte (dal peso più recente) e pipì (almeno 6 al giorno)
  function bar(id, val, max, mark) {
    const el = $(id), f = el.querySelector('.lx-bar-f'), m = el.querySelector('.lx-bar-m');
    f.style.width = Math.min(100, max > 0 ? val / max * 100 : 0) + '%';
    if (m) { m.hidden = mark == null; if (mark != null) m.style.left = Math.min(100, mark / max * 100) + '%'; }
    el.setAttribute('aria-valuemax', String(max)); el.setAttribute('aria-valuenow', String(Math.min(val, max)));
  }
  function renderObiettivi(u, pe, now) {
    const ob = (pe && Calcs.obiettivi(pe.grammi)) || { pipi_min: Calcs.PIPI_MIN };
    const ml = +u.ml_totali, pipi = +u.pipi, pop = +u.poppate, cacca = +u.cacca;
    // poppate e cacche di oggi: stavano nei riquadri "Oggi", ora accanto alle barre
    $('ob-latte-x').textContent = ` · ${int(pop)} ${pop === 1 ? 'poppata' : 'poppate'}`;
    $('ob-pipi-x').textContent = ` · ${int(cacca)} ${cacca === 1 ? 'cacca' : 'cacche'}`;
    const L = $('ob-latte');
    L.classList.toggle('lx-off', !pe);
    if (pe) {
      const giorni = Math.round((Date.parse(now.data) - Date.parse(pe.data)) / 86400000);
      $('ob-base').textContent = `In base all'ultimo peso, ${kg(pe.grammi)} ` + (giorni <= 0 ? 'di oggi.' : giorni === 1 ? 'di ieri.' : `di ${giorni} giorni fa` + (giorni > 7 ? ': conviene ripesarlo.' : '.'));
      $('ob-latte-v').textContent = `${int(ml)} / ${int(ob.ml_min)}-${int(ob.ml_max)} ml`;
      $('ob-latte').style.setProperty('--bar', 'var(--sky)');
      bar('ob-latte-bar', ml, ob.ml_max, ob.ml_min);
      L.classList.toggle('lx-ok', ml >= ob.ml_min);
      const stato = ml >= ob.ml_min ? (ml > ob.ml_max ? 'Sopra la fascia indicata.' : 'Obiettivo raggiunto.') : `Mancano almeno ${int(ob.ml_min - ml)} ml.`;
      $('ob-latte-n').textContent = `${stato} A poppata ${int(ob.poppata_min)}-${int(ob.poppata_max)} ml, su 8 poppate. Contano solo i ml dei biberon.` + (ob.fuori_tabella ? ' Peso fuori tabella: stima a 150-200 ml per kg.' : '');
    } else {
      $('ob-base').textContent = "Registra il peso per avere l'obiettivo di latte.";
      $('ob-latte-v').textContent = `${int(ml)} ml`;
      bar('ob-latte-bar', 0, 1, null);
      L.classList.remove('lx-ok');
      $('ob-latte-n').textContent = 'Serve il peso: tocca Peso qui sopra.';
    }
    const P = $('ob-pipi'), min = ob.pipi_min;
    P.style.setProperty('--bar', 'var(--c3)');
    $('ob-pipi-v').textContent = `${int(pipi)} / ${int(min)}`;
    bar('ob-pipi-bar', pipi, min, null);
    P.classList.toggle('lx-ok', pipi >= min);
    $('ob-pipi-n').textContent = pipi >= min ? 'Obiettivo raggiunto.' : `Ne ${min - pipi === 1 ? 'manca 1' : `mancano ${int(min - pipi)}`} per arrivare ad almeno ${int(min)} al giorno.`;
  }

  // Tummy time di oggi rispetto all'indicazione per l'età. Tono neutro: nessun colore d'allarme sotto il target.
  const etaMesi = now => Calcs.mesi(state.imp && state.imp.nascita, now.data);
  // senza data di nascita (fase 2 scelta a mano) vale l'indicazione del primo mese
  const targetOggi = now => Calcs.targetTummy(etaMesi(now) == null ? 1 : etaMesi(now));
  function renderTummyOggi(now) {
    const G = Calcs.tummyGiorni(state.tummy, now.data, 1), fatti = G.oggi, m = etaMesi(now), tg = targetOggi(now);
    const corso = crono.secondi() / 60, tot = fatti + corso;
    $('last-tummy').textContent = crono.attivo() ? (crono.inPausa() ? 'in pausa' : 'in corso') + ' · tocca per vederlo'
      : fatti > 0 ? `oggi ${durata(fatti * 60)} · tocca per far partire il timer` : 'tocca per far partire il timer';
    const T = $('ob-tummy');
    T.style.setProperty('--bar', 'var(--c6)');
    T.classList.toggle('lx-ok', tot >= tg);
    $('ob-tummy-v').textContent = `${int(tot)} / ${int(tg)} min`;
    bar('ob-tummy-bar', tot, tg, null);
    const per = m == null ? 'il primo mese (manca la data di nascita)' : m < 1 ? 'il primo mese' : m >= 6 ? 'dai 6 mesi' : `${m === 1 ? '1 mese' : m + ' mesi'}`;
    const manca = Math.ceil(tg - tot);
    $('ob-tummy-n').textContent = manca <= 0 ? 'Obiettivo raggiunto.'
      : `${manca === 1 ? 'Manca 1 minuto' : `Mancano ${int(manca)} minuti`} per arrivare ai ${int(tg)} indicati per ${per}, anche a piccole dosi.`;
  }

  // Fase: classe sull'app (gli elementi data-f2 compaiono solo in fase 2) e riquadro Crescita in Dashboard
  function applicaFase(f) {
    state.fase = f;
    $('app').classList.toggle('lx-f2', f === 2);
    try { localStorage.setItem('diario-fase', String(f)); } catch (e) { /* va bene lo stesso */ }
  }
  function etaTesto(nascita, oggi) {
    const m = Calcs.mesi(nascita, oggi);
    if (m == null) return null;
    const g = Math.round((Date.parse(oggi) - Date.parse(Calcs.compie(nascita, m))) / 86400000);
    const ms = m === 0 ? '' : m === 1 ? '1 mese' : `${m} mesi`, gs = g === 0 ? '' : g === 1 ? '1 giorno' : `${g} giorni`;
    return 'Ha ' + (ms && gs ? `${ms} e ${gs}` : ms || gs || 'appena un giorno');
  }
  function renderFase() {
    const now = adesso(), imp = state.imp || { nascita: '', fase: '' }, n = imp.nascita;
    const auto = Calcs.fase({ nascita: n }, now.data), scelta = imp.fase;
    document.querySelectorAll('.lx-chip[data-fase]').forEach(b => { const on = b.dataset.fase === scelta; b.classList.toggle('lx-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    const eta = n ? etaTesto(n, now.data) : null;
    $('eta').textContent = eta ? `${eta} · Fase ${state.fase}` : `Fase ${state.fase}`;
    $('fase-nascita').hidden = !!n;
    const B = $('eta-bar'); B.style.setProperty('--bar', 'var(--sky)');
    if (n && eta) {
      const d = s => Date.parse(s + 'T00:00:00Z'), t0 = d(n), t6 = d(Calcs.compie(n, 6)), t1 = d(Calcs.compie(n, 1));
      bar('eta-bar', Math.min(d(now.data), t6) - t0, t6 - t0, t1 - t0);
      $('eta-1m').style.left = (t1 - t0) / (t6 - t0) * 100 + '%';
    } else bar('eta-bar', 0, 1, null);
    $('fase-n').textContent = !n ? "Senza data di nascita l'app resta in fase 1, a meno di sceglierla qui."
      : scelta ? `Scelta a mano, vale per tutti i telefoni. In automatico sarebbe la fase ${auto}.`
        : auto === 2 ? 'Automatica: la fase 2 è arrivata con il primo mese.' : `Automatica: la fase 2 arriva da sola il ${dayLong(Calcs.compie(n, 1))}, al primo mese.`;
    if (document.activeElement !== $('nascita')) $('nascita').value = n;
  }
  document.querySelectorAll('.lx-chip[data-fase]').forEach(b => b.addEventListener('click', async () => {
    try { state.imp = await call('/api/impostazioni', 'PUT', { fase: b.dataset.fase }); applicaFase(Calcs.fase(state.imp, adesso().data)); render(); toast('Fase salvata'); }
    catch (x) { toast(x.message); }
  }));
  $('fase-nascita').addEventListener('click', () => { $('dati').open = true; $('nascita').focus(); $('nascita').scrollIntoView({ block: 'center' }); });
  $('nascita-go').addEventListener('click', async () => {
    const msg = $('nascita-msg');
    try {
      state.imp = await call('/api/impostazioni', 'PUT', { nascita: $('nascita').value });
      msg.textContent = state.imp.nascita ? `Salvata: ${dayLong(state.imp.nascita)}.` : 'Data tolta.';
      applicaFase(Calcs.fase(state.imp, adesso().data)); render();
    } catch (x) { msg.textContent = x.message; }
  });

  // ---------- scheda Dashboard ----------
  const GIORNI = 14, GIORNI_MAPPA = 7;
  function renderDash() {
    const D = state.data;
    renderFase();
    if (!state.pronto) return; // prima dei dati resta lo scheletro, senza dire "nessun dato"
    $('dash').hidden = !D;
    if (!D) { $('take').hidden = false; $('take').textContent = 'Ancora nessun dato: registra il primo evento.'; return; }
    if ($('p-dashboard').hidden) return;
    const m = D.medie;
    $('take').hidden = !!m.giorni;
    $('take').textContent = m.giorni ? '' : 'Le medie arrivano dopo il primo giorno completo di registrazioni.';
    renderTotali(D.log); renderRecord(D.log);
    bind('m-giorni', int(m.giorni)); bind('m-poppate', dec(m.poppate)); bind('m-ml', int(m.ml)); bind('m-giorni-ml', int(m.giorni_ml)); bind('m-pipi', dec(m.pipi)); bind('m-cacca', dec(m.cacca));
    const L = D.latte, now = adesso();
    bind('l-media', L ? mediaN(L.giorni_media) : 'Media');
    if (L) cumChart($('ch_cum'), L, L.data === now.data ? now.ts % 1440 : 1440);
    const g = D.giornaliero.slice(-GIORNI), days = new Set(g.slice(-GIORNI_MAPPA).map(r => r.data));
    const o = D.orario.filter(r => days.has(r.data));
    $('heat').closest('.lx-card').dataset.c = MET[state.metric].k;
    heat($('heat'), o);
    const every = g.length > 8 ? 2 : 1;
    const base = { rows: g, key: 'data', xLab: (k, i) => (g.length - 1 - i) % every === 0 ? dayNum(k) : '', tipTitle: dayLong, pad: g.length > 8 ? .2 : .3 };
    barChart($('ch_poppate'), Object.assign({}, base, { stacked: true, totals: true, label: 'Poppate al giorno', series: [{ key: 'poppate_seno', name: 'Materno', c: 0 }, { key: 'poppate_formula', name: 'Artificiale', c: 1 }, { key: 'poppate_miste', name: 'Misto', c: 2 }] }));
    barChart($('ch_ml'), Object.assign({}, base, { stacked: true, totals: g.length <= 8, unit: ' ml', label: 'Millilitri al giorno', series: [{ key: 'ml_formula', name: 'Artificiale', c: 1 }, { key: 'ml_seno', name: 'Materno in biberon', c: 0 }] }));
    barChart($('ch_pann'), Object.assign({}, base, { stacked: false, totals: g.length <= 8, label: 'Pipì e cacca al giorno', series: [{ key: 'pipi', name: 'Pipì', c: 3 }, { key: 'cacca', name: 'Cacca', c: 4 }] }));
    renderPeso();
    if (state.fase === 2) renderTummyDash();
    document.querySelectorAll('.lx-sw[data-c]').forEach(s => { s.style.background = C(+s.dataset.c); });
  }
  // Totali e record
  function renderTotali(log) {
    const t = Calcs.totali(log);
    bind('t-dal', t.dal ? dayLong(t.dal) : '·'); bind('t-poppate', int(t.poppate)); bind('t-litri', dec(t.ml / 1000)); bind('t-pannolini', int(t.pannolini));
  }
  function renderRecord(log) {
    const R = Calcs.record(log, state.pesi, state.tummy), quando = r => dayLong(r.data);
    const ore = v => `${Math.floor(v / 60)} h ${pad(v % 60)}`;
    const dm = d => fmtD({ day: 'numeric', month: 'long' }, d);
    const periodo = (a, b) => a.slice(0, 7) === b.slice(0, 7) ? `${dayNum(a)}-${dm(b)}` : `${dm(a)} - ${dm(b)}`;
    const voci = [
      ['pop', 'Poppate in un giorno', R.poppate, r => int(r.v), quando],
      ['pop', 'Latte in un giorno', R.ml, r => int(r.v) + ' ml', quando],
      ['pop', 'Biberon più grande', R.biberon, r => int(r.v) + ' ml', r => `${quando(r)}, alle ${r.ora}`],
      ['altro', 'Notte più lunga', R.notte, r => ore(r.v), r => `${quando(r)}, dalle ${r.da} alle ${r.a}`],
      ['pann', 'Pipì in un giorno', R.pipi, r => int(r.v), quando],
      ['pann', 'Cacche in un giorno', R.cacca, r => int(r.v), quando],
      ['peso', 'Peso più alto', R.peso, r => kg(r.v), quando],
      ['altro', 'Giorni di fila', R.serie, r => int(r.v), r => r.v > 1 ? periodo(r.dal, r.data) : quando(r)]
    ];
    const box = $('rec'); box.replaceChildren();
    voci.forEach(([c, k, r, val, sub]) => {
      const d = document.createElement('div'); d.className = 'lx-tile'; d.dataset.c = c;
      const a = document.createElement('span'); a.className = 'lx-k'; a.textContent = k;
      const n = document.createElement('span'); n.className = 'lx-n'; n.textContent = r ? val(r) : '·';
      const s = document.createElement('span'); s.className = 'lx-s'; s.textContent = r ? sub(r) : 'ancora nessun dato';
      d.append(a, n, s); box.append(d);
    });
  }
  function renderPeso() {
    const tr = Calcs.trendPeso(state.pesi, 14), P = state.pesi;
    const sgn = v => (v >= 0 ? '+' : '−') + int(Math.abs(v));
    $('peso-trend').textContent = tr
      ? `Tendenza: ${sgn(tr.g_giorno)} g al giorno, circa ${sgn(tr.g_giorno * 7)} g a settimana (${tr.n} pesate dal ${dayLong(tr.da.data)}).` + (P.length > 1 ? ` Dalla prima pesata: ${sgn(P[P.length - 1].grammi - P[0].grammi)} g.` : '')
      : P.length ? 'Per la tendenza servono almeno due pesate a un giorno di distanza.' : '';
    pesoChart($('ch_peso'), P, tr);
  }

  function renderTummyDash() {
    const now = adesso(), G = Calcs.tummyGiorni(state.tummy, now.data, 7), tg = targetOggi(now);
    $('tt-media').textContent = G.media == null ? 'La media arriva dopo il primo giorno completo con una sessione.'
      : `In media ${durata(G.media * 60)} al giorno (${G.giorni_media === 1 ? 'un giorno completo' : G.giorni_media + ' giorni completi'}, oggi escluso).`;
    const rows = G.giorni.map(g => ({ data: g.data, min: Math.round(g.minuti) }));
    barChart($('ch_tummy'), { rows, key: 'data', xLab: k => dayShort(k), tipTitle: dayLong, stacked: false, totals: true, unit: ' min', h: 200, target: tg,
      label: 'Minuti di tummy time negli ultimi 7 giorni', series: [{ key: 'min', name: 'Tummy time', c: 6 }] });
  }

  // ---------- scheda Trofei ----------
  const ICONA = { poppate: '🍼', latte: '🥛', notte: '🌙', pannolini: '🧷', peso: '⚖️', diario: '📒', tummy: '🦭' };
  function avanz(T) {
    const f = { ml: v => n1.format(v / 1000) + ' L', ml1: v => int(v) + ' ml', g: v => kg(v), min: v => `${Math.floor(v / 60)} h ${pad(v % 60)}`, '%': v => int(v) + '%', mn: minTxt }[T.u] || int;
    return `${f(T.v)} / ${f(T.n)}`;
  }
  function renderTrofei() {
    // le categorie di una fase successiva (tummy time) si vedono solo da quella fase in poi
    const vis = new Set(Calcs.CATEGORIE.filter(c => !c.fase || c.fase <= state.fase).map(c => c.id));
    const L = state.trofei.filter(t => vis.has(t.cat)), ok = L.filter(t => t.ok);
    $('tro-n').textContent = `${ok.length} trofei su ${L.length}`;
    const ult = ok.slice().sort((a, b) => b.ordine - a.ordine)[0];
    $('tro-ultimo').textContent = !state.pronto ? "L'ultimo: un trofeo qualsiasi, sabato 1 dicembre." // segnaposto lungo come quello vero
      : ult ? `L'ultimo: ${ult.nome}, ${dayLong(ult.data)}.` : 'Si sbloccano da soli, registrando.';
    $('tro-n').closest('.lx-tro-sum').style.setProperty('--bar', 'var(--c3)');
    bar('tro-bar', ok.length, L.length || 1, null);
    const box = $('tro-list'); box.replaceChildren();
    Calcs.CATEGORIE.forEach(c => {
      const T = L.filter(t => t.cat === c.id); if (!T.length) return;
      const sec = document.createElement('div'); sec.className = 'lx-sec';
      const h = document.createElement('h2'); h.textContent = `${c.nome} `; const n = document.createElement('span'); n.className = 'lx-tro-cnt'; n.textContent = `${T.filter(t => t.ok).length}/${T.length}`; h.append(n);
      sec.append(h);
      const grid = document.createElement('div'); grid.className = 'lx-tros';
      T.forEach(t => {
        const d = document.createElement('div'); d.className = 'lx-tro' + (t.ok ? ' lx-got' : ''); d.dataset.c = c.c;
        const i = document.createElement('span'); i.className = 'lx-tro-i'; i.setAttribute('aria-hidden', 'true'); i.textContent = t.ok ? ICONA[t.cat] : '🔒';
        const b = document.createElement('b'); b.textContent = t.ok ? t.nome : '? ? ?';
        const p = document.createElement('span'); p.className = 'lx-tro-d'; p.textContent = t.desc;
        d.append(i, b, p);
        if (t.ok) { const s = document.createElement('span'); s.className = 'lx-tro-q'; s.textContent = 'Sbloccato ' + dayLong(t.data); d.append(s); }
        else {
          const q = document.createElement('span'); q.className = 'lx-tro-q'; q.textContent = avanz(t);
          const br = document.createElement('div'); br.className = 'lx-bar lx-bar-s'; br.setAttribute('aria-hidden', 'true');
          const f = document.createElement('i'); f.className = 'lx-bar-f'; f.style.width = Math.min(100, t.v / t.n * 100) + '%'; br.append(f);
          d.append(br, q);
        }
        d.setAttribute('aria-label', `${t.ok ? t.nome : 'Trofeo segreto'}. ${t.desc} ${t.ok ? 'Sbloccato ' + dayLong(t.data) : 'Ancora da sbloccare: ' + avanz(t)}.`);
        grid.append(d);
      });
      box.append(sec, grid);
    });
  }

  // Popup del trofeo: dopo un salvataggio, mostra uno per uno i trofei che prima non c'erano
  const coda = [];
  function festeggia(prima) {
    state.trofei.filter(t => t.ok && !prima.has(t.id)).forEach(t => coda.push(t));
    if (coda.length && $('win').hidden) prossimo();
  }
  function prossimo() {
    const t = coda.shift(), w = $('win');
    if (!t) { w.hidden = true; return; }
    const c = Calcs.CATEGORIE.find(x => x.id === t.cat);
    w.dataset.c = c ? c.c : 'pop';
    $('win-t').textContent = t.nome; $('win-d').textContent = t.desc;
    w.hidden = false; w.classList.remove('lx-pop'); void w.offsetWidth; w.classList.add('lx-pop');
    $('win-ok').textContent = coda.length ? `Evviva! (${coda.length} ${coda.length === 1 ? 'altro' : 'altri'})` : 'Evviva!';
    $('win-ok').focus();
  }
  $('win-ok').addEventListener('click', prossimo);
  $('win').addEventListener('click', e => { if (e.target === $('win')) prossimo(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('win').hidden) prossimo(); });
  const sbloccati = () => new Set(state.trofei.filter(t => t.ok).map(t => t.id));

  // Trofei: quelli calcolati dai dati, più quelli già registrati nella scheda Trofei (restano anche se i dati cambiano)
  function calcolaTrofei() {
    const R = state.registrati || new Map();
    return Calcs.trofei(state.data ? state.data.log : [], state.pesi, state.tummy).map(t => {
      if (!R.has(t.id)) return t;
      return Object.assign(t, { ok: true, data: R.get(t.id) || t.data, v: t.n });
    });
  }
  function render() { state.trofei = calcolaTrofei(); renderRegistra(); renderDash(); renderTrofei(); }

  // ---------- dati ----------
  const conTs = x => Object.assign({}, x, { ts: Calcs.fromEvents([{ data: x.data, ora: x.ora }])[0].ts });
  async function load() {
    let evs, pesi, reg, tummy, imp;
    const forse = (p, cosa) => call(p).catch(e => { console.warn(cosa + ' non caricati:', e.message); return null; });
    try { [evs, pesi, reg, tummy, imp] = await Promise.all([call('/api/events'), forse('/api/pesi', 'Pesi'), forse('/api/trofei', 'Trofei'),
      forse('/api/tummy', 'Tummy time'), forse('/api/impostazioni', 'Impostazioni')]); }
    catch (e) { $('foot').textContent = 'Dati non aggiornati: ' + e.message; caricato(); return; }
    if (reg) state.registrati = new Map(reg.map(t => [t.id, t.data]));
    if (pesi) state.pesi = pesi.map(conTs).sort((a, b) => a.ts - b.ts);
    if (tummy) state.tummy = tummy.map(conTs).sort((a, b) => a.ts - b.ts);
    if (imp) state.imp = imp;
    if (state.imp) applicaFase(Calcs.fase(state.imp, adesso().data));
    const log = Calcs.fromEvents(evs);
    state.data = log.length ? Calcs.allFromLog(log, adesso().data) : null;
    $('foot').textContent = 'Aggiornato alle ' + new Date().toLocaleTimeString('it', { hour: '2-digit', minute: '2-digit' }) + '. Si aggiorna da solo ogni minuto.';
    state.pronto = true; render(); caricato();
    registra();
  }
  // Scheletro e avatar che pulsa solo al primo caricamento: gli aggiornamenti di ogni minuto non fanno sfarfallare la pagina
  function caricato() { const a = $('app'); a.classList.remove('lx-loading'); a.removeAttribute('aria-busy'); }

  // Scrive nella scheda Trofei quelli sbloccati che non ci sono ancora. Solo se la scheda è stata letta:
  // senza sapere cosa c'è già, non si scrive nulla.
  let registrando = false;
  async function registra() {
    if (!state.registrati || registrando) return;
    const nuovi = state.trofei.filter(t => t.ok && !state.registrati.has(t.id)).map(t => ({ id: t.id, data: t.data }));
    if (!nuovi.length) return;
    registrando = true;
    try { const r = await call('/api/trofei', 'POST', { trofei: nuovi }); state.registrati = new Map(r.trofei.map(t => [t.id, t.data])); }
    catch (e) { console.warn('Trofei non registrati:', e.message); }
    finally { registrando = false; }
  }

  // ---------- modulo di registrazione ----------
  const dlg = $('dlg'), form = $('f');
  const radio = (name, v) => { if (v === undefined) { const c = form.querySelector(`input[name="${name}"]:checked`); return c ? c.value : ''; } form.querySelectorAll(`input[name="${name}"]`).forEach(i => { i.checked = i.value === String(v); }); };
  const mlVisible = () => { const was = $('ml-box').hidden; $('ml-box').hidden = radio('latte') === 'Coccola'; if (was && !$('ml-box').hidden) wheel.place(); };
  // Salva si accende solo quando c'è il dato che serve: ml per l'artificiale, grammi per il peso.
  // Il materno senza ml resta valido (è il seno), la coccola non ha ml.
  const inRange = el => el.value !== '' && Number(el.value) >= Number(el.min) && Number(el.value) <= Number(el.max);
  function canSave() {
    if (state.group === 'Peso') return inRange($('f-grammi'));
    if (state.group === 'Tummy') { const v = secDa($('f-tmin'), $('f-tsec')); return v >= 1 && v <= 7200; }
    if (state.group === 'Poppata' && radio('latte') === 'Artificiale') return Number($('f-ml').value) > 0;
    return true;
  }
  // Data e ora nel futuro (oltre 5 minuti): quasi sempre una voce di dopo mezzanotte rimasta sul giorno di oggi.
  // Solo un avviso con la correzione a un tocco: non blocca il salvataggio.
  function futuro() {
    const d = $('f-data').value, o = $('f-ora').value;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d), h = /^(\d{2}):(\d{2})$/.exec(o);
    $('f-futuro').hidden = !(m && h && Date.UTC(+m[1], m[2] - 1, +m[3], +h[1], +h[2]) / 60000 > adesso().ts + 5);
  }
  $('f-ieri').addEventListener('click', () => {
    const d = new Date($('f-data').value + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1);
    $('f-data').value = d.toISOString().slice(0, 10); syncForm();
  });
  function syncForm() { $('f-save').disabled = !canSave(); futuro(); }

  // Rotella dei ml: una tacca ogni 10 ml, il valore è quella sotto l'indicatore centrale.
  // Scorre in modo nativo (inerzia e aggancio con scroll-snap); il valore cambia solo quando la muove una persona,
  // così un valore fuori passo (75, da un import) resta com'è finché non la tocchi.
  const ML_STEP = 10, ML_MAX = 300, ML_TICK = 16;
  const wheel = (function () {
    const el = $('ml-wheel'), track = $('ml-track'), out = $('ml-val'), inp = $('f-ml');
    let max = 0, mano = false;
    const vuoto = () => radio('latte') === 'Materno' ? 'al seno' : '0 ml';
    function show(v) {
      out.innerHTML = v > 0 ? `${int(v)} <small>ml</small>` : `<small>${vuoto()}</small>`;
      el.setAttribute('aria-valuenow', v); el.setAttribute('aria-valuetext', v > 0 ? `${v} millilitri` : vuoto());
    }
    function build(top) {
      if (top === max) return;
      max = top; const kids = [document.createElement('i')];
      for (let v = 0; v <= max; v += ML_STEP) { const b = document.createElement('b'); if (v % 50 === 0) b.dataset.n = v; kids.push(b); }
      kids.push(document.createElement('i'));
      track.replaceChildren(...kids); el.setAttribute('aria-valuemax', max);
    }
    // posiziona la rotella sul valore del campo; va chiamata quando è visibile (dentro un dialog chiuso non ha misure)
    function place(smooth) {
      const pad = Math.max(0, (el.clientWidth - ML_TICK) / 2);
      track.firstChild.style.width = track.lastChild.style.width = pad + 'px';
      const behavior = smooth && !matchMedia('(prefers-reduced-motion:reduce)').matches ? 'smooth' : 'auto';
      el.scrollTo({ left: Number(inp.value || 0) / ML_STEP * ML_TICK, behavior });
    }
    function set(v, smooth) {
      v = Math.max(0, Math.round(Number(v) || 0)); build(Math.max(ML_MAX, Math.ceil(v / ML_STEP) * ML_STEP));
      inp.value = v; mano = false; show(v); place(smooth); syncForm();
    }
    const tocca = () => { mano = true; };
    ['pointerdown', 'touchstart'].forEach(t => el.addEventListener(t, tocca, { passive: true }));
    // con il mouse: trascinare e rotellina verticale fanno scorrere in orizzontale
    el.addEventListener('wheel', e => { mano = true; if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); el.scrollBy({ left: e.deltaY }); } }, { passive: false });
    let x0 = null;
    el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; x0 = e.clientX; el.setPointerCapture(e.pointerId); el.style.scrollSnapType = 'none'; });
    el.addEventListener('pointermove', e => { if (x0 == null) return; el.scrollLeft -= e.clientX - x0; x0 = e.clientX; });
    const lascia = () => { if (x0 == null) return; x0 = null; el.style.scrollSnapType = ''; el.scrollTo({ left: Math.round(el.scrollLeft / ML_TICK) * ML_TICK, behavior: 'smooth' }); };
    el.addEventListener('pointerup', lascia); el.addEventListener('pointercancel', lascia);
    el.addEventListener('scroll', () => {
      if (!mano) return;
      const v = Math.min(max, Math.max(0, Math.round(el.scrollLeft / ML_TICK) * ML_STEP));
      if (v !== Number(inp.value)) { inp.value = v; show(v); syncForm(); }
    }, { passive: true });
    el.addEventListener('keydown', e => {
      const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 5, PageDown: -5 }[e.key];
      if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); set(e.key === 'Home' ? 0 : max, true); return; }
      if (!d) return;
      e.preventDefault();
      const cur = Math.round(Number(inp.value || 0) / ML_STEP) * ML_STEP;
      set(Math.min(max, Math.max(0, cur + d * ML_STEP)), true);
    });
    addEventListener('resize', () => { if (dlg.open && !$('ml-box').hidden) place(); });
    return { set, place, refresh: () => show(Number(inp.value || 0)) };
  })();
  // L'ultimo valore usato per quel tipo di latte, preso dal diario (così vale su ogni telefono).
  // Senza storia: 80 ml per l'artificiale, "al seno" per il materno.
  function mlRicordato(latte) {
    const p = (state.data ? state.data.log : []).filter(r => r.evento === 'Poppata' && r.latte === latte).pop();
    if (p) return Math.round((p.ml || 0) / ML_STEP) * ML_STEP;
    return latte === 'Artificiale' ? 80 : 0;
  }

  // minuti + secondi dai due campi (vuoti = 0)
  const secDa = (m, s) => Math.round((Number(m.value) || 0) * 60 + (Number(s.value) || 0));
  const metti = (m, s, sec) => { m.value = Math.floor(sec / 60); s.value = sec % 60; };
  function openForm(kind, ev) {
    const group = ['Poppata', 'Pannolino', 'Peso', 'Tummy'].includes(kind) ? kind : 'Altro';
    state.editing = ev || null; state.group = group;
    form.querySelectorAll('[data-ev]').forEach(d => { d.hidden = d.dataset.ev !== group; });
    dlg.dataset.c = { Poppata: 'pop', Pannolino: 'pann', Peso: 'peso', Tummy: 'tummy', Altro: 'altro' }[group];
    $('dlg-t').textContent = (ev ? 'Modifica: ' : '') + { Poppata: 'Poppata', Pannolino: 'Pannolino', Peso: 'Peso', Tummy: 'Tummy time', Altro: 'Altro evento' }[group];
    const now = adesso();
    $('f-data').value = ev ? ev.data : now.data; $('f-ora').value = ev ? ev.ora : now.ora;
    $('f-nota').value = ev ? ev.nota : '';
    radio('pipi', ev ? Math.min(1, ev.pipi) : 0); radio('cacca', ev ? Math.min(1, ev.cacca) : 0);
    const log = state.data ? state.data.log : [];
    const lastP = log.filter(r => r.evento === 'Poppata' && r.latte !== 'Coccola').pop();
    radio('latte', ev && ev.latte ? ev.latte : (lastP ? lastP.latte : 'Materno'));
    radio('tipo', ev && group === 'Altro' ? ev.evento : 'Altro');
    const lastPe = state.pesi[state.pesi.length - 1];
    $('f-grammi').value = ev && ev.grammi ? ev.grammi : ''; $('f-grammi').placeholder = lastPe ? `ultimo: ${lastPe.grammi}` : 'es. 3450'; grammiKg();
    if (group === 'Tummy') { metti($('f-tmin'), $('f-tsec'), ev ? ev.secondi : 0); if (!ev) { $('f-tmin').value = ''; $('f-tsec').value = ''; } radio('reaz', ev ? ev.reazione : ''); }
    $('ml-box').hidden = radio('latte') === 'Coccola';
    $('f-ml').value = ev ? (ev.ml > 0 ? ev.ml : 0) : mlRicordato(radio('latte'));
    $('f-err').hidden = true; $('f-del').hidden = !ev; syncForm(); wheel.refresh();
    // Il fuoco va sul titolo, non sul primo campo: su iOS il fuoco sulla data aprirebbe subito il selettore.
    // Data, ora e gli altri campi si aprono solo quando li tocchi.
    dlg.showModal();
    if (group === 'Poppata') wheel.set($('f-ml').value);
    $('dlg-t').focus({ preventScroll: true });
    entra();
  }

  function grammiKg() { const v = Number($('f-grammi').value); $('f-grammi-kg').textContent = v >= 500 ? `= ${kg(v)}` : 'Ad esempio 3450 per 3,45 kg.'; }
  $('f-grammi').addEventListener('input', grammiKg);
  form.addEventListener('change', e => {
    // cambiando tipo di latte in una registrazione nuova, la rotella va sull'ultimo valore di quel tipo
    if (e.target.name === 'latte' && !state.editing && e.target.value !== 'Coccola') $('f-ml').value = mlRicordato(e.target.value);
    mlVisible(); syncForm();
    if (e.target.name === 'latte') wheel.set($('f-ml').value);
  });
  form.addEventListener('input', syncForm);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const g = state.group, ed = state.editing;
    const b = { data: $('f-data').value, ora: $('f-ora').value, evento: g === 'Altro' ? radio('tipo') : g, nota: $('f-nota').value };
    const api = g === 'Peso' ? '/api/pesi' : g === 'Tummy' ? '/api/tummy' : '/api/events';
    if (g === 'Peso') { delete b.evento; b.grammi = $('f-grammi').value === '' ? 0 : Number($('f-grammi').value); }
    if (g === 'Tummy') { delete b.evento; b.secondi = secDa($('f-tmin'), $('f-tsec')); b.reazione = radio('reaz'); }
    if (g === 'Pannolino') {
      // un conteggio oltre 1 (registrato prima, o arrivato da un import) resta com'è se resta su "Sì"
      const keep = (k) => ed && ed[k] > 1 && radio(k) === '1' ? ed[k] : Number(radio(k));
      b.pipi = keep('pipi'); b.cacca = keep('cacca');
    }
    if (g === 'Poppata') { b.latte = radio('latte'); b.ml = b.latte === 'Coccola' ? 0 : Number($('f-ml').value) || 0; b.fine = ed && ed.fine ? ed.fine : ''; } // il campo non è più nel modulo: un'ora di fine già salvata resta
    const err = $('f-err'); err.hidden = true; $('f-save').disabled = true;
    try {
      await call(ed ? api + '?id=' + encodeURIComponent(ed.id) : api, ed ? 'PUT' : 'POST', b);
      const prima = sbloccati();
      dlg.close(); toast(ed ? 'Modificato' : 'Registrato'); await load(); festeggia(prima);
    } catch (x) { err.textContent = x.message; err.hidden = false; $('f-save').disabled = !canSave(); }
  });
  $('f-cancel').addEventListener('click', () => dlg.close());
  // Entrata del modulo: su telefono sale dal basso (si chiude trascinandolo in giù), su schermo largo compare al centro.
  // Animazione Web (WAAPI): non tocca lo stile in linea usato dalla maniglia.
  function entra() {
    if (!dlg.animate || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    const largo = matchMedia('(min-width:560px)').matches;
    dlg.animate(largo ? [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }] : [{ transform: 'translateY(100%)' }, { transform: 'none' }],
      { duration: largo ? 200 : 280, easing: largo ? 'cubic-bezier(.23,1,.32,1)' : 'cubic-bezier(.32,.72,0,1)' });
    try { dlg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease', pseudoElement: '::backdrop' }); } catch (e) { /* browser senza animazione dello sfondo */ }
  }
  // Maniglia del foglio: trascinata in giù oltre una soglia (o con un colpo veloce) chiude, toccata chiude, altrimenti torna su.
  (function grab() {
    const h = $('dlg-grab'); let y0 = null, t0 = 0, dy = 0;
    const set = v => { dlg.style.transform = v ? `translateY(${v}px)` : ''; };
    h.addEventListener('pointerdown', e => { y0 = e.clientY; t0 = e.timeStamp; dy = 0; h.setPointerCapture(e.pointerId); dlg.classList.remove('lx-anim'); dlg.classList.add('lx-drag'); });
    h.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); set(dy); });
    const end = e => {
      if (y0 == null) return;
      const fast = dy > 30 && dy / Math.max(1, e.timeStamp - t0) > .5;
      y0 = null; dlg.classList.remove('lx-drag'); dlg.classList.add('lx-anim');
      if (e.type === 'pointercancel' || (dy > 4 && dy < 100 && !fast)) { set(0); return; }
      set(dlg.offsetHeight);
      setTimeout(() => dlg.close(), matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 200);
    };
    h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
    h.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); dlg.close(); } });
    dlg.addEventListener('close', () => { dlg.classList.remove('lx-anim', 'lx-drag'); set(0); });
  })();
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  $('f-del').addEventListener('click', async () => {
    const ed = state.editing; if (!ed || !confirm(`Eliminare "${descr(ed)}" delle ${ed.ora}?`)) return;
    try { await call(apiOf(ed) + '?id=' + encodeURIComponent(ed.id), 'DELETE'); dlg.close(); toast('Eliminato'); await load(); }
    catch (x) { const err = $('f-err'); err.textContent = x.message; err.hidden = false; }
  });
  document.querySelectorAll('[data-new]').forEach(b => b.addEventListener('click', () => openForm(b.dataset.new)));
  $('tt-mano').addEventListener('click', () => openForm('Tummy'));
  $('more').addEventListener('click', () => { state.shown += 7; renderRegistra(); });

  // ---------- timer del tummy time ----------
  // Vive solo su questo telefono (localStorage): { inizio: ms del tratto in corso, null se in pausa; acc: ms dei tratti chiusi; data, ora di inizio }.
  // Conta dagli orari, non dai tick: resta giusto con lo schermo spento o la pagina ricaricata.
  const TT_KEY = 'diario-tummy', TT_MIN = 10, TT_MAX = 7200;
  const crono = (function () {
    let st = null, tick = null, ultima = null, reaz = '';
    try { st = JSON.parse(localStorage.getItem(TT_KEY) || 'null'); } catch (e) { st = null; }
    const salva = () => { try { if (st) localStorage.setItem(TT_KEY, JSON.stringify(st)); else localStorage.removeItem(TT_KEY); } catch (e) { /* senza memoria il timer vale finché la pagina resta aperta */ } };
    const ms = () => (st ? st.acc + (st.inizio ? Date.now() - st.inizio : 0) : 0);
    const fmt = sec => { const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return (h ? `${h}:${pad(m)}` : m) + ':' + pad(sec % 60); };
    const aggiorna = () => { $('tt-time').textContent = fmt(Math.floor(ms() / 1000)); };
    function mostra() {
      $('tt').hidden = !st && !ultima;
      $('tt-run').hidden = !st; $('tt-dopo').hidden = !!st || !ultima;
      if (st) {
        aggiorna();
        $('tt-k').textContent = st.inizio ? `Tummy time in corso, iniziato alle ${st.ora}` : 'In pausa';
        $('tt-pausa').textContent = st.inizio ? 'Pausa' : 'Riprendi';
      }
      clearInterval(tick); tick = null;
      if (st && st.inizio && !document.hidden) tick = setInterval(aggiorna, 1000);
    }
    const chips = () => document.querySelectorAll('.lx-chip[data-r]').forEach(b => { const on = b.dataset.r === reaz; b.classList.toggle('lx-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    const dopo = () => { mostra(); renderTummyOggi(adesso()); };
    function start() {
      if (st) { $('tt').scrollIntoView({ block: 'nearest' }); return; }
      const n = adesso(); ultima = null;
      st = { inizio: Date.now(), acc: 0, data: n.data, ora: n.ora }; salva(); dopo();
    }
    function pausa() {
      if (!st) return;
      if (st.inizio) { st.acc += Date.now() - st.inizio; st.inizio = null; } else st.inizio = Date.now();
      salva(); dopo();
    }
    async function fine() {
      if (!st) return;
      const sec = Math.round(ms() / 1000);
      if (sec < TT_MIN) { st = null; salva(); dopo(); toast('Meno di 10 secondi: non salvata'); return; }
      // il tempo si ferma mentre salva: se non riesce resta in pausa e si può riprovare
      if (st.inizio) { st.acc += Date.now() - st.inizio; st.inizio = null; salva(); }
      $('tt-fine').disabled = true;
      try {
        const prima = sbloccati();
        const t = await call('/api/tummy', 'POST', { data: st.data, ora: st.ora, secondi: Math.min(TT_MAX, sec), reazione: '', nota: '' });
        st = null; salva(); ultima = t; reaz = ''; chips();
        metti($('tt-min'), $('tt-sec'), t.secondi); $('tt-nota').value = '';
        $('tt-salvata').textContent = `Salvata: ${durata(t.secondi)}, dalle ${t.ora}. ` + (sec > TT_MAX ? 'Più di due ore? Correggi la durata.' : 'Se serve, correggi la durata.');
        mostra(); toast('Tummy time registrato'); await load(); festeggia(prima);
      } catch (x) { mostra(); toast(x.message); }
      finally { $('tt-fine').disabled = false; }
    }
    async function fatto() {
      const t = ultima; if (!t) return;
      const sec = secDa($('tt-min'), $('tt-sec')), nota = $('tt-nota').value.trim();
      if (!(sec >= 1 && sec <= TT_MAX)) { toast('La durata va da 1 secondo a 120 minuti'); return; }
      const prima = sbloccati();
      if (sec !== t.secondi || reaz !== t.reazione || nota !== t.nota) {
        try { await call('/api/tummy?id=' + encodeURIComponent(t.id), 'PUT', { data: t.data, ora: t.ora, secondi: sec, reazione: reaz, nota }); toast('Aggiornata'); }
        catch (x) { toast(x.message); return; }
      }
      ultima = null; mostra(); await load(); festeggia(prima);
    }
    $('tt-go').addEventListener('click', start);
    $('tt-pausa').addEventListener('click', pausa);
    $('tt-fine').addEventListener('click', fine);
    $('tt-fatto').addEventListener('click', fatto);
    $('tt-annulla').addEventListener('click', () => { if (st && confirm('Annullare questa sessione senza salvarla?')) { st = null; salva(); dopo(); } });
    document.querySelectorAll('.lx-chip[data-r]').forEach(b => b.addEventListener('click', () => { reaz = reaz === b.dataset.r ? '' : b.dataset.r; chips(); }));
    document.addEventListener('visibilitychange', mostra);
    return { mostra, secondi: () => Math.floor(ms() / 1000), attivo: () => !!st, inPausa: () => !!st && !st.inizio };
  })();

  // ---------- schede ----------
  function showTab(name) {
    state.tab = name;
    document.querySelectorAll('.lx-tab').forEach(t => { const on = t.dataset.tab === name; t.classList.toggle('lx-on', on); t.setAttribute('aria-selected', on ? 'true' : 'false'); });
    ['registra', 'dashboard', 'trofei'].forEach(k => { $('p-' + k).hidden = name !== k; });
    // La pillola bianca scorre sotto il tab scelto; la prima volta si posiziona senza animazione
    const i = ['registra', 'dashboard', 'trofei'].indexOf(name), tabs = document.querySelector('.lx-tabs');
    $('tab-pill').style.transform = `translateX(calc(${i} * (100% + 4px)))`;
    if (!tabs.classList.contains('lx-ready')) requestAnimationFrame(() => requestAnimationFrame(() => tabs.classList.add('lx-ready')));
    try { localStorage.setItem('diario-tab', name); } catch (e) { /* senza memoria locale va bene lo stesso */ }
    renderDash();
  }
  document.querySelectorAll('.lx-tab').forEach(t => t.addEventListener('click', () => showTab(t.dataset.tab)));
  document.querySelectorAll('.lx-chip[data-m]').forEach(b => b.addEventListener('click', () => {
    state.metric = b.dataset.m;
    document.querySelectorAll('.lx-chip[data-m]').forEach(x => { const on = x === b; x.classList.toggle('lx-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    renderDash();
  }));
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(renderDash, 150); });

  // ---------- import, logout ----------
  $('imp-go').addEventListener('click', async () => {
    const f = $('imp-file').files[0], msg = $('imp-msg'), rep = $('imp-replace').checked;
    if (!f) { msg.textContent = 'Scegli prima un file.'; return; }
    if (rep && !confirm('Cancello TUTTI i dati attuali, comprese le registrazioni fatte dal sito, e li sostituisco con il file. Procedo?')) return;
    msg.textContent = 'Importazione in corso…';
    try {
      const r = await call('/api/import', 'POST', { csv: await f.text(), modo: rep ? 'sostituisci' : 'aggiungi' });
      msg.textContent = `Fatto: ${r.importati} eventi nel file, ${r.nuovi} aggiunti, ${r.totale} in archivio.`;
      $('imp-file').value = ''; $('imp-replace').checked = false; await load();
    } catch (x) { msg.textContent = x.message; }
  });
  $('logout').addEventListener('click', async () => { try { await call('/api/session', 'DELETE'); } finally { showLogin(); } });

  // Su iOS :active scatta solo se la pagina ascolta il tocco
  document.addEventListener('touchstart', () => {}, { passive: true });

  // ---------- accesso ----------
  let timer;
  function showLogin() { clearInterval(timer); if (dlg.open) dlg.close(); $('app').hidden = true; $('login').hidden = false; $('pw').value = ''; $('pw').focus(); }
  function showApp() {
    $('login').hidden = true; $('app').hidden = false;
    let tab = 'registra'; try { tab = localStorage.getItem('diario-tab') || tab; } catch (e) { /* idem */ }
    showTab(['dashboard', 'trofei'].includes(tab) ? tab : 'registra');
    crono.mostra();
    // trofei tutti bloccati come scheletro: la scheda ha già la sua forma mentre arrivano i dati
    if (!state.pronto) { state.trofei = calcolaTrofei(); renderTrofei(); }
    load(); clearInterval(timer); timer = setInterval(load, 60000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('app').hidden) load(); });
  $('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('login-err'); err.hidden = true;
    try { await call('/api/session', 'POST', { password: $('pw').value }); showApp(); }
    catch (x) { err.textContent = x.message; err.hidden = false; }
  });
  call('/api/session').then(s => (s && s.ok ? showApp() : showLogin())).catch(showLogin);
})();

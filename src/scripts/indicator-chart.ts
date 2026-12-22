// 経済指標のページの、折れ線グラフと表（外部のライブラリは使わず SVG を直接描く）。
// データはページに埋め込んだ JSON（src/components/IndicatorChart.astro）から読む。
//   比べる（compare）……… 1つの指標を、選んだ国どうしで比べる
//   1か国（country）……… 1つの国の、複数の指標を重ねて見る（単位がそろう指標のページだけ）

interface Indicator { key: string; label: string; unit: 'usd' | 'usdpc' | 'pct' | 'people'; note: string; digits?: number; data: Record<string, (number | null)[]> }
interface Dataset { source: string; sourceUrl: string; frequency: 'year' | 'month'; fetched: string; periods: string[]; countries: { code: string; name: string }[]; indicators: Indicator[] }
interface Options { defaults: string[]; country: string; countryView: boolean; startView: 'compare' | 'country'; percentOf: string; log: boolean; csvName: string }

const PALETTE = 8; // 同時に選べる国の数（色の数）
const SVGNS = 'http://www.w3.org/2000/svg';

for (const root of document.querySelectorAll<HTMLElement>('[data-ind]')) init(root);

function init(root: HTMLElement) {
  const data: Dataset = JSON.parse(root.querySelector('.ind-data')!.textContent!);
  const opt: Options = JSON.parse(root.querySelector('.ind-opts')!.textContent!);
  const monthly = data.frequency === 'month';
  const names = new Map(data.countries.map((c) => [c.code, c.name]));
  const ranges: [string, number][] = monthly ? [['3年', 36], ['10年', 120], ['全期間', 0]] : [['10年', 10], ['20年', 20], ['全期間', 0]];

  // 選んだ国 → 色の番号（1〜8）。選んでいる間は色が変わらない。
  const colors = new Map<string, number>();
  const pick = (code: string) => {
    const used = new Set(colors.values());
    for (let i = 1; i <= PALETTE; i++) if (!used.has(i)) { colors.set(code, i); return; }
  };
  opt.defaults.filter((c) => names.has(c)).forEach(pick);

  const state = { view: (opt.countryView ? opt.startView : 'compare') as 'compare' | 'country', ind: data.indicators[0].key, country: opt.country, range: monthly ? 120 : 0, log: false };
  const ind = () => data.indicators.find((i) => i.key === state.ind)!;

  // ---- 操作部品 ----
  const tabs = root.querySelector<HTMLElement>('.ind-tabs')!;
  const views = root.querySelector<HTMLElement>('.ind-views')!;
  const rangeBox = root.querySelector<HTMLElement>('.ind-ranges')!;
  const logBox = root.querySelector<HTMLInputElement>('.ind-log input')!;
  const chips = root.querySelector<HTMLElement>('.ind-countries')!;
  const svg = root.querySelector<SVGSVGElement>('.ind-chart svg')!;
  const tip = root.querySelector<HTMLElement>('.ind-tip')!;
  const caption = root.querySelector<HTMLElement>('.ind-caption')!;
  const table = root.querySelector<HTMLTableElement>('.ind-table')!;

  const button = (label: string, pressed: boolean, onClick: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.setAttribute('aria-pressed', String(pressed));
    b.addEventListener('click', onClick);
    return b;
  };

  function controls() {
    tabs.replaceChildren(...(state.view === 'compare' ? data.indicators.map((i) => button(i.label, i.key === state.ind, () => { state.ind = i.key; render(); })) : []));
    tabs.hidden = state.view !== 'compare';
    views.hidden = !opt.countryView;
    views.replaceChildren(
      button('国を比べる', state.view === 'compare', () => { state.view = 'compare'; render(); }),
      button('1か国で見る', state.view === 'country', () => { state.view = 'country'; render(); }),
    );
    rangeBox.replaceChildren(...ranges.map(([label, n]) => button(label, state.range === n, () => { state.range = n; render(); })));
    const canLog = opt.log && state.view === 'compare' && ind().unit !== 'pct';
    logBox.closest<HTMLElement>('.ind-log')!.hidden = !canLog;
    if (!canLog) state.log = false;
    logBox.checked = state.log;

    const full = colors.size >= PALETTE;
    chips.replaceChildren(...data.countries.map((c) => {
      const on = state.view === 'compare' ? colors.has(c.code) : state.country === c.code;
      const b = button(c.name, on, () => {
        if (state.view === 'country') state.country = c.code;
        else if (colors.has(c.code)) colors.delete(c.code);
        else pick(c.code);
        render();
      });
      if (state.view === 'compare' && on) b.style.setProperty('--chip', `var(--s${colors.get(c.code)})`);
      if (state.view === 'compare' && !on && full) { b.disabled = true; b.title = `同時に選べるのは ${PALETTE} か国までです`; }
      return b;
    }));
  }
  logBox.addEventListener('change', () => { state.log = logBox.checked; render(); });

  // ---- 描く線 ----
  interface Line { id: string; label: string; color: string; values: (number | null)[]; unit: Indicator['unit']; digits: number }
  function lines(): Line[] {
    if (state.view === 'country') {
      return data.indicators.map((i, k) => ({ id: i.key, label: i.label, color: `var(--s${k + 1})`, values: i.data[state.country], unit: i.unit, digits: i.digits ?? 1 }));
    }
    const i = ind();
    return data.countries.filter((c) => colors.has(c.code)).map((c) => ({ id: c.code, label: c.name, color: `var(--s${colors.get(c.code)})`, values: i.data[c.code], unit: i.unit, digits: i.digits ?? 1 }));
  }

  function window_(): [number, number] {
    // 表示している指標（1か国で見るときはその国の全指標）で、最後に値のある時点までを右端にする
    let last = data.periods.length - 1;
    const all = state.view === 'compare' ? Object.values(ind().data) : data.indicators.map((i) => i.data[state.country]);
    while (last > 0 && all.every((v) => v[last] == null)) last--;
    const first = state.range ? Math.max(0, last - state.range + 1) : 0;
    return [first, last];
  }

  // ---- グラフ ----
  function chart() {
    const ls = lines();
    const [i0, i1] = window_();
    const W = svg.clientWidth || 720;
    const H = W < 560 ? 260 : 360;
    const m = { l: 58, r: 14, t: 14, b: 28 };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('height', String(H));
    svg.replaceChildren();

    const unit = ls[0]?.unit ?? ind().unit;
    const log = state.log;
    const vals = ls.flatMap((l) => l.values.slice(i0, i1 + 1)).filter((v): v is number => v != null && (!log || v > 0));
    if (!vals.length) {
      text(W / 2, H / 2, state.view === 'compare' && !ls.length ? '国を選んでください' : 'この期間の値はありません', 'ind-empty', 'middle');
      return { ls, i0, i1, x: () => 0, m, W, H };
    }
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (!log && unit === 'pct') { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (!log && unit !== 'pct') lo = 0;
    const ticks = log ? logTicks(lo, hi) : niceTicks(lo, hi);
    if (!log) { lo = Math.min(lo, ticks[0]); hi = Math.max(hi, ticks[ticks.length - 1]); }
    const f = (v: number) => (log ? Math.log10(v) : v);
    const [flo, fhi] = log ? [Math.log10(lo) - 0.02, Math.log10(hi) + 0.02] : [lo, hi];
    const x = (i: number) => m.l + (i1 === i0 ? 0 : ((i - i0) / (i1 - i0)) * (W - m.l - m.r));
    const y = (v: number) => m.t + (1 - (f(v) - flo) / (fhi - flo || 1)) * (H - m.t - m.b);

    // 目盛
    for (const t of ticks) {
      if (log && (t < lo * 0.999 || t > hi * 1.001)) continue;
      line(m.l, y(t), W - m.r, y(t), t === 0 ? 'ind-zero' : 'ind-grid');
      text(m.l - 8, y(t) + 4, axisFmt(t, unit), 'ind-axis', 'end');
    }
    for (const i of xTicks(i0, i1)) {
      line(x(i), H - m.b, x(i), H - m.b + 4, 'ind-grid');
      text(x(i), H - m.b + 18, data.periods[i].slice(0, 4), 'ind-axis', 'middle');
    }
    // 線
    for (const l of ls) {
      let d = '';
      let pen = false;
      for (let i = i0; i <= i1; i++) {
        const v = l.values[i];
        if (v == null || (log && v <= 0)) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      }
      const p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', 'ind-line');
      p.style.stroke = l.color;
      svg.append(p);
    }
    // なぞったときの縦線と点
    const guide = line(0, m.t, 0, H - m.b, 'ind-guide');
    guide.style.display = 'none';
    const dots = ls.map((l) => {
      const c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('r', '3.5');
      c.setAttribute('class', 'ind-dot');
      c.style.fill = l.color;
      c.style.display = 'none';
      svg.append(c);
      return c;
    });

    const at = (ev: PointerEvent) => {
      const r = svg.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * W;
      return Math.max(i0, Math.min(i1, Math.round(i0 + ((px - m.l) / (W - m.l - m.r)) * (i1 - i0))));
    };
    svg.onpointermove = (ev) => {
      const i = at(ev);
      guide.style.display = '';
      guide.setAttribute('x1', String(x(i)));
      guide.setAttribute('x2', String(x(i)));
      const rows = ls.map((l, k) => {
        const v = l.values[i];
        const dot = dots[k];
        if (v == null || (log && v <= 0)) { dot.style.display = 'none'; return null; }
        dot.style.display = '';
        dot.setAttribute('cx', String(x(i)));
        dot.setAttribute('cy', String(y(v)));
        return { l, v };
      }).filter((r): r is { l: Line; v: number } => r !== null).sort((a, b) => b.v - a.v);
      tip.replaceChildren();
      const h = document.createElement('div');
      h.className = 'ind-tip-head';
      h.textContent = periodLabel(data.periods[i]);
      tip.append(h);
      for (const { l, v } of rows) {
        const row = document.createElement('div');
        row.innerHTML = '<i></i><span></span><b></b>';
        (row.children[0] as HTMLElement).style.background = l.color;
        row.children[1].textContent = l.label;
        row.children[2].textContent = fmt(v, l.unit, l.digits);
        tip.append(row);
      }
      if (!rows.length) tip.append('値なし');
      tip.hidden = false;
      const left = (x(i) / W) * r0().width;
      tip.style.left = `${left > r0().width / 2 ? left - tip.offsetWidth - 12 : left + 12}px`;
    };
    svg.onpointerleave = () => {
      guide.style.display = 'none';
      dots.forEach((d) => (d.style.display = 'none'));
      tip.hidden = true;
    };
    const r0 = () => svg.getBoundingClientRect();
    return { ls, i0, i1, x, m, W, H };

    function line(x1: number, y1: number, x2: number, y2: number, cls: string) {
      const el = document.createElementNS(SVGNS, 'line');
      Object.entries({ x1, y1, x2, y2 }).forEach(([k, v]) => el.setAttribute(k, String(v)));
      el.setAttribute('class', cls);
      svg.append(el);
      return el;
    }
  }
  function text(x: number, y: number, s: string, cls: string, anchor: string) {
    const t = document.createElementNS(SVGNS, 'text');
    t.setAttribute('x', String(x));
    t.setAttribute('y', String(y));
    t.setAttribute('class', cls);
    t.setAttribute('text-anchor', anchor);
    t.textContent = s;
    svg.append(t);
  }

  // ---- 表 ----
  function tableRender() {
    const K = monthly ? 12 : 8;
    const [, i1] = window_();
    const cols = Array.from({ length: K }, (_, k) => i1 - K + 1 + k).filter((i) => i >= 0);
    const yearAgo = monthly ? 12 : 1;
    const thead = document.createElement('thead');
    const hr = document.createElement('tr');
    const changeLabel = (u: Indicator['unit']) => (u === 'pct' ? '前年差' : '前年比');
    const rowsDef = state.view === 'compare'
      ? data.countries.map((c) => ({ id: c.code, label: c.name, values: ind().data[c.code], unit: ind().unit, digits: ind().digits ?? 1, color: colors.has(c.code) ? `var(--s${colors.get(c.code)})` : '' }))
      : data.indicators.map((i, k) => ({ id: i.key, label: i.label, values: i.data[state.country], unit: i.unit, digits: i.digits ?? 1, color: `var(--s${k + 1})` }));
    const unit = rowsDef[0].unit;
    hr.innerHTML = `<th scope="col">${state.view === 'compare' ? '国・地域' : '指標'}</th>`;
    for (const i of cols) hr.insertAdjacentHTML('beforeend', `<th scope="col" class="num">${periodLabel(data.periods[i], true)}</th>`);
    hr.insertAdjacentHTML('beforeend', `<th scope="col" class="num chg">${changeLabel(unit)}</th>`);
    thead.append(hr);

    const latestOf = (v: (number | null)[]) => { let k = i1; while (k >= 0 && v[k] == null) k--; return k; };
    const sorted = state.view === 'compare'
      ? [...rowsDef].sort((a, b) => (b.values[latestOf(b.values)] ?? -Infinity) - (a.values[latestOf(a.values)] ?? -Infinity))
      : rowsDef;
    const tbody = document.createElement('tbody');
    for (const r of sorted) {
      const tr = document.createElement('tr');
      if (r.color) tr.className = 'on';
      const th = document.createElement('th');
      th.scope = 'row';
      th.innerHTML = '<i></i><span></span>';
      (th.children[0] as HTMLElement).style.background = r.color || 'transparent';
      th.children[1].textContent = r.label;
      tr.append(th);
      for (const i of cols) {
        const td = document.createElement('td');
        td.className = 'num';
        const v = r.values[i];
        td.textContent = v == null ? '—' : fmt(v, r.unit, r.digits);
        tr.append(td);
      }
      // 前年比（前年差）は、その国の最新値と、その1年前の値から
      const k = latestOf(r.values);
      // 表に出している期間より前に終わっている系列では、古い差を出さない
      const now = k >= 0 && k >= cols[0] ? r.values[k] : null;
      const prev = k - yearAgo >= 0 ? r.values[k - yearAgo] : null;
      const td = document.createElement('td');
      td.className = 'num chg';
      if (now != null && prev != null && (r.unit === 'pct' || prev !== 0)) {
        const d = r.unit === 'pct' ? now - prev : ((now - prev) / Math.abs(prev)) * 100;
        td.textContent = `${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(r.unit === 'pct' ? 2 : 1)}${r.unit === 'pct' ? 'pt' : '%'}`;
        td.classList.add(d >= 0 ? 'up' : 'down');
      } else td.textContent = '—';
      tr.append(td);
      if (state.view === 'compare') {
        tr.tabIndex = 0;
        tr.title = colors.has(r.id) ? 'クリックでグラフから外す' : 'クリックでグラフに加える';
        const toggle = () => { if (colors.has(r.id)) colors.delete(r.id); else if (colors.size < PALETTE) pick(r.id); render(); };
        tr.addEventListener('click', toggle);
        tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
      }
      tbody.append(tr);
    }
    table.replaceChildren(thead, tbody);
  }

  function captionRender() {
    const u = state.view === 'compare' ? ind() : null;
    const unitNote = (x: Indicator['unit']) => (x === 'pct' ? '単位：%' : x === 'usd' ? '単位：米ドル（兆＝1兆ドル、億＝1億ドル）' : x === 'people' ? '単位：人（億＝1億人、万＝1万人）' : '単位：米ドル');
    caption.textContent = u
      ? `${u.label}（${u.note}）　${unitNote(u.unit)}`
      : `${names.get(state.country)}　${data.indicators.map((i) => i.label).join('・')}　単位：%${opt.percentOf ? `（${opt.percentOf}）` : ''}`;
  }

  function render() {
    controls();
    captionRender();
    chart();
    tableRender();
  }

  root.querySelector('.ind-csv')!.addEventListener('click', () => {
    // 「1か国で見る」ではその国の全指標を、「国を比べる」では選んだ指標の全部の国を書き出す
    const one = state.view === 'country';
    const cols = one
      ? data.indicators.map((i) => ({ name: i.label, values: i.data[state.country] }))
      : data.countries.map((c) => ({ name: c.name, values: ind().data[c.code] }));
    const rows = [['時点', ...cols.map((c) => c.name)].join(',')];
    data.periods.forEach((p, k) => rows.push([p, ...cols.map((c) => c.values[k] ?? '')].join(',')));
    const blob = new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${opt.csvName}-${one ? state.country : state.ind}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  let w = 0;
  new ResizeObserver(() => { if (svg.clientWidth !== w) { w = svg.clientWidth; chart(); } }).observe(svg);
  root.classList.add('ready');
  render();

  // ---- 書式 ----
  function periodLabel(p: string, short = false) {
    if (!monthly) return short ? p : `${p}年`;
    const [y, mo] = p.split('-');
    return short ? `${y.slice(2)}.${mo}` : `${y}年${Number(mo)}月`;
  }
  function xTicks(i0: number, i1: number) {
    const years = (i1 - i0) / (monthly ? 12 : 1);
    const step = years <= 4 ? 1 : years <= 12 ? 2 : years <= 25 ? 5 : 10;
    const out: number[] = [];
    for (let i = i0; i <= i1; i++) {
      const p = data.periods[i];
      const yr = Number(p.slice(0, 4));
      if ((!monthly || p.endsWith('-01')) && yr % step === 0) out.push(i);
    }
    return out;
  }
}

// 負の数はマイナス記号（−）で
function minus(s: string) {
  return s.replace(/^-/, '−');
}
function fmt(v: number, unit: Indicator['unit'], digits: number) {
  if (unit === 'pct') return minus(`${(Math.abs(v) < 0.5 * 10 ** -digits ? 0 : v).toFixed(digits)}%`);
  if (unit === 'usdpc') return `${Math.round(v).toLocaleString('ja-JP')}`;
  if (unit === 'people') return v >= 1e8 ? `${(v / 1e8).toFixed(2)}億` : `${Math.round(v / 1e4).toLocaleString('ja-JP')}万`;
  if (Math.abs(v) >= 1e12) return `${(v / 1e12).toFixed(2)}兆`;
  return `${Math.round(v / 1e8).toLocaleString('ja-JP')}億`;
}
function axisFmt(v: number, unit: Indicator['unit']) {
  if (unit === 'pct') return minus(`${+v.toFixed(2)}%`);
  if (unit === 'usdpc') return v >= 1000 ? `${+(v / 1000).toFixed(1)}千` : String(v);
  if (v === 0) return '0';
  if (unit === 'people') return v >= 1e8 ? `${+(v / 1e8).toFixed(1)}億` : `${Math.round(v / 1e4).toLocaleString('ja-JP')}万`;
  if (Math.abs(v) >= 1e12) return `${+(v / 1e12).toFixed(1)}兆`;
  return `${+(v / 1e8).toFixed(0)}億`;
}
function niceTicks(lo: number, hi: number, n = 5) {
  if (lo === hi) { lo -= 1; hi += 1; }
  const raw = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let t = Math.floor(lo / step) * step; t <= hi + step * 0.5; t += step) out.push(+t.toFixed(10));
  return out;
}
function logTicks(lo: number, hi: number) {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) for (const s of [1, 2, 5]) out.push(s * 10 ** e);
  const inRange = out.filter((t) => t >= lo * 0.999 && t <= hi * 1.001);
  return inRange.length > 7 ? inRange.filter((t) => String(t).startsWith('1')) : inRange;
}

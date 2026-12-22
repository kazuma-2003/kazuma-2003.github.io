// 人口構成の折れ線グラフ（外部のライブラリは使わず SVG を直接描く）。データは AgeLines.astro が埋め込んだ JSON から読む。
interface Dataset { periods: string[]; countries: { code: string; name: string }[]; indicators: { key: string; label: string; data: Record<string, (number | null)[]> }[] }
interface Mode { key: string; label: string; keys: string[]; lines: [string, string][] }
interface Line { id: string; code: string; band: string; color: number } // color は 1〜8。選んでいる間は変わらない

const MAX = 8; // 同時に引ける線の数（色の数）
const SVGNS = 'http://www.w3.org/2000/svg';

for (const root of document.querySelectorAll<HTMLElement>('[data-age]')) init(root);

function init(root: HTMLElement) {
  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  const data: Dataset = JSON.parse($('.age-data').textContent!);
  const modes: Mode[] = JSON.parse($('.age-modes-data').textContent!);
  const countryName = new Map(data.countries.map((c) => [c.code, c.name]));
  const byKey = new Map(data.indicators.map((i) => [i.key, i]));
  const last = data.periods.length - 1;
  const state = { mode: modes[0], share: true, range: 0 };

  // 線の選び方は、区切り方ごとに覚えておく
  const chosen = new Map<string, Line[]>(modes.map((m) => [m.key, []]));
  const lines = () => chosen.get(state.mode.key)!;
  function add(list: Line[], code: string, band: string) {
    const id = `${code}:${band}`;
    if (list.length >= MAX || list.some((l) => l.id === id)) return;
    let color = 1;
    while (list.some((l) => l.color === color)) color++;
    list.push({ id, code, band, color });
  }
  for (const m of modes) for (const [code, band] of m.lines) add(chosen.get(m.key)!, code, band);
  function toggle(code: string, band: string) {
    const list = lines();
    const at = list.findIndex((l) => l.id === `${code}:${band}`);
    if (at >= 0) list.splice(at, 1);
    else add(list, code, band);
    render();
  }

  const svg = $<SVGSVGElement>('.ind-chart svg');
  const tip = $<HTMLElement>('.ind-tip');
  const form = $<HTMLFormElement>('.age-add');
  const [country, band] = form.querySelectorAll('select');

  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => {
    const e = document.createElement(tag);
    e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const button = (label: string, pressed: boolean, onClick: () => void) => {
    const b = el('button', label);
    b.type = 'button';
    b.setAttribute('aria-pressed', String(pressed));
    b.addEventListener('click', onClick);
    return b;
  };
  const mark = (color: number) => {
    const i = el('i');
    i.style.background = `var(--s${color})`;
    return i;
  };
  const label = (l: { code: string; band: string }) => `${countryName.get(l.code)}　${byKey.get(l.band)!.label}`;

  // 値（人数か、総人口に占める割合）。総人口は、いまの区切り方の全区分の合計
  function values(code: string, key: string) {
    const own = byKey.get(key)!.data[code];
    if (!state.share) return own;
    const all = state.mode.keys.map((k) => byKey.get(k)!.data[code]);
    return own.map((v, i) => {
      if (v == null || all.some((a) => a[i] == null)) return null;
      return (v / all.reduce((sum, a) => sum + a[i]!, 0)) * 100;
    });
  }
  const fmt = (v: number | null) => (v == null ? '—' : state.share ? `${v.toFixed(1)}%` : people(v));

  function controls() {
    $('.age-modes').replaceChildren(...modes.map((m) => button(m.label, m === state.mode, () => { state.mode = m; fillBands(); render(); })));
    $('.age-units').replaceChildren(
      button('割合', state.share, () => { state.share = true; render(); }),
      button('人数', !state.share, () => { state.share = false; render(); }),
    );
    $('.age-ranges').replaceChildren(...([['20年', 20], ['40年', 40], ['全期間', 0]] as [string, number][])
      .map(([text, n]) => button(text, state.range === n, () => { state.range = n; render(); })));
    const full = lines().length >= MAX;
    form.querySelector('button')!.disabled = full;
    $('.age-full').textContent = full ? `線は ${MAX} 本までです。加えるには、どれかを外してください。` : '';
    $('.age-lines').replaceChildren(...lines().map((l) => {
      const li = el('li');
      const b = el('button');
      b.type = 'button';
      b.title = 'グラフから外す';
      b.setAttribute('aria-label', `${label(l)} をグラフから外す`);
      b.append(mark(l.color), el('span', label(l)), el('b', '×'));
      b.addEventListener('click', () => toggle(l.code, l.band));
      li.append(b);
      return li;
    }));
    $('.ind-caption').textContent = `年齢別人口の推移（各年の年央）　${state.share ? '単位：%（総人口比）' : '単位：人（億＝1億人、万＝1万人）'}`;
  }
  function fillBands() {
    band.replaceChildren(...state.mode.keys.map((k) => new Option(byKey.get(k)!.label, k)));
  }

  function chart() {
    tip.hidden = true;
    const ls = lines().map((l) => ({ ...l, values: values(l.code, l.band) }));
    const first = state.range ? Math.max(0, last - state.range) : 0;
    const W = svg.clientWidth || 720;
    const H = W < 560 ? 280 : 400;
    const m = { l: 58, r: 14, t: 14, b: 28 };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('height', String(H));
    svg.replaceChildren();
    svg.onpointermove = svg.onpointerleave = null;

    const shape = (name: string, attrs: Record<string, string | number>, cls: string) => {
      const e = document.createElementNS(SVGNS, name);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
      e.setAttribute('class', cls);
      svg.append(e);
      return e as SVGElement;
    };
    const text = (x: number, y: number, s: string, cls: string, anchor: string) => { shape('text', { x, y, 'text-anchor': anchor }, cls).textContent = s; };

    const shown = ls.flatMap((l) => l.values.slice(first)).filter((v): v is number => v != null);
    if (!shown.length) { text(W / 2, H / 2, ls.length ? 'この期間の値はありません' : '国と年齢を選んで、線を加えてください', 'ind-empty', 'middle'); return; }
    const step = niceStep(Math.max(...shown) / 5);
    const top = Math.ceil(Math.max(...shown) / step) * step;
    const x = (i: number) => m.l + ((i - first) / (last - first)) * (W - m.l - m.r);
    const y = (v: number) => m.t + (1 - v / top) * (H - m.t - m.b);

    for (let k = 0; k * step <= top * 1.001; k++) {
      const t = k * step;
      shape('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t) }, t ? 'ind-grid' : 'ind-zero');
      text(m.l - 8, y(t) + 4, state.share ? `${+t.toFixed(2)}%` : t ? people(t).replace(/\.?0+億/, '億') : '0', 'ind-axis', 'end');
    }
    const every = last - first <= 25 ? 5 : W < 560 ? 20 : 10;
    for (let i = first; i <= last; i++) {
      if (Number(data.periods[i]) % every) continue;
      shape('line', { x1: x(i), x2: x(i), y1: H - m.b, y2: H - m.b + 4 }, 'ind-grid');
      text(x(i), H - m.b + 18, data.periods[i], 'ind-axis', 'middle');
    }
    for (const l of ls) {
      let d = '';
      let pen = false;
      for (let i = first; i <= last; i++) {
        const v = l.values[i];
        if (v == null) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      }
      shape('path', { d }, 'ind-line').style.stroke = `var(--s${l.color})`;
    }

    // なぞったときの縦線、点、値
    const guide = shape('line', { y1: m.t, y2: H - m.b }, 'ind-guide');
    const dots = ls.map((l) => { const c = shape('circle', { r: 3.5 }, 'ind-dot'); c.style.fill = `var(--s${l.color})`; return c; });
    const hide = () => { for (const e of [guide, ...dots]) e.style.display = 'none'; tip.hidden = true; };
    hide();
    svg.onpointerleave = hide;
    svg.onpointermove = (ev) => {
      const box = svg.getBoundingClientRect();
      const i = Math.max(first, Math.min(last, Math.round(first + ((ev.clientX - box.left - m.l) / (W - m.l - m.r)) * (last - first))));
      guide.style.display = '';
      guide.setAttribute('x1', String(x(i)));
      guide.setAttribute('x2', String(x(i)));
      ls.forEach((l, k) => {
        const v = l.values[i];
        dots[k].style.display = v == null ? 'none' : '';
        if (v == null) return;
        dots[k].setAttribute('cx', String(x(i)));
        dots[k].setAttribute('cy', String(y(v)));
      });
      tip.replaceChildren(el('div', `${data.periods[i]}年`, 'ind-tip-head'), ...[...ls].sort((a, b) => (b.values[i] ?? -1) - (a.values[i] ?? -1)).map((l) => {
        const row = el('div');
        row.append(mark(l.color), el('span', label(l)), el('b', fmt(l.values[i])));
        return row;
      }));
      tip.hidden = false;
      const left = x(i) > W / 2 ? x(i) - tip.offsetWidth - 12 : x(i) + 12;
      tip.style.left = `${Math.max(0, Math.min(W - tip.offsetWidth, left))}px`;
    };
  }

  // 表：国 × 年齢の最新の値。数字を押すと、その線を加えたり外したりできる
  function table() {
    const full = lines().length >= MAX;
    $('.age-hint').textContent = `${data.periods[last]}年の値。数字を押すと、その国・その年齢の線をグラフに加えたり外したりできます。`;
    const head = el('tr');
    head.append(el('th', '国・地域'), ...state.mode.keys.map((k) => el('th', byKey.get(k)!.label, 'num')));
    head.querySelectorAll('th').forEach((th) => (th.scope = 'col'));
    const thead = el('thead');
    thead.append(head);
    const body = el('tbody');
    for (const c of data.countries) {
      const tr = el('tr');
      const th = el('th', c.name);
      th.scope = 'row';
      tr.append(th, ...state.mode.keys.map((k) => {
        const on = lines().find((l) => l.code === c.code && l.band === k);
        const b = button(fmt(values(c.code, k)[last]), Boolean(on), () => {
          toggle(c.code, k);
          root.querySelector<HTMLElement>(`[data-id="${c.code}:${k}"]`)?.focus({ preventScroll: true });
        });
        b.dataset.id = `${c.code}:${k}`;
        b.setAttribute('aria-label', `${label({ code: c.code, band: k })} ${b.textContent}`);
        if (on) b.style.setProperty('--line-color', `var(--s${on.color})`);
        b.disabled = full && !on;
        const td = el('td', '', 'num');
        td.append(b);
        return td;
      }));
      body.append(tr);
    }
    $('.ind-table').replaceChildren(thead, body);
  }

  function render() {
    controls();
    chart();
    table();
  }

  country.replaceChildren(...data.countries.map((c) => new Option(c.name, c.code)));
  country.value = 'JPN';
  fillBands();
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    add(lines(), country.value, band.value);
    render();
  });
  // いまの区切り方と単位で、全部の国の全部の年を書き出す
  $('.ind-csv').addEventListener('click', () => {
    const keys = state.mode.keys;
    const rows = [['国・地域', '年', ...keys.map((k) => byKey.get(k)!.label)].join(',')];
    for (const c of data.countries) {
      const cols = keys.map((k) => values(c.code, k));
      data.periods.forEach((p, i) => rows.push([c.name, p, ...cols.map((v) => (v[i] == null ? '' : state.share ? v[i]!.toFixed(3) : v[i]))].join(',')));
    }
    const a = el('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv' }));
    a.download = `age-structure-${state.mode.key}-${state.share ? 'share' : 'people'}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  let w = 0;
  new ResizeObserver(() => { if (svg.clientWidth !== w) { w = svg.clientWidth; chart(); } }).observe(svg);
  render();
}

function people(v: number) {
  return v >= 1e8 ? `${(v / 1e8).toFixed(2)}億` : `${Math.round(v / 1e4).toLocaleString('ja-JP')}万`;
}
function niceStep(raw: number) {
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw)!;
}

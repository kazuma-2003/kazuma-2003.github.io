// 人口構成の帯グラフと表（外部のライブラリは使わない）。データは AgeChart.astro が埋め込んだ JSON から読む。
interface Dataset { periods: string[]; countries: { code: string; name: string }[]; indicators: { key: string; label: string; data: Record<string, (number | null)[]> }[] }
interface Mode { key: string; label: string; keys: string[] }

for (const root of document.querySelectorAll<HTMLElement>('[data-age]')) init(root);

function init(root: HTMLElement) {
  const $ = <T extends Element>(s: string) => root.querySelector<T>(s)!;
  const data: Dataset = JSON.parse($('.age-data').textContent!);
  const { modes, defaults }: { modes: Mode[]; defaults: string[] } = JSON.parse($('.age-opts').textContent!);
  const state = { mode: modes[0], share: true, year: data.periods.length - 1, chosen: new Set(defaults) };

  const slider = $<HTMLInputElement>('.age-year input');
  const plot = $<HTMLElement>('.age-plot');
  const tip = $<HTMLElement>('.ind-tip');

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

  // いまの区切り方の、若い順の区分と色。塗りの上の文字は、背景に近い色の3つ（10歳ごとの若いほう）だけ逆の色にする
  const bands = () => state.mode.keys.map((key, k) => {
    const decade = state.mode.keys.length > 3;
    return { ...data.indicators.find((i) => i.key === key)!, color: `var(--${decade ? 'a' : 's'}${k + 1})`, on: `var(--on-${decade && k < 3 ? 'near' : 'far'})` };
  });
  // ある国の、ある年の内訳。欠けている区分があれば null
  function read(code: string, year = state.year) {
    const values = bands().map((b) => b.data[code]?.[year] ?? null);
    if (values.includes(null)) return null;
    const people = values as number[];
    const total = people.reduce((a, b) => a + b, 0);
    return { people, total, shares: people.map((v) => (v / total) * 100) };
  }
  const toggle = (code: string) => {
    if (!state.chosen.delete(code)) state.chosen.add(code);
    render();
  };

  function controls() {
    $('.age-modes').replaceChildren(...modes.map((m) => button(m.label, m === state.mode, () => { state.mode = m; render(); })));
    $('.age-units').replaceChildren(
      button('割合', state.share, () => { state.share = true; render(); }),
      button('人数', !state.share, () => { state.share = false; render(); }),
    );
    const year = `${data.periods[state.year]}年`;
    $('.age-year output').textContent = year;
    slider.setAttribute('aria-valuetext', year);
    $('.ind-countries').replaceChildren(...data.countries.map((c) => button(c.name, state.chosen.has(c.code), () => toggle(c.code))));
    $('.ind-caption').textContent = `${year}の人口構成　${state.share ? '単位：%（総人口比）' : '単位：人（億＝1億人、万＝1万人）'}　右端は総人口`;
    $('.age-legend').replaceChildren(...bands().map((b) => {
      const li = el('li');
      const mark = el('i');
      mark.style.background = b.color;
      li.append(mark, b.label);
      return li;
    }));
  }

  function chart() {
    tip.hidden = true;
    const bs = bands();
    const rows = data.countries.filter((c) => state.chosen.has(c.code)).map((c) => ({ ...c, v: read(c.code) }));
    if (!rows.length) { plot.replaceChildren(el('p', '国を選んでください', 'age-empty')); return; }
    const most = Math.max(1, ...rows.map((r) => r.v?.total ?? 0));
    const step = state.share ? 25 : niceStep(most / 4);
    const max = state.share ? 100 : Math.ceil(most / step) * step;

    plot.replaceChildren(...rows.map(({ name, v }) => {
      const row = el('div', '', 'age-row');
      const bar = el('div', '', 'age-bar');
      if (v) {
        bar.style.width = `${state.share ? 100 : (v.total / max) * 100}%`;
        bs.forEach((b, k) => {
          const seg = el('span', state.share ? `${v.shares[k].toFixed(bs.length > 3 ? 0 : 1)}%` : people(v.people[k]));
          seg.style.cssText = `flex-grow:${v.shares[k]};background:${b.color};color:${b.on}`;
          bar.append(seg);
        });
        row.addEventListener('pointermove', (ev) => showTip(ev, name, v));
        row.addEventListener('pointerleave', () => { tip.hidden = true; });
      } else bar.append('この年の値はありません');
      row.append(el('span', name), bar, el('span', v ? people(v.total) : '—', 'age-total'));
      return row;
    }));
    const axis = el('div', '', 'age-axis');
    const ticks = el('div', '', 'age-ticks');
    for (let t = 0; t <= max; t += step) {
      const s = el('span', state.share ? `${t}%` : t ? people(t).replace(/\.?0+億/, '億') : '0');
      s.style.left = `${(t / max) * 100}%`;
      ticks.append(s);
    }
    axis.append(el('span'), ticks, el('span'));
    plot.append(axis);
    fitLabels();
  }
  // 帯の幅に収まらない数字は出さない（値は、なぞったときの表示と下の表でわかる）
  function fitLabels() {
    const segs = [...plot.querySelectorAll<HTMLElement>('.age-bar span')];
    segs.forEach((s) => (s.style.textIndent = ''));
    const hide = segs.map((s) => s.clientWidth < s.textContent!.length * 7 + 8 + (/[億万]/.test(s.textContent!) ? 5 : 0));
    segs.forEach((s, k) => { if (hide[k]) s.style.textIndent = '-999px'; });
  }

  function showTip(ev: PointerEvent, name: string, v: NonNullable<ReturnType<typeof read>>) {
    tip.replaceChildren(el('div', `${name}　${data.periods[state.year]}年`, 'ind-tip-head'), ...bands().map((b, k) => {
      const row = el('div');
      const mark = el('i');
      mark.style.background = b.color;
      row.append(mark, el('span', b.label), el('b', `${v.shares[k].toFixed(1)}%　${people(v.people[k])}`));
      return row;
    }));
    tip.hidden = false;
    const box = tip.parentElement!.getBoundingClientRect();
    const [x, y] = [ev.clientX - box.left, ev.clientY - box.top];
    tip.style.left = `${Math.max(0, x > box.width / 2 ? x - tip.offsetWidth - 14 : x + 14)}px`;
    tip.style.top = `${y + 18}px`;
  }

  function table() {
    const head = el('tr');
    head.append(el('th', '国・地域'), ...bands().map((b) => el('th', b.label, 'num')), el('th', '総人口', 'num chg'));
    head.querySelectorAll('th').forEach((th) => (th.scope = 'col'));
    const thead = el('thead');
    thead.append(head);
    const body = el('tbody');
    for (const c of data.countries) {
      const v = read(c.code);
      const on = state.chosen.has(c.code);
      const tr = el('tr', '', on ? 'on' : '');
      const th = el('th');
      th.scope = 'row';
      const mark = el('i');
      mark.style.background = on ? 'var(--ink)' : 'transparent';
      th.append(mark, el('span', c.name));
      tr.append(th, ...bands().map((_, k) => el('td', !v ? '—' : state.share ? `${v.shares[k].toFixed(1)}%` : people(v.people[k]), 'num')), el('td', v ? people(v.total) : '—', 'num chg'));
      tr.tabIndex = 0;
      tr.title = on ? 'クリックでグラフから外す' : 'クリックでグラフに加える';
      tr.addEventListener('click', () => toggle(c.code));
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(c.code); } });
      body.append(tr);
    }
    $('.ind-table').replaceChildren(thead, body);
  }

  function render() {
    controls();
    chart();
    table();
  }

  slider.addEventListener('input', () => { state.year = Number(slider.value); render(); });
  // いまの区切り方と単位で、全部の国の全部の年を書き出す
  $('.ind-csv').addEventListener('click', () => {
    const rows = [['国・地域', '年', ...bands().map((b) => b.label), '総人口'].join(',')];
    for (const c of data.countries) data.periods.forEach((p, i) => {
      const v = read(c.code, i);
      if (v) rows.push([c.name, p, ...(state.share ? v.shares.map((s) => s.toFixed(3)) : v.people), v.total].join(','));
    });
    const a = el('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv' }));
    a.download = `age-structure-${state.mode.key}-${state.share ? 'share' : 'people'}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  let w = 0;
  new ResizeObserver(() => { if (plot.clientWidth !== w) { w = plot.clientWidth; fitLabels(); } }).observe(plot);
  slider.value = String(state.year); // 前に開いたときの位置をブラウザーが戻すことがあるので、最新の年にそろえる
  render();
}

function people(v: number) {
  return v >= 1e8 ? `${(v / 1e8).toFixed(2)}億` : `${Math.round(v / 1e4).toLocaleString('ja-JP')}万`;
}
function niceStep(raw: number) {
  const mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw)!;
}

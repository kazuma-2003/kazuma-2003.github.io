// Feature カード（別のページへの、絵やグラフの付いたカード）の中身を作る。
// 記事の中（src/plugins/rehype-feature.mjs）、管理画面（tools/writer/server.mjs）、経済指標の見出しの右（Feature.astro）で使う。
// カードの文章と絵は、とび先のページのフォルダから取る。
//   資料      src/materials/○○/data.mjs の title・card・asOf と、card.png
//   経済指標  src/indicators/○○/data.mjs の title・card と、feature（どの値を折れ線にするか）
// 見た目は src/styles/feature-card.css。
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openDb, readDataset } from './indicators/shared/db.mjs';

// ビルドも管理画面も、リポジトリの直下で動かす
const DIRS = { materials: 'src/materials', data: 'src/indicators' };
const dirOf = (id) => { const [kind, name] = id.split('/'); return join(process.cwd(), DIRS[kind], name); };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function load(id) {
  const file = join(dirOf(id), 'data.mjs');
  return existsSync(file) ? import(/* @vite-ignore */ pathToFileURL(file).href) : null;
}

// 小さな折れ線グラフ。目盛りは 0 を含める。label は線の右端に出す。color は CSS の色
function graph({ text, periods, lines }) {
  const [W, H] = [226, 82];
  const m = { l: 4, r: 82, t: 7, b: 16 };
  const values = lines.flatMap((l) => l.values).filter((v) => v != null);
  const top = Math.max(0, ...values) * 1.04;
  const low = Math.min(0, ...values);
  const x = (i) => m.l + (i / (periods.length - 1)) * (W - m.l - m.r);
  const y = (v) => m.t + ((top - v) / (top - low)) * (H - m.t - m.b);
  const n = (v) => v.toFixed(1);
  const drawn = lines.map((l) => {
    const points = l.values.flatMap((v, i) => (v == null ? [] : [[x(i), y(v)]]));
    const d = points.map(([px, py], i) => `${i ? 'L' : 'M'}${n(px)},${n(py)}`).join('');
    const [first, end] = [points[0], points[points.length - 1]];
    return { ...l, d, area: `${d}L${n(end[0])},${n(y(0))}L${n(first[0])},${n(y(0))}Z`, end, labelY: end[1] };
  });
  // 右端の名前が重ならないよう、上から順に間をあける。下にはみ出すときは、下から順に押し上げる
  const sorted = [...drawn].sort((a, b) => a.labelY - b.labelY);
  sorted.forEach((l, i) => { if (i) l.labelY = Math.max(l.labelY, sorted[i - 1].labelY + 13); });
  sorted.reverse().forEach((l, i) => { l.labelY = Math.min(l.labelY, i ? sorted[i - 1].labelY - 13 : H - 6); });
  return `<svg class="feature-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(text)}">`
    + [0.25, 0.5, 0.75].map((r) => `<line x1="${m.l}" x2="${W - m.r}" y1="${n(y(top * r))}" y2="${n(y(top * r))}" class="grid"/>`).join('')
    + drawn.map((l) => `<path d="${l.area}" fill="${l.color}" fill-opacity="0.12"/>`).join('')
    + `<line x1="${m.l}" x2="${W - m.r}" y1="${n(y(0))}" y2="${n(y(0))}" class="base"/>`
    + drawn.map((l) => `<path d="${l.d}" class="line" stroke="${l.color}"/><circle cx="${n(l.end[0])}" cy="${n(l.end[1])}" r="3.5" fill="${l.color}" class="end"/>`
      + `<text x="${n(l.end[0] + 8)}" y="${n(l.labelY + 4)}" class="name">${esc(l.label)}</text>`).join('')
    + `<text x="${m.l}" y="${H - 4}" class="year">${periods[0].slice(0, 4)}</text>`
    + `<text x="${W - m.r}" y="${H - 4}" class="year" text-anchor="end">${periods[periods.length - 1].slice(0, 4)}</text></svg>`;
}

// カードの絵。無ければ空（文字だけのカードになる）
function picture(id, page) {
  if (id.startsWith('materials/')) {
    return existsSync(join(dirOf(id), 'card.png')) ? `<img src="/${id}/card.png" alt="" loading="lazy">` : '';
  }
  const data = page.feature && readDataset(openDb([page]), page);
  if (!data) return '';
  const at = (indicator, area) => data.indicators.find((i) => i.key === indicator).data[area];
  return graph({ text: page.feature.text, periods: data.periods, lines: page.feature.lines(at) });
}

/** 記事に入れるカード（HTML）。ページが無ければ null */
export async function articleCard(id) {
  const page = await load(id);
  if (!page) return null;
  const pic = picture(id, page);
  return `<a class="feature-card in-article${pic ? '' : ' no-pic'}" href="/${id}/"><span class="feature-text">`
    + `<span class="feature-label">Feature</span><strong>${esc(page.title)}</strong><span class="feature-desc">${esc(page.card.text)}</span>`
    + `<span class="feature-foot">${page.asOf ? `<span>${esc(page.asOf)}</span>` : ''}<span class="go">見る →</span></span></span>`
    + `${pic && `<span class="feature-pic">${pic}</span>`}</a>`;
}

/** 経済指標の見出しの右に置く、小さなカード（HTML）。値がまだ無ければ null */
export async function sideCard(id) {
  const page = await load(id);
  const pic = page && picture(id, page);
  if (!pic) return null;
  return `<a class="feature-card" href="/${id}/"><span class="feature-head"><span class="feature-label">Feature</span><strong>${esc(page.title)}</strong><span class="go">見る →</span></span>${pic}</a>`;
}

/** カードにできるページの一覧（資料、経済指標の順）：[{ id, group, title, html }] */
export async function listFeatures() {
  const out = [];
  for (const [kind, group] of [['materials', '資料'], ['data', '経済指標']]) {
    const pages = [];
    for (const name of readdirSync(join(process.cwd(), DIRS[kind]))) {
      const page = await load(`${kind}/${name}`);
      if (page) pages.push({ id: `${kind}/${name}`, group, title: page.title, order: page.card.order });
    }
    out.push(...pages.sort((a, b) => a.order - b.order));
  }
  return Promise.all(out.map(async ({ order, ...f }) => ({ ...f, html: await articleCard(f.id) })));
}

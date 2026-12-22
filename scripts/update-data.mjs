// 各機関の最新値を取り、変わっていれば保存する。毎日2回 GitHub Actions が動かす（.github/workflows/deploy.yml）。
//   経済指標のページ ……… src/indicators/○○/data.csv
//   流れる帯の GDP ………… src/data/gdp.json
// 手元で動かすとき：npm run update:data（1つだけなら npm run update:data -- gdp。流れる帯は ticker）
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fetchGdp, gdpKey } from '../src/gdp-source.mjs';
import { openDb, readDataset } from '../src/indicators/shared/db.mjs';
import { mergeRows, readRows, sameRows, writeRows } from '../src/indicators/shared/store.mjs';
import { pages } from './indicator-pages.mjs';

const SITE = 'https://kazuma-2003.github.io';
const GDP_FILE = 'src/data/gdp.json';
const CI = Boolean(process.env.GITHUB_ACTIONS);
const warn = (message) => console.log(CI ? `::warning::${message}` : `注意：${message}`); // Actions の画面で目立つようにする

const targets = [
  {
    name: 'ticker',
    title: '流れる帯の GDP',
    async update() {
      const data = await fetchGdp();
      const saved = JSON.parse(readFileSync(GDP_FILE, 'utf8'));
      if (data.rows.length < saved.rows.length) throw new Error('値のない国が増えています');
      if (gdpKey(data) === gdpKey(saved)) return false;
      writeFileSync(GDP_FILE, JSON.stringify(data, null, 2) + '\n');
      return true;
    },
    path: '/gdp.json',
    key: gdpKey,
    saved: () => JSON.parse(readFileSync(GDP_FILE, 'utf8')),
  },
  ...pages.map((page) => ({
    name: page.name,
    title: page.title,
    async update() {
      const data = await page.fetchData();
      const before = readRows(page.name);
      const { rows, kept } = mergeRows(data, before);
      if (kept.length) warn(`${page.title}：値が急に減ったため、前の値を残しました（${kept.join('、')}）`);
      if (sameRows(rows, before)) return false;
      writeRows(page.name, rows);
      return true;
    },
    path: `/data/${page.name}.json`,
    key: (d) => JSON.stringify([d.periods, d.indicators.map((i) => [i.key, i.data])]),
    saved: () => readDataset(openDb([page]), page),
  })),
];

const names = process.argv.slice(2);
const unknown = names.filter((n) => !targets.some((t) => t.name === n));
if (unknown.length) {
  console.error(`${unknown.join('、')} はありません。使える名前：${targets.map((t) => t.name).join('、')}`);
  process.exit(1);
}
const chosen = targets.filter((t) => !names.length || names.includes(t.name));

for (const t of chosen) {
  try {
    console.log(`${t.title}：${(await t.update()) ? '新しい値を保存しました' : '変わっていません'}`);
  } catch (e) {
    // 繋がらない日は、保存してある値のままにする
    warn(`${t.title}：更新できませんでした。保存してある値のままです（${e.message}）`);
  }
}

// 保存した値が、公開中のサイトに出ているか。出ていなければ作り直す（前回の公開に失敗していたときも、ここで気づく）
if (process.env.GITHUB_OUTPUT) {
  let changed = false;
  for (const t of chosen) {
    const live = await fetch(`${SITE}${t.path}`, { signal: AbortSignal.timeout(20000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const saved = t.saved();
    if (saved && (!live || t.key(live) !== t.key(saved))) changed = true;
  }
  console.log(changed ? '→ サイトを作り直します。' : '→ 公開中のサイトは最新です。');
  appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
}

// 毎日の確認（GitHub Actions）で使う：世界銀行・BIS の最新値と、公開中のサイトが表示している値を比べる。
// どれか1つでも違っていれば（＝どこかの機関が更新した）changed=true を出し、サイトを作り直させる。
//   流れる帯の GDP ………… /gdp.json
//   経済指標のページ ……… /data/○○.json（src/indicators/ のフォルダごと。フォルダを足せば自動で確認に入る）
import { appendFileSync, existsSync, readdirSync } from 'node:fs';
import { fetchGdp, gdpKey } from '../src/gdp-source.mjs';
import { datasetKey, SITE } from '../src/indicators/shared/dataset.mjs';

const root = new URL('../src/indicators/', import.meta.url);
const files = readdirSync(root).map((dir) => new URL(`${dir}/data.mjs`, root)).filter((f) => existsSync(f));
const pages = await Promise.all(files.map((f) => import(f.href)));

const live = async (path) => {
  const res = await fetch(`${SITE}${path}`, { signal: AbortSignal.timeout(20000) });
  return res.ok ? res.json() : null;
};

const checks = [
  ['流れる帯の GDP', async () => { const [a, b] = await Promise.all([fetchGdp(), live('/gdp.json')]); return !b || gdpKey(a) !== gdpKey(b); }],
  ...pages.map((p) => [p.title, async () => {
    const [a, b] = await Promise.all([p.fetchData(), live(`/data/${p.name}.json`)]);
    return !b || datasetKey(a) !== datasetKey(b);
  }]),
];

let changed = false;
for (const [label, check] of checks) {
  try {
    const c = await check();
    console.log(`${label}：${c ? '更新あり' : '最新'}`);
    changed ||= c;
  } catch (e) {
    // 繋がらない日は、その項目では作り直さない（作り直しても予備の値になるだけ）
    console.log(`${label}：確認できませんでした（${e.message}）`);
  }
}
console.log(changed ? '→ サイトを作り直します。' : '→ 公開中のサイトは最新です。');
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);

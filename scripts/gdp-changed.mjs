// 毎日の確認（GitHub Actions）で使う：世界銀行・BIS の最新値と、公開中のサイトが表示している値を比べる。
// どれか1つでも違っていれば（＝どこかの機関が更新した）changed=true を出し、サイトを作り直させる。
//   流れる帯の GDP ………… /gdp.json
//   経済指標のページ ……… /data/gdp-gni.json, /data/rates.json, /data/population.json
import { appendFileSync } from 'node:fs';
import { fetchGdp, gdpKey } from '../src/gdp-source.mjs';
import { DATASETS, datasetKey, SITE } from '../src/indicators.mjs';

const live = async (path) => {
  const res = await fetch(`${SITE}${path}`, { signal: AbortSignal.timeout(20000) });
  return res.ok ? res.json() : null;
};

const checks = [
  ['流れる帯の GDP', async () => { const [a, b] = await Promise.all([fetchGdp(), live('/gdp.json')]); return !b || gdpKey(a) !== gdpKey(b); }],
  ...Object.entries(DATASETS).map(([name, d]) => [d.title, async () => {
    const [a, b] = await Promise.all([d.fetch(), live(`/data/${name}.json`)]);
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

// 毎日の確認（GitHub Actions）で使う：世界銀行の最新値と、公開中のサイトが表示している値を比べる。
// 違っていれば（＝世界銀行が更新した）changed=true を出し、サイトを作り直させる。
// 公開中の値は、ビルド時に書き出す /gdp.json から読む。
import { appendFileSync } from 'node:fs';
import { fetchGdp, gdpKey } from '../src/gdp-source.mjs';

const SITE = process.env.SITE_URL ?? 'https://kazuma-2003.github.io';
let changed;
try {
  const latest = await fetchGdp();
  const res = await fetch(`${SITE}/gdp.json`, { signal: AbortSignal.timeout(15000) });
  const live = res.ok ? await res.json() : null;
  changed = !live || gdpKey(latest) !== gdpKey(live);
  console.log(changed ? '世界銀行の値が公開中のサイトと違うので、作り直します。' : '公開中のサイトは最新です。');
} catch (e) {
  // 世界銀行に繋がらない日は作り直さない（作り直しても控えの値になるだけ）
  console.log(`確認できませんでした：${e.message}`);
  changed = false;
}
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);

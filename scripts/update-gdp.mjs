// GDP の控え（src/data/gdp.json）を世界銀行の最新値で更新する：npm run update:gdp
// ふだんはビルド時に最新値を取るので、控えは API に繋がらないときの予備。
import { mkdirSync, writeFileSync } from 'node:fs';
import { fetchGdp } from '../src/gdp-source.mjs';

const data = await fetchGdp();
mkdirSync('src/data', { recursive: true });
writeFileSync('src/data/gdp.json', JSON.stringify(data, null, 2) + '\n');
console.log(`更新しました：${data.rows.length} か国・地域（${data.rows[0]?.year} 年）`);

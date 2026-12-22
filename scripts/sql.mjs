// 保存してある経済指標の値を、手元で SQL を使って調べる。
//   npm run sql -- "SELECT year, value FROM data WHERE page='gdp' AND indicator='growth' AND country='日本'"
//   npm run sql   …… indicators.sqlite を作る（DB Browser for SQLite などで開ける）
import { rmSync } from 'node:fs';
import { openDb } from '../src/indicators/shared/db.mjs';
import { pages } from './indicator-pages.mjs';

const query = process.argv.slice(2).join(' ');
if (query) {
  try {
    console.table(openDb(pages).prepare(query).all().map((r) => ({ ...r })));
  } catch (e) {
    console.error(`SQL を実行できませんでした：${e.message}`);
    process.exitCode = 1;
  }
} else {
  const file = 'indicators.sqlite';
  rmSync(file, { force: true });
  openDb(pages, file).close();
  console.log(`${file} を作りました。`);
}

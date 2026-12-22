// 保存してある値（各ページの data.csv）から、SQLite のデータベースを組み立てる。
// サイトを作るとき（dataset.mjs）と、手元で SQL を試すとき（scripts/sql.mjs）に使う。
// 元の値はあくまで data.csv で、データベースはそのつど作り直す。
import { DatabaseSync } from 'node:sqlite';
import { readRows } from './store.mjs';
import { monthsUntil } from './util.mjs';

const SCHEMA = `
  -- 指標（どのページの、どんな値か）
  CREATE TABLE indicators (
    page TEXT, indicator TEXT, title TEXT, label TEXT, unit TEXT, note TEXT, frequency TEXT, source TEXT,
    PRIMARY KEY (page, indicator)
  );
  -- 国・地域。コードは提供元で違う（日本は世界銀行が JPN、BIS が JP）が、名前は共通
  CREATE TABLE areas (page TEXT, area TEXT, country TEXT, PRIMARY KEY (page, area));
  -- 値。data.csv の1行が1行になる
  CREATE TABLE observations (
    page TEXT, indicator TEXT, area TEXT, period TEXT, value REAL, updated TEXT,
    PRIMARY KEY (page, indicator, area, period)
  );
  -- 上の3つをつないだもの。ページをまたぐときは country と year（または period）で結びつける
  CREATE VIEW data AS
    SELECT page, indicator, label, country, area, period, CAST(substr(period, 1, 4) AS INTEGER) AS year, value, unit, frequency, updated
    FROM observations JOIN indicators USING (page, indicator) JOIN areas USING (page, area);
`;

// pages は各フォルダの data.mjs。file を渡すと、メモリの中ではなくそのファイルに作る
export function openDb(pages, file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const indicator = db.prepare('INSERT INTO indicators VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const area = db.prepare('INSERT INTO areas VALUES (?, ?, ?)');
  const observation = db.prepare('INSERT INTO observations VALUES (?, ?, ?, ?, ?, ?)');
  for (const { name, title, about } of pages) {
    db.exec('BEGIN');
    try {
      for (const i of about.indicators) indicator.run(name, i.key, title, i.label, i.unit, i.note, about.frequency, about.source);
      for (const c of about.countries) area.run(name, c.code, c.name);
      for (const r of readRows(name)) observation.run(name, r.indicator, r.area, r.period, r.value, r.updated);
      db.exec('COMMIT');
    } catch (e) {
      // 1つのページのファイルが壊れていても、ほかのページは作れるようにする
      db.exec('ROLLBACK');
      console.warn(`[indicators] ${name} の保存した値を読めませんでした：${e.message}`);
    }
  }
  return db;
}

// 1ページ分の値を、グラフと表に渡す形（fetchData の戻り値と同じ形）で取り出す。まだ値がなければ null
export function readDataset(db, { name, about }) {
  const { first, last, fetched } = db.prepare('SELECT min(period) AS first, max(period) AS last, max(updated) AS fetched FROM observations WHERE page = ?').get(name);
  if (!first) return null;
  const periods = about.frequency === 'month'
    ? monthsUntil(last, first)
    : Array.from({ length: last - first + 1 }, (_, i) => String(Number(first) + i));
  const at = new Map(db.prepare('SELECT indicator, area, period, value FROM observations WHERE page = ?').all(name)
    .map((r) => [`${r.indicator} ${r.area} ${r.period}`, r.value]));
  return {
    ...about,
    fetched,
    periods,
    indicators: about.indicators.map(({ key, label, unit, digits, note }) => ({
      key, label, unit, digits, note,
      data: Object.fromEntries(about.countries.map(({ code }) => [code, periods.map((p) => at.get(`${key} ${code} ${p}`) ?? null)])),
    })),
  };
}

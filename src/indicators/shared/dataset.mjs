// どのページにも共通の、データの受け渡し。サイトを作るときに使う。
// 値は提供元からではなく、保存してある data.csv から組み立てたデータベースから取る（取得と保存は scripts/update-data.mjs）。
import { openDb, readDataset } from './db.mjs';

// ページに載せる指標だけを取り出す（omit は除く国）。指標がそろわなければ null
export function pickIndicators(d, keys, omit = []) {
  const indicators = keys.map((k) => d?.indicators.find((i) => i.key === k));
  if (indicators.includes(undefined)) return null;
  const without = (data) => Object.fromEntries(Object.entries(data).filter(([c]) => !omit.includes(c)));
  return {
    ...d,
    countries: d.countries.filter((c) => !omit.includes(c.code)),
    indicators: indicators.map((i) => ({ ...i, data: without(i.data) })),
  };
}

let db;
// 全ページの値が入ったデータベース。ビルドで1回だけ組み立てる。
// 指標をまたぐ計算は getDb().prepare('SELECT … FROM data …').all() のように書く（表の中身は db.mjs）
export const getDb = () => (db ??= openDb(Object.values(import.meta.glob('../*/data.mjs', { eager: true }))));

// page は各フォルダの data.mjs。まだ値を保存していなければ null（ページは「取得できませんでした」と出す）
export const getDataset = (page) => readDataset(getDb(), page);

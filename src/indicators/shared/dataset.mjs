// どのページにも共通の、データの受け渡し。ページごとの中身（どの値をどこから取るか）は各フォルダの data.mjs にある。

export const SITE = 'https://kazuma-2003.github.io';

// 表示に関わる値だけを比べるための文字列（取得日は除く）
export const datasetKey = (d) => JSON.stringify([d.periods, d.indicators.map((i) => [i.key, i.data])]);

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

// ページごとにファイルを分ける前の、公開中の控えの名前。分けたあとの最初の公開で API に繋がらないときだけ使う
const OLD_NAMES = { gdp: 'gdp-gni', gni: 'gdp-gni', inflation: 'rates', interest: 'rates' };

// 公開中のサイトが持っている値（API に繋がらないときの予備）
export async function fetchLive(name) {
  const get = (n) => fetch(`${SITE}/data/${n}.json`, { signal: AbortSignal.timeout(20000) });
  let res = await get(name);
  if (res.status === 404 && OLD_NAMES[name]) res = await get(OLD_NAMES[name]);
  if (!res.ok) throw new Error(`公開中のサイト ${res.status}`);
  return res.json();
}

const cache = new Map();
// page は各フォルダの data.mjs。ビルドで1回だけ取る。
// API に繋がらなければ公開中の値、それもだめなら null（ページは「取得できませんでした」と出す）。
export function getDataset({ name, fetchData }) {
  if (!cache.has(name)) {
    cache.set(name, fetchData().catch(async (e) => {
      console.warn(`[indicators] ${name} を API から取得できなかったため、公開中の値を使います：${e.message}`);
      return fetchLive(name).catch((e2) => {
        console.warn(`[indicators] ${name} は公開中の値も取得できませんでした：${e2.message}`);
        return null;
      });
    }));
  }
  return cache.get(name);
}

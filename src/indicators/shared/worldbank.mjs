// 世界銀行 World Development Indicators（年次）の取り方。GDP、GNI、GDP と GNI の差、人口、人口構成のページで使う。
import { round } from './util.mjs';

const WB_COUNTRIES = [
  ['WLD', '世界'], ['USA', '米国'], ['CHN', '中国'], ['DEU', 'ドイツ'], ['JPN', '日本'], ['IND', 'インド'],
  ['GBR', '英国'], ['FRA', 'フランス'], ['ITA', 'イタリア'], ['CAN', 'カナダ'], ['BRA', 'ブラジル'], ['RUS', 'ロシア'],
  ['KOR', '韓国'], ['AUS', '豪州'], ['ESP', 'スペイン'], ['MEX', 'メキシコ'], ['IDN', 'インドネシア'],
];

// 出どころと国の一覧。各ページの about に入れる
export const WORLD_BANK = {
  source: '世界銀行 World Development Indicators',
  sourceUrl: 'https://databank.worldbank.org/source/world-development-indicators',
  frequency: 'year',
  countries: WB_COUNTRIES.map(([code, name]) => ({ code, name })),
};

// 同じ系列を複数のページで使うとき（名目GDP など）は、1回だけ取る
const cache = new Map();
// id は「;」でつなぐと、いくつかの系列をまとめて取れる（1回の応答は 20000 行まで）
export function wbRows(id, from) {
  const key = `${id}:${from}`;
  if (!cache.has(key)) cache.set(key, fetchRows(id, from));
  return cache.get(key);
}
async function fetchRows(id, from) {
  const codes = WB_COUNTRIES.map(([c]) => c).join(';');
  const url = `https://api.worldbank.org/v2/country/${codes}/indicator/${id}?format=json&date=${from}:2100&per_page=20000${id.includes(';') ? '&source=2' : ''}`; // source=2 は World Development Indicators
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`World Bank API ${res.status}`);
  const [, rows] = await res.json();
  if (!Array.isArray(rows)) throw new Error('World Bank API の応答が想定と違います');
  return rows;
}

const byCountryYear = (rows) => {
  const m = new Map(rows.map((r) => [`${r.countryiso3code}:${r.date}`, r.value]));
  return (c, p) => m.get(`${c}:${p}`) ?? null;
};

// 指標の一覧から、from 年以降のデータを作る。指標の id は世界銀行の系列名、unit は丸め方を決める。
// yoy をつけた指標は、取った値（自国通貨建ての金額）から前年比を計算して載せる（最初の年の分も出せるよう、1年前から取る）
export async function wbDataset(indicators, from) {
  const raw = await Promise.all(indicators.map((i) => wbRows(i.id, i.yoy ? from - 1 : from)));
  // 値がひとつでもある年までを軸にする（最新年は未発表の国が多いので、空の年は落とす）
  const last = Math.max(from, ...raw.flat().filter((r) => r.value != null).map((r) => Number(r.date)));
  const periods = Array.from({ length: last - from + 1 }, (_, i) => String(from + i));
  return {
    periods,
    countries: WORLD_BANK.countries,
    indicators: indicators.map(({ key, unit, yoy }, k) => {
      const at = byCountryYear(raw[k]);
      const value = (c, p) => {
        const v = at(c, p);
        if (!yoy || v == null) return v;
        const prev = at(c, p - 1);
        return prev ? (v / prev - 1) * 100 : null;
      };
      const data = Object.fromEntries(WB_COUNTRIES.map(([c]) => [c, periods.map((p) => {
        const v = value(c, p);
        return v == null ? null : round(v, unit === 'pct' ? 3 : 0);
      })]));
      return { key, data };
    }),
  };
}

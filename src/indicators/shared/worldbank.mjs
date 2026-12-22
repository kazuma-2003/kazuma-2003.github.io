// 世界銀行 World Development Indicators（年次）の取り方。GDP、GNI、人口のページで使う。
import { round, today } from './util.mjs';

const WB_COUNTRIES = [
  ['WLD', '世界'], ['USA', '米国'], ['CHN', '中国'], ['DEU', 'ドイツ'], ['JPN', '日本'], ['IND', 'インド'],
  ['GBR', '英国'], ['FRA', 'フランス'], ['ITA', 'イタリア'], ['CAN', 'カナダ'], ['BRA', 'ブラジル'], ['RUS', 'ロシア'],
  ['KOR', '韓国'], ['AUS', '豪州'], ['ESP', 'スペイン'], ['MEX', 'メキシコ'], ['IDN', 'インドネシア'],
];

// 同じ系列を複数のページで使うとき（名目GDP など）は、1回だけ取る
const cache = new Map();
function wbRows(id, from) {
  const key = `${id}:${from}`;
  if (!cache.has(key)) cache.set(key, fetchRows(id, from));
  return cache.get(key);
}
async function fetchRows(id, from) {
  const codes = WB_COUNTRIES.map(([c]) => c).join(';');
  const url = `https://api.worldbank.org/v2/country/${codes}/indicator/${id}?format=json&date=${from}:2100&per_page=20000`;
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

// 指標の一覧から、from 年以降のデータを作る。指標の id は世界銀行の系列名、ほかは画面での表示の仕方。
// yoy をつけた指標は、取った値（自国通貨建ての金額）から前年比を計算して載せる（最初の年の分も出せるよう、1年前から取る）
export async function wbDataset(indicators, from) {
  const raw = await Promise.all(indicators.map((i) => wbRows(i.id, i.yoy ? from - 1 : from)));
  // 値がひとつでもある年までを軸にする（最新年は未発表の国が多いので、空の年は落とす）
  const last = Math.max(from, ...raw.flat().filter((r) => r.value != null).map((r) => Number(r.date)));
  const periods = Array.from({ length: last - from + 1 }, (_, i) => String(from + i));
  return {
    source: '世界銀行 World Development Indicators',
    sourceUrl: 'https://databank.worldbank.org/source/world-development-indicators',
    frequency: 'year',
    fetched: today(),
    periods,
    countries: WB_COUNTRIES.map(([code, name]) => ({ code, name })),
    indicators: indicators.map(({ id, yoy, ...ind }, k) => {
      const at = byCountryYear(raw[k]);
      const value = (c, p) => {
        const v = at(c, p);
        if (!yoy || v == null) return v;
        const prev = at(c, p - 1);
        return prev ? (v / prev - 1) * 100 : null;
      };
      const data = Object.fromEntries(WB_COUNTRIES.map(([c]) => [c, periods.map((p) => {
        const v = value(c, p);
        return v == null ? null : round(v, ind.unit === 'pct' ? 3 : 0);
      })]));
      return { ...ind, data };
    }),
  };
}

// GDP と GNI の差にあたる、海外との所得の受取・支払・収支（受取 − 支払）。GDP と GNI のページの両方に載せる（表示は IncomeAbroad.astro）。
// 国際収支統計の米ドルの値を、その年の名目GDP で割って GDP 比（%）にする。どれかの値がない年は空にする
export async function incomeAbroad(periods) {
  const from = Number(periods[0]);
  const rows = await Promise.all(['NY.GDP.MKTP.CD', 'BX.GSR.FCTY.CD', 'BM.GSR.FCTY.CD'].map((id) => wbRows(id, from)));
  const [gdp, receipts, payments] = rows.map(byCountryYear);
  const ratio = (amount) => Object.fromEntries(WB_COUNTRIES.map(([c]) => [c, periods.map((p) => {
    const [g, r, q] = [gdp(c, p), receipts(c, p), payments(c, p)];
    return g == null || r == null || q == null ? null : round((amount(r, q) / g) * 100, 3);
  })]));
  return [
    { key: 'receipts', label: '受取', unit: 'pct', digits: 1, note: '海外から受け取った所得、GDP比', data: ratio((r) => r) },
    { key: 'payments', label: '支払', unit: 'pct', digits: 1, note: '海外へ支払った所得、GDP比', data: ratio((_, q) => q) },
    { key: 'balance', label: '収支', unit: 'pct', digits: 1, note: '受取 − 支払、GDP比', data: ratio((r, q) => r - q) },
  ];
}

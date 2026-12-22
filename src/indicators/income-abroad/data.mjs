// GDP と GNI の差（海外との所得の受取・支払・収支）のページのデータ。世界銀行の年次の値から計算する。
import { round } from '../shared/util.mjs';
import { WORLD_BANK, wbDataset } from '../shared/worldbank.mjs';

export const name = 'income-abroad'; // フォルダ名と同じ。ページは /data/income-abroad/、公開サイトに出す値は /data/income-abroad.json
export const title = 'GDP と GNI の差';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 25,
  label: 'ANNUAL ── 世界銀行',
  text: '海外との所得（利子・配当・賃金など）の受取・支払・収支を、GDP 比で。主要16か国、1990年から。',
};

// key は画面と CSV で使う名前、unit は表示の仕方（src/scripts/indicator-chart.ts）
const INDICATORS = [
  { key: 'receipts', label: '受取', unit: 'pct', digits: 1, note: '海外から受け取った所得、GDP比' },
  { key: 'payments', label: '支払', unit: 'pct', digits: 1, note: '海外へ支払った所得、GDP比' },
  { key: 'balance', label: '収支', unit: 'pct', digits: 1, note: '受取 − 支払、GDP比' },
];
// 計算に使う世界銀行の系列（どれも米ドル）
const SOURCES = [
  { key: 'gdp', id: 'NY.GDP.MKTP.CD', unit: 'usd' },
  { key: 'receipts', id: 'BX.GSR.FCTY.CD', unit: 'usd' },
  { key: 'payments', id: 'BM.GSR.FCTY.CD', unit: 'usd' },
];
const FROM = 1990;
// 世界全体では受取と支払が本来等しく、差は統計上のずれなので、国だけを載せる
const countries = WORLD_BANK.countries.filter((c) => c.code !== 'WLD');

// 値の説明。値そのものは data.csv にある
export const about = { ...WORLD_BANK, countries, indicators: INDICATORS };

// 国際収支統計の米ドルの値を、その年の名目GDP で割って GDP 比（%）にする。どれかの値がない年は空にする
export async function fetchData() {
  const { periods, indicators } = await wbDataset(SOURCES, FROM);
  const [gdp, receipts, payments] = indicators.map((i) => i.data);
  const ratio = (amount) => Object.fromEntries(countries.map(({ code }) => [code, periods.map((_, i) => {
    const [g, r, p] = [gdp[code][i], receipts[code][i], payments[code][i]];
    return g == null || r == null || p == null ? null : round((amount(r, p) / g) * 100, 3);
  })]));
  return {
    periods,
    countries,
    indicators: [
      { key: 'receipts', data: ratio((r) => r) },
      { key: 'payments', data: ratio((_, p) => p) },
      { key: 'balance', data: ratio((r, p) => r - p) },
    ],
  };
}

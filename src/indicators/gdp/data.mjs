// GDP のページのデータ。世界銀行の年次の値で、GDP と GNI の差（海外との所得）も載せる。
import { INCOME_ABROAD, incomeAbroad, WORLD_BANK, wbDataset } from '../shared/worldbank.mjs';

export const name = 'gdp'; // フォルダ名と同じ。ページは /data/gdp/、公開サイトに出す値は /data/gdp.json
export const title = 'GDP';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 10,
  label: 'ANNUAL ── 世界銀行',
  text: '名目GDP・実質GDPとそれぞれの成長率、GNI との差（海外との所得の受取・支払・収支）。主要16か国と世界、1990年から。',
};

// key は画面と CSV で使う名前、id は世界銀行の系列、unit は表示の仕方（src/scripts/indicator-chart.ts）
const INDICATORS = [
  { key: 'gdp', id: 'NY.GDP.MKTP.CD', label: '名目GDP', unit: 'usd', digits: 1, note: '米ドル換算（各年の為替レート）' },
  { key: 'gdpgrowth', id: 'NY.GDP.MKTP.CN', label: '名目GDP成長率', unit: 'pct', yoy: true, digits: 1, note: '前年比、自国通貨建て' },
  { key: 'realgdp', id: 'NY.GDP.MKTP.KD', label: '実質GDP', unit: 'usd', digits: 1, note: '2015年価格の米ドル' },
  { key: 'growth', id: 'NY.GDP.MKTP.KD.ZG', label: '実質GDP成長率', unit: 'pct', digits: 1, note: '前年比' },
];
const FROM = 1990;

// 値の説明。値そのものは data.csv にある
export const about = { ...WORLD_BANK, indicators: [...INDICATORS, ...INCOME_ABROAD] };

export async function fetchData() {
  const d = await wbDataset(INDICATORS, FROM);
  return { ...d, indicators: [...d.indicators, ...(await incomeAbroad(d.periods))] };
}

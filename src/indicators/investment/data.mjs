// 投資のページのデータ（年次）。投資額は世界銀行、資本ストックは Penn World Table（PWT、グローニンゲン大学）から取る。
import { readRows } from '../shared/store.mjs';
import { round, today } from '../shared/util.mjs';
import { WORLD_BANK, wbDataset } from '../shared/worldbank.mjs';
import { fetchPwt } from './pwt.mjs';

export const name = 'investment'; // フォルダ名と同じ。ページは /data/investment/、公開サイトに出す値は /data/investment.json
export const title = '投資';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 28,
  label: 'ANNUAL ── 世界銀行・Penn World Table',
  text: '名目・実質の資本ストックと、名目・実質の投資額（総固定資本形成）。主要16か国、1990年から。',
};
// ほかのページや記事に出す Feature カードの折れ線（at(指標, 国) で値の列を取る）
export const feature = {
  text: '米国、中国、日本の名目投資額の推移',
  lines: (at) => [
    { label: '米国', color: 'var(--s1)', values: at('nominalInvestment', 'USA') },
    { label: '中国', color: 'var(--s2)', values: at('nominalInvestment', 'CHN') },
    { label: '日本', color: 'var(--s3)', values: at('nominalInvestment', 'JPN') },
  ],
};

// 値の説明。値そのものは data.csv にある
export const about = {
  ...WORLD_BANK,
  source: '世界銀行 World Development Indicators（投資額）、Penn World Table（資本ストック）',
  sourceUrl: '#investment-sources', // 出どころが2つあるので、ページの下の説明へ
  indicators: [
    { key: 'nominalStock', label: '名目資本ストック', unit: 'usd', digits: 1, note: '米ドル換算（各年の価格と為替レート）' },
    { key: 'realStock', label: '実質資本ストック', unit: 'usd', digits: 1, note: '2015年価格の米ドル' },
    { key: 'nominalInvestment', label: '名目投資額', unit: 'usd', digits: 1, note: '総固定資本形成、米ドル換算（各年の為替レート）' },
    { key: 'realInvestment', label: '実質投資額', unit: 'usd', digits: 1, note: '総固定資本形成、2015年価格の米ドル' },
  ],
};
const FROM = 1990;
const BASE = '2015'; // 実質の基準年。世界銀行の実質の値とそろえる
const STOCKS = ['nominalStock', 'realStock'];

// 投資額。中国は実質の総固定資本形成が公表されていないので、在庫の増減を含む実質の総資本形成に、
// 名目での固定資本の割合を掛けて推計する（両方の物価の動きが同じとみなす）
async function investment() {
  const d = await wbDataset([
    { key: 'nominalInvestment', id: 'NE.GDI.FTOT.CD', unit: 'usd' },
    { key: 'realInvestment', id: 'NE.GDI.FTOT.KD', unit: 'usd' },
    { key: 'fixed', id: 'NE.GDI.FTOT.CN', unit: 'usd' },
    { key: 'total', id: 'NE.GDI.TOTL.CN', unit: 'usd' },
    { key: 'realTotal', id: 'NE.GDI.TOTL.KD', unit: 'usd' },
  ], FROM);
  const at = (key) => d.indicators.find((i) => i.key === key).data;
  const [fixed, total, realTotal] = ['fixed', 'total', 'realTotal'].map((k) => at(k).CHN);
  const real = at('realInvestment');
  real.CHN = real.CHN.map((v, i) => v ?? (fixed[i] && total[i] && realTotal[i] ? round((realTotal[i] * fixed[i]) / total[i], 0) : null));
  return { periods: d.periods, nominalInvestment: at('nominalInvestment'), realInvestment: real };
}

// 資本ストック。{ 指標: { 国: Map(年 → 米ドル) } } の形で返す。
//   名目 = cn（その年の購買力平価での額）× pl_n（資本の物価水準。購買力平価 ÷ 為替レート）
//   実質 = 2015年の名目 × rnna（自国の不変価格での額）の2015年からの伸び
async function stocks() {
  const pwt = await fetchPwt(about.countries.map((c) => c.code));
  const out = { nominalStock: {}, realStock: {} };
  for (const [c, years] of pwt) {
    const nominal = (y) => y.cn * y.pl_n * 1e6;
    const base = years.get(BASE);
    if (!base) throw new Error(`Penn World Table に ${c} の ${BASE}年の値がありません`);
    out.nominalStock[c] = new Map([...years].map(([p, y]) => [p, round(nominal(y), 0)]));
    out.realStock[c] = new Map([...years].map(([p, y]) => [p, round((nominal(base) * y.rnna) / base.rnna, 0)]));
  }
  return out;
}

// 保存してある資本ストック。PWT に繋がらない日にも、投資額の更新は止めないために使う
function savedStocks() {
  const out = { nominalStock: {}, realStock: {} };
  for (const r of readRows(name)) if (STOCKS.includes(r.indicator)) (out[r.indicator][r.area] ??= new Map()).set(r.period, r.value);
  return out;
}

// PWT は数年に1回しか変わらず、配布元はアクセスが続くと断るので、取りに行くのは毎月1日と15日だけにする。
// ほかの日は保存してある値を使う（まだ保存していなければ、いつでも取りに行く）
async function currentStocks() {
  const saved = savedStocks();
  const checkDay = ['01', '15'].includes(today().slice(8));
  return !checkDay && Object.keys(saved.nominalStock).length ? saved : stocks();
}

export async function fetchData() {
  const [inv, stock] = await Promise.all([
    investment(),
    currentStocks().catch((e) => {
      console.warn(`[indicators] Penn World Table から取得できなかったため、保存してある値を使います：${e.message}`);
      return savedStocks();
    }),
  ]);
  const periods = inv.periods;
  return {
    periods,
    countries: about.countries,
    indicators: about.indicators.map(({ key }) => ({
      key,
      data: STOCKS.includes(key)
        ? Object.fromEntries(about.countries.map(({ code }) => [code, periods.map((p) => stock[key][code]?.get(p) ?? null)]))
        : inv[key],
    })),
  };
}

// インフレ率のページのデータ（月次）。日本は総務省統計局の公表値（統計ダッシュボードの API）、ほかの国・地域は国際決済銀行（BIS）。
import { BIS, BIS_FROM, bisSeries, monthlyDataset } from '../shared/bis.mjs';
import { readRows } from '../shared/store.mjs';

export const name = 'inflation'; // フォルダ名と同じ。ページは /data/inflation/、公開サイトに出す値は /data/inflation.json
export const title = 'インフレ率';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 30,
  label: 'MONTHLY ── 総務省統計局・国際決済銀行',
  text: '消費者物価の前年同月比。主要13の国・地域、2000年から。日本はコアとコアコアも。',
};
// ほかのページや記事に出す Feature カードの折れ線（at(指標, 国) で値の列を取る）
export const feature = {
  text: '米国、ユーロ圏、日本のインフレ率の推移',
  lines: (at) => [
    { label: '米国', color: 'var(--s1)', values: at('inflation', 'US') },
    { label: 'ユーロ圏', color: 'var(--s7)', values: at('inflation', 'XM') },
    { label: '日本', color: 'var(--s3)', values: at('inflation', 'JP') },
  ],
};

// 値の説明。値そのものは data.csv にある
export const about = {
  ...BIS,
  source: '総務省統計局、国際決済銀行（BIS）',
  indicators: [
    { key: 'inflation', label: 'インフレ率', unit: 'pct', digits: 1, note: '消費者物価指数の前年同月比（ユーロ圏は HICP）' },
    { key: 'core', label: 'コア', unit: 'pct', digits: 1, note: '生鮮食品を除く総合の前年同月比。日本だけ' },
    { key: 'corecore', label: 'コアコア', unit: 'pct', digits: 1, note: '生鮮食品及びエネルギーを除く総合の前年同月比。日本だけ' },
  ],
};

// 統計ダッシュボードの系列（前年同月比、2025年基準）。基準は5年ごとに変わり、系列の番号も変わる。
// 次の改定（2030年基準）のあとは、新しい番号に直す。番号は https://dashboard.e-stat.go.jp/api/1.0/Json/getIndicatorInfo で調べられる
const JAPAN = { inflation: '0703010601010030000', core: '0703010601010030010', corecore: '0703010601010030040' };

// 日本の値。{ 指標: Map(YYYY-MM → 値) } の形で返す
async function japanCpi() {
  const query = new URLSearchParams({
    Lang: 'JP',
    IndicatorCode: Object.values(JAPAN).join(','),
    Cycle: '1', // 月次
    RegionalRank: '2', // 全国
    IsSeasonalAdjustment: '1', // 原数値
    TimeFrom: `${BIS_FROM.replace('-', '')}00`,
  });
  const res = await fetch(`https://dashboard.e-stat.go.jp/api/1.0/Json/getData?${query}`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`統計ダッシュボードの API ${res.status}`);
  const rows = (await res.json()).GET_STATS?.STATISTICAL_DATA?.DATA_INF?.DATA_OBJ ?? [];
  const out = Object.fromEntries(Object.entries(JAPAN).map(([key, code]) => [key, new Map(rows
    .map((r) => r.VALUE)
    .filter((v) => v['@indicator'] === code && v.$ !== '' && Number.isFinite(Number(v.$)))
    .map((v) => [`${v['@time'].slice(0, 4)}-${v['@time'].slice(4, 6)}`, Number(v.$)]))]));
  if (Object.values(out).some((m) => !m.size)) throw new Error('統計ダッシュボードの API の応答が想定と違います');
  return out;
}

export async function fetchData() {
  // 片方に繋がらない日も、もう片方は更新する。繋がらなかったほうは、保存してある値を使う
  const saved = (what) => (e) => {
    warn(`${what}の値を取得できなかったため、保存してある値を使います：${e.message}`);
    return null;
  };
  const [bis, stat] = await Promise.all([
    bisSeries('WS_LONG_CPI', (a) => `M.${a}.771`).catch(saved('BIS')), // 消費者物価指数の前年同月比（%）
    japanCpi().catch(saved('日本')),
  ]);
  const cpi = bis ?? savedValues('inflation');
  const japan = stat ?? Object.fromEntries(Object.keys(JAPAN).map((key) => [key, savedValues(key).get('JP') ?? new Map()]));
  // 総務省の公表は BIS より早い。BIS に追い越されたら、基準の改定で系列が止まったとみて知らせる
  const last = (m) => [...(m?.keys() ?? [])].sort().at(-1) ?? '';
  if (bis && last(bis.get('JP')) > last(japan.inflation)) warn('日本の値が BIS より古くなっています。統計ダッシュボードの系列の番号を確かめてください');
  cpi.set('JP', japan.inflation);
  return monthlyDataset(about.indicators.map(({ key }) => ({ key, values: key === 'inflation' ? cpi : new Map([['JP', japan[key]]]) })));
}

// 保存してある値を、地域コード → Map(YYYY-MM → 値) の形で返す
function savedValues(indicator) {
  const byArea = Map.groupBy(readRows(name).filter((r) => r.indicator === indicator), (r) => r.area);
  return new Map([...byArea].map(([area, rows]) => [area, new Map(rows.map((r) => [r.period, r.value]))]));
}

// GitHub の Actions の画面では、注意として目立つように出す
const warn = (message) => console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : '注意：'}${title}：${message}`);

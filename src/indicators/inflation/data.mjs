// インフレ率のページのデータ。国際決済銀行（BIS）の月次の値。
import { BIS, bisSeries, monthlyDataset } from '../shared/bis.mjs';

export const name = 'inflation'; // フォルダ名と同じ。ページは /data/inflation/、公開サイトに出す値は /data/inflation.json
export const title = 'インフレ率';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 30,
  label: 'MONTHLY ── 国際決済銀行',
  text: '消費者物価の前年同月比。主要13の国・地域、2000年から。',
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
  indicators: [{ key: 'inflation', label: 'インフレ率', unit: 'pct', digits: 1, note: '消費者物価指数の前年同月比（ユーロ圏は HICP）' }],
};

export async function fetchData() {
  const values = await bisSeries('WS_LONG_CPI', (a) => `M.${a}.771`); // 消費者物価指数の前年同月比（%）
  return monthlyDataset([{ key: 'inflation', values }]);
}

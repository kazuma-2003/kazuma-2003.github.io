// 人口のページのデータ。世界銀行の年次の値で、値がある 1960年から載せる。
import { WORLD_BANK, wbDataset } from '../shared/worldbank.mjs';

export const name = 'population'; // フォルダ名と同じ。ページは /data/population/、公開サイトに出す値は /data/population.json
export const title = '人口';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 50,
  label: 'ANNUAL ── 世界銀行',
  text: '総人口と人口増加率。主要16か国と世界、1960年から。',
};
// ほかのページや記事に出す Feature カードの折れ線（at(指標, 国) で値の列を取る）
export const feature = {
  text: 'インド、中国、米国の総人口の推移',
  lines: (at) => [
    { label: 'インド', color: 'var(--s8)', values: at('population', 'IND') },
    { label: '中国', color: 'var(--s2)', values: at('population', 'CHN') },
    { label: '米国', color: 'var(--s7)', values: at('population', 'USA') },
  ],
};

const INDICATORS = [
  { key: 'population', id: 'SP.POP.TOTL', label: '総人口', unit: 'people', digits: 0, note: '各年の年央' },
  { key: 'popgrowth', id: 'SP.POP.GROW', label: '人口増加率', unit: 'pct', digits: 2, note: '前年比' },
];
const FROM = 1960;

// 値の説明。値そのものは data.csv にある
export const about = { ...WORLD_BANK, indicators: INDICATORS };

export const fetchData = () => wbDataset(INDICATORS, FROM);

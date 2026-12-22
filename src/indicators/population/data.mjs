// 人口のページのデータ。世界銀行の年次の値で、値がある 1960年から載せる。
import { WORLD_BANK, wbDataset } from '../shared/worldbank.mjs';

export const name = 'population'; // フォルダ名と同じ。ページは /data/population/、公開サイトに出す値は /data/population.json
export const title = '人口';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 50,
  label: 'ANNUAL ── 世界銀行',
  text: '総人口と人口増加率、年齢構成（0〜14歳・15〜64歳・65歳以上の割合）。主要16か国と世界、1960年から。',
};

const INDICATORS = [
  { key: 'population', id: 'SP.POP.TOTL', label: '総人口', unit: 'people', digits: 0, note: '各年の年央' },
  { key: 'popgrowth', id: 'SP.POP.GROW', label: '人口増加率', unit: 'pct', digits: 2, note: '前年比' },
  { key: 'age0014', id: 'SP.POP.0014.TO.ZS', label: '0〜14歳', unit: 'pct', digits: 1, note: '年少人口、総人口比' },
  { key: 'age1564', id: 'SP.POP.1564.TO.ZS', label: '15〜64歳', unit: 'pct', digits: 1, note: '生産年齢人口、総人口比' },
  { key: 'age65', id: 'SP.POP.65UP.TO.ZS', label: '65歳以上', unit: 'pct', digits: 1, note: '老年人口、総人口比（高齢化率）' },
];
const FROM = 1960;

// 値の説明。値そのものは data.csv にある
export const about = { ...WORLD_BANK, indicators: INDICATORS };

export const fetchData = () => wbDataset(INDICATORS, FROM);

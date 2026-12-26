// GNI のページのデータ。世界銀行の年次の値。
import { WORLD_BANK, wbDataset } from '../shared/worldbank.mjs';

export const name = 'gni'; // フォルダ名と同じ。ページは /data/gni/、公開サイトに出す値は /data/gni.json
export const title = 'GNI';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 20,
  label: 'ANNUAL ── 世界銀行',
  text: '名目GNI・実質GNIとそれぞれの成長率。主要16か国と世界、1990年から。',
};
// ほかのページや記事に出す Feature カードの折れ線（at(指標, 国) で値の列を取る）
export const feature = {
  text: '米国、中国、日本の名目GNIの推移',
  lines: (at) => [
    { label: '米国', color: 'var(--s1)', values: at('gni', 'USA') },
    { label: '中国', color: 'var(--s2)', values: at('gni', 'CHN') },
    { label: '日本', color: 'var(--s3)', values: at('gni', 'JPN') },
  ],
};

// key は画面と CSV で使う名前、id は世界銀行の系列、unit は表示の仕方（src/scripts/indicator-chart.ts）
const INDICATORS = [
  { key: 'gni', id: 'NY.GNP.MKTP.CD', label: '名目GNI', unit: 'usd', digits: 1, note: '米ドル換算。GDP＋海外からの所得の純受取' },
  { key: 'gnigrowth', id: 'NY.GNP.MKTP.CN', label: '名目GNI成長率', unit: 'pct', yoy: true, digits: 1, note: '前年比、自国通貨建て' },
  { key: 'realgni', id: 'NY.GNP.MKTP.KD', label: '実質GNI', unit: 'usd', digits: 1, note: '2015年価格の米ドル' },
  { key: 'realgnigrowth', id: 'NY.GNP.MKTP.KD.ZG', label: '実質GNI成長率', unit: 'pct', digits: 1, note: '前年比' },
];
const FROM = 1990;

// 値の説明。値そのものは data.csv にある
export const about = { ...WORLD_BANK, indicators: INDICATORS };

export const fetchData = () => wbDataset(INDICATORS, FROM);

// 国際決済銀行（BIS）の月次の値の取り方。インフレ率と金利のページで使う。
import { monthsUntil, round } from './util.mjs';

// BIS の地域コード。ユーロ圏の国々は欧州中央銀行（ECB）の政策金利が共通なので、ユーロ圏としてまとめる。
export const BIS_AREAS = [
  ['JP', '日本'], ['US', '米国'], ['XM', 'ユーロ圏'], ['GB', '英国'], ['CN', '中国'], ['IN', 'インド'],
  ['CA', 'カナダ'], ['BR', 'ブラジル'], ['RU', 'ロシア'], ['KR', '韓国'], ['AU', '豪州'], ['MX', 'メキシコ'], ['ID', 'インドネシア'],
];
export const BIS_FROM = '2000-01';
// 出どころと国の一覧。各ページの about に入れる
export const BIS = {
  source: '国際決済銀行（BIS）',
  sourceUrl: 'https://data.bis.org/',
  frequency: 'month',
  countries: BIS_AREAS.map(([code, name]) => ({ code, name })),
};

export async function bisSeries(flow, keyOf) {
  const key = keyOf(BIS_AREAS.map(([c]) => c).join('+'));
  const url = `https://stats.bis.org/api/v2/data/dataflow/BIS/${flow}/1.0/${key}?startPeriod=${BIS_FROM}&format=csv&detail=dataonly`;
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`BIS API ${res.status}`);
  const lines = (await res.text()).trim().split(/\r?\n/);
  const head = lines.shift().split(',');
  const [ai, ti, vi] = ['REF_AREA', 'TIME_PERIOD', 'OBS_VALUE'].map((h) => head.indexOf(h));
  if (ai < 0 || ti < 0 || vi < 0) throw new Error('BIS API の応答が想定と違います');
  const out = new Map(); // area → Map(period → value)
  for (const line of lines) {
    const cells = line.split(',');
    const v = Number(cells[vi]);
    if (!Number.isFinite(v)) continue; // 未発表は NaN
    if (!out.has(cells[ai])) out.set(cells[ai], new Map());
    out.get(cells[ai]).set(cells[ti], v);
  }
  return out;
}

// 指標の一覧（key と、地域コード → Map(YYYY-MM → 値) の values）から、ページのデータを作る
export function monthlyDataset(indicators) {
  let last = BIS_FROM;
  for (const { values } of indicators) for (const s of values.values()) for (const p of s.keys()) if (p > last) last = p;
  const periods = monthsUntil(last, BIS_FROM);
  return {
    periods,
    countries: BIS.countries,
    indicators: indicators.map(({ key, values }) => ({
      key,
      data: Object.fromEntries(BIS_AREAS.map(([c]) => [c, periods.map((p) => (values.get(c)?.has(p) ? round(values.get(c).get(p), 3) : null))])),
    })),
  };
}

// 金利のページのデータ（月次）。日本銀行、国際決済銀行（BIS）、IMF、欧州中央銀行（ECB）、カナダ銀行、FRED から取る。
import { BIS, BIS_FROM, bisSeries, monthlyDataset } from '../shared/bis.mjs';
import { readRows } from '../shared/store.mjs';
import { lastMonth, monthsUntil, pad } from '../shared/util.mjs';

export const name = 'interest'; // フォルダ名と同じ。ページは /data/interest/、公開サイトに出す値は /data/interest.json
export const title = '金利';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 40,
  label: 'MONTHLY ── 日本銀行・国際決済銀行ほか',
  text: '預金金利、政策金利（日本は無担保コールレート）、短期・長期プライムレート。主要13の国・地域、2000年から。',
};

// 値の説明。値そのものは data.csv にある
export const about = {
  ...BIS,
  source: '日本銀行、国際決済銀行（BIS）、IMF ほか',
  indicators: [
    { key: 'deposit', label: '預金金利', unit: 'pct', digits: 2, note: '日本は定期預金の新規受入分の平均。預金の種類と期間は国によって違う' },
    { key: 'policy', label: '政策金利', unit: 'pct', digits: 2, note: '日本は無担保コールレート（オーバーナイト物）の月平均、ほかは月末時点' },
    { key: 'shortPrime', label: '短期プライムレート', unit: 'pct', digits: 2, note: '日本・米国・カナダ以外は、これに近い貸出金利' },
    { key: 'longPrime', label: '長期プライムレート', unit: 'pct', digits: 2, note: '日本だけの金利' },
  ],
};

// 金利は国ごとに出どころが違う。どれも { 指標: { 地域コード: Map(YYYY-MM → 値) } } の形で返す。
//   deposit 預金金利、policy 政策金利、shortPrime 短期プライムレート（に当たる貸出金利）、longPrime 長期プライムレート
const getText = async (url, headers, timeout = 60000) => {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.text();
};

// 日本銀行 時系列統計データ検索サイトの API（月次の系列）
async function bojSeries(db, code) {
  const j = JSON.parse(await getText(`https://www.stat-search.boj.or.jp/api/v1/getDataCode?format=json&lang=jp&db=${db}&code=${code}&startDate=${BIS_FROM.replace('-', '')}`));
  const v = j.RESULTSET?.[0]?.VALUES;
  if (!v?.VALUES?.length) throw new Error('日本銀行の API の応答が想定と違います');
  return new Map(v.SURVEY_DATES.map((d, i) => [`${String(d).slice(0, 4)}-${String(d).slice(4, 6)}`, v.VALUES[i]]).filter(([, x]) => x != null));
}

// 日本銀行「長・短期プライムレート（主要行）の推移」の表（変わった日だけの一覧）を、月末時点の値に直す
async function bojPrime() {
  const pages = await Promise.all(['primeold2.htm', 'prime.htm'].map((f) => getText(`https://www.boj.or.jp/statistics/dl/loan/prime/${f}`)));
  const plain = (h) => h.replace(/<sup>.*?<\/sup>/g, '').replace(/&darr;/g, '↓').replace(/<[^>]+>|&nbsp;|\s/g, '');
  const changes = []; // [月, 短期（最頻値）, 長期]。値は、変わらなければ undefined、最頻値が決まらない「不定」は null
  const cell = (c) => (/^[\d.]+/.test(c) ? parseFloat(c) : c.startsWith('不定') ? null : undefined);
  for (const [, tr] of pages.join('').matchAll(/<tr>([\s\S]*?)<\/tr>/g)) {
    const c = [...tr.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((m) => plain(m[1]));
    const d = c[0]?.match(/（(\d{4})）年(\d+)月\d+日/);
    if (d && c.length === 5) changes.push([`${d[1]}-${pad(d[2])}`, cell(c[1]), cell(c[4])]);
  }
  if (changes.length < 100) throw new Error('プライムレートの表の形が想定と違います');
  const [short, long] = [new Map(), new Map()];
  let k = 0, s, l;
  for (const p of monthsUntil(lastMonth(), changes[0][0])) {
    for (; k < changes.length && changes[k][0] <= p; k++) {
      if (changes[k][1] !== undefined) s = changes[k][1];
      if (changes[k][2] !== undefined) l = changes[k][2];
    }
    if (p < BIS_FROM) continue;
    if (s != null) short.set(p, s);
    if (l != null) long.set(p, l);
  }
  return { short, long };
}

// 見出しつきの CSV を、[日付, 値] の並びにする（列の名前か番号で選ぶ）
function csvPairs(text, dateCol, valueCol) {
  const lines = text.trim().split(/\r?\n/).map((l) => l.split(','));
  const col = (c) => (typeof c === 'number' ? c : lines[0].indexOf(c));
  return lines.slice(1).map((c) => [c[col(dateCol)], c[col(valueCol)]]).filter(([d, v]) => /^\d{4}-\d{2}/.test(d) && v && Number.isFinite(Number(v))).map(([d, v]) => [d, Number(v)]);
}
// 同じ月に複数の値があるとき（週次）は、月の最後の値。終わっていない月は載せない
const byMonth = (pairs) => new Map(pairs.map(([d, v]) => [d.slice(0, 7), v]).filter(([p]) => p <= lastMonth()));

const fred = async (id) => byMonth(csvPairs(await getText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${BIS_FROM}-01`), 0, 1));
// ECB の API は応答がないまま止まることがあるので、短めに区切って3回まで試す
async function ecb(key) {
  const url = `https://data-api.ecb.europa.eu/service/data/MIR/${key}?startPeriod=${BIS_FROM}&format=csvdata&detail=dataonly`;
  const once = () => getText(url, {}, 30000);
  const m = byMonth(csvPairs(await once().catch(once).catch(once), 'TIME_PERIOD', 'OBS_VALUE'));
  if (!m.size) throw new Error('ECB の応答が想定と違います');
  return m;
}
async function bankOfCanada(id) {
  const j = JSON.parse(await getText(`https://www.bankofcanada.ca/valet/observations/${id}/json?start_date=${BIS_FROM}-01`));
  return byMonth(j.observations.filter((o) => o[id]?.v).map((o) => [o.d, Number(o[id].v)]).sort(([a], [b]) => (a < b ? -1 : 1)));
}

// IMF Monetary and Financial Statistics の預金金利と貸出金利
const IMF_AREAS = { KOR: 'KR', MEX: 'MX', IDN: 'ID', BRA: 'BR', RUS: 'RU', AUS: 'AU' };
const IMF_KEYS = { MFS135_RT_PT_A_PT: 'deposit', MFS162_RT_PT_A_PT: 'shortPrime' };
async function imfRates() {
  const text = await getText(
    `https://api.imf.org/external/sdmx/2.1/data/IMF.STA,MFS_IR/${Object.keys(IMF_AREAS).join('+')}.${Object.keys(IMF_KEYS).join('+')}.M?startPeriod=${BIS_FROM}`,
    { Accept: 'application/vnd.sdmx.data+csv;version=1.0.0' },
  );
  const lines = text.trim().split(/\r?\n/).map((l) => l.split(','));
  const [ci, ki, ti, vi] = ['COUNTRY', 'INDICATOR', 'TIME_PERIOD', 'OBS_VALUE'].map((h) => lines[0].indexOf(h));
  const out = { deposit: {}, shortPrime: {} };
  for (const c of lines.slice(1)) {
    const [area, key, t] = [IMF_AREAS[c[ci]], IMF_KEYS[c[ki]], /^(\d{4})-M(\d{2})$/.exec(c[ti])];
    if (area && key && t && c[vi] !== '' && Number.isFinite(Number(c[vi]))) (out[key][area] ??= new Map()).set(`${t[1]}-${t[2]}`, Number(c[vi]));
  }
  if (!Object.keys(out.deposit).length) throw new Error('IMF の API の応答が想定と違います');
  return out;
}

// 出どころごとの取得。covers は、その出どころが受け持つ [指標, 地域]（取れないときに保存してある値で埋める範囲）
const RATE_SOURCES = [
  { name: '日本銀行（コールレート）', covers: [['policy', 'JP']], get: async () => ({ policy: { JP: await bojSeries('FM02', 'STRACLUCON') } }) },
  { name: '日本銀行（定期預金）', covers: [['deposit', 'JP']], get: async () => ({ deposit: { JP: await bojSeries('IR03', 'DLDRK_DLDR442DB') } }) },
  { name: '日本銀行（プライムレート）', covers: [['shortPrime', 'JP'], ['longPrime', 'JP']], get: async () => { const p = await bojPrime(); return { shortPrime: { JP: p.short }, longPrime: { JP: p.long } }; } },
  { name: 'FRED（米国）', covers: [['deposit', 'US'], ['shortPrime', 'US']], get: async () => { const [d, s] = await Promise.all([fred('NDR12MCD'), fred('MPRIME')]); return { deposit: { US: d }, shortPrime: { US: s } }; } },
  { name: 'ECB（ユーロ圏）', covers: [['deposit', 'XM'], ['shortPrime', 'XM']], get: async () => { const [d, s] = await Promise.all([ecb('M.U2.B.L22.F.R.A.2250.EUR.N'), ecb('M.U2.B.A2A.F.R.A.2240.EUR.N')]); return { deposit: { XM: d }, shortPrime: { XM: s } }; } },
  { name: 'カナダ銀行', covers: [['deposit', 'CA'], ['shortPrime', 'CA']], get: async () => { const [d, s] = await Promise.all([bankOfCanada('V80691339'), bankOfCanada('V80691311')]); return { deposit: { CA: d }, shortPrime: { CA: s } }; } },
  { name: 'IMF', covers: Object.values(IMF_AREAS).flatMap((a) => [['deposit', a], ['shortPrime', a]]), get: imfRates },
];

export async function fetchData() {
  const [policy, ...parts] = await Promise.all([
    bisSeries('WS_CBPOL', (a) => `M.${a}`), // 政策金利（月末時点、%）
    // 金利の出どころは多いので、1つに繋がらなくても全体は止めず、そこだけ保存してある値を使う
    ...RATE_SOURCES.map((s) => s.get().catch((e) => {
      console.warn(`[indicators] ${s.name} から取得できなかったため、保存してある値を使います：${e.message}`);
      return savedRates(s.covers);
    })),
  ]);
  policy.delete('JP'); // 日本の政策金利は、無担保コールレート（日本銀行）を使う
  const maps = { deposit: new Map(), policy, shortPrime: new Map(), longPrime: new Map() };
  for (const part of parts) for (const [key, areas] of Object.entries(part)) for (const [a, m] of Object.entries(areas)) maps[key].set(a, m);
  return monthlyDataset(about.indicators.map(({ key }) => ({ key, values: maps[key] })));
}

// 保存してある値から、covers の範囲を取り出す（まだなければ空）
function savedRates(covers) {
  const rows = readRows(name);
  const out = {};
  for (const [key, area] of covers) {
    const values = rows.filter((r) => r.indicator === key && r.area === area).map((r) => [r.period, r.value]);
    if (values.length) (out[key] ??= {})[area] = new Map(values);
  }
  return out;
}

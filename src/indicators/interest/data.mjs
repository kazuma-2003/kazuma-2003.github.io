// 金利のページのデータ（月次）。日本銀行、国際決済銀行（BIS）、IMF、FRED、欧州中央銀行（ECB）、カナダ銀行、
// ブラジル中央銀行、中国外貨取引センター、インドネシア銀行から取る。
import { BIS, BIS_AREAS, BIS_FROM, bisSeries, monthlyDataset } from '../shared/bis.mjs';
import { readRows } from '../shared/store.mjs';
import { lastMonth, monthsUntil, pad } from '../shared/util.mjs';

export const name = 'interest'; // フォルダ名と同じ。ページは /data/interest/、公開サイトに出す値は /data/interest.json
export const title = '金利';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 40,
  label: 'MONTHLY ── 日本銀行・国際決済銀行ほか',
  text: '預金金利、政策金利（日本は無担保コールレート）、銀行が貸出の目安にする短期金利と長期金利。主要13の国・地域、2000年から。',
};
// ほかのページや記事に出す Feature カードの折れ線（at(指標, 国) で値の列を取る）
export const feature = {
  text: '米国、ユーロ圏、日本の政策金利の推移',
  lines: (at) => [
    { label: '米国', color: 'var(--s1)', values: at('policy', 'US') },
    { label: 'ユーロ圏', color: 'var(--s7)', values: at('policy', 'XM') },
    { label: '日本', color: 'var(--s3)', values: at('policy', 'JP') },
  ],
};

// 値の説明。値そのものは data.csv にある
export const about = {
  ...BIS,
  source: '日本銀行、国際決済銀行（BIS）、IMF ほか',
  indicators: [
    { key: 'deposit', label: '預金金利', unit: 'pct', digits: 2, note: '日本は定期預金の新規受入分の平均。預金の種類と期間は国によって違う' },
    { key: 'policy', label: '政策金利', unit: 'pct', digits: 2, note: '日本は無担保コールレート（オーバーナイト物）の月平均、ほかは月末時点' },
    { key: 'short', label: '短期金利', unit: 'pct', digits: 2, note: '銀行が変動金利や短期の貸出で目安にする代表的な金利。日本は TIBOR 3か月物。指標は国によって違う' },
    { key: 'long', label: '長期金利', unit: 'pct', digits: 2, note: '銀行が固定金利や長期の貸出で目安にする代表的な金利。中国とブラジル以外は国債の利回り（主に10年物）' },
  ],
};

// 金利は国ごとに出どころが違う。どれも { 指標: { 地域コード: Map(YYYY-MM → 値) } } の形で返す。
//   deposit 預金金利、policy 政策金利、short 短期金利、long 長期金利（どの指標を使うかは Page.astro の表に書いてある）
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

// 見出しつきの CSV を、[日付, 値] の並びにする（列の名前か番号で選ぶ）
function csvPairs(text, dateCol, valueCol) {
  const lines = text.trim().split(/\r?\n/).map((l) => l.split(','));
  const col = (c) => (typeof c === 'number' ? c : lines[0].indexOf(c));
  return lines.slice(1).map((c) => [c[col(dateCol)], c[col(valueCol)]]).filter(([d, v]) => /^\d{4}-\d{2}/.test(d) && v && Number.isFinite(Number(v))).map(([d, v]) => [d, Number(v)]);
}
// 同じ月に複数の値があるとき（週次）は、月の最後の値。終わっていない月は載せない
const byMonth = (pairs) => new Map(pairs.map(([d, v]) => [d.slice(0, 7), v]).filter(([p]) => p <= lastMonth()));
// 日次の値を、月の平均にする
const monthlyMean = (pairs) => new Map([...Map.groupBy(pairs, ([d]) => d.slice(0, 7))].filter(([p]) => p <= lastMonth())
  .map(([p, xs]) => [p, xs.reduce((sum, [, v]) => sum + v, 0) / xs.length]));

// 途中の抜けた月に、直前の月の値を入れる（メキシコの10年物国債は、入札のない月の値がない）
function carryForward(m) {
  const known = [...m.keys()].sort();
  let v;
  return new Map(monthsUntil(known.at(-1), known[0]).map((p) => [p, (v = m.get(p) ?? v)]));
}

// FRED と ECB は、同時に呼ぶと断られたり、応答がないまま止まったりすることがある。1つずつ順番に、短めに区切って3回まで試す
function oneByOne() {
  let last = Promise.resolve();
  return (url) => {
    const once = () => getText(url, {}, 30000);
    const again = () => new Promise((r) => setTimeout(r, 3000)).then(once);
    const result = last.then(once).catch(again).catch(again);
    last = result.catch(() => {});
    return result;
  };
}
const [fredText, ecbText] = [oneByOne(), oneByOne()];
async function fred(id, toMonths = byMonth) {
  const m = toMonths(csvPairs(await fredText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${BIS_FROM}-01`), 0, 1));
  if (!m.size) throw new Error(`FRED ${id} の応答が想定と違います`);
  return m;
}
async function ecb(key) {
  const m = byMonth(csvPairs(await ecbText(`https://data-api.ecb.europa.eu/service/data/${key}?startPeriod=${BIS_FROM}&format=csvdata&detail=dataonly`), 'TIME_PERIOD', 'OBS_VALUE'));
  if (!m.size) throw new Error('ECB の応答が想定と違います');
  return m;
}
async function bankOfCanada(id, toMonths = byMonth) {
  const j = JSON.parse(await getText(`https://www.bankofcanada.ca/valet/observations/${id}/json?start_date=${BIS_FROM}-01`));
  return toMonths(j.observations.filter((o) => o[id]?.v).map((o) => [o.d, Number(o[id].v)]).sort(([a], [b]) => (a < b ? -1 : 1)));
}

// ブラジル中央銀行の時系列（月次）
async function bancoCentral(id) {
  const [y, m] = BIS_FROM.split('-');
  const rows = JSON.parse(await getText(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${id}/dados?formato=json&dataInicial=01/${m}/${y}`));
  const out = byMonth(rows.map(({ data, valor }) => [data.split('/').reverse().join('-'), Number(valor)]));
  if (!out.size) throw new Error('ブラジル中央銀行の応答が想定と違います');
  return out;
}

// 中国のローンプライムレート（LPR）5年超。今の制度になった2019年8月から。1年分ずつしか取れない
async function lpr5y() {
  const pairs = [];
  for (let y = 2019; y <= Number(lastMonth().slice(0, 4)); y++) {
    const j = JSON.parse(await getText(`https://www.chinamoney.com.cn/ags/ms/cm-u-bk-currency/LprHis?lang=CN&strStartDate=${y}-01-01&strEndDate=${y}-12-31`));
    if (!j.records?.length) throw new Error(`中国外貨取引センターの応答に${y}年の値がありません`);
    pairs.push(...j.records.map((r) => [r.showDateCN, Number(r['5Y'])]).filter(([, v]) => Number.isFinite(v)));
  }
  return byMonth(pairs.sort(([a], [b]) => (a < b ? -1 : 1)));
}

// インドネシア銀行の INDONIA（翌日物の銀行間金利、日次）。検索フォームに期間を入れて送り、返ってきた表を読む
async function indonia() {
  const url = 'https://www.bi.go.id/en/statistik/indikator/historis-compounded-indonia-index.aspx';
  const headers = { 'User-Agent': 'Mozilla/5.0 (compatible; statistics-updater/1.0)' };
  const inputs = [...(await getText(url, headers)).matchAll(/<input[^>]*>/g)].map(([tag]) => {
    const attr = (a) => (tag.match(new RegExp(`\\s${a}="([^"]*)"`))?.[1] ?? '').replaceAll('&amp;', '&');
    return { name: attr('name'), type: attr('type'), value: attr('value') };
  });
  const body = new URLSearchParams(inputs.filter((i) => i.name && i.type === 'hidden').map((i) => [i.name, i.value]));
  const [y, m] = lastMonth().split('-');
  for (const [field, value] of [['dtBulanFrom', '01/2018'], ['dtBulanTo', `${m}/${y}`], ['ButtonFilter', 'Submit']]) {
    const input = inputs.find((i) => i.name.includes('PlaceHolderMain') && i.name.endsWith(field));
    if (!input) throw new Error('インドネシア銀行のページの形が想定と違います');
    body.set(input.name, value);
  }
  const res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`www.bi.go.id ${res.status}`);
  // 1つ目の表が INDONIA（日付と値の2列）。その下の表は、これを複利で計算した値
  const table = (await res.text()).split('id="tableData"')[1]?.match(/<table[\s\S]*?<\/table>/)?.[0] ?? '';
  if (!table.includes('INDONIA(%)')) throw new Error('インドネシア銀行の表の形が想定と違います');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pairs = [...table.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].flatMap(([, tr]) => {
    const [, d, mon, year, v] = tr.replace(/<[^>]+>/g, ' ').match(/(\d{1,2}) ([A-Z][a-z]{2})[a-z]* (\d{4})\s+([\d.]+)/) ?? [];
    return d && months.includes(mon) ? [[`${year}-${pad(months.indexOf(mon) + 1)}-${pad(d)}`, Number(v)]] : [];
  });
  if (!pairs.length) throw new Error('インドネシア銀行の表に値がありません');
  return monthlyMean(pairs);
}

// IMF Monetary and Financial Statistics の預金金利。ロシアは銀行間金利と国債利回りも使う
const IMF_AREAS = { KOR: 'KR', MEX: 'MX', IDN: 'ID', BRA: 'BR', RUS: 'RU', AUS: 'AU' };
const IMF_KEYS = { MFS135_RT_PT_A_PT: 'deposit', MMRT_RT_PT_A_PT: 'short', S13BOND_RT_PT_A_PT: 'long' };
const IMF_COVERS = [...Object.values(IMF_AREAS).map((a) => ['deposit', a]), ['short', 'RU'], ['long', 'RU']];
async function imfRates() {
  const text = await getText(
    `https://api.imf.org/external/sdmx/2.1/data/IMF.STA,MFS_IR/${Object.keys(IMF_AREAS).join('+')}.${Object.keys(IMF_KEYS).join('+')}.M?startPeriod=${BIS_FROM}`,
    { Accept: 'application/vnd.sdmx.data+csv;version=1.0.0' },
  );
  const lines = text.trim().split(/\r?\n/).map((l) => l.split(','));
  const [ci, ki, ti, vi] = ['COUNTRY', 'INDICATOR', 'TIME_PERIOD', 'OBS_VALUE'].map((h) => lines[0].indexOf(h));
  const out = {};
  for (const c of lines.slice(1)) {
    const [area, key, t] = [IMF_AREAS[c[ci]], IMF_KEYS[c[ki]], /^(\d{4})-M(\d{2})$/.exec(c[ti])];
    if (!IMF_COVERS.some(([k, a]) => k === key && a === area)) continue;
    if (t && c[vi] !== '' && Number.isFinite(Number(c[vi]))) ((out[key] ??= {})[area] ??= new Map()).set(`${t[1]}-${t[2]}`, Number(c[vi]));
  }
  if (!out.deposit) throw new Error('IMF の API の応答が想定と違います');
  return out;
}

// 出どころごとの取得。covers は、その出どころが受け持つ [指標, 地域]（取れないときに保存してある値で埋める範囲）
const one = (name, key, area, get) => ({ name, covers: [[key, area]], get: async () => ({ [key]: { [area]: await get() } }) });
const RATE_SOURCES = [
  one('日本銀行（コールレート）', 'policy', 'JP', () => bojSeries('FM02', 'STRACLUCON')),
  one('日本銀行（定期預金）', 'deposit', 'JP', () => bojSeries('IR03', 'DLDRK_DLDR442DB')),
  one('FRED（米国の預金）', 'deposit', 'US', () => fred('NDR12MCD')),
  one('ECB（ユーロ圏の預金）', 'deposit', 'XM', () => ecb('MIR/M.U2.B.L22.F.R.A.2250.EUR.N')),
  one('カナダ銀行（定期預金）', 'deposit', 'CA', () => bankOfCanada('V80691339')),
  // 短期金利
  one('FRED（日本の TIBOR）', 'short', 'JP', () => fred('IR3TIB01JPM156N')),
  one('FRED（米国の SOFR）', 'short', 'US', () => fred('SOFR', monthlyMean)),
  one('ECB（EURIBOR）', 'short', 'XM', () => ecb('FM/M.U2.EUR.RT.MM.EURIBOR3MD_.HSTA')),
  one('FRED（英国の SONIA）', 'short', 'GB', () => fred('IUDSOIA', monthlyMean)),
  one('FRED（インドの3か月物）', 'short', 'IN', () => fred('INDIR3TIB01STM')),
  one('カナダ銀行（CORRA）', 'short', 'CA', () => bankOfCanada('AVG.INTWO', monthlyMean)),
  one('ブラジル中央銀行（CDI）', 'short', 'BR', () => bancoCentral(4392)),
  one('FRED（韓国の3か月物）', 'short', 'KR', () => fred('IR3TIB01KRM156N')),
  one('FRED（豪州の3か月物）', 'short', 'AU', () => fred('IR3TIB01AUM156N')),
  one('FRED（メキシコの3か月物）', 'short', 'MX', () => fred('IR3TIB01MXM156N')),
  one('インドネシア銀行（INDONIA）', 'short', 'ID', indonia),
  // 長期金利
  ...[['JP', 'IRLTLT01JPM156N'], ['US', 'GS10'], ['GB', 'IRLTLT01GBM156N'], ['IN', 'INDIRLTLT01STM'], ['CA', 'IRLTLT01CAM156N'], ['KR', 'IRLTLT01KRM156N'], ['AU', 'IRLTLT01AUM156N']]
    .map(([area, id]) => one(`FRED（10年物国債、${area}）`, 'long', area, () => fred(id))),
  one('FRED（10年物国債、MX）', 'long', 'MX', async () => carryForward(await fred('IRLTLT01MXM156N'))),
  one('ECB（10年物国債）', 'long', 'XM', () => ecb('FM/M.U2.EUR.4F.BB.U2_10Y.YLD')),
  one('中国外貨取引センター（LPR 5年超）', 'long', 'CN', lpr5y),
  one('ブラジル中央銀行（TJLP）', 'long', 'BR', () => bancoCentral(256)),
  { name: 'IMF', covers: IMF_COVERS, get: imfRates },
];

export async function fetchData() {
  const [policy, ...parts] = await Promise.all([
    // 政策金利（月末時点、%）。BIS に繋がらない日も、ほかの金利は更新する
    bisSeries('WS_CBPOL').catch((e) => {
      console.warn(`[indicators] BIS から取得できなかったため、保存してある値を使います：${e.message}`);
      return new Map(Object.entries(savedRates(BIS_AREAS.map(([a]) => ['policy', a])).policy ?? {}));
    }),
    // 金利の出どころは多いので、1つに繋がらなくても全体は止めず、そこだけ保存してある値を使う
    ...RATE_SOURCES.map((s) => s.get().catch((e) => {
      console.warn(`[indicators] ${s.name} から取得できなかったため、保存してある値を使います：${e.message}`);
      return savedRates(s.covers);
    })),
  ]);
  policy.delete('JP'); // 日本の政策金利は、無担保コールレート（日本銀行）を使う
  // 中国の短期金利は、BIS が政策金利として載せている1年物の LPR（2019年8月より前は、人民銀行が定めた1年物の貸出基準金利）
  const maps = { deposit: new Map(), policy, short: new Map([['CN', policy.get('CN') ?? new Map()]]), long: new Map() };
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

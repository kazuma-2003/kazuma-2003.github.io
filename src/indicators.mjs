// 「経済指標」のページ（/data/…）に載せる各国の時系列を、公的機関の公開 API から取る。
//   GDP、GNI、海外からの所得、人口（年次）…… 世界銀行 World Development Indicators
//   インフレ率と金利（月次）…… 国際決済銀行（BIS）、日本銀行、IMF、欧州中央銀行（ECB）、カナダ銀行、FRED
// サイトのビルドと、毎日の更新確認（scripts/gdp-changed.mjs）で共通に使う。
// どちらの API にも繋がらないときは、公開中のサイトが持っている値（/data/*.json）を使う。

export const SITE = 'https://kazuma-2003.github.io';

// ---------------- GDP と GNI、人口（世界銀行・年次） ----------------

const WB_COUNTRIES = [
  ['WLD', '世界'], ['USA', '米国'], ['CHN', '中国'], ['DEU', 'ドイツ'], ['JPN', '日本'], ['IND', 'インド'],
  ['GBR', '英国'], ['FRA', 'フランス'], ['ITA', 'イタリア'], ['CAN', 'カナダ'], ['BRA', 'ブラジル'], ['RUS', 'ロシア'],
  ['KOR', '韓国'], ['AUS', '豪州'], ['ESP', 'スペイン'], ['MEX', 'メキシコ'], ['IDN', 'インドネシア'],
];

// key は画面と CSV で使う名前、unit は表示の仕方（src/scripts/indicator-chart.ts）。
// yoy は、取った値（自国通貨建ての金額）から前年比を計算して載せる指標
const WB_INDICATORS = [
  { key: 'gdp', id: 'NY.GDP.MKTP.CD', label: '名目GDP', unit: 'usd', note: '米ドル換算（各年の為替レート）' },
  { key: 'gdpgrowth', id: 'NY.GDP.MKTP.CN', label: '名目GDP成長率', unit: 'pct', yoy: true, note: '前年比、自国通貨建て' },
  { key: 'realgdp', id: 'NY.GDP.MKTP.KD', label: '実質GDP', unit: 'usd', note: '2015年価格の米ドル' },
  { key: 'growth', id: 'NY.GDP.MKTP.KD.ZG', label: '実質GDP成長率', unit: 'pct', note: '前年比' },
  { key: 'gni', id: 'NY.GNP.MKTP.CD', label: '名目GNI', unit: 'usd', note: '米ドル換算。GDP＋海外からの所得の純受取' },
  { key: 'gnigrowth', id: 'NY.GNP.MKTP.CN', label: '名目GNI成長率', unit: 'pct', yoy: true, note: '前年比、自国通貨建て' },
  { key: 'realgni', id: 'NY.GNP.MKTP.KD', label: '実質GNI', unit: 'usd', note: '2015年価格の米ドル' },
  { key: 'realgnigrowth', id: 'NY.GNP.MKTP.KD.ZG', label: '実質GNI成長率', unit: 'pct', note: '前年比' },
];
// GDP と GNI の差（海外との所得のやりとり）。国際収支統計の米ドルの値を、その年の名目GDP で割って載せる
const WB_INCOME = { receipts: 'BX.GSR.FCTY.CD', payments: 'BM.GSR.FCTY.CD' };
const WB_FROM = 1990;

// 最初の年の前年比も出せるよう、既定では1年前から取る
async function wbIndicator(id, from = WB_FROM - 1) {
  const codes = WB_COUNTRIES.map(([c]) => c).join(';');
  const url = `https://api.worldbank.org/v2/country/${codes}/indicator/${id}?format=json&date=${from}:2100&per_page=20000`;
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`World Bank API ${res.status}`);
  const [, rows] = await res.json();
  if (!Array.isArray(rows)) throw new Error('World Bank API の応答が想定と違います');
  return rows;
}

export async function fetchGdpGni() {
  const [raw, [receiptRows, paymentRows]] = await Promise.all([
    Promise.all(WB_INDICATORS.map((i) => wbIndicator(i.id))),
    Promise.all([wbIndicator(WB_INCOME.receipts), wbIndicator(WB_INCOME.payments)]),
  ]);
  // 値がひとつでもある年までを軸にする（最新年は未発表の国が多いので、空の年は落とす）
  let last = WB_FROM;
  for (const rows of raw) for (const r of rows) if (r.value != null) last = Math.max(last, Number(r.date));
  const periods = [];
  for (let y = WB_FROM; y <= last; y++) periods.push(String(y));
  const index = new Map(periods.map((p, i) => [p, i]));
  const indicators = WB_INDICATORS.map((ind, k) => {
    const data = Object.fromEntries(WB_COUNTRIES.map(([c]) => [c, periods.map(() => null)]));
    const amounts = new Map(raw[k].map((r) => [`${r.countryiso3code}:${r.date}`, r.value]));
    for (const r of raw[k]) {
      const i = index.get(r.date);
      const prev = amounts.get(`${r.countryiso3code}:${r.date - 1}`);
      const v = !ind.yoy ? r.value : r.value != null && prev ? (r.value / prev - 1) * 100 : null;
      if (i !== undefined && v != null && data[r.countryiso3code]) data[r.countryiso3code][i] = round(v, ind.unit === 'pct' ? 3 : 0);
    }
    return { key: ind.key, label: ind.label, unit: ind.unit, note: ind.note, digits: 1, data };
  });
  indicators.push(...incomeIndicators(raw[0], receiptRows, paymentRows, periods));
  return {
    source: '世界銀行 World Development Indicators',
    sourceUrl: 'https://databank.worldbank.org/source/world-development-indicators',
    frequency: 'year',
    fetched: today(),
    periods,
    countries: WB_COUNTRIES.map(([code, name]) => ({ code, name })),
    indicators,
  };
}

// 海外との所得の受取・支払・収支（受取 − 支払）を GDP 比（%）にする。どれかの値がない年は空にする
function incomeIndicators(gdpRows, receiptRows, paymentRows, periods) {
  const valueOf = (rows) => {
    const m = new Map(rows.map((r) => [`${r.countryiso3code}:${r.date}`, r.value]));
    return (c, p) => m.get(`${c}:${p}`) ?? null;
  };
  const [gdp, receipts, payments] = [gdpRows, receiptRows, paymentRows].map(valueOf);
  const ratio = (amount) => Object.fromEntries(WB_COUNTRIES.map(([c]) => [c, periods.map((p) => {
    const [g, r, q] = [gdp(c, p), receipts(c, p), payments(c, p)];
    return g == null || r == null || q == null ? null : round((amount(r, q) / g) * 100, 3);
  })]));
  return [
    { key: 'receipts', label: '受取', unit: 'pct', digits: 1, note: '海外から受け取った所得、GDP比', data: ratio((r) => r) },
    { key: 'payments', label: '支払', unit: 'pct', digits: 1, note: '海外へ支払った所得、GDP比', data: ratio((_, q) => q) },
    { key: 'balance', label: '収支', unit: 'pct', digits: 1, note: '受取 − 支払、GDP比', data: ratio((r, q) => r - q) },
  ];
}

// 人口。世界銀行に値がある 1960年から載せる
const POP_INDICATORS = [
  { key: 'population', id: 'SP.POP.TOTL', label: '総人口', unit: 'people', digits: 0, note: '各年の年央' },
  { key: 'popgrowth', id: 'SP.POP.GROW', label: '人口増加率', unit: 'pct', digits: 2, note: '前年比' },
  { key: 'age0014', id: 'SP.POP.0014.TO.ZS', label: '0〜14歳', unit: 'pct', digits: 1, note: '年少人口、総人口比' },
  { key: 'age1564', id: 'SP.POP.1564.TO.ZS', label: '15〜64歳', unit: 'pct', digits: 1, note: '生産年齢人口、総人口比' },
  { key: 'age65', id: 'SP.POP.65UP.TO.ZS', label: '65歳以上', unit: 'pct', digits: 1, note: '老年人口、総人口比（高齢化率）' },
];
const POP_FROM = 1960;

export async function fetchPopulation() {
  const raw = await Promise.all(POP_INDICATORS.map((i) => wbIndicator(i.id, POP_FROM)));
  const last = Math.max(POP_FROM, ...raw.flat().filter((r) => r.value != null).map((r) => Number(r.date)));
  const periods = Array.from({ length: last - POP_FROM + 1 }, (_, i) => String(POP_FROM + i));
  return {
    source: '世界銀行 World Development Indicators',
    sourceUrl: 'https://databank.worldbank.org/source/world-development-indicators',
    frequency: 'year',
    fetched: today(),
    periods,
    countries: WB_COUNTRIES.map(([code, name]) => ({ code, name })),
    indicators: POP_INDICATORS.map(({ id, ...ind }, k) => {
      const values = new Map(raw[k].map((r) => [`${r.countryiso3code}:${r.date}`, r.value]));
      const at = (c, p) => values.get(`${c}:${p}`) ?? null;
      const data = Object.fromEntries(WB_COUNTRIES.map(([c]) => [c, periods.map((p) => (at(c, p) == null ? null : round(at(c, p), ind.unit === 'pct' ? 3 : 0)))]));
      return { ...ind, data };
    }),
  };
}

// ---------------- インフレ率と金利（月次） ----------------

// BIS の地域コード。ユーロ圏の国々は欧州中央銀行（ECB）の政策金利が共通なので、ユーロ圏としてまとめる。
const BIS_AREAS = [
  ['JP', '日本'], ['US', '米国'], ['XM', 'ユーロ圏'], ['GB', '英国'], ['CN', '中国'], ['IN', 'インド'],
  ['CA', 'カナダ'], ['BR', 'ブラジル'], ['RU', 'ロシア'], ['KR', '韓国'], ['AU', '豪州'], ['MX', 'メキシコ'], ['ID', 'インドネシア'],
];
const BIS_FROM = '2000-01';

async function bisSeries(flow, keyOf) {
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

// 出どころごとの取得。covers は、その出どころが受け持つ [指標, 地域]（取れないときに公開中の値で埋める範囲）
const RATE_SOURCES = [
  { name: '日本銀行（コールレート）', covers: [['policy', 'JP']], get: async () => ({ policy: { JP: await bojSeries('FM02', 'STRACLUCON') } }) },
  { name: '日本銀行（定期預金）', covers: [['deposit', 'JP']], get: async () => ({ deposit: { JP: await bojSeries('IR03', 'DLDRK_DLDR442DB') } }) },
  { name: '日本銀行（プライムレート）', covers: [['shortPrime', 'JP'], ['longPrime', 'JP']], get: async () => { const p = await bojPrime(); return { shortPrime: { JP: p.short }, longPrime: { JP: p.long } }; } },
  { name: 'FRED（米国）', covers: [['deposit', 'US'], ['shortPrime', 'US']], get: async () => { const [d, s] = await Promise.all([fred('NDR12MCD'), fred('MPRIME')]); return { deposit: { US: d }, shortPrime: { US: s } }; } },
  { name: 'ECB（ユーロ圏）', covers: [['deposit', 'XM'], ['shortPrime', 'XM']], get: async () => { const [d, s] = await Promise.all([ecb('M.U2.B.L22.F.R.A.2250.EUR.N'), ecb('M.U2.B.A2A.F.R.A.2240.EUR.N')]); return { deposit: { XM: d }, shortPrime: { XM: s } }; } },
  { name: 'カナダ銀行', covers: [['deposit', 'CA'], ['shortPrime', 'CA']], get: async () => { const [d, s] = await Promise.all([bankOfCanada('V80691339'), bankOfCanada('V80691311')]); return { deposit: { CA: d }, shortPrime: { CA: s } }; } },
  { name: 'IMF', covers: Object.values(IMF_AREAS).flatMap((a) => [['deposit', a], ['shortPrime', a]]), get: imfRates },
];

export async function fetchRates() {
  const [cpi, policy, ...parts] = await Promise.all([
    bisSeries('WS_LONG_CPI', (a) => `M.${a}.771`), // 消費者物価指数の前年同月比（%）
    bisSeries('WS_CBPOL', (a) => `M.${a}`), // 政策金利（月末時点、%）
    // 金利の出どころは多いので、1つに繋がらなくても全体は止めず、そこだけ公開中の値を使う
    ...RATE_SOURCES.map((s) => s.get().catch(async (e) => {
      console.warn(`[indicators] ${s.name} から取得できなかったため、公開中の値を使います：${e.message}`);
      return liveRates(s.covers);
    })),
  ]);
  policy.delete('JP'); // 日本の政策金利は、無担保コールレート（日本銀行）を使う
  const maps = { inflation: cpi, deposit: new Map(), policy, shortPrime: new Map(), longPrime: new Map() };
  for (const part of parts) for (const [key, areas] of Object.entries(part)) for (const [a, m] of Object.entries(areas)) maps[key].set(a, m);
  let last = BIS_FROM;
  for (const m of Object.values(maps)) for (const s of m.values()) for (const p of s.keys()) if (p > last) last = p;
  const periods = monthsUntil(last);
  const series = (key) => Object.fromEntries(BIS_AREAS.map(([c]) => [c, periods.map((p) => (maps[key].get(c)?.has(p) ? round(maps[key].get(c).get(p), 3) : null))]));
  return {
    source: '国際決済銀行（BIS）',
    sourceUrl: 'https://data.bis.org/',
    frequency: 'month',
    fetched: today(),
    periods,
    countries: BIS_AREAS.map(([code, name]) => ({ code, name })),
    indicators: [
      { key: 'inflation', label: 'インフレ率', unit: 'pct', digits: 1, note: '消費者物価指数の前年同月比（ユーロ圏は HICP）', data: series('inflation') },
      { key: 'deposit', label: '預金金利', unit: 'pct', digits: 2, note: '日本は定期預金の新規受入分の平均。預金の種類と期間は国によって違う', data: series('deposit') },
      { key: 'policy', label: '政策金利', unit: 'pct', digits: 2, note: '日本は無担保コールレート（オーバーナイト物）の月平均、ほかは月末時点', data: series('policy') },
      { key: 'shortPrime', label: '短期プライムレート', unit: 'pct', digits: 2, note: '日本・米国・カナダ以外は、これに近い貸出金利', data: series('shortPrime') },
      { key: 'longPrime', label: '長期プライムレート', unit: 'pct', digits: 2, note: '日本だけの金利', data: series('longPrime') },
    ],
  };
}

// 公開中の /data/rates.json から、covers の範囲を取り出す（まだ載っていなければ空）
async function liveRates(covers) {
  const live = await fetchLive('rates').catch(() => null);
  const out = {};
  for (const [key, area] of covers) {
    const values = live?.indicators.find((i) => i.key === key)?.data[area];
    if (values) (out[key] ??= {})[area] = new Map(live.periods.map((p, i) => [p, values[i]]).filter(([, v]) => v != null));
  }
  return out;
}

// BIS_FROM（か from）から last までの月（YYYY-MM）
function monthsUntil(last, from = BIS_FROM) {
  const out = [];
  for (let [y, mo] = from.split('-').map(Number); `${y}-${pad(mo)}` <= last; mo === 12 ? ((y += 1), (mo = 1)) : (mo += 1)) out.push(`${y}-${pad(mo)}`);
  return out;
}
// 終わった月のうち、いちばん新しい月
function lastMonth() {
  const d = new Date();
  d.setUTCDate(0);
  return d.toISOString().slice(0, 7);
}

// ---------------- 共通 ----------------

export const DATASETS = {
  'gdp-gni': { fetch: fetchGdpGni, title: 'GDP・GNI・海外からの所得' },
  rates: { fetch: fetchRates, title: 'インフレ率と金利' },
  population: { fetch: fetchPopulation, title: '人口' },
};

// 表示に関わる値だけを比べるための文字列（取得日は除く）
export const datasetKey = (d) => JSON.stringify([d.periods, d.indicators.map((i) => [i.key, i.data])]);

// ページに載せる指標だけを取り出す（omit は除く国）。指標がそろわなければ null
export function pickIndicators(d, keys, omit = []) {
  const indicators = keys.map((k) => d?.indicators.find((i) => i.key === k));
  if (indicators.includes(undefined)) return null;
  const without = (data) => Object.fromEntries(Object.entries(data).filter(([c]) => !omit.includes(c)));
  return {
    ...d,
    countries: d.countries.filter((c) => !omit.includes(c.code)),
    indicators: indicators.map((i) => ({ ...i, data: without(i.data) })),
  };
}

// 公開中のサイトが持っている値（API に繋がらないときの予備）
export async function fetchLive(name) {
  const res = await fetch(`${SITE}/data/${name}.json`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`公開中のサイト ${res.status}`);
  return res.json();
}

const cache = new Map();
// ビルドで1回だけ取る。API に繋がらなければ公開中の値、それもだめなら null（ページは「取得できませんでした」と出す）。
export function getDataset(name) {
  if (!cache.has(name)) {
    cache.set(name, DATASETS[name].fetch().catch(async (e) => {
      console.warn(`[indicators] ${name} を API から取得できなかったため、公開中の値を使います：${e.message}`);
      return fetchLive(name).catch((e2) => {
        console.warn(`[indicators] ${name} は公開中の値も取得できませんでした：${e2.message}`);
        return null;
      });
    }));
  }
  return cache.get(name);
}

function round(v, digits) {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
const pad = (n) => String(n).padStart(2, '0');
const today = () => new Date().toISOString().slice(0, 10);

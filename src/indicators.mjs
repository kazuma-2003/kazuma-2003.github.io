// 「経済指標」のページ（/data/…）に載せる各国の時系列を、公的機関の公開 API から取る。
//   GDP、GNI、海外からの所得（年次）…… 世界銀行 World Development Indicators
//   インフレ率と政策金利（月次）…… 国際決済銀行（BIS）の統計
// サイトのビルドと、毎日の更新確認（scripts/gdp-changed.mjs）で共通に使う。
// どちらの API にも繋がらないときは、公開中のサイトが持っている値（/data/*.json）を使う。

export const SITE = 'https://kazuma-2003.github.io';

// ---------------- GDP と GNI（世界銀行・年次） ----------------

const WB_COUNTRIES = [
  ['WLD', '世界'], ['USA', '米国'], ['CHN', '中国'], ['DEU', 'ドイツ'], ['JPN', '日本'], ['IND', 'インド'],
  ['GBR', '英国'], ['FRA', 'フランス'], ['ITA', 'イタリア'], ['CAN', 'カナダ'], ['BRA', 'ブラジル'], ['RUS', 'ロシア'],
  ['KOR', '韓国'], ['AUS', '豪州'], ['ESP', 'スペイン'], ['MEX', 'メキシコ'], ['IDN', 'インドネシア'],
];

// key は画面と CSV で使う名前、unit は表示の仕方（src/scripts/indicator-chart.ts）
const WB_INDICATORS = [
  { key: 'gdp', id: 'NY.GDP.MKTP.CD', label: '名目GDP', unit: 'usd', note: '米ドル換算（各年の為替レート）' },
  { key: 'growth', id: 'NY.GDP.MKTP.KD.ZG', label: '実質GDP成長率', unit: 'pct', note: '前年比' },
  { key: 'gdppc', id: 'NY.GDP.PCAP.CD', label: '1人当たりGDP', unit: 'usdpc', note: '米ドル換算' },
  { key: 'gni', id: 'NY.GNP.MKTP.CD', label: '名目GNI', unit: 'usd', note: '米ドル換算。GDP＋海外からの所得の純受取' },
  { key: 'gnipc', id: 'NY.GNP.PCAP.CD', label: '1人当たりGNI', unit: 'usdpc', note: 'アトラス方式（世界銀行の所得分類に使う値）' },
];
// GDP と GNI の差（海外との所得のやりとり）。国際収支統計の米ドルの値を、その年の名目GDP で割って載せる
const WB_INCOME = { receipts: 'BX.GSR.FCTY.CD', payments: 'BM.GSR.FCTY.CD' };
const WB_FROM = 1990;

async function wbIndicator(id) {
  const codes = WB_COUNTRIES.map(([c]) => c).join(';');
  const url = `https://api.worldbank.org/v2/country/${codes}/indicator/${id}?format=json&date=${WB_FROM}:2100&per_page=20000`;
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
    for (const r of raw[k]) {
      const i = index.get(r.date);
      if (i !== undefined && r.value != null && data[r.countryiso3code]) data[r.countryiso3code][i] = round(r.value, ind.unit === 'pct' ? 3 : 0);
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

// ---------------- インフレ率と政策金利（BIS・月次） ----------------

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

export async function fetchRates() {
  const [cpi, rate] = await Promise.all([
    bisSeries('WS_LONG_CPI', (a) => `M.${a}.771`), // 消費者物価指数の前年同月比（%）
    bisSeries('WS_CBPOL', (a) => `M.${a}`), // 政策金利（月末時点、%）
  ]);
  let last = BIS_FROM;
  for (const m of [cpi, rate]) for (const s of m.values()) for (const p of s.keys()) if (p > last) last = p;
  const periods = [];
  for (let [y, mo] = BIS_FROM.split('-').map(Number); `${y}-${pad(mo)}` <= last; mo === 12 ? ((y += 1), (mo = 1)) : (mo += 1)) periods.push(`${y}-${pad(mo)}`);
  const series = (m) => Object.fromEntries(BIS_AREAS.map(([c]) => [c, periods.map((p) => (m.get(c)?.has(p) ? round(m.get(c).get(p), 3) : null))]));
  const inflation = series(cpi);
  const policy = series(rate);
  // 実質政策金利＝政策金利−インフレ率（同じ月の値どうし）
  const real = Object.fromEntries(BIS_AREAS.map(([c]) => [c, periods.map((_, i) => (policy[c][i] != null && inflation[c][i] != null ? round(policy[c][i] - inflation[c][i], 3) : null))]));
  return {
    source: '国際決済銀行（BIS）',
    sourceUrl: 'https://data.bis.org/',
    frequency: 'month',
    fetched: today(),
    periods,
    countries: BIS_AREAS.map(([code, name]) => ({ code, name })),
    indicators: [
      { key: 'inflation', label: 'インフレ率', unit: 'pct', digits: 1, note: '消費者物価指数の前年同月比（ユーロ圏は HICP）', data: inflation },
      { key: 'policy', label: '政策金利', unit: 'pct', digits: 2, note: '月末時点。米国は FF 金利の誘導目標レンジの中央値', data: policy },
      { key: 'real', label: '実質政策金利', unit: 'pct', digits: 1, note: '政策金利 − インフレ率（同じ月の値の差）', data: real },
    ],
  };
}

// ---------------- 共通 ----------------

export const DATASETS = {
  'gdp-gni': { fetch: fetchGdpGni, title: 'GDP・GNI・海外からの所得' },
  rates: { fetch: fetchRates, title: 'インフレ率と政策金利' },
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

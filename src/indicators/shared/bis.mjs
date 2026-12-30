// 国際決済銀行（BIS）の月次の値の取り方。インフレ率と金利のページで使う。
import { inflateRawSync } from 'node:zlib';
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

// flow は BIS のデータの名前。unit は、同じ国に単位の違う系列があるときに選ぶ単位（771 は前年同月比）。
// 地域コード → Map(YYYY-MM → 値) の形で返す。API が止まっているときは、同じ値が入っている一括ファイルから取る
export function bisSeries(flow, unit) {
  return fromApi(flow, unit).catch((e) => {
    console.log(`BIS の API から取得できなかったため、一括ファイルから取ります（${flow}、${e.message}）`);
    return fromBulkFile(flow, unit).catch((e2) => { throw new Error(`${e.message}、${e2.message}`); });
  });
}

async function fromApi(flow, unit) {
  const key = ['M', BIS_AREAS.map(([c]) => c).join('+'), unit].filter(Boolean).join('.');
  const url = `https://stats.bis.org/api/v2/data/dataflow/BIS/${flow}/1.0/${key}?startPeriod=${BIS_FROM}&format=csv&detail=dataonly`;
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`BIS API ${res.status}`);
  const lines = (await res.text()).trim().split(/\r?\n/);
  const head = lines.shift().split(',');
  const [ai, ti, vi] = ['REF_AREA', 'TIME_PERIOD', 'OBS_VALUE'].map((h) => head.indexOf(h));
  if (ai < 0 || ti < 0 || vi < 0) throw new Error('BIS API の応答が想定と違います');
  const out = new Map();
  for (const line of lines) {
    const cells = line.split(',');
    const v = Number(cells[vi]);
    if (!Number.isFinite(v)) continue; // 未発表は NaN
    if (!out.has(cells[ai])) out.set(cells[ai], new Map());
    out.get(cells[ai]).set(cells[ti], v);
  }
  return out;
}

// 一括ファイル（https://data.bis.org/bulkdownload）。1つの CSV が入った ZIP で、1行が1系列、列が時点
async function fromBulkFile(flow, unit) {
  const res = await fetch(`https://data.bis.org/static/bulk/${flow}_csv_col.zip`, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`BIS の一括ファイル ${res.status}`);
  const [head, ...rows] = parseCsv(unzipFirst(Buffer.from(await res.arrayBuffer())));
  const [fi, ai, ui] = ['FREQ', 'REF_AREA', 'UNIT_MEASURE'].map((h) => head.indexOf(h));
  const months = head.flatMap((p, i) => (/^\d{4}-\d{2}$/.test(p) && p >= BIS_FROM ? [[p, i]] : []));
  const areas = new Set(BIS_AREAS.map(([c]) => c));
  const out = new Map();
  for (const cells of rows) {
    if (cells[fi] !== 'M' || !areas.has(cells[ai]) || (unit && cells[ui] !== unit)) continue;
    out.set(cells[ai], new Map(months.map(([p, i]) => [p, cells[i]]).filter(([, v]) => v && Number.isFinite(Number(v))).map(([p, v]) => [p, Number(v)])));
  }
  if (!out.size) throw new Error('BIS の一括ファイルの形が想定と違います');
  return out;
}

// ZIP に入っている最初のファイルの中身
function unzipFirst(zip) {
  if (zip.length < 30 || zip.readUInt32LE(0) !== 0x04034b50 || zip.readUInt16LE(8) !== 8) throw new Error('BIS の一括ファイルが想定した ZIP ではありません');
  return inflateRawSync(zip.subarray(30 + zip.readUInt16LE(26) + zip.readUInt16LE(28))).toString('utf8');
}

// CSV を行と欄に分ける。説明文の欄は「"」で囲まれ、中にカンマや改行が入ることがある
function parseCsv(text) {
  const rows = [[]];
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    rows.at(-1).push(quoted?.replaceAll('""', '"') ?? plain);
    if (end !== ',') rows.push([]);
  }
  return rows.filter((r) => r.length > 1);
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

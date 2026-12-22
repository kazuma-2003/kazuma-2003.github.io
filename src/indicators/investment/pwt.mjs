// Penn World Table（PWT）の取り方。配布元 DataverseNL の Stata 形式（.dta）のファイルを読む。
// まとめて取る入口（datafiles、ZIP）を使うのは、1つずつの入口だと別の保管先へ転送されるため。
// 新しい版は別のデータセットとして公開されるので、毎回いちばん新しい版を探す（数年に1回ほど）。
import { inflateRawSync } from 'node:zlib';

const API = 'https://dataverse.nl/api';
const COLUMNS = ['cn', 'rnna', 'pl_n']; // 使う列（意味は data.mjs の stocks）

async function get(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!res.ok) throw new Error(`dataverse.nl ${res.status}`);
  return res;
}

async function latestFile() {
  const found = await (await get(`${API}/search?q=${encodeURIComponent('"Penn World Table version"')}&type=dataset&per_page=100`)).json();
  const versions = found.data.items
    .map((i) => ({ id: i.global_id, v: /^Penn World Table version (\d+(?:\.\d+)?)$/.exec(i.name)?.[1], owner: i.identifier_of_dataverse }))
    .filter((i) => i.v && i.owner === 'GGDC')
    .sort((a, b) => Number(b.v) - Number(a.v));
  if (!versions.length) throw new Error('Penn World Table のデータセットが見つかりません');
  const set = await (await get(`${API}/datasets/:persistentId/?persistentId=${versions[0].id}`)).json();
  const file = set.data.latestVersion.files.find((f) => /^pwt\d+\.dta$/.test(f.label));
  if (!file) throw new Error(`Penn World Table ${versions[0].v} に .dta のファイルが見つかりません`);
  return file.dataFile.id;
}

// 国 → Map(年 → { cn, rnna, pl_n })。どれかの値がない年は載せない
export async function fetchPwt(codes) {
  const rows = readDta(unzip(Buffer.from(await (await get(`${API}/access/datafiles/${await latestFile()}`)).arrayBuffer()), '.dta'), ['countrycode', 'year', ...COLUMNS]);
  const out = new Map();
  for (const r of rows) {
    if (!codes.includes(r.countrycode) || COLUMNS.some((c) => r[c] == null)) continue;
    if (!out.has(r.countrycode)) out.set(r.countrycode, new Map());
    out.get(r.countrycode).set(String(r.year), r);
  }
  if (!out.size) throw new Error('Penn World Table の中身が想定と違います');
  return out;
}

// ZIP の中から、名前の終わりが suffix のファイルを1つ取り出す
function unzip(buf, suffix) {
  const end = buf.lastIndexOf('PK\x05\x06', undefined, 'latin1');
  if (end < 0) throw new Error('dataverse.nl の応答が ZIP ではありません');
  let at = buf.readUInt32LE(end + 16); // ファイルの一覧の位置
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    const [method, size, nameLen, extra, comment, local] = [buf.readUInt16LE(at + 10), buf.readUInt32LE(at + 20), buf.readUInt16LE(at + 28), buf.readUInt16LE(at + 30), buf.readUInt16LE(at + 32), buf.readUInt32LE(at + 42)];
    if (buf.toString('utf8', at + 46, at + 46 + nameLen).endsWith(suffix)) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const body = buf.subarray(start, start + size);
      return method === 0 ? body : inflateRawSync(body);
    }
    at += 46 + nameLen + extra + comment;
  }
  throw new Error(`ZIP の中に ${suffix} のファイルがありません`);
}

// Stata 14 以降の .dta（リリース 118、リトルエンディアン）から、columns の列だけを読む。欠損値は null
// 形式の説明：https://www.stata.com/help.cgi?dta
function readDta(buf, columns) {
  if (!buf.subarray(0, 200).toString('latin1').includes('<release>118</release><byteorder>LSF</byteorder>')) throw new Error('.dta の形式が想定と違います');
  const after = (tag, from = 0) => buf.indexOf(tag, from, 'latin1') + tag.length;
  const K = buf.readUInt16LE(after('<K>'));
  const N = Number(buf.readBigUInt64LE(after('<N>')));
  const map = after('<map>');
  const section = (i, tag) => Number(buf.readBigUInt64LE(map + i * 8)) + tag.length; // <map> は各部分の始まりの位置
  const [types, names, data] = [section(2, '<variable_types>'), section(3, '<varnames>'), section(9, '<data>')];
  const text = (at, size) => buf.subarray(at, at + size).toString('utf8').split('\0')[0];
  const NUMBERS = { // 種類 → [大きさ, 読み方, これより大きければ欠損値]
    65526: [8, 'readDoubleLE', 8.988e307], 65527: [4, 'readFloatLE', 1.7014e38], 65528: [4, 'readInt32LE', 2147483620],
    65529: [2, 'readInt16LE', 32740], 65530: [1, 'readInt8', 100],
  };
  const fields = new Map();
  let width = 0;
  for (let k = 0; k < K; k++) {
    const type = buf.readUInt16LE(types + k * 2);
    const size = NUMBERS[type]?.[0] ?? (type === 32768 ? 8 : type);
    fields.set(text(names + k * 129, 129), { at: width, type, size });
    width += size;
  }
  const missing = columns.filter((c) => !fields.has(c));
  if (missing.length) throw new Error(`.dta に ${missing.join('、')} の列がありません`);
  return Array.from({ length: N }, (_, n) => Object.fromEntries(columns.map((c) => {
    const { at, type, size } = fields.get(c);
    const pos = data + n * width + at;
    if (!NUMBERS[type]) return [c, text(pos, size)];
    const [, read, max] = NUMBERS[type];
    const v = buf[read](pos);
    return [c, v > max ? null : v];
  })));
}

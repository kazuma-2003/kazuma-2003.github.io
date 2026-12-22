// 人口構成のページのデータ。世界銀行の年次の値で、値がある 1960年から載せる。値はすべて人数で保存し、割合はページで計算する。
import { WORLD_BANK, wbRows } from '../shared/worldbank.mjs';

export const name = 'age-structure'; // フォルダ名と同じ。ページは /data/age-structure/、公開サイトに出す値は /data/age-structure.json
export const title = '人口構成';
// 「経済指標」の一覧に出すカード（order の小さい順に並ぶ）
export const card = {
  order: 60,
  label: 'ANNUAL ── 世界銀行',
  text: '年齢別の人口を、10歳ごとと、年少・生産年齢・老年の3区分で国ごとに比べる。主要16か国と世界、1960年から。',
};

// 10歳ごと。世界銀行の5歳ごとの系列を2つずつ足す（公表が「80歳以上」までなので、最後はまとめて1つ）
const DECADES = [
  ['a00', '0〜9歳', ['0004', '0509']], ['a10', '10〜19歳', ['1014', '1519']], ['a20', '20〜29歳', ['2024', '2529']],
  ['a30', '30〜39歳', ['3034', '3539']], ['a40', '40〜49歳', ['4044', '4549']], ['a50', '50〜59歳', ['5054', '5559']],
  ['a60', '60〜69歳', ['6064', '6569']], ['a70', '70〜79歳', ['7074', '7579']], ['a80', '80歳以上', ['80UP']],
];
// 3区分。10歳ごとの値からは 15歳と 65歳で分けられないので、別の系列を使う
const GROUPS = [
  ['young', '年少（0〜14歳）', 'SP.POP.0014.TO', '年少人口'],
  ['working', '生産年齢（15〜64歳）', 'SP.POP.1564.TO', '生産年齢人口'],
  ['old', '老年（65歳以上）', 'SP.POP.65UP.TO', '老年人口'],
];
export const DECADE_KEYS = DECADES.map(([key]) => key);
export const GROUP_KEYS = GROUPS.map(([key]) => key);
const FROM = 1960;

const people = (key, label, note) => ({ key, label, unit: 'people', digits: 0, note });
// 値の説明。値そのものは data.csv にある
export const about = {
  ...WORLD_BANK,
  indicators: [...DECADES.map(([key, label]) => people(key, label, '各年の年央')), ...GROUPS.map(([key, label, , note]) => people(key, label, `${note}、各年の年央`))],
};

const SEXES = ['FE', 'MA'];
const totalId = (sex) => `SP.POP.TOTL.${sex}.IN`;
const shareId = (age, sex) => `SP.POP.${age}.${sex}.5Y`; // その性別の人口に占める割合（%）

export async function fetchData() {
  const ids = [...SEXES.map(totalId), ...GROUPS.map(([, , id]) => id), ...DECADES.flatMap(([, , ages]) => ages.flatMap((age) => SEXES.map((sex) => shareId(age, sex))))];
  // 1回の応答が 20000 行に収まるよう、10系列ずつ取る
  const chunks = Array.from({ length: Math.ceil(ids.length / 10) }, (_, i) => ids.slice(i * 10, i * 10 + 10));
  const rows = (await Promise.all(chunks.map((c) => wbRows(c.join(';'), FROM)))).flat().filter((r) => r.value != null);
  const values = new Map(rows.map((r) => [`${r.indicator.id}:${r.countryiso3code}:${r.date}`, r.value]));
  const lost = ids.filter((id) => !rows.some((r) => r.indicator.id === id));
  if (lost.length) throw new Error(`世界銀行の応答にない系列があります（${lost.join('、')}）`);

  const last = Math.max(...rows.map((r) => Number(r.date)));
  const periods = Array.from({ length: last - FROM + 1 }, (_, i) => String(FROM + i));
  const table = (key, value) => ({ key, data: Object.fromEntries(WORLD_BANK.countries.map(({ code }) => [code, periods.map((p) => value((id) => values.get(`${id}:${code}:${p}`)))])) });
  return {
    periods,
    countries: WORLD_BANK.countries,
    indicators: [
      // 男女それぞれの「割合 × 人口」を足して人数にする。どれかが欠けている年は空にする
      ...DECADES.map(([key, , ages]) => table(key, (at) => {
        const parts = ages.flatMap((age) => SEXES.map((sex) => (at(shareId(age, sex)) / 100) * at(totalId(sex))));
        const sum = parts.reduce((a, b) => a + b, 0);
        return Number.isFinite(sum) ? Math.round(sum) : null;
      })),
      ...GROUPS.map(([key, , id]) => table(key, (at) => at(id) ?? null)),
    ],
  };
}

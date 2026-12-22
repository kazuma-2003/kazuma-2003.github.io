// 保存してある値（src/indicators/○○/data.csv）の読み書き。1行に1つの値で、値が変わった行だけが差分に出る。
//   indicator 指標, area 国・地域のコード, period 年（YYYY）か月（YYYY-MM）, value 値, updated この値を保存した日
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { today } from './util.mjs';

// ビルドも scripts/ も、リポジトリの直下で動かす（ビルドではこのファイルの場所が変わるため、実行中のフォルダを基準にする）
export const csvPath = (name) => join(process.cwd(), 'src/indicators', name, 'data.csv');
const HEAD = 'indicator,area,period,value,updated';

// 保存してある値の一覧。まだなければ空
export function readRows(name) {
  if (!existsSync(csvPath(name))) return [];
  const [head, ...lines] = readFileSync(csvPath(name), 'utf8').trim().split(/\r?\n/);
  if (head !== HEAD) throw new Error(`${name}/data.csv の見出しが想定と違います`);
  return lines.map((line, i) => {
    const [indicator, area, period, value, updated] = line.split(',');
    if (!updated || value === '' || !Number.isFinite(Number(value))) throw new Error(`${name}/data.csv の ${i + 2} 行目を読めません`);
    return { indicator, area, period, value: Number(value), updated };
  });
}

export function writeRows(name, rows) {
  writeFileSync(csvPath(name), [HEAD, ...rows.map((r) => [r.indicator, r.area, r.period, r.value, r.updated].join(','))].join('\n') + '\n');
}

// 取得した値（fetchData の戻り値）を、保存する形に直す。before は保存してある値。
// 値が同じ行は、保存した日をそのまま残す。
// ある国のある指標の値が急に1割を超えて減ったときは、提供元の不具合とみて、その系列だけ前の値を残す（kept に名前を返す）。
export function mergeRows(data, before) {
  const seriesOf = (rows) => Map.groupBy(rows, (r) => `${r.indicator} ${r.area}`);
  const [old, kept] = [seriesOf(before), []];
  const rows = data.indicators.flatMap((ind) => data.countries.flatMap(({ code }) => {
    const id = `${ind.key} ${code}`;
    const prev = old.get(id) ?? [];
    const saved = new Map(prev.map((r) => [r.period, r]));
    const next = data.periods.flatMap((period, i) => {
      const value = ind.data[code]?.[i];
      if (value == null) return [];
      const same = saved.get(period);
      return [same?.value === value ? same : { indicator: ind.key, area: code, period, value, updated: today() }];
    });
    if (next.length >= prev.length * 0.9) return next;
    kept.push(id);
    return prev;
  }));
  return { rows, kept };
}

export const sameRows = (a, b) => a.length === b.length && a.every((r, i) => ['indicator', 'area', 'period', 'value'].every((k) => r[k] === b[i][k]));

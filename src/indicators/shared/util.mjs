// 各ページのデータの取得（data.mjs）で使う小さな道具。
export function round(v, digits) {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}
export const pad = (n) => String(n).padStart(2, '0');
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }); // 日本時間の YYYY-MM-DD

// from から last までの月（YYYY-MM）
export function monthsUntil(last, from) {
  const out = [];
  for (let [y, mo] = from.split('-').map(Number); `${y}-${pad(mo)}` <= last; mo === 12 ? ((y += 1), (mo = 1)) : (mo += 1)) out.push(`${y}-${pad(mo)}`);
  return out;
}
// 終わった月のうち、いちばん新しい月
export function lastMonth() {
  const d = new Date();
  d.setUTCDate(0);
  return d.toISOString().slice(0, 7);
}

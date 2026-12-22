// 流れる帯（ティッカー）に出す各国の GDP。
// ビルドのたびに世界銀行の公開 API から最新値を取り、取れなければ控え（src/data/gdp.json）を使う。
// 世界銀行が値を更新したら、毎日の確認（.github/workflows/deploy.yml）がそれを見つけてサイトを作り直す。
// 控えの更新：npm run update:gdp
import snapshot from './data/gdp.json';
import { fetchGdp } from './gdp-source.mjs';

export interface GdpRow { code: string; name: string; year: string; gdp: number; growth: number | null }
export interface GdpData { source: string; fetched: string; rows: GdpRow[] }

let cached: Promise<GdpData> | null = null;

// 全ページで1回だけ取得する。失敗したら控えを使う（ビルドは止めない）。
export function getGdp(): Promise<GdpData> {
  cached ??= fetchGdp().catch((e: Error) => {
    console.warn(`[gdp] 世界銀行から取得できなかったため控えを使います：${e.message}`);
    return snapshot as GdpData;
  });
  return cached;
}

// 30,769,700,000,000 → 「30.77兆ドル」
export function formatUsd(v: number): string {
  if (v >= 1e12) return `${(v / 1e12).toFixed(2)}兆ドル`;
  return `${Math.round(v / 1e8).toLocaleString('ja-JP')}億ドル`;
}

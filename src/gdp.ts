// 流れる帯（ティッカー）に出す各国の GDP。
// 値は src/data/gdp.json に保存してあり、世界銀行が更新すると、毎日の確認（.github/workflows/deploy.yml）が保存し直してサイトを作り直す。
// 手元での更新：npm run update:data -- ticker
import saved from './data/gdp.json';

export interface GdpRow { code: string; name: string; year: string; gdp: number; growth: number | null }
export interface GdpData { source: string; fetched: string; rows: GdpRow[] }

export const getGdp = () => saved as GdpData;

// 30,769,700,000,000 → 「30.77兆ドル」
export function formatUsd(v: number): string {
  if (v >= 1e12) return `${(v / 1e12).toFixed(2)}兆ドル`;
  return `${Math.round(v / 1e8).toLocaleString('ja-JP')}億ドル`;
}

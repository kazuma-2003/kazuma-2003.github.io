// 資料の Feature カードの絵（/materials/○○/card.png）。src/materials/○○/card.png をそのまま出す
import { readFileSync } from 'node:fs';
import type { APIRoute } from 'astro';

export function getStaticPaths() {
  const files = import.meta.glob('../../../materials/*/card.png', { query: '?url' });
  return Object.keys(files).map((path) => ({ params: { page: path.split('/').at(-2) } }));
}

export const GET: APIRoute = ({ params }) =>
  new Response(readFileSync(`src/materials/${params.page}/card.png`), { headers: { 'Content-Type': 'image/png' } });

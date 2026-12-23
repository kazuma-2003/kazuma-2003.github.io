// 資料の図の PDF（/materials/○○/chart.pdf）。src/materials/○○/chart.pdf をそのまま出す
import { readFileSync } from 'node:fs';
import type { APIRoute } from 'astro';

export function getStaticPaths() {
  const files = import.meta.glob('../../../materials/*/chart.pdf', { query: '?url' });
  return Object.keys(files).map((path) => ({ params: { page: path.split('/').at(-2) } }));
}

export const GET: APIRoute = ({ params }) =>
  new Response(readFileSync(`src/materials/${params.page}/chart.pdf`), { headers: { 'Content-Type': 'application/pdf' } });

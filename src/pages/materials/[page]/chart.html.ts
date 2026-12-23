// 資料の図の本体（/materials/○○/chart.html）。src/materials/○○/chart.html をそのまま出す
import type { APIRoute } from 'astro';

export function getStaticPaths() {
  const charts = import.meta.glob<string>('../../../materials/*/chart.html', { eager: true, query: '?raw', import: 'default' });
  return Object.entries(charts).map(([path, html]) => ({ params: { page: path.split('/').at(-2) }, props: { html } }));
}

export const GET: APIRoute = ({ props }) => new Response(props.html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

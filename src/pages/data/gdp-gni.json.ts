// GDP のページと GNI のページの値を /data/gdp-gni.json として書き出す（毎日の更新確認と、API に繋がらないときの予備に使う）
import { getDataset } from '../../indicators.mjs';

export async function GET() {
  const data = await getDataset('gdp-gni');
  if (!data) return new Response('null', { status: 503 });
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
}

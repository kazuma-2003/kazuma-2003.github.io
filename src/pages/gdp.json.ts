// サイトが表示している GDP の値を /gdp.json として書き出す（毎日の更新確認で、公開中の値と最新値を比べるため）。
import { getGdp } from '../gdp';

export async function GET() {
  return new Response(JSON.stringify(await getGdp()), { headers: { 'Content-Type': 'application/json' } });
}

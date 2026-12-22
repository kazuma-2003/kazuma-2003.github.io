// 各ページの値を /data/○○.json として書き出す（毎日の更新確認で、公開中のサイトに最新の値が出ているかを確かめるのに使う）
import { getDataset } from '../../indicators/shared/dataset.mjs';

export function getStaticPaths() {
  const pages = import.meta.glob<any>('../../indicators/*/data.mjs', { eager: true });
  return Object.values(pages).map((page) => ({ params: { page: page.name }, props: { page } }));
}

export function GET({ props }: { props: { page: any } }) {
  const data = getDataset(props.page);
  if (!data) return new Response('null', { status: 503 });
  return new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
}

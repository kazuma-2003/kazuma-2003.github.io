// 経済指標の全ページの data.mjs を読み込む（フォルダを足せば自動で加わる）
import { existsSync, readdirSync } from 'node:fs';

const root = new URL('../src/indicators/', import.meta.url);
const files = readdirSync(root).map((dir) => new URL(`${dir}/data.mjs`, root)).filter((f) => existsSync(f));
export const pages = await Promise.all(files.map((f) => import(f.href)));

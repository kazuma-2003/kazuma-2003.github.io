// X（旧 Twitter）のポストの URL だけが書かれた段落を、ポストのカードに置き換える。
// 管理画面でポストの URL を貼ると、URL だけの段落として保存される（tools/writer/media.js）。
//
// X の読み込み用スクリプト（widgets.js）は、スクリプト → 枠 → 中身と何段階も読み込むので表示が遅く、
// 閲覧者の情報も X に送られる。そこで、サイトを作るときに X の公式の oEmbed から本文・名前・日付を取得し、
// ふつうの HTML のカードとして書き出す（閲覧時に X への通信は起きない）。
// 取得した内容は src/data/x-posts.json に保存し、次からは X に問い合わせない（ポストが消えても表示が残る）。
// 取得できなかった場合は、ポストへのリンクだけのカードにする。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromHtml } from 'hast-util-from-html';

const X_POST = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w{1,15})\/status(?:es)?\/(\d+)(?:[/?#][!-~]*)?$/;
const CACHE = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'x-posts.json');

const text = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(text).join(''));
const el = (tagName, properties, children) => ({ type: 'element', tagName, properties: properties ?? {}, children: children ?? [] });
const t = (value) => ({ type: 'text', value });

function postOf(p) {
  if (p.type !== 'element' || p.tagName !== 'p') return null;
  const content = p.children.filter((c) => !(c.type === 'text' && !c.value.trim()));
  if (content.length !== 1) return null;
  const c = content[0];
  const isLink = c.type === 'element' && c.tagName === 'a';
  if (!isLink && c.type !== 'text') return null;
  const url = (isLink ? String(c.properties.href ?? '') : c.value).trim();
  if (isLink && text(c).trim() !== url) return null; // 文字を付けたリンクはそのまま
  const m = url.match(X_POST);
  return m && { user: m[1], id: m[2] };
}

// ---- 取得と保存 ----
let cache = null;
const loadCache = () => (cache ??= existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {});
function saveCache() {
  mkdirSync(dirname(CACHE), { recursive: true });
  const sorted = Object.fromEntries(Object.entries(cache).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(CACHE, JSON.stringify(sorted, null, 2) + '\n');
}

async function fetchPost({ user, id }) {
  const url = `https://twitter.com/${user}/status/${id}`;
  const api = `https://publish.twitter.com/oembed?url=${encodeURIComponent(url)}&omit_script=1&dnt=true&lang=ja`;
  const res = await fetch(api, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`oEmbed ${res.status}`);
  const data = await res.json();
  // html は <blockquote><p lang>本文</p>&mdash; 名前 (@ID) <a href>日付</a></blockquote>
  const tree = fromHtml(data.html, { fragment: true });
  const bq = tree.children.find((n) => n.tagName === 'blockquote');
  const p = bq?.children.find((n) => n.tagName === 'p');
  const date = bq?.children.filter((n) => n.tagName === 'a').pop();
  return {
    name: data.author_name ?? user,
    handle: user,
    lang: String(p?.properties?.lang ?? ''),
    html: p ? p.children.map(toSafe).join('') : '',
    date: date ? text(date).trim() : '',
  };
}

// 本文の HTML から、文字・リンク・改行だけを残す（保存用の文字列）
function toSafe(n) {
  if (n.type === 'text') return escape(n.value);
  if (n.type !== 'element') return '';
  if (n.tagName === 'br') return '<br>';
  const inner = n.children.map(toSafe).join('');
  if (n.tagName === 'a' && /^https?:\/\//.test(String(n.properties.href ?? ''))) return `<a href="${escape(String(n.properties.href))}">${inner}</a>`;
  return inner;
}
const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function getPost(post) {
  const c = loadCache();
  if (c[post.id]) return c[post.id];
  try {
    c[post.id] = await fetchPost(post);
    saveCache();
    return c[post.id];
  } catch (e) {
    console.warn(`[rehype-embed] X のポスト ${post.id} を取得できませんでした：${e.message}`);
    return null;
  }
}

// ---- カード ----
function card(post, data) {
  const href = `https://x.com/${post.user}/status/${post.id}`;
  const body = [];
  body.push(el('div', { className: ['x-head'] }, [
    ...(data ? [el('span', { className: ['x-name'] }, [t(data.name)])] : []),
    el('span', { className: ['x-handle'] }, [t(`@${data?.handle ?? post.user}`)]),
    el('span', { className: ['x-logo'], ariaHidden: 'true' }, [t('𝕏')]),
  ]));
  if (data?.html) {
    const p = fromHtml(data.html, { fragment: true });
    // リンクは別のタブで開く
    const walk = (n) => { if (n.tagName === 'a') Object.assign(n.properties, { target: '_blank', rel: ['noopener', 'nofollow'] }); n.children?.forEach(walk); };
    walk(p);
    body.push(el('p', { className: ['x-text'], lang: data.lang || undefined }, p.children));
  }
  body.push(el('div', { className: ['x-foot'] }, [
    ...(data?.date ? [el('span', {}, [t(data.date)])] : []),
    el('a', { href, target: '_blank', rel: ['noopener'] }, [t(data?.html ? 'X で見る →' : 'X でポストを見る →')]),
  ]));
  return el('figure', { className: ['x-embed'] }, [el('blockquote', { className: ['x-card'], cite: href }, body)]);
}

export default function rehypeEmbed() {
  return async (tree) => {
    const found = tree.children.map((n, i) => [i, postOf(n)]).filter(([, p]) => p);
    for (const [i, post] of found) tree.children[i] = card(post, await getPost(post));
  };
}

// X（旧 Twitter）のポストの URL だけが書かれた段落を、ポストの埋め込みに置き換える。
// 管理画面でポストの URL を貼ると、URL だけの段落として保存される（tools/writer/media.js）。
// X の読み込み用スクリプト（widgets.js）が読み込めない場合も、ポストへのリンクの枠として読める。
const X_POST = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w{1,15})\/status(?:es)?\/(\d+)(?:[/?#][!-~]*)?$/;

const text = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(text).join(''));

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

export default function rehypeEmbed() {
  return (tree) => {
    let found = false;
    tree.children = tree.children.map((n) => {
      const post = postOf(n);
      if (!post) return n;
      found = true;
      const href = `https://twitter.com/${post.user}/status/${post.id}`;
      return {
        type: 'element', tagName: 'figure', properties: { className: ['x-embed'] },
        children: [{
          type: 'element', tagName: 'blockquote',
          properties: { className: ['twitter-tweet'], dataDnt: 'true', dataLang: 'ja' },
          children: [{
            type: 'element', tagName: 'a', properties: { href },
            children: [{ type: 'text', value: `@${post.user} さんの X のポストを見る` }],
          }],
        }],
      };
    });
    if (found) {
      tree.children.push({
        type: 'element', tagName: 'script',
        properties: { async: true, src: 'https://platform.twitter.com/widgets.js', charSet: 'utf-8' },
        children: [],
      });
    }
  };
}

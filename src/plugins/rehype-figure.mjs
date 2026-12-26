// 段落に画像が1枚だけあるとき、<figure> にして画像のタイトル（管理画面で画像の下に書くもの）をキャプションにする。
// タイトルのある画像には、記事の上から順に「図１」「図２」と番号を付ける（決まりは src/figure-caption.mjs）。
// 「折りたたみ」の印のある画像は、上の部分だけを見せて「画像を開く」ボタンで全体を出す形にする（動きは src/scripts/image-fold.ts）。
// 管理画面のエディタは画像の縦横比を alt に数値で入れるので、その場合は alt もキャプションで置き換える。
import { cleanCaption, figureLabel, handCaption, isFolded, stripFold } from '../figure-caption.mjs';

export default function rehypeFigure() {
  return (tree) => walk(tree, { count: 0 });
}

const isP = (n) => n?.type === 'element' && n.tagName === 'p';
const isBlank = (n) => n.type === 'text' && !n.value.trim();

function onlyImage(p) {
  if (!isP(p)) return null;
  const content = p.children.filter((c) => !isBlank(c));
  return content.length === 1 && content[0].type === 'element' && content[0].tagName === 'img' ? content[0] : null;
}

const el = (tagName, properties, children = []) => ({ type: 'element', tagName, properties, children });

// 下へいくほど強くぼかすため、ぼかしの層を重ねる
const foldBox = (img) => el('div', { className: ['fold'] }, [
  el('div', { className: ['fold-view'] }, [img, el('div', { className: ['fold-blur'], ariaHidden: 'true' }, [1, 2, 3, 4].map(() => el('span', {})))]),
  el('button', { type: 'button', className: ['fold-btn'], ariaExpanded: 'false' }, [{ type: 'text', value: '画像を開く' }]),
]);

function walk(node, state) {
  if (!node.children) return;
  const out = [];
  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    const img = onlyImage(child);
    if (!img) {
      walk(child, state);
      out.push(child);
      continue;
    }
    let caption = cleanCaption(img.properties.title);
    delete img.properties.title;
    if (!caption) {
      // 画像の下の段落に手で「図１　…」と書いてある記事は、その段落をタイトルとして扱う
      let j = i + 1;
      while (j < node.children.length && isBlank(node.children[j])) j++;
      const next = node.children[j];
      if (isP(next) && next.children.every((c) => c.type === 'text')) {
        caption = handCaption(next.children.map((c) => c.value).join(''));
        if (caption) i = j;
      }
    }
    const folded = isFolded(img.properties.alt);
    const alt = img.properties.alt = stripFold(img.properties.alt);
    if (!alt || /^\d+(\.\d+)?$/.test(alt)) img.properties.alt = caption;
    img.properties.loading = 'lazy';
    const children = [folded ? foldBox(img) : img];
    const no = caption ? ++state.count : 0;
    if (caption) {
      children.push({
        type: 'element', tagName: 'figcaption', properties: {}, children: [
          { type: 'element', tagName: 'span', properties: { className: ['fig-no'] }, children: [{ type: 'text', value: figureLabel(no) }] },
          { type: 'text', value: `　${caption}` },
        ],
      });
    }
    out.push({ type: 'element', tagName: 'figure', properties: no ? { id: `fig-${no}` } : {}, children });
  }
  node.children = out;
}

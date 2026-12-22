// 画像と表のタイトル。画像の下・表の上にいつも中揃えの記入欄を出し、タイトルのあるものに上から順に「図１」「表１」と番号を付ける。
// 番号は表示だけで、記事のファイルには書かない（足す・消す・並べ替えると、その場で振り直される）。
// 画像のタイトルは Markdown の画像のタイトル（![](… "タイトル")）、表のタイトルは表の直前の注記（table-notes.js）として保存され、
// ブログ側は src/plugins/ の rehype-figure.mjs と rehype-table.mjs が同じ番号を付ける。
import { imageBlockSchema, imageBlockView } from '@milkdown/kit/component/image-block';
import { tableBlockView } from '@milkdown/kit/component/table-block';
import { tableSchema } from '@milkdown/kit/preset/gfm';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { $prose, $remark, $view } from '@milkdown/kit/utils';
import { cleanCaption, figureLabel, handCaption } from '../../src/figure-caption.mjs';

// 文書の中の、タイトルのある図と表を順に（図表の目次にも使う）
export function figuresOf(doc) {
  const out = [];
  const count = { 図: 0, 表: 0 };
  const add = (kind, node, pos, title) => { if (title) out.push({ node, pos, title, label: figureLabel(++count[kind], kind), kind }); };
  doc.descendants((node, pos) => {
    if (node.type.name === 'image-block') { if (node.attrs.src) add('図', node, pos, cleanCaption(node.attrs.caption)); return false; }
    if (node.type.name === 'table') { add('表', node, pos, cleanCaption(node.attrs.title, '表')); return false; }
    return !node.isTextblock;
  });
  return out;
}

const numberDecorations = (doc) => DecorationSet.create(doc, figuresOf(doc).map((f) => Decoration.node(f.pos, f.pos + f.node.nodeSize, {}, { figure: f.label })));

export const figureNumberPlugin = $prose(() => new Plugin({
  key: new PluginKey('blog-figure-number'),
  state: {
    init: (_, state) => numberDecorations(state.doc),
    apply: (tr, old) => (tr.docChanged ? numberDecorations(tr.doc) : old),
  },
  props: { decorations(state) { return this.getState(state); } },
}));

// 表にタイトルを持たせる
export const tableTitleSchema = tableSchema.extendSchema((prev) => (ctx) => ({ ...prev(ctx), attrs: { title: { default: '', validate: 'string' } } }));

// 画像のタイトルを書き終えたら（Enter）、画像の次の行へ移る。次に段落が無ければ作る。
function leaveImage(view, pos) {
  const { tr, doc, schema } = view.state;
  const after = pos + doc.nodeAt(pos).nodeSize;
  if (doc.resolve(after).nodeAfter?.type.name !== 'paragraph') tr.insert(after, schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.create(tr.doc, after + 1));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

// 表のタイトルを書き終えたら、表の最初のセルへ移る
function leaveTable(view, pos) {
  view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(pos + 1))));
  view.focus();
}

// 番号とタイトルの記入欄
function titleRow({ kind, attr, placeholder, leave, view, getPos }) {
  const row = document.createElement('div');
  row.className = 'fig-title';
  row.contentEditable = 'false';
  const no = document.createElement('span');
  no.className = 'fig-no';
  // 文字の幅に合わせて広がり、長いときは折り返すように、同じ文字を入れた枠（::after）に記入欄を重ねる
  const box = document.createElement('span');
  box.className = 'fig-box';
  const input = document.createElement('textarea');
  input.rows = 1;
  input.placeholder = placeholder;
  input.setAttribute('aria-label', placeholder);
  box.append(input);
  row.append(no, box);

  const oneLine = () => input.value.replace(/\s*\n\s*/g, ' ');
  const fit = () => { box.dataset.text = input.value || input.placeholder; };
  const show = (node, decos) => {
    no.textContent = decos.find((d) => d.spec.figure)?.spec.figure ?? '';
    if (document.activeElement !== input && input.value !== node.attrs[attr]) input.value = node.attrs[attr];
    fit();
  };
  const store = (value) => {
    const pos = getPos();
    const node = pos == null ? null : view.state.doc.nodeAt(pos);
    if (!node || !(attr in node.attrs) || node.attrs[attr] === value) return;
    view.dispatch(view.state.tr.setNodeAttribute(pos, attr, value));
  };
  input.addEventListener('input', () => { fit(); store(oneLine()); });
  input.addEventListener('blur', () => {
    input.value = cleanCaption(oneLine(), kind);
    fit();
    store(input.value);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return; // 日本語の変換を確定する Enter は除く
    e.preventDefault();
    input.blur();
    const pos = getPos();
    if (pos != null) leave(view, pos);
  });
  // 文字をドラッグして選ぶとき、画像ごと動かさない
  input.draggable = true;
  input.addEventListener('dragstart', (e) => { e.preventDefault(); e.stopPropagation(); });
  return { row, show };
}

// Crepe の画像の枠に記入欄を足す（元からある隠れた記入欄と吹き出しのボタンは index.html の CSS で消す）
export const figureView = $view(imageBlockSchema.node, () => (node, view, getPos, decorations) => {
  const base = imageBlockView.view(node, view, getPos);
  const { row, show } = titleRow({ kind: '図', attr: 'caption', placeholder: '画像のタイトルを書く（番号は自動で付きます）', leave: leaveImage, view, getPos });
  const sync = (n, decos) => { row.hidden = !n.attrs.src; show(n, decos); };
  base.dom.append(row);
  sync(node, decorations);
  return {
    ...base,
    update: (n, decos) => {
      if (!base.update(n)) return false;
      sync(n, decos);
      return true;
    },
    stopEvent: (e) => row.contains(e.target) || base.stopEvent(e),
    ignoreMutation: () => true,
  };
});

// 表の枠の上に記入欄を足す
export const tableTitleView = $view(tableTitleSchema.node, () => (node, view, getPos, decorations) => {
  const base = tableBlockView.view(node, view, getPos);
  const { row, show } = titleRow({ kind: '表', attr: 'title', placeholder: '表のタイトルを書く（番号は自動で付きます）', leave: leaveTable, view, getPos });
  base.dom.prepend(row);
  show(node, decorations);
  let current = node;
  return {
    dom: base.dom,
    contentDOM: base.contentDOM,
    update: (n, decos) => {
      // 番号だけが変わったときは、表を作り直さない
      if (n !== current && !base.update(n)) return false;
      current = n;
      show(n, decos);
      return true;
    },
    stopEvent: (e) => row.contains(e.target) || base.stopEvent(e),
    ignoreMutation: (m) => (m.type !== 'selection' && row.contains(m.target)) || base.ignoreMutation(m),
    destroy: () => base.destroy(),
  };
});

// これまでの記事で、画像の下の段落に手で「図１　…」と書いてあるものを、開いたときに画像のタイトルへ移す
export const handCaptionPlugin = $remark('blog-hand-caption', () => () => (tree) => {
  const imageOf = (n) => (n.type === 'image-block' ? n : n.type === 'paragraph' && n.children.length === 1 && n.children[0].type === 'image' ? n.children[0] : null);
  const walk = (node) => {
    const kids = node.children;
    if (!kids) return;
    for (let i = 0; i < kids.length; i++) {
      const img = imageOf(kids[i]);
      if (img) img.title = cleanCaption(img.title); // タイトル自体に書かれた「図１　」も、自動の番号と二重になるので除く
      const next = kids[i + 1];
      if (img && !img.title && next?.type === 'paragraph' && next.children.every((c) => c.type === 'text')) {
        const caption = handCaption(next.children.map((c) => c.value).join(''));
        if (caption) { img.title = caption; kids.splice(i + 1, 1); }
      }
      walk(kids[i]);
    }
  };
  walk(tree);
});

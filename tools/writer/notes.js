// 脚注と参考文献を挿入する。「/」のメニュー（本文・小見出しと同じ場所）と、文字を選んだときに出る書式バーから使う。
// 脚注は Markdown の [^1] と [^1]: …、参考文献は「参考文献」という見出しと、その下の箇条書き。
// ブログ側では、脚注は記事の最後の「脚注」欄に、参考文献は src/plugins/rehype-refs.mjs が専用の体裁にする。
import { editorViewCtx } from '@milkdown/kit/core';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { $prose } from '@milkdown/kit/utils';

export const REFS_TITLE = '参考文献';
const NEW = '\u0000new'; // 番号を振り直すまでの仮のラベル

const ICON_NOTE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><text x="12" y="17" text-anchor="middle" font-size="13" font-weight="700" fill="currentColor" font-family="sans-serif">注</text><text x="20" y="10" text-anchor="middle" font-size="8" fill="currentColor" font-family="sans-serif">1</text></svg>';
const ICON_REFS = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 4h10l4 4v12H5z"/><path d="M8 11h8M8 14h8M8 17h5"/></svg>';

// 「/」を打った空の段落にいるか（メニューから呼ばれたとき）
function onSlashLine($from) {
  const p = $from.parent;
  return p.type.name === 'paragraph' && (p.content.size === 0 || p.textContent.startsWith('/'));
}

// 最後にカーソルがあった文中の位置を覚えておく。段落の「＋」や「/」でメニューを開くとカーソルは新しい空の行へ移るが、
// 脚注の番号はメニューを開く前にカーソルがあった場所（文の途中でもよい）に付けたいため。
const caretKey = new PluginKey('footnote-caret');
const inText = ($pos) => $pos.parent.isTextblock && !$pos.parent.type.spec.code && !onSlashLine($pos);
export const caretPlugin = $prose(() => new Plugin({
  key: caretKey,
  state: {
    init: () => null,
    apply: (tr, prev, _old, state) => (inText(state.selection.$to) ? state.selection.to : prev === null ? null : tr.mapping.map(prev)),
  },
}));

// 脚注の番号を、本文に出てくる順に 1, 2, 3 … と振り直し、脚注の中身を文書の最後に番号順で並べる。
// 本文から参照されていない脚注は、番号の後ろに回す（消さない）。
function renumber(tr) {
  const order = new Map();
  const defs = [];
  tr.doc.descendants((node, pos) => {
    if (node.type.name === 'footnote_reference' && !order.has(node.attrs.label)) order.set(node.attrs.label, order.size + 1);
    if (node.type.name === 'footnote_definition') { defs.push({ node, pos }); return false; }
    return true;
  });
  tr.doc.descendants((node, pos) => {
    if (node.type.name === 'footnote_reference') tr.setNodeMarkup(pos, null, { ...node.attrs, label: String(order.get(node.attrs.label)) });
    return node.type.name !== 'footnote_definition';
  });
  let next = order.size;
  const sorted = defs
    .map(({ node }) => ({ num: order.get(node.attrs.label) ?? ++next, node }))
    .sort((a, b) => a.num - b.num);
  for (let i = defs.length - 1; i >= 0; i--) tr.delete(defs[i].pos, defs[i].pos + defs[i].node.nodeSize);
  // 文書の最後の空の段落（エディタが自動で足すもの）は、脚注の前に残すと空行になるので消す
  for (let last = tr.doc.lastChild; tr.doc.childCount > 1 && last.type.name === 'paragraph' && !last.content.size; last = tr.doc.lastChild) {
    tr.delete(tr.doc.content.size - last.nodeSize, tr.doc.content.size);
  }
  for (const { num, node } of sorted) tr.insert(tr.doc.content.size, node.type.create({ ...node.attrs, label: String(num) }, node.content));
  return order.get(NEW);
}

// 脚注を挿入し、カーソルを文書の最後の脚注の中身に移す。
// 書式バーからは選んだ文字の直後に、メニューからは開く前にカーソルがあった場所に番号を付ける
// （分からなければ、その上の段落の末尾）。
export function insertFootnote(view) {
  const { state } = view;
  const { schema, selection } = state;
  const ref = schema.nodes.footnote_reference.create({ label: NEW });
  const tr = state.tr;
  const { $from } = selection;
  if (onSlashLine($from)) {
    const start = $from.before(), end = $from.after();
    const caret = caretKey.getState(state);
    const $caret = caret !== null && caret <= state.doc.content.size ? state.doc.resolve(caret) : null;
    let prevEnd = $caret && inText($caret) && (caret < start || caret > end) ? caret : null;
    if (prevEnd === null) state.doc.nodesBetween(0, start, (node, pos) => {
      if (node.isTextblock && !node.type.spec.code && pos + node.nodeSize <= start) prevEnd = pos + node.nodeSize - 1;
      return !node.isTextblock;
    });
    if (prevEnd === null) {
      tr.delete($from.start(), $from.end()).insert($from.start(), ref);
    } else {
      tr.insert(prevEnd, ref);
      tr.delete(tr.mapping.map(start), tr.mapping.map(end));
    }
  } else {
    tr.insert(selection.to, ref);
  }
  tr.insert(tr.doc.content.size, schema.nodes.footnote_definition.create({ label: NEW }, schema.nodes.paragraph.create()));
  const num = renumber(tr);
  let target = null;
  tr.doc.descendants((node, pos) => {
    if (node.type.name === 'footnote_definition' && node.attrs.label === String(num)) target = pos;
    return target === null;
  });
  if (target !== null) {
    const def = tr.doc.nodeAt(target);
    tr.setSelection(TextSelection.create(tr.doc, target + 1 + def.firstChild.nodeSize - 1));
  }
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

// 参考文献の欄を作る。すでにあれば、その箇条書きの最後に1行足す。
export function insertReference(view) {
  const { state } = view;
  const { schema } = state;
  const { $from } = state.selection;
  const item = () => schema.nodes.list_item.create(null, schema.nodes.paragraph.create());
  const tr = state.tr;
  if (onSlashLine($from) && $from.parent.content.size) tr.delete($from.start(), $from.end());

  let heading = null, top = 6;
  tr.doc.forEach((node, pos, index) => {
    if (node.type.name !== 'heading') return;
    top = Math.min(top, node.attrs.level);
    if (node.textContent.trim() === REFS_TITLE) heading = { node, pos, index };
  });

  let caret;
  if (heading) {
    const after = heading.index + 1 < tr.doc.childCount ? tr.doc.child(heading.index + 1) : null;
    const listPos = heading.pos + heading.node.nodeSize;
    if (after && after.type.name === 'bullet_list') {
      const at = listPos + after.nodeSize - 1;
      tr.insert(at, item());
      caret = at + 2;
    } else {
      tr.insert(listPos, schema.nodes.bullet_list.create(null, item()));
      caret = listPos + 3;
    }
    // メニューを開いた空の行は不要なので消す
    const $now = tr.doc.resolve(tr.mapping.map($from.pos));
    if (onSlashLine($from) && $now.parent.type.name === 'paragraph' && $now.parent.content.size === 0 && $now.depth === 1) {
      const s = $now.before();
      if (s < caret) caret -= $now.parent.nodeSize;
      tr.delete(s, $now.after());
    }
  } else {
    const level = top === 6 ? 2 : top;
    const nodes = [schema.nodes.heading.create({ level }, schema.text(REFS_TITLE)), schema.nodes.bullet_list.create(null, item())];
    if (onSlashLine($from) && $from.depth === 1) {
      const s = tr.mapping.map($from.before());
      tr.replaceWith(s, s + tr.doc.nodeAt(s).nodeSize, nodes);
      caret = s + nodes[0].nodeSize + 3;
    } else {
      const s = tr.doc.content.size;
      tr.insert(s, nodes);
      caret = s + nodes[0].nodeSize + 3;
    }
  }
  tr.setSelection(TextSelection.create(tr.doc, caret));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

const run = (fn) => (ctx) => fn(ctx.get(editorViewCtx));

// 「/」メニューの「文章」の欄に足す
export function buildMenu(builder) {
  builder.getGroup('text')
    .addItem('footnote', { label: '脚注', icon: ICON_NOTE, onRun: run(insertFootnote) })
    .addItem('references', { label: REFS_TITLE, icon: ICON_REFS, onRun: run(insertReference) });
}

// 文字を選んだときの書式バーに足す（文の途中に脚注を付けたいとき用）
export function buildToolbar(builder) {
  builder.addGroup('notes', '注').addItem('footnote', { label: '脚注を付ける', icon: ICON_NOTE, active: () => false, onRun: run(insertFootnote) });
}

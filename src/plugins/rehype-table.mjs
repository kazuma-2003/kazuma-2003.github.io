// 表の直前の注記を読む（管理画面のエディタが書く。tools/writer/table-notes.js）。注記そのものは取り除く。
// ・<!-- 列幅 30 70 -->：その表の列幅（%）にする
// ・<!-- 表題 国別の利潤率 -->：表の下に「表１　国別の利潤率」とタイトルを付ける。番号は記事の上から順（src/figure-caption.mjs）
// ・<!-- 行揃え 1:中央 3:右 -->：その行の文字の揃え方。列の揃え方より優先する（src/table-row-align.mjs）
import { cleanCaption, figureLabel } from '../figure-caption.mjs';
import { parseRowAligns } from '../table-row-align.mjs';

const NOTE = /^\s*<!--\s*(列幅|表題|行揃え)\s+([\s\S]*?)\s*-->\s*$/;
const isBlank = (n) => n?.type === 'text' && !n.value.trim();

// 注記なら { 列幅: '30 70' } のように返す。続けて書かれた2つの注記が1つにまとまっていることもある。
function noteOf(n) {
  const v = n?.type === 'raw' ? n.value : n?.type === 'comment' ? `<!--${n.value}-->` : null;
  const parts = v?.match(/<!--[\s\S]*?-->/g);
  if (!parts || v.replace(/<!--[\s\S]*?-->/g, '').trim()) return null;
  const found = parts.map((p) => p.match(NOTE));
  return found.every(Boolean) ? Object.fromEntries(found.map((m) => [m[1], m[2]])) : null;
}

function setWidths(table, text) {
  const widths = text.split(/\s+/).map(Number).filter((x) => x > 0);
  if (!widths.length) return;
  const sum = widths.reduce((a, b) => a + b, 0);
  table.properties.className = [...(table.properties.className ?? []), 'cw'];
  table.children.unshift({
    type: 'element', tagName: 'colgroup', properties: {},
    children: widths.map((w) => ({ type: 'element', tagName: 'col', properties: { style: `width:${Math.round((w / sum) * 1000) / 10}%` }, children: [] })),
  });
}

function setRowAligns(table, text) {
  const aligns = parseRowAligns(text);
  const rows = table.children.flatMap((n) => (n.tagName === 'thead' || n.tagName === 'tbody' ? n.children.filter((r) => r.tagName === 'tr') : []));
  rows.forEach((row, i) => {
    if (aligns[i]) for (const cell of row.children) if (cell.type === 'element') cell.properties.align = aligns[i];
  });
}

function withTitle(table, title, n) {
  return {
    type: 'element', tagName: 'figure', properties: { className: ['table-fig'], id: `table-${n}` }, children: [
      table,
      { type: 'element', tagName: 'figcaption', properties: {}, children: [
        { type: 'element', tagName: 'span', properties: { className: ['fig-no'] }, children: [{ type: 'text', value: figureLabel(n, '表') }] },
        { type: 'text', value: `　${title}` },
      ] },
    ],
  };
}

function walk(node, state) {
  if (!node.children) return;
  const out = [];
  let notes = {};
  for (const n of node.children) {
    const note = noteOf(n);
    if (note) { notes = { ...notes, ...note }; continue; }
    if (isBlank(n)) { out.push(n); continue; }
    if (n.type === 'element' && n.tagName === 'table') {
      if (notes.列幅) setWidths(n, notes.列幅);
      if (notes.行揃え) setRowAligns(n, notes.行揃え);
      const title = cleanCaption(notes.表題, '表');
      out.push(title ? withTitle(n, title, ++state.count) : n);
    } else {
      out.push(n);
      walk(n, state);
    }
    notes = {};
  }
  node.children = out;
}

export default function rehypeTable() {
  return (tree) => walk(tree, { count: 0 });
}

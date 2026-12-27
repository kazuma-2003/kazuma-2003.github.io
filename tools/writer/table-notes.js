// 表に付ける注記（列幅とタイトル）の読み書きと、列幅の操作。
// タイトルは表の属性 title に持たせ（figures.js）、Markdown には表の直前の注記 <!-- 表題 … --> として保存する。
//
// 表の列幅を、列の境目をドラッグして変えられるようにする。
// 幅（%）は見出し行のセルの colwidth に持たせ、Markdown には表の直前の注記 <!-- 列幅 30 70 --> として保存する
// （Markdown の表には列幅を書く場所が無いため）。ブログ側は src/plugins/rehype-table.mjs がこの注記を読む。
// 境目をダブルクリックすると列幅の指定を外して自動に戻す。
import { $prose } from '@milkdown/kit/utils';
import { Plugin } from '@milkdown/kit/prose/state';
import { cleanCaption } from '../../src/figure-caption.mjs';
import { formatRowAligns, parseRowAligns } from '../../src/table-row-align.mjs';
import { rowAlignsOf, setRowAlign } from './row-align.js';

const NOTE = /^\s*(?:>\s*)*<!--\s*(列幅|表題|行揃え)\s+(.*?)\s*-->\s*$/;
const ROW = /^\s*(?:>\s*)*\|/;
const DELIM = /^\s*(?:>\s*)*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/;
const FENCE = /^\s*(?:>\s*)*(```|~~~)/;
const EDGE = 6; // 境目とみなす幅（px）
const MIN = 8; // 1列の最小幅（%）

// Markdown の中の表の開始行の位置（コードブロックの中は数えない）
function tableStarts(lines) {
  const starts = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const f = lines[i].match(FENCE);
    if (f) { fence = fence === null ? f[1] : fence === f[1] ? null : fence; continue; }
    if (fence) continue;
    if (ROW.test(lines[i]) && DELIM.test(lines[i + 1] ?? '') && !ROW.test(lines[i - 1] ?? '')) starts.push(i);
  }
  return starts;
}

// 読み込み：注記を取り除き、表ごとの { widths, title, rows }（無ければ null と空文字と空の配列）を返す
export function extractNotes(markdown) {
  const lines = markdown.split('\n');
  const notes = [];
  const drop = new Set();
  for (const i of tableStarts(lines)) {
    const note = { widths: null, title: '', rows: [] };
    for (let j = i - 1, m; (m = (lines[j] ?? '').match(NOTE)); j--) {
      if (m[1] === '列幅') note.widths = m[2].split(/\s+/).map(Number).filter((x) => x > 0);
      else if (m[1] === '行揃え') note.rows = parseRowAligns(m[2]);
      else note.title = cleanCaption(m[2], '表');
      drop.add(j);
    }
    notes.push(note);
  }
  return { markdown: lines.filter((_, i) => !drop.has(i)).join('\n'), notes };
}

// 保存：表ごとの列幅・タイトル・行の揃え方を注記として表の直前に書き込む
export function injectNotes(markdown, notes) {
  const lines = markdown.split('\n');
  const starts = tableStarts(lines);
  for (let k = starts.length - 1; k >= 0; k--) {
    const { widths, title, rows } = notes[k] ?? {};
    const quote = lines[starts[k]].match(/^\s*(?:>\s*)*/)[0];
    const add = [];
    const safe = cleanCaption(title, '表').replace(/--+>/g, '→').replace(/\s+/g, (x) => (x.includes('\n') ? ' ' : x)); // 注記の終わりの記号と改行は書けない
    if (safe) add.push(`${quote}<!-- 表題 ${safe} -->`);
    const aligns = formatRowAligns(rows);
    if (aligns) add.push(`${quote}<!-- 行揃え ${aligns} -->`);
    if (widths) add.push(`${quote}<!-- 列幅 ${widths.join(' ')} -->`);
    lines.splice(starts[k], 0, ...add);
  }
  return lines.join('\n');
}

// 文書の中の表を順に（列幅は見出し行のセルの colwidth から。そろっていなければ null）
function tablesOf(doc) {
  const out = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'table') return true;
    const head = node.firstChild;
    const w = [];
    head.forEach((cell) => w.push(cell.attrs.colwidth?.[0] ?? null));
    out.push({ node, pos, widths: w.every((x) => typeof x === 'number') ? w : null });
    return false;
  });
  return out;
}

// 列幅は全部の行のセルに入れる（表の補正機能が、列の中のどれか1つのセルの値を他のセルにも写すため）
function applyWidths(tr, table, pos, widths) {
  table.forEach((row, rowOffset) => {
    let i = 0;
    row.forEach((cell, offset) => {
      tr.setNodeMarkup(pos + 1 + rowOffset + 1 + offset, null, { ...cell.attrs, colwidth: widths ? [widths[i]] : null });
      i++;
    });
  });
  return tr;
}

const round = (x) => Math.round(x * 10) / 10;

// 表の DOM に列幅を反映する。セル（ProseMirror が見張っている）には触らず、
// 表の要素に <colgroup> を差し込む（ここへの変更はエディタが無視する）。
function setCols(table, widths) {
  let cg = table.querySelector(':scope > colgroup.cw');
  if (!widths) { cg?.remove(); table.classList.remove('cw-fixed'); return; }
  if (!cg || cg.children.length !== widths.length) {
    cg?.remove();
    cg = document.createElement('colgroup');
    cg.className = 'cw';
    widths.forEach(() => cg.appendChild(document.createElement('col')));
    table.insertBefore(cg, table.firstChild);
  }
  widths.forEach((w, i) => { const s = `${w}%`; if (cg.children[i].style.width !== s) cg.children[i].style.width = s; });
  table.classList.add('cw-fixed');
}

function paint(view) {
  for (const t of tablesOf(view.state.doc)) {
    const dom = view.nodeDOM(t.pos);
    const table = dom?.querySelector?.('table.children');
    if (table) setCols(table, t.widths);
  }
}

export const tableWidthsPlugin = $prose(() => new Plugin({
  view(view) {
    queueMicrotask(() => paint(view));
    return { update: (v) => paint(v) };
  },
}));

// ドラッグ操作。root はエディタを入れている要素
export function attachResizer(root, getView, onChange) {
  let drag = null;

  const edgeOf = (e) => {
    const cell = e.target instanceof Element && e.target.closest('th, td');
    if (!cell || !root.contains(cell)) return null;
    const row = cell.parentElement;
    const cells = [...row.children];
    const idx = cells.indexOf(cell);
    const r = cell.getBoundingClientRect();
    if (e.clientX > r.right - EDGE && idx < cells.length - 1) return { cell, i: idx };
    if (e.clientX < r.left + EDGE && idx > 0) return { cell, i: idx - 1 };
    return null;
  };

  const locate = (view, cell) => {
    const $pos = view.state.doc.resolve(view.posAtDOM(cell, 0));
    for (let d = $pos.depth; d > 0; d--) {
      if ($pos.node(d).type.name === 'table') return { node: $pos.node(d), pos: $pos.before(d) };
    }
    return null;
  };

  root.addEventListener('pointermove', (e) => {
    if (drag) return;
    const hit = edgeOf(e);
    root.classList.toggle('cw-edge', !!hit);
  });

  root.addEventListener('pointerdown', (e) => {
    const hit = edgeOf(e);
    if (!hit || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    const view = getView();
    const found = locate(view, hit.cell);
    if (!found) return;
    const table = hit.cell.closest('table');
    const ths = [...table.querySelector('tr').children];
    const total = table.getBoundingClientRect().width;
    const start = ths.map((th) => (th.getBoundingClientRect().width / total) * 100);
    const sum = start.reduce((a, b) => a + b, 0);
    drag = { ...found, i: hit.i, x: e.clientX, total, start: start.map((w) => (w / sum) * 100), table };
    drag.cur = [...drag.start];
    setCols(table, drag.cur);
    root.classList.add('cw-dragging');
    root.setPointerCapture?.(e.pointerId);
  }, true);

  root.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const { i, start } = drag;
    const pair = start[i] + start[i + 1];
    const a = Math.min(Math.max(start[i] + ((e.clientX - drag.x) / drag.total) * 100, MIN), pair - MIN);
    drag.cur = [...start];
    drag.cur[i] = a; drag.cur[i + 1] = pair - a;
    setCols(drag.table, drag.cur);
  }, true);

  const finish = () => {
    if (!drag) return;
    const view = getView();
    const widths = drag.cur.map(round);
    const fix = round(100 - widths.reduce((a, b) => a + b, 0));
    widths[drag.i + 1] = round(widths[drag.i + 1] + fix); // 端数は動かした2列の側で吸収する
    const node = view.state.doc.nodeAt(drag.pos);
    if (node?.type.name === 'table') view.dispatch(applyWidths(view.state.tr, node, drag.pos, widths));
    drag = null;
    root.classList.remove('cw-dragging');
    onChange?.();
  };
  root.addEventListener('pointerup', finish, true);
  root.addEventListener('pointercancel', finish, true);

  root.addEventListener('dblclick', (e) => {
    const hit = edgeOf(e);
    if (!hit) return;
    e.preventDefault(); e.stopPropagation();
    const view = getView();
    const found = locate(view, hit.cell);
    if (!found) return;
    view.dispatch(applyWidths(view.state.tr, found.node, found.pos, null));
    onChange?.();
  }, true);
}

// 読み込み直後に、注記から取り出した列幅・タイトル・行の揃え方を表に入れる（履歴には残さない）
export function restoreNotes(view, notes) {
  const tables = tablesOf(view.state.doc);
  const tr = view.state.tr;
  tables.forEach((t, k) => {
    const { widths, title, rows } = notes[k] ?? {};
    if (widths && widths.length === t.node.firstChild.childCount) applyWidths(tr, t.node, t.pos, widths);
    if (title) tr.setNodeAttribute(t.pos, 'title', title);
    if (rows?.length) t.node.forEach((row, offset, i) => { if (rows[i]) setRowAlign(tr, row, t.pos + 1 + offset, rows[i]); });
  });
  if (tr.docChanged) view.dispatch(tr.setMeta('addToHistory', false));
}

export function currentNotes(view) {
  return tablesOf(view.state.doc).map((t) => ({ widths: t.widths, title: t.node.attrs.title, rows: rowAlignsOf(t.node) }));
}

// 注記に書くもの（列幅・タイトル・行の揃え方）だけが変わったときも、未保存と知らせる（本文の Markdown は変わらないため）
export const notesWatchPlugin = (onChange) => $prose(() => new Plugin({
  view(view) {
    let last = JSON.stringify(currentNotes(view));
    return {
      update(v, prev) {
        if (v.state.doc.eq(prev.doc)) return;
        const now = JSON.stringify(currentNotes(v));
        if (now !== last) { last = now; onChange(); }
      },
    };
  },
}));

// 表の行ごとの揃え方。行のつまみ（表の左の端の「＝」）を押すと、左・中央・右揃えのボタンを出す。
// 行の揃え方は列の揃え方より優先する。同じボタンをもう一度押すと、列の設定に戻る。
// 行を動かしてもついていくように、セルに持たせる。保存は表の直前の注記（table-notes.js）。
import { tableCellSchema, tableHeaderSchema } from '@milkdown/kit/preset/gfm';
import { Plugin } from '@milkdown/kit/prose/state';
import { CellSelection } from '@milkdown/kit/prose/tables';
import { $prose } from '@milkdown/kit/utils';

const ALIGNS = { left: '左揃え', center: '中央揃え', right: '右揃え' };

const withRowAlign = (schema) => schema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return {
    ...base,
    attrs: { ...base.attrs, rowAlign: { default: '', validate: 'string' } },
    parseDOM: base.parseDOM.map((rule) => ({
      ...rule,
      getAttrs: (dom) => {
        const attrs = rule.getAttrs ? rule.getAttrs(dom) : {};
        const align = dom.getAttribute('data-row-align');
        return attrs === false ? false : { ...attrs, rowAlign: align in ALIGNS ? align : '' };
      },
    })),
    toDOM: (node) => {
      const [tag, attrs, ...rest] = base.toDOM(node);
      return [tag, node.attrs.rowAlign ? { ...attrs, 'data-row-align': node.attrs.rowAlign } : attrs, ...rest];
    },
  };
});
export const rowAlignCellSchema = withRowAlign(tableCellSchema);
export const rowAlignHeaderSchema = withRowAlign(tableHeaderSchema);

// 行の揃え方。半分以上のセルが持っているものをその行のものとする
function alignOf(row) {
  const count = {};
  row.forEach((cell) => { const a = cell.attrs.rowAlign; if (a) count[a] = (count[a] ?? 0) + 1; });
  return Object.keys(count).find((a) => count[a] * 2 >= row.childCount) ?? '';
}

export function rowAlignsOf(table) {
  const out = [];
  table.forEach((row) => out.push(alignOf(row)));
  return out;
}

// pos は行の位置
export function setRowAlign(tr, row, pos, align) {
  row.forEach((cell, offset) => {
    if (cell.attrs.rowAlign !== align) tr.setNodeAttribute(pos + 1 + offset, 'rowAlign', align);
  });
}

// 列を足したときや、よその行のセルを貼り付けたときに、行の中の揃え方をそろえ直す
export const rowAlignPlugin = $prose(() => new Plugin({
  appendTransaction(trs, _old, state) {
    if (!trs.some((t) => t.docChanged)) return null;
    const tr = state.tr;
    state.doc.descendants((node, pos) => {
      if (node.type.name !== 'table') return !node.isTextblock;
      node.forEach((row, offset) => setRowAlign(tr, row, pos + 1 + offset, alignOf(row)));
      return false;
    });
    return tr.docChanged ? tr : null;
  },
}));

// 行のつまみのボタンの並びに、揃え方のボタンを足す。dom は表の枠
export function addRowAlignButtons(dom, view) {
  const handle = dom.querySelector('[data-role="row-drag-handle"]');
  const group = handle?.querySelector('.button-group');
  const colButtons = [...dom.querySelectorAll('[data-role="col-drag-handle"] .button-group button')];
  if (!group || colButtons.length !== 4) return;

  const label = (btn, text) => { btn.title = text; btn.setAttribute('aria-label', text); };
  Object.values(ALIGNS).forEach((name, i) => label(colButtons[i], `この列を${name}にする`));
  label(colButtons[3], 'この列を削除');
  label(group.querySelector('button'), 'この行を削除');

  // つまみを押すと行が選ばれるので、選ばれている行を対象にする
  const selected = () => {
    const { selection } = view.state;
    if (!(selection instanceof CellSelection)) return null;
    const $cell = selection.$anchorCell;
    return { row: $cell.parent, pos: $cell.before() };
  };
  const buttons = Object.entries(ALIGNS).map(([align, name], i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.innerHTML = colButtons[i].innerHTML;
    label(btn, `この行を${name}にする（もう一度押すと列の設定に戻す）`);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const hit = view.editable && selected();
      if (!hit) return;
      const tr = view.state.tr;
      setRowAlign(tr, hit.row, hit.pos, alignOf(hit.row) === align ? '' : align);
      view.dispatch(tr);
      show();
      requestAnimationFrame(() => view.focus());
    });
    btn.addEventListener('click', (e) => e.stopPropagation()); // つまみを押したことにしない（並びが閉じるため）
    return [align, btn];
  });
  group.prepend(...buttons.map(([, btn]) => btn));

  function show() {
    const hit = selected();
    const now = hit ? alignOf(hit.row) : '';
    for (const [align, btn] of buttons) btn.setAttribute('aria-pressed', String(align === now));
    return hit;
  }
  handle.addEventListener('click', () => {
    const head = show()?.row.type.name === 'table_header_row';
    // 見出しの行では元のボタンの並びが開かないので、ここで開く。見出しの行は消せないので、削除は隠す
    group.classList.toggle('no-delete', head);
    if (head) group.dataset.show = String(group.dataset.show !== 'true');
  });
}

// 「参考文献」という見出しと、その下（次の同じ階層以上の見出しまで）を <section class="refs"> で包む。
// 管理画面のエディタの「参考文献」で作った欄が、ブログでは専用の体裁（小さめの文字、ぶら下げ字下げ）になる。
// 参考文献が記事の最後にある場合は、脚注の欄の後ろに移す（注 → 参考文献 の順にする）。
const TITLE = '参考文献';
const HEADING = /^h([2-4])$/;

const textOf = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(textOf).join(''));
const isFootnotes = (n) => n.type === 'element' && n.tagName === 'section' && n.properties?.dataFootnotes !== undefined;
const blank = (n) => n.type === 'text' && !n.value.trim();

export default function rehypeRefs() {
  return (tree) => {
    const kids = tree.children;
    const start = kids.findIndex((n) => n.type === 'element' && HEADING.test(n.tagName) && textOf(n).trim() === TITLE);
    if (start < 0) return;
    const level = Number(kids[start].tagName[1]);
    let end = start + 1;
    while (end < kids.length) {
      const n = kids[end];
      if (isFootnotes(n)) break;
      if (n.type === 'element' && /^h[1-6]$/.test(n.tagName) && Number(n.tagName[1]) <= level) break;
      end++;
    }
    const section = { type: 'element', tagName: 'section', properties: { className: ['refs'] }, children: kids.slice(start, end) };
    const rest = kids.slice(end);
    const notes = rest.findIndex((n) => !blank(n));
    if (notes >= 0 && isFootnotes(rest[notes]) && rest.slice(notes + 1).every(blank)) {
      tree.children = [...kids.slice(0, start), ...rest, section];
    } else {
      tree.children = [...kids.slice(0, start), section, ...rest];
    }
  };
}

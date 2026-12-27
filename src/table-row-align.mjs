// 表の行ごとの揃え方。表の直前に <!-- 行揃え 1:中央 3:右 --> と書く（番号は上から数えた行、1 は見出しの行）。
// Markdown の表には列の揃え方しか書けないため。書く画面（tools/writer）と公開ページ（rehype-table）が同じ書き方を使う。
const WORDS = { left: '左', center: '中央', right: '右' };
const KEYS = Object.fromEntries(Object.entries(WORDS).map(([key, word]) => [word, key]));

// '1:中央 3:右' → ['center', '', 'right']
export function parseRowAligns(text) {
  const out = [];
  for (const [, n, word] of (text ?? '').matchAll(/(\d{1,4}):(左|中央|右)/g)) if (Number(n) > 0) out[n - 1] = KEYS[word];
  return Array.from(out, (x) => x ?? '');
}

export const formatRowAligns = (aligns) => (aligns ?? []).map((a, i) => (WORDS[a] ? `${i + 1}:${WORDS[a]}` : '')).filter(Boolean).join(' ');

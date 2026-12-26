// 図と表の番号とタイトルの決まり。ブログ（src/plugins/ の rehype-figure・rehype-table）と管理画面のエディタ（tools/writer/）の
// 両方から使い、書く画面と公開ページで同じ番号が出るようにする。
// 番号は記事のファイルには書かず、タイトルのある画像・表に上から順に付ける（足す・消す・並べ替えると振り直される）。

const HAND_NUMBER = {
  図: /^\s*図\s*[0-9０-９]+(?:\s*[.．:：、]\s*|\s+)/,
  表: /^\s*表\s*[0-9０-９]+(?:\s*[.．:：、]\s*|\s+)/,
};

// 図１、表２ …（全角の数字）
export const figureLabel = (n, kind = '図') => kind + String(n).replace(/\d/g, (d) => String.fromCharCode(d.charCodeAt(0) + 0xfee0));

// 手で書いた「図１　」をタイトルの頭から取り除く（自動の番号と二重にならないように）
export const cleanCaption = (s, kind = '図') => String(s ?? '').replace(HAND_NUMBER[kind], '').trim();

// 画像のすぐ下の段落が、手で書いた図のタイトル（例：図１　議会の系統）なら、番号を除いたタイトルを返す。違えば空文字。
// 「図１ は…を示す。」のような本文の文を取り違えないよう、句点で終わるものと長いものは除く。
export function handCaption(text) {
  const s = String(text ?? '').trim();
  if (!HAND_NUMBER.図.test(s) || s.length > 100 || /[。\n]/.test(s)) return '';
  return cleanCaption(s);
}

// 大きい画像の折りたたみ（スポイラー）。画像の代替テキストの最後に「折りたたみ」と書いて保存する（例：![1.00 折りたたみ](…)）。
const FOLD = /(?:^|\s+)折りたたみ\s*$/;
export const isFolded = (alt) => FOLD.test(String(alt ?? ''));
export const stripFold = (alt) => String(alt ?? '').replace(FOLD, '');
export const addFold = (alt) => `${alt} 折りたたみ`.trim();

// 開いたときの高さ（px）がこれより低い画像は、折りたたんでも隠れる部分がほとんど無いので、折りたたまずに出す
// （閉じたときの高さ 420px は src/styles/global.css と tools/writer/index.html の --fold-h）
export const FOLD_MIN = 500;

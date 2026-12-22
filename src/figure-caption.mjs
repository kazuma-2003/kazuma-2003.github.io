// 図の番号とタイトルの決まり。ブログ（src/plugins/rehype-figure.mjs）と管理画面のエディタ（tools/writer/figures.js）の
// 両方から使い、書く画面と公開ページで同じ番号が出るようにする。
// 番号は記事のファイルには書かず、タイトルのある画像に上から順に付ける（足す・消す・並べ替えると振り直される）。

const HAND_NUMBER = /^\s*図\s*[0-9０-９]+(?:\s*[.．:：、]\s*|\s+)/;

// 図１、図２ …（全角の数字）
export const figureLabel = (n) => '図' + String(n).replace(/\d/g, (d) => String.fromCharCode(d.charCodeAt(0) + 0xfee0));

// 手で書いた「図１　」をタイトルの頭から取り除く（自動の番号と二重にならないように）
export const cleanCaption = (s) => String(s ?? '').replace(HAND_NUMBER, '').trim();

// 画像のすぐ下の段落が、手で書いた図のタイトル（例：図１　議会の系統）なら、番号を除いたタイトルを返す。違えば空文字。
// 「図１ は…を示す。」のような本文の文を取り違えないよう、句点で終わるものと長いものは除く。
export function handCaption(text) {
  const s = String(text ?? '').trim();
  if (!HAND_NUMBER.test(s) || s.length > 100 || /[。\n]/.test(s)) return '';
  return cleanCaption(s);
}

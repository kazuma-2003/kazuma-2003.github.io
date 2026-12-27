// 管理画面のエディタ（Milkdown Crepe）。`npm run build:editor` で editor.js / editor.css に束ねる。
import { Crepe } from '@milkdown/crepe';
import '@milkdown/crepe/theme/common/style.css';
import '@milkdown/crepe/theme/classic.css';
import { editorViewCtx } from '@milkdown/kit/core';
import { buildMenu, buildToolbar, caretPlugin } from './notes.js';
import { buildMediaMenu, imageTitlePlugin, mediaPlugin } from './media.js';
import { figureNumberPlugin, figureView, handCaptionPlugin, imageFoldSchema, tableTitleSchema, tableTitleView } from './figures.js';
import { buildTocMenu, tocPlugin } from './toc.js';
import { buildFeatureMenu, featurePlugin, loadFeatures } from './feature.js';
import { rowAlignCellSchema, rowAlignHeaderSchema, rowAlignPlugin } from './row-align.js';
import { attachResizer, currentNotes, extractNotes, injectNotes, notesWatchPlugin, restoreNotes, tableWidthsPlugin } from './table-notes.js';

const JA = {
  [Crepe.Feature.Placeholder]: { text: '本文を書く（「/」で見出し・表・数式・脚注などを挿入）', mode: 'doc' },
  [Crepe.Feature.BlockEdit]: {
    buildMenu: (b) => { buildMenu(b); buildTocMenu(b); buildMediaMenu(b); buildFeatureMenu(b); },
    textGroup: {
      label: '文章',
      text: { label: '本文' },
      h1: null,
      h2: { label: '大見出し' },
      h3: { label: '小見出し' },
      h4: { label: '見出し（小）' },
      h5: null,
      h6: null,
      quote: { label: '引用' },
      divider: { label: '区切り（＊＊＊）' },
    },
    listGroup: {
      label: '箇条書き',
      bulletList: { label: '箇条書き' },
      orderedList: { label: '番号付き' },
      taskList: null,
    },
    advancedGroup: {
      label: 'その他',
      image: { label: '画像' },
      codeBlock: { label: 'コード' },
      table: { label: '表' },
      math: { label: '数式（独立）' },
    },
  },
  [Crepe.Feature.ImageBlock]: {
    inlineUploadButton: '画像を選ぶ',
    inlineUploadPlaceholderText: 'または画像そのもの・画像の URL を貼り付け（Ctrl+V）',
    blockUploadButton: '画像を選ぶ',
    blockUploadPlaceholderText: 'または画像そのもの・画像の URL を貼り付け（Ctrl+V）',
    blockConfirmButton: '確定',
  },
  [Crepe.Feature.Toolbar]: { buildToolbar },
  [Crepe.Feature.LinkTooltip]: { inputPlaceholder: 'リンク先の URL を貼り付け' },
};

/**
 * @param {HTMLElement} root
 * @param {string} markdown
 * @param {{ upload: (file: File) => Promise<string>, onChange?: () => void }} opts
 */
window.createEditor = async function createEditor(root, markdown, opts) {
  const upload = opts.upload;
  await loadFeatures();
  const { markdown: body, notes } = extractNotes(markdown);
  let ready = false; // 読み込み直後に注記を戻すのは、変更に数えない
  const crepe = new Crepe({
    root,
    defaultValue: body,
    features: {
      [Crepe.Feature.AI]: false,
      [Crepe.Feature.TopBar]: false,
    },
    featureConfigs: {
      ...JA,
      [Crepe.Feature.ImageBlock]: {
        ...JA[Crepe.Feature.ImageBlock],
        onUpload: upload,
        inlineOnUpload: upload,
        blockOnUpload: upload,
      },
    },
  });
  if (opts.onChange) {
    crepe.on((l) => l.markdownUpdated((_ctx, md, prev) => { if (md !== prev) opts.onChange(); }));
  }
  crepe.editor.use(imageTitlePlugin).use(handCaptionPlugin).use(imageFoldSchema).use(tableTitleSchema).use(rowAlignCellSchema).use(rowAlignHeaderSchema).use(rowAlignPlugin).use(notesWatchPlugin(() => { if (ready) opts.onChange?.(); })).use(figureView).use(tableTitleView).use(figureNumberPlugin).use(mediaPlugin(upload)).use(tableWidthsPlugin).use(tocPlugin).use(featurePlugin).use(caretPlugin);
  await crepe.create();
  const view = () => crepe.editor.action((ctx) => ctx.get(editorViewCtx));
  restoreNotes(view(), notes);
  ready = true;
  attachResizer(root, view, opts.onChange);
  return {
    getMarkdown: () => injectNotes(crepe.getMarkdown(), currentNotes(view())),
    view, // 動作確認用
    destroy: () => crepe.destroy(),
  };
};

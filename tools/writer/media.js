// 画像の貼り付けと、X（旧 Twitter）のポストの埋め込み。
// ・画像：Web ページからコピーした画像は、そのままだと元のサイトの画像への参照（外部 URL）として入り、
//   元のサイトで消えたり見られなくなったりすると記事からも消える。クリップボードに画像そのものがあれば、
//   それをアップロードして記事の画像として入れる。
// ・X のポスト：ポストの URL を貼ると、その URL だけの段落にする。ブログ側（src/plugins/rehype-embed.mjs）が
//   その段落をポストの埋め込みに置き換える。エディタでは、その段落を埋め込みの枠として表示する。
import { editorViewCtx } from '@milkdown/kit/core';
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';

export const X_POST = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w{1,15})\/status(?:es)?\/(\d+)(?:[/?#][!-~]*)?$/;

const imageFiles = (dt) => [...(dt?.files ?? [])].filter((f) => f.type.startsWith('image/'));

// クリップボードの画像の名前（スクリーンショットは "image.png" になるので、日時を付けて区別する）
function named(file) {
  if (file.name && file.name !== 'image.png') return file;
  const ext = (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg');
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  return new File([file], `image-${stamp}.${ext}`, { type: file.type });
}

// 画像を、今の段落の後ろ（空の段落ならその場所）に図として入れる
async function insertImages(view, files, upload) {
  for (const file of files) {
    const src = await upload(named(file));
    const { state } = view;
    const node = state.schema.nodes['image-block'].create({ src });
    const { $from } = state.selection;
    const tr = state.tr;
    if ($from.depth >= 1 && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0) {
      tr.replaceWith($from.before(), $from.after(), node);
    } else {
      const at = $from.depth >= 1 ? $from.after(1) : state.selection.to;
      tr.insert(at, node);
    }
    view.dispatch(tr.scrollIntoView());
  }
}

// X のポストの URL を、その URL だけの段落として今の段落の後ろに入れる
export function insertPost(view, url) {
  const { state } = view;
  const { schema } = state;
  const text = schema.text(url, [schema.marks.link.create({ href: url })]);
  const para = schema.nodes.paragraph.create(null, text);
  const { $from } = state.selection;
  const tr = state.tr;
  let end;
  if ($from.depth >= 1 && $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0) {
    tr.replaceWith($from.before(), $from.after(), para);
    end = $from.before() + para.nodeSize;
  } else {
    const at = $from.depth >= 1 ? $from.after(1) : state.selection.to;
    tr.insert(at, para);
    end = at + para.nodeSize;
  }
  // 続けて書けるよう、埋め込みの次に空の段落を置いてカーソルを移す
  tr.insert(end, schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.create(tr.doc, end + 1));
  view.dispatch(tr.scrollIntoView());
}

// X のポストの URL だけの段落に印を付ける（エディタで埋め込みの枠として見せるため）
function postDecorations(doc) {
  const decos = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'paragraph') return !node.isTextblock;
    const m = node.textContent.trim().match(X_POST);
    if (m) decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'x-post', 'data-user': `@${m[1]}` }));
    return false;
  });
  return DecorationSet.create(doc, decos);
}

/** @param {(file: File) => Promise<string>} upload */
export const mediaPlugin = (upload) => $prose(() => new Plugin({
  key: new PluginKey('blog-media'),
  state: {
    init: (_, state) => postDecorations(state.doc),
    apply: (tr, old) => (tr.docChanged ? postDecorations(tr.doc) : old),
  },
  props: {
    decorations(state) { return this.getState(state); },
    // Crepe の貼り付け処理（HTML を優先して外部の画像 URL を入れる）より先に受け取るため、DOM のイベントで処理する
    handleDOMEvents: {
      paste(view, event) {
        const files = imageFiles(event.clipboardData);
        if (files.length) {
          event.preventDefault();
          insertImages(view, files, upload).catch((e) => alert(`画像を貼り付けられませんでした：${e.message}`));
          return true;
        }
        const text = event.clipboardData?.getData('text/plain')?.trim() ?? '';
        if (X_POST.test(text)) {
          event.preventDefault();
          insertPost(view, text);
          return true;
        }
        return false;
      },
      drop(view, event) {
        const files = imageFiles(event.dataTransfer);
        if (!files.length) return false;
        event.preventDefault();
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
        if (at) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
        insertImages(view, files, upload).catch((e) => alert(`画像を入れられませんでした：${e.message}`));
        return true;
      },
    },
  },
}));

// 「/」メニューの「その他」に足す（URL を聞いて埋め込む）
export function buildMediaMenu(builder) {
  builder.getGroup('advanced').addItem('x-post', {
    label: 'X のポスト',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8L17.8 3zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5z"/></svg>',
    onRun: (ctx) => {
      const view = ctx.get(editorViewCtx);
      const url = (prompt('埋め込む X のポストの URL を貼り付けてください（例：https://x.com/…/status/…）') ?? '').trim();
      if (!url) return;
      if (!X_POST.test(url)) { alert('X のポストの URL ではないようです。ポストを開いて、アドレス欄の URL をコピーしてください。'); return; }
      const { $from } = view.state.selection;
      if ($from.parent.type.name === 'paragraph' && $from.parent.textContent.startsWith('/')) {
        view.dispatch(view.state.tr.delete($from.start(), $from.end()));
      }
      insertPost(view, url);
      view.focus();
    },
  });
}

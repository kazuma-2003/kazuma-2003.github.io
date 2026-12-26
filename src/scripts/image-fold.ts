// 大きい画像の折りたたみ：「画像を開く」「画像を閉じる」ボタンの動き（形は src/plugins/rehype-figure.mjs、見た目は global.css の .fold）
import { FOLD_MIN } from '../figure-caption.mjs';

// 低い画像は折りたたまない。高さは画像の読み込みや画面の幅で変わるので、そのたびに見直す
const sizes = new ResizeObserver((entries) => {
  for (const { target } of entries) target.closest('.fold')?.classList.toggle('short', (target as HTMLElement).offsetHeight < FOLD_MIN);
});

for (const box of document.querySelectorAll<HTMLElement>('.prose .fold')) {
  const btn = box.querySelector<HTMLButtonElement>('.fold-btn')!;
  sizes.observe(box.querySelector('img')!);
  btn.addEventListener('click', () => {
    const before = btn.getBoundingClientRect().top;
    const open = box.classList.toggle('open');
    btn.textContent = open ? '画像を閉じる' : '画像を開く';
    btn.setAttribute('aria-expanded', String(open));
    // 閉じると画像の分だけページが縮むので、押したボタンが画面の同じ位置に残るようにする
    if (!open) window.scrollBy({ top: btn.getBoundingClientRect().top - before, behavior: 'instant' });
  });
}

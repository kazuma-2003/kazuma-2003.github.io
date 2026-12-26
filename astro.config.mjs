import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { rehypeHeadingIds, unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeFigure from './src/plugins/rehype-figure.mjs';
import rehypeTidy from './src/plugins/rehype-tidy.mjs';
import rehypeTable from './src/plugins/rehype-table.mjs';
import rehypeRefs from './src/plugins/rehype-refs.mjs';
import rehypeToc from './src/plugins/rehype-toc.mjs';
import rehypeEmbed from './src/plugins/rehype-embed.mjs';
import rehypeFeature from './src/plugins/rehype-feature.mjs';
import contentRefresh from './src/integrations/content-refresh.mjs';

// 公開先。GitHub のユーザーサイト（リポジトリ名 kazuma-2003.github.io）を想定。
// 独自ドメインを取ったらここを書き換える。
export default defineConfig({
  site: 'https://kazuma-2003.github.io',
  // GDP と GNI、インフレ率と金利のページを分ける前のアドレス
  redirects: { '/data/gdp-gni': '/data/gdp/', '/data/income-abroad': '/data/gdp/', '/data/rates': '/data/inflation/' },
  integrations: [sitemap(), contentRefresh()],
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [rehypeKatex, rehypeTidy, rehypeTable, rehypeEmbed, rehypeFeature, rehypeFigure, rehypeRefs, rehypeHeadingIds, rehypeToc],
      remarkRehype: { footnoteLabel: '脚注', footnoteLabelProperties: { className: ['footnote-label'] }, footnoteBackLabel: '本文に戻る' },
      // 日本語の文章で -- や引用符が勝手に置き換わらないようにする
      smartypants: false,
    }),
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' } },
  },
});

// サイト全体の設定。ブログ名・著者名が決まったらここだけ直せば全ページに反映される。
export const SITE_TITLE = 'The Economicus';
export const SITE_DESCRIPTION = '経済の分析と、思想についての文章。';
export const AUTHOR = 'M.K.';
export const FOUNDED = 2026;

// トップの動画。YouTube の URL か '/videos/名前.mp4' を入れると、トップの誌名の下に動画が出る。空なら何も出さない。
export const HERO_VIDEO = {
  src: '',
  title: 'The Economicus 紹介動画',
};

// メールで購読（follow.it）。follow.it の「購読フォーム」のコードにある送信先 URL（form の action）と
// メールアドレス欄の name を入れると、サイトに登録欄が現れる。空のあいだは登録欄を出さない。
export const NEWSLETTER = {
  action: 'https://api.follow.it/subscription-form/Rit4Z29DTzhqZGFkQ2NTUnJ1cjhieGVUWnhhMElGVFdVZ1VCK2ZpdVpJMExPZ1hzMmdwWnhWN01lUmFoKzk4cXBjK1dhOEJIWDBMQUNkVTVjTlQrNE4yMEl6ay9aWEd6TW1FSXpOR0dJaEl3MFo2TGxWZ2FBajMrZEJ3Rk5MQzd8ZzFMdnBwb0VhUnQzUCt0NlFLRXRVa2lzaU1NZ2dPMWwwWTR6ZEErY2RGcz0=/8',
  emailField: 'email',
};

// 記事の分類。frontmatter の category はこのどれか。
export const CATEGORIES = ['経済分析', '理論', '評論', '考察', '雑記', '統計'] as const;
export type Category = (typeof CATEGORIES)[number];

// 分類ごとの色（CSS のクラス名）
export const CATEGORY_INFO: Record<Category, { cls: string }> = {
  経済分析: { cls: 'econ' },
  理論: { cls: 'thought' },
  評論: { cls: 'critique' },
  考察: { cls: 'study' },
  雑記: { cls: 'misc' },
  統計: { cls: 'stats' },
};

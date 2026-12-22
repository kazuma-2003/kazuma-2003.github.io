# 経済指標

「経済指標」（/data/）のページは、1ページ1フォルダで独立しています。

| フォルダ | ページ | 控え |
|---|---|---|
| `gdp/` | GDP（/data/gdp/） | /data/gdp.json |
| `gni/` | GNI（/data/gni/） | /data/gni.json |
| `inflation/` | インフレ率（/data/inflation/） | /data/inflation.json |
| `interest/` | 金利（/data/interest/） | /data/interest.json |
| `population/` | 人口（/data/population/） | /data/population.json |

各フォルダの中身は2つです。

- `data.mjs` …… どの値をどこから取るか、ページの名前、一覧に出すカードの文章
- `Page.astro` …… ページの見出し、説明文、グラフの置き方

1つのページを直すときは、そのフォルダだけを変えます。フォルダを足すと、ページ、控え、一覧のカード、
毎日2回の更新確認（`scripts/gdp-changed.mjs`）に自動で加わります。

`shared/` は複数のページで使う部品です。変えると、使っているページすべてに影響します。

- `dataset.mjs` …… 控えの読み書き
- `worldbank.mjs` …… 世界銀行からの取得と、海外との所得の計算（GDP、GNI、人口）
- `IncomeAbroad.astro` …… 「GDP と GNI の差」の節（GDP、GNI）
- `bis.mjs` …… 国際決済銀行からの取得（インフレ率、金利）
- `util.mjs` …… 日付や丸めの小さな道具

グラフと表の部品は `src/components/IndicatorChart.astro` と `src/scripts/indicator-chart.ts` です。

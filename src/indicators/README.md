# 経済指標

「経済指標」（/data/）のページは、1ページ1フォルダで独立しています。

| フォルダ | ページ | 公開サイトに出す値 |
|---|---|---|
| `gdp/` | GDP（/data/gdp/） | /data/gdp.json |
| `gni/` | GNI（/data/gni/） | /data/gni.json |
| `inflation/` | インフレ率（/data/inflation/） | /data/inflation.json |
| `interest/` | 金利（/data/interest/） | /data/interest.json |
| `investment/` | 投資（/data/investment/） | /data/investment.json |
| `population/` | 人口（/data/population/） | /data/population.json |
| `age-structure/` | 人口構成（/data/age-structure/） | /data/age-structure.json |

各フォルダの中身は3つです。

- `data.mjs` …… どの値をどこから取るか、ページの名前、一覧に出すカードの文章、Feature カードの折れ線にする値（`feature`）
- `data.csv` …… 保存した値。自動で更新されるので、手では直しません
- `Page.astro` …… ページの見出し、説明文、グラフの置き方

人口構成のフォルダには、そのページ専用の折れ線グラフの部品（`AgeLines.astro` と `age-lines.ts`）と、1950〜59年の国連の推計
（`un-1950s.csv`、自動更新の対象外）もあります。

1つのページを直すときは、そのフォルダだけを変えます。フォルダを足すと、ページ、一覧のカード、
毎日2回の更新に自動で加わります。左上の「経済指標一覧に戻る」ボタンも、`src/layouts/Base.astro` が全ページに自動で付けます。足したときは `npm run update:data -- フォルダ名` で最初の値を保存します。

## 値の保存と更新

サイトは、提供元ではなく `data.csv` の値から作ります。提供元につながらない日も、保存した値で作れます。

毎日 5:17 と 17:17 に（GitHub の都合で遅れることがあります）、GitHub Actions が `scripts/update-data.mjs` で最新値を取ります。値が変わったページの
`data.csv` だけを、1ページ1コミットで自動で保存し、サイトを作り直します。流れる帯の GDP（`src/data/gdp.json`）も同じです。
いつどの値が改定されたかは、`data.csv` の `updated` の列（その値を保存した日）と Git の履歴でわかります。

ある国のある指標の値が急に1割を超えて減ったときは、提供元の不具合とみて、その系列だけ前の値を残します
（GitHub の Actions の画面に注意が出ます）。

手元で `npm run update:data` を動かすと `data.csv` が変わります。保存しないときは
`git restore src/indicators src/data/gdp.json` で戻してください。変わったままだと、管理画面からの公開が
「同じファイルが変更されている」と止まることがあります。

## SQL で使う

サイトを作るときに、全ページの `data.csv` から SQLite のデータベースを組み立てます（`shared/db.mjs`、Node.js 22.13 以上）。
ページからは `getDb()`（`shared/dataset.mjs`）で使えます。手元で試すには、次のようにします。

```
npm run sql -- "SELECT year, value FROM data WHERE page='gdp' AND indicator='growth' AND country='日本'"
npm run sql      # indicators.sqlite を作る（SQLite のソフトで開ける）
```

`data` に全部の値が入っています。列は `page`、`indicator`、`label`、`country`、`area`、`period`、`year`、`value`、`unit`、
`frequency`、`updated` です。国のコード（`area`）は提供元で違うので、ページをまたぐときは `country` と `year` で結びつけます。

`shared/` は複数のページで使う部品です。変えると、使っているページすべてに影響します。

- `store.mjs` …… `data.csv` の読み書き
- `db.mjs` …… データベースの組み立て
- `dataset.mjs` …… ページへの値の受け渡し
- `worldbank.mjs` …… 世界銀行からの取得（GDP、GNI、人口、人口構成）
- `Feature.astro` …… 見出しの右に置く、別のページへのグラフ付きのカード（GDP、GNI、人口、人口構成）。`<Feature page="とび先のフォルダ名" />` と書きます。
  グラフは、とび先の `data.mjs` の `feature` から描きます。記事に入れるカード（管理画面の「/」→「Feature」）も同じです（`src/feature-card.mjs`）
- `bis.mjs` …… 国際決済銀行からの取得（インフレ率、金利）。API が止まっているときは、公式の一括ファイルから取ります。日本のインフレ率は総務省統計局から取るので、`inflation/data.mjs` にあります
- `util.mjs` …… 日付や丸めの小さな道具

グラフと表の部品は `src/components/IndicatorChart.astro` と `src/scripts/indicator-chart.ts` です。

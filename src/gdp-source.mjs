// 各国の GDP を世界銀行の公開 API から取る処理。値の更新（scripts/update-data.mjs）で使い、
// 取った値は src/data/gdp.json に保存する。サイトのビルド（src/gdp.ts）はその保存した値を読む。

// 表示する国・地域（日本語名）。世界合計を先頭に、残りは GDP の大きい順に並べ替える。
export const GDP_COUNTRIES = {
  WLD: '世界', USA: '米国', CHN: '中国', DEU: 'ドイツ', JPN: '日本', IND: 'インド', GBR: '英国', FRA: 'フランス',
  ITA: 'イタリア', CAN: 'カナダ', BRA: 'ブラジル', RUS: 'ロシア', KOR: '韓国', AUS: '豪州', ESP: 'スペイン',
  MEX: 'メキシコ', IDN: 'インドネシア',
};
export const GDP_SOURCE = '世界銀行 World Development Indicators';

const API = 'https://api.worldbank.org/v2/country';

async function fetchIndicator(indicator) {
  const codes = Object.keys(GDP_COUNTRIES).join(';');
  const res = await fetch(`${API}/${codes}/indicator/${indicator}?format=json&mrv=1&per_page=100`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`World Bank API ${res.status}`);
  const [, rows] = await res.json();
  if (!Array.isArray(rows)) throw new Error('World Bank API の応答が想定と違います');
  return new Map(rows.map((r) => [r.countryiso3code, { year: r.date, value: r.value }]));
}

/** @returns {Promise<{ source: string, fetched: string, rows: { code: string, name: string, year: string, gdp: number, growth: number | null }[] }>} */
export async function fetchGdp() {
  const [gdp, growth] = await Promise.all([fetchIndicator('NY.GDP.MKTP.CD'), fetchIndicator('NY.GDP.MKTP.KD.ZG')]);
  const rows = [];
  for (const [code, name] of Object.entries(GDP_COUNTRIES)) {
    const g = gdp.get(code);
    if (!g?.value) continue;
    const gr = growth.get(code);
    rows.push({ code, name, year: g.year, gdp: g.value, growth: gr && gr.year === g.year ? gr.value : null });
  }
  if (rows.length < 5) throw new Error('GDP データが足りません');
  rows.sort((a, b) => (a.code === 'WLD' ? -1 : b.code === 'WLD' ? 1 : b.gdp - a.gdp));
  return { source: GDP_SOURCE, fetched: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' }), rows };
}

// 表示に関わる値だけを比べるための文字列（取得日は除く）
export const gdpKey = (data) => JSON.stringify(data.rows.map((r) => [r.code, r.year, r.gdp, r.growth]));

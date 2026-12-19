// Reference objects. Only round coins of one known size are listed: a many-sided coin (BD 5 taka, UK £1)
// has no single "diameter" to fit a circle to, so it is left out on purpose.
// Checked 2026-12-19 and fact-checked by Fable the same day; Indian 2019-series sizes differ from older coins still in use. Bangladesh Bank's coin page (bb.org.bd/en/index.php/currency/coin) gives no sizes, so the
// Bangladesh figures are numismatic-catalogue values agreed by two or more catalogues (Numista, Numisquare, Colnect);
// older Bangladeshi coins of the same value are bigger (1 taka ≈ 25 mm, 2 taka ≈ 26 mm), so the app says which design.
export const COINS = [
  { id: "bdt2", d: 24, cc: "BD", flag: "🇧🇩", name: { en: "2 taka (steel, 2010–)", bn: "২ টাকা (স্টিলের, ২০১০–)" }, note: "catalogue", src: "Numista N#22455 (KM#31)", official: false },
  { id: "bdt1", d: 21.5, cc: "BD", flag: "🇧🇩", name: { en: "1 taka (small steel, 2010–)", bn: "১ টাকা (ছোট স্টিলের, ২০১০–)" }, note: "catalogue", src: "Numista N#22456; Numisquare (KM#32)", official: false },
  { id: "inr1", d: 20, cc: "IN", flag: "🇮🇳", name: { en: "₹1 (2019 series)" }, note: "inrNote", src: "Coinage Rules 2019, Gazette of India G.S.R. 184(E)", official: true },
  { id: "inr2", d: 23, cc: "IN", flag: "🇮🇳", name: { en: "₹2 (2019 series)" }, note: "inrNote", src: "Coinage Rules 2019, Gazette of India G.S.R. 184(E)", official: true },
  { id: "inr5", d: 25, cc: "IN", flag: "🇮🇳", name: { en: "₹5 (2019 series)" }, note: "inrNote", src: "Coinage Rules 2019, Gazette of India G.S.R. 184(E)", official: true },
  { id: "inr10", d: 27, cc: "IN", flag: "🇮🇳", name: { en: "₹10 (2019 series)" }, note: "inrNote", src: "Coinage Rules 2019, Gazette of India G.S.R. 184(E)", official: true },
  { id: "eur1", d: 23.25, cc: "EU", flag: "🇪🇺", name: { en: "€1" }, src: "European Central Bank, euro coins", official: true },
  { id: "eur2", d: 25.75, cc: "EU", flag: "🇪🇺", name: { en: "€2" }, src: "European Central Bank, euro coins", official: true },
  { id: "usq", d: 24.26, cc: "US", flag: "🇺🇸", name: { en: "US quarter (25¢)" }, src: "United States Mint, coin specifications", official: true },
  { id: "gbp10p", d: 24.5, cc: "GB", flag: "🇬🇧", name: { en: "UK 10p" }, src: "The Royal Mint, 10p specifications", official: true },
];
export const coinById = (id) => COINS.find((c) => c.id === id);

// euro-area countries for the €1/€2 coins
const EURO = new Set("AT BE HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES AD MC SM VA ME".split(" "));
const mine = (country) => (c) => c.cc === country || (c.cc === "EU" && EURO.has(country));
export const myCoins = (country) => COINS.filter(mine(country)); // coins of the visitor's country
export const coinsFor = (country) => [...myCoins(country), ...COINS.filter((c) => !mine(country)(c))]; // those first, then the rest

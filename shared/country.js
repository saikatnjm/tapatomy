// Shared country setting for every Tapatomy tool.
// Language (7 UI languages) and country are separate: country picks local formats
// (national vaccine schedule, coins, lab units), language picks the words.
// Stored in localStorage "country" as an ISO 3166-1 alpha-2 code; detected on first visit.
// Country names come from the browser (Intl.DisplayNames), so no name lists ship.

// ISO 3166-1 alpha-2 codes (UN members plus a few territories people pick)
export const CODES = ("AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI CV KH CM CA CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG KP MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW").split(" ");

// time zone → country, for browsers whose language has no region (e.g. "bn", "en")
const TZ = {
  "Asia/Dhaka": "BD", "Asia/Kolkata": "IN", "Asia/Calcutta": "IN", "Asia/Karachi": "PK", "Asia/Kathmandu": "NP", "Asia/Colombo": "LK",
  "Asia/Thimphu": "BT", "Indian/Maldives": "MV", "Asia/Kabul": "AF", "Asia/Yangon": "MM", "Asia/Riyadh": "SA", "Asia/Dubai": "AE",
  "Asia/Qatar": "QA", "Asia/Kuwait": "KW", "Asia/Bahrain": "BH", "Asia/Muscat": "OM", "Asia/Kuala_Lumpur": "MY", "Asia/Singapore": "SG",
  "Asia/Jakarta": "ID", "Asia/Manila": "PH", "Asia/Bangkok": "TH", "Asia/Ho_Chi_Minh": "VN", "Asia/Shanghai": "CN", "Asia/Hong_Kong": "HK",
  "Asia/Tokyo": "JP", "Asia/Seoul": "KR", "Asia/Tehran": "IR", "Asia/Baghdad": "IQ", "Asia/Tashkent": "UZ", "Asia/Almaty": "KZ", "Asia/Baku": "AZ",
  "Europe/London": "GB", "Europe/Dublin": "IE", "Europe/Paris": "FR", "Europe/Madrid": "ES", "Europe/Lisbon": "PT", "Europe/Berlin": "DE",
  "Europe/Rome": "IT", "Europe/Amsterdam": "NL", "Europe/Brussels": "BE", "Europe/Zurich": "CH", "Europe/Vienna": "AT", "Europe/Stockholm": "SE",
  "Europe/Oslo": "NO", "Europe/Copenhagen": "DK", "Europe/Helsinki": "FI", "Europe/Warsaw": "PL", "Europe/Prague": "CZ", "Europe/Athens": "GR",
  "Europe/Istanbul": "TR", "Europe/Moscow": "RU", "Europe/Kiev": "UA", "Europe/Kyiv": "UA", "Europe/Minsk": "BY", "Europe/Bucharest": "RO",
  "Africa/Lagos": "NG", "Africa/Cairo": "EG", "Africa/Nairobi": "KE", "Africa/Johannesburg": "ZA", "Africa/Casablanca": "MA", "Africa/Algiers": "DZ",
  "Africa/Tunis": "TN", "Africa/Accra": "GH", "Africa/Addis_Ababa": "ET", "Africa/Dakar": "SN", "Africa/Abidjan": "CI", "Africa/Kinshasa": "CD",
  "America/New_York": "US", "America/Chicago": "US", "America/Denver": "US", "America/Los_Angeles": "US", "America/Phoenix": "US", "America/Anchorage": "US",
  "America/Toronto": "CA", "America/Vancouver": "CA", "America/Montreal": "CA", "America/Mexico_City": "MX", "America/Bogota": "CO", "America/Lima": "PE",
  "America/Santiago": "CL", "America/Argentina/Buenos_Aires": "AR", "America/Buenos_Aires": "AR", "America/Sao_Paulo": "BR", "America/Caracas": "VE",
  "America/Guayaquil": "EC", "America/La_Paz": "BO", "America/Montevideo": "UY", "America/Asuncion": "PY", "America/Havana": "CU",
  "Australia/Sydney": "AU", "Australia/Melbourne": "AU", "Australia/Perth": "AU", "Australia/Brisbane": "AU", "Pacific/Auckland": "NZ",
};

const valid = (c) => !!c && CODES.includes(c);

export function detectCountry() {
  for (const l of navigator.languages || [navigator.language]) {
    const r = /^[a-z]{2,3}[-_](?:[A-Za-z]{4}[-_])?([A-Z]{2})\b/.exec(l || "");
    if (r && valid(r[1])) return r[1];
  }
  try { const tz = TZ[Intl.DateTimeFormat().resolvedOptions().timeZone]; if (tz) return tz; } catch { /* old browser */ }
  return "";
}

export function getCountry() {
  let c = "";
  try { c = localStorage.getItem("country") || ""; } catch { /* private mode */ }
  return valid(c) ? c : detectCountry();
}

export function setCountry(c) {
  try { valid(c) ? localStorage.setItem("country", c) : localStorage.removeItem("country"); } catch { /* private mode */ }
  try { window.dispatchEvent(new CustomEvent("countrychange", { detail: c })); } catch { /* no window */ }
}

export const flag = (c) => (valid(c) ? String.fromCodePoint(...[...c].map((x) => 0x1f1a5 + x.charCodeAt(0))) : "🌐");

export function countryName(c, lang = "en") {
  if (!valid(c)) return "";
  try { return new Intl.DisplayNames([lang, "en"], { type: "region" }).of(c) || c; } catch { return c; }
}

// sorted list for a <select>: [{ code, name }]
export function countryList(lang = "en") {
  return CODES.map((code) => ({ code, name: countryName(code, lang) })).sort((a, b) => a.name.localeCompare(b.name, lang));
}

// Labs that report creatinine, glucose and other chemistry in SI units (µmol/L, mmol/L) by default.
// Everyone else (US, South Asia, Latin America, Türkiye, …) mostly sees mg/dL. Only a default: the unit menu stays.
export const SI_LABS = new Set("GB IE CA AU NZ ZA RU UA BY KZ FR BE NL LU DE AT CH SE NO DK FI IS PL CZ SK HU EE LV LT SI HR".split(" "));
export const usesSI = (c) => SI_LABS.has(c);

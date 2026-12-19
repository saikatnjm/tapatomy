// Tapatomy analytics, added to every built page by build.mjs (addAnalytics).
// - Cloudflare Web Analytics: cookieless, no personal data, always on.
// - Google Analytics 4: sets cookies, so it loads only after the visitor taps "Allow". The choice is kept in
//   localStorage "analytics" ("yes" / "no"); call tapatomyAnalytics.ask() to show the question again.
// Nothing runs on localhost, so development and previews never send data.
(() => {
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.hostname.endsWith(".localhost")) return;
  const CF_TOKEN = "96fe9c6f6e614845a449974b463bc1cc";
  const GA_ID = "G-GY142LZNDW";
  const KEY = "analytics";

  const cf = document.createElement("script");
  cf.defer = true;
  cf.src = "https://static.cloudflareinsights.com/beacon.min.js";
  cf.setAttribute("data-cf-beacon", JSON.stringify({ token: CF_TOKEN }));
  document.head.appendChild(cf);

  let gaOn = false;
  function startGA() {
    if (gaOn) return;
    gaOn = true;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    // statistics only: no ads, no ad personalisation
    window.gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
    window.gtag("js", new Date());
    window.gtag("config", GA_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });
    const s = document.createElement("script");
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
    document.head.appendChild(s);
  }

  const TEXT = {
    en: ["Tapatomy uses Google Analytics cookies to count visits and see which pages help. No ads, nothing sold.", "Allow", "No thanks"],
    bn: ["কোন পেজ কাজে লাগছে বুঝতে Tapatomy গুগল অ্যানালিটিক্সের কুকি ব্যবহার করে। কোনো বিজ্ঞাপন নেই, কোনো তথ্য বিক্রি হয় না।", "অনুমতি দিচ্ছি", "না, থাক"],
    es: ["Tapatomy usa cookies de Google Analytics para contar visitas y ver qué páginas ayudan. Sin anuncios, no se vende nada.", "Permitir", "No, gracias"],
    pt: ["O Tapatomy usa cookies do Google Analytics para contar visitas e ver quais páginas ajudam. Sem anúncios, nada é vendido.", "Permitir", "Não, obrigado"],
    fr: ["Tapatomy utilise des cookies Google Analytics pour compter les visites et voir quelles pages sont utiles. Pas de publicité, rien n'est vendu.", "Autoriser", "Non merci"],
    ru: ["Tapatomy использует файлы cookie Google Analytics, чтобы считать посещения и понимать, какие страницы полезны. Без рекламы, данные не продаются.", "Разрешить", "Нет, спасибо"],
    tr: ["Tapatomy, ziyaretleri saymak ve hangi sayfaların işe yaradığını görmek için Google Analytics çerezleri kullanır. Reklam yok, hiçbir şey satılmaz.", "İzin ver", "Hayır, teşekkürler"],
  };
  function lang() {
    const saved = localStorage.getItem("lang");
    if (TEXT[saved]) return saved;
    for (const l of navigator.languages || [navigator.language || ""]) { const c = String(l).toLowerCase().slice(0, 2); if (TEXT[c]) return c; }
    return "en";
  }

  function ask() {
    document.getElementById("consent-bar")?.remove();
    const [msg, yes, no] = TEXT[lang()];
    const bar = document.createElement("div");
    bar.id = "consent-bar";
    bar.setAttribute("role", "dialog");
    bar.setAttribute("aria-label", "Analytics cookies");
    bar.style.cssText = "position:fixed;left:50%;bottom:max(12px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483000;" +
      "width:min(560px,calc(100% - 20px));display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:12px 14px;border-radius:14px;" +
      "background:var(--panel,#fff);color:var(--text,#1b2430);border:1px solid var(--line,rgba(0,0,0,.12));box-shadow:0 6px 24px rgba(0,0,0,.25);" +
      "font:14px/1.45 system-ui,-apple-system,'Segoe UI','Noto Sans Bengali',sans-serif;backdrop-filter:blur(8px)";
    const p = document.createElement("span");
    p.style.cssText = "flex:1 1 260px";
    p.textContent = msg;
    const btn = (label, primary, value) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.style.cssText = "font:inherit;font-weight:600;border-radius:999px;padding:6px 14px;cursor:pointer;" +
        (primary ? "background:var(--accent,#0d9488);color:var(--accent-ink,#fff);border:1px solid transparent" : "background:transparent;color:inherit;border:1px solid var(--line,rgba(0,0,0,.2))");
      b.onclick = () => { localStorage.setItem(KEY, value); bar.remove(); if (value === "yes") startGA(); };
      return b;
    };
    bar.append(p, btn(yes, true, "yes"), btn(no, false, "no"));
    // outside <body>: the calculator and repo pages replace the whole body when they render
    document.documentElement.appendChild(bar);
  }

  window.tapatomyAnalytics = { ask };
  const choice = localStorage.getItem(KEY);
  if (choice === "yes") startGA();
  else if (choice !== "no") ask();
})();

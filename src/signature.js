// Maker's signature in the browser console only (never in the visible UI).
export const AUTHOR = {
  name: "Saikat",
  portfolio: "https://saikatroy.netlify.app/",
  github: "https://github.com/saikatnjm",
  coffee: "https://buymeacoffee.com/njmsaikat",
};
export const REPO = "https://github.com/saikatnjm/tapatomy";

const NAME_ART = [
  "  ___       _ _        _   ",
  " / __| __ _(_) |____ _| |_ ",
  " \\__ \\/ _` | | / / _` |  _|",
  " |___/\\__,_|_|_\\_\\__,_|\\__|",
].join("\n");

const SLOTH = [
  " _____________________________",
  "      \\\\  //                  ",
  "       \\\\//    .-\"\"\"-.         ",
  "        ||    / -   - \\    z  ",
  "        ||   | (o) (o) |  z   ",
  "        ||    \\   ^   /  z    ",
  "        ||   / '-...-' \\      ",
  "        ||__/ /|     |\\ \\__   ",
  "        \\____/ |_____| \\____/ ",
].join("\n");

export function printSignature() {
  if (window.__sig) return;
  window.__sig = 1;
  const lines = [
    [NAME_ART, "color:#0d9488;font-weight:bold;font-family:monospace"],
    [`Tapatomy — made by ${AUTHOR.name}`, "font-weight:bold"],
    [SLOTH, "color:#92400e;font-family:monospace"],
    ["I'm a sloth: I've hung from this humerus for three days and still can't find the radial nerve. 🦥", "font-style:italic"],
    [`🌐 Portfolio: ${AUTHOR.portfolio}`, "color:#2563eb"],
    [`⭐ Code: ${REPO}`, "color:#2563eb"],
    [`☕ Buy me a coffee: ${AUTHOR.coffee}`, "color:#b45309;font-weight:bold"],
  ];
  for (const [text, css] of lines) console.log("%c" + text, css);
}

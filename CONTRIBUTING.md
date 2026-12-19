# Contributing to Tapatomy

Thank you for helping. Tapatomy is used by medical students and the public, so **correctness comes first, then lightness**.

## Ways to help

- **Report a medical mistake**: a wrong name, nerve supply, position or text. Use the "Medical content error" issue form and give a source (a textbook page, StatPearls, Radiopaedia, Kenhub, TeachMeAnatomy or NHS). Every content change is checked against a source before it is merged.
- **Report a bug**: use the "Bug" form. Say which page, phone or browser, and what you expected.
- **Translate**: UI strings are in `src/i18n.js` (English, Bangla) and `src/lang/<lang>.js`. Every language must have the same keys.
- **Code**: fixes and small features are welcome. For anything big, open an issue first.

## Set up

```bash
npm install
npm run dev      # http://localhost:5178, rebuilds on change
npm run build    # production build in dist/
node --test calc/test/calcs.test.mjs scan/test/dicom.test.mjs ecg/test/ecg.test.mjs
node tools/check_tiers.mjs
```

How the 3D data is made is in the [README](README.md).

## Rules for pull requests

- Keep it light: no new runtime dependency without a good reason, and say how many KB it adds.
- Test on a phone-sized screen (375 px wide) and on desktop, in light and dark themes.
- Medical text: plain, exact, with the source in the PR description. No diagnosis or treatment advice.
- Keep credits: new data or libraries need an entry in [CREDITS.md](CREDITS.md) with their licence. Only add data whose licence allows reuse.
- One topic per pull request, with a short description of what changed and why.

By contributing you agree that your code is released under the MIT licence and your content under CC BY-SA 4.0, as described in [CREDITS.md](CREDITS.md).

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

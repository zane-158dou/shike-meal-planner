# SHIKE English Typography and Localization

- **Title Case** for navigation, headings, sections, card headings and standalone buttons: *Today’s Menu*, *Meal Planning*, *View Shopping List*, *Jump to Ingredients*. Capitalize the first and last words and major words. Keep articles, coordinating conjunctions and short prepositions lowercase within a title (e.g. *Save and Share*, *Add to Plan*, *Plan with the Recipe Library*). Preserve established brand and acronym capitalization (SHIKE, DeepSeek, BMR, D1).
- **Sentence case** for descriptions, help, inline status, errors and instructions. Preserve unit symbols in all locales. Use typographic apostrophes in prose where possible, and never use a CSS case transform to repair copy.
- **English layout** uses an editorial Latin serif for display and the system UI font for controls (no external font request). Permit multi-line buttons and headings; don't truncate actions to make them fit. Keep bottom navigation usable on 320 px viewports. Test at 320, 375, 390, 430, 768 and 1440 px.
- **Stable data**: use localized text only at rendering/search time. Recipe IDs, source slots, quantities, units, nutrition values, export fingerprints and shopping checkmarks stay canonical. The ingredient identity map is for display and search, not for merging grocery rows or renaming existing D1 records. Never send a new AI request when language changes; preserve the existing wire schema and request locale.

## Expected original-language content in English mode

1. Language names in their own script: `简体中文`.
2. User text (recipe titles/notes, custom ingredients, nicknames), unrecognized legacy or AI-authored text with no local equivalent, and owner-supplied historical titles.
3. Official names, addresses, brands and provider-supplied attribution. Do not write their display translations back to saved data.

Do not whitelist entire pages or dialogs. Add system strings to a shared or feature-local dictionary and include both locales. The AST audit detects direct JSX text/attribute regressions; local browser fixtures also check rendered recipe steps and ingredients for Han characters. Provider payloads and account-specific edge states still need scenario-driven tests; a clean AST scan does not prove every runtime branch is localized.

## Local verification

Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, and the existing local Worker browser checks. For screenshots, start a loopback preview and run `python tests/i18n-screenshots.py http://127.0.0.1:5173 <output-directory>` with Playwright and Chrome installed. The script captures all guest navigation routes and the meal preferences, recipe, and settings dialogs; it blocks external requests. Checkout and authenticated cloud interactions require the existing local fixture suites. An existing Site release requires its authorized Sites publishing environment and the unchanged project ID in `.openai/hosting.json`.

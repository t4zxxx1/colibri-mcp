# Changelog

## 0.5.14

**Fixes from tests with a real model.** Claude Sonnet 5.5 and Claude Haiku 5.5 ran through Claude Code headless on real sites, 3 runs per task, across ten task sets. The blind sets were frozen before testing the version they measure.

Final side-by-side on 25 tasks, same day, 75 runs per tool and model:

| | 0.5.13 | 0.5.14 | Playwright CLI 0.1.25 |
|---|---|---|---|
| Sonnet 5.5: solved · cost | 62/75 · $1.871 | 72/75 · $1.234 | 74/75 · $4.822 |
| Haiku 5.5: solved · cost | 60/75 · $0.171 | 70/75 · $0.136 | 72/75 · $0.419 |

- Every run that Playwright CLI solved and 0.5.14 did not is a login. Colibri leaves logins to the user.
- 0.5.14 adds two small fixes to the measured build (new text with `view:"none"`, computation buttons without confirmation). They are covered by tests but not measured with a model.
- Full tables and limits: [docs/real-model.md](docs/real-model.md).

**Smaller models (found running the same tasks with Claude Haiku 5.5)**
- Steps written in non-standard shapes are understood instead of arriving empty: `"click:e18"` as a string, `{"name":"click","target":"e18"}`, `{"action":"wait","ms":1000}`, `{"type":"fill","target":"e5","text":"…"}`. A step with only a target (`{"name":"Search","role":"button"}`) is a click, or a fill/select when it carries `text`/`option`; when it comes right before an action on an element it is only a note and is skipped (no double click on a checkbox). The reply shows the rewritten steps and the right form once. With Haiku 5.5 these shapes caused 42 step errors in 99 runs on the blind sets 2-6.
- Targets accept ARIA/Playwright role names (`button`, `radio`, `checkbox`, `textbox`, `combobox`…) as well as Colibri's (`btn`, `rad`, `chk`…).
- A short value appearing on its own after an action (`» 15 - 50`) is shown with its label (`» Gender : Female | Age : 15 - 50`): Haiku reported only the number.
- `find` on a heading without numbers followed by a line without numbers (`Downloads | Full stats →`) adds the first line with a number just below (`| Total 10.1B`), on the open page and with `url`. Haiku took "Current version 379.7M" as the total downloads.
- A human-verification wall inside a normal site layout (header and footer with many links, main content only "Verifica di essere un umano") is recognized as a verification (Open Library); before, the model spent four calls finding out.

**Frames and consent banners (found on the seventh blind set, built from the dev.to comments)**
- The automatic rejection of non-essential cookies also works on consent banners of CMPs inside their own iframe without "cookie"/"consent" in their ids (`fast-cmp-form` on w3schools); before, the "Rifiutare" button was `!c` and covered the page, and Haiku stopped to ask the user. The click happens after the function returns, so a banner iframe that removes itself still reports what was done.
- A submission inside an iframe (the result panel of a "try it" editor) now shows the new page of the iframe in the diff (`» iframe iframeResult (…/action_page.php?fname=Mario…): … fname=Mario&lname=Rossi`), and `read:"text"` of the whole page includes the text of large visible iframes (not ads, consent or verification frames). Before, Sonnet had to read the result from a screenshot.

**Dialogs, dependent menus, infinite lists (found on the seventh blind set, built from the dev.to comments)**
- `{"dialog":"accept","text":"…","confirm":true}` types the text into the next JavaScript prompt; the reply says `finestra prompt "…" -> accettata con il testo "…"`. Before there was no way to answer a prompt: Sonnet 5.5 and Haiku 5.5 both failed 3 of 3 on the-internet's JS prompt while Playwright passed. The text is also accepted as `value`, `prompt`, `answer`, `promptText` or in place of `accept`. A prompt accepted without text says how to write one.
- Consent banners with no reject button (Google Funding Choices: only "Acconsento" and "Gestisci le opzioni") are handled like a person would: options opened, any consent ticked by the page unticked, "Conferma le scelte" clicked (`cookie: rifiutati i non necessari (Gestisci le opzioni → Conferma le scelte, nessun consenso)`). Legitimate-interest switches are left as the page set them. Before, Haiku stopped to ask the user 2 times out of 3 on wheel-size.com.
- An action on a disabled menu or field (one that depends on the previous choice: make → year → model) checks the element's live state and waits up to 8 s for it to become enabled, saying how long it took; if it stays disabled the error says so plainly instead of a 4 s click timeout. A disabled button still fails at once.
- `waitFor` reports the line it saw (`visto "It's enabled!"`): a message that disappears before the end of the steps still leaves evidence. Haiku had reported the message from memory.
- `scroll:"all"` loads an infinite list to the end in one step: scroll to the bottom while the page grows, then press a visible "Load more" / "Mostra altri" button, stop after two rounds without growth (cap 60 rounds or 90 s). quotes.toscrape.com/scroll: 100 quotes in 5.7 s; webscraper.io laptops: 117 in 21.7 s. Before, models wrote their own loops (Haiku hit the 60-call script limit).
- `read` with a selector matching many elements keeps the last 3 rows when the list is cut (`… righe 15-97 omesse (offset:262)` then rows 98-100): "the last one" is usually what was asked.
- Steps with the value in the action and the element in `name`/`target` (`{"name":"yearsel1","select":"2022"}`, `{"target":"e5","fill":"Mario"}`, `{"name":"Invia","click":true}`) are swapped; `"select:e18+2022"` and `{"type":"focus","text":"…"}` after a target-only step are understood.

**From the eighth blind set**
- A submission inside an iframe shows the iframe's new page with any `view` (also `"full"`), not only in the diff; `read:"text"` with `selector:"body"` includes large iframes like the plain read. Sonnet had to take a screenshot once.
- Links without `href` styled as buttons (`<a class="btn">More</a>` with a script handler) are listed; before, webscraper.io's "More" button did not appear at all and Haiku clicked it by screen coordinates.
- `scroll:"all"` also presses a bare "More" / "Altri" button when it sits in the lower part of the page and outside the navigation (the "More" menu of the site header is never touched). webscraper.io tablets: 21 items in 5.4 s.
- Long element names whose cut part contains numbers keep the start and the end (`"Castle dell'Ovo, Piazzetta Marinari, Pizzofal … 80132, Italia"`): the postcode at the end of an OpenStreetMap result was cut away and Haiku reported it as missing 2 times out of 3.
- A script that uses `document`/`window` says that scripts run outside the page and points to `colibri.do`/`text`/`tables` and `scroll:"all"`.
- `{"name":"scroll"}`, `{"name":"wait"}`, `{"name":"back"}` (exact lowercase) are the verb, not a click on an element with that name.
- Consent banners whose buttons are plain `div`s (Snigel CMP on rapidtables.com: "Personalizza le scelte" → "Salva le preferenze") are handled too; before, the banner covered the calculator with no button Colibri could see, and Haiku clicked through it with `force`.
- Symbols in front of a button's text (`= Calculate`, `» Avanti`) no longer hide what it does: `= Calculate` was `!c` and cost Haiku a confirmation round.
- `browse_task` with `submit:true` prefers the form's real submit button and calculator/search names ("Calculate Duration") over the calendar buttons beside the date fields ("Select date"); before, it stopped as "pulsante incerto" on timeanddate.com and Haiku answered from its own count (2 runs out of 3).
- `select` with a unit written with its abbreviation (`"mile [mi]"`) picks the option with the same name once the bracket is removed (`"mile [mi, mi(Int)]"`) instead of failing; Haiku then picked the US survey mile from the list of similar options and reported 16.0934722 km.
- `scroll:"all"` says how many repeated items the list has and which selector reads them (`100 elementi ripetuti "div.quote"`): Haiku had counted lines containing "by " and reported 106 quotes.
- A step that leads to a short result page (few elements: "Submitted Form Data", confirmations) shows the beginning of its text in the reply (`testo: Submitted Form Data | Your input was received as: | fname=Mario&lname=Rossi`).
- From the ninth blind set (auto-data.net, comuni-italiani.it) and from set 8 measured again with the frozen v11:
  - `find` lists the few same-kind siblings of a found link that do not contain the word (`Panda III … · accanto: Pandina (2024 – )`), and adds the ref of found links and buttons (`Comune di Pozzuoli (NA) - Italia: Informazioni [f1e14]`); lines of script code that ended up in the page text are skipped. With Haiku, Colibri failed auto-data.net 3 runs out of 3 (Playwright 3 out of 3): "Pandina" does not contain "Panda", and only Playwright showed the whole block.
  - `filter` with few matches (8 or fewer) also shows the one or two items of the same kind squeezed between two matches; a filter written as a regular expression (`Comune di Pozzuoli \(NA\)`) matches as plain text.
  - A link's `title` attribute counts as its name when no visible text matches (`"Fiat Pandina"` for the link `Pandina (2024 – )`).
  - A full-screen ad (Google `#goog_rewarded` / `#google_vignette`, "Advertisement") is not treated as the page's dialog, so its elements stay listed; a link it covers is opened by its address.
  - `browse_read` with `url` and `browse_open` read the final page when a site answers 428/403/429 with a check page that writes a cookie and reloads by itself (comuni-italiani.it); before, the read failed with "HTTP 428".
  - `browse_search` with `site` keeps only results from that site; when the engine ignores `site:` it says so and points to the site's own search. Haiku had received a Chinese forum and YouTube for `site:comuni-italiani.it`.
  - `{"name":"e2"}` followed by `{"type":"type","text":"…"}` types into e2.
  - Fixed a v11 regression: the consent banner on W3Schools (fast-cmp) was reported as rejected but stayed open in 6 runs out of 6, because the click went to the `div` around the "Rifiutare" button. Real buttons now come before `div`/`span` leaves, and the click is retried while the banner stays open. A reject button in a consent form no longer asks for confirmation.
- With `view:"none"`, a click or key press that makes text appear on the same page (a result panel) still reports it in one line (`testo nuovo: COLIBRIBROWSER | pbyvoev oebjfre`). On dcode.fr Haiku had asked for no view and then read the result from a screenshot.
- Computation buttons in a form (encrypt, decrypt, encode, decode, translate, solve, simplify, format…) no longer ask for confirmation, like "Calculate" and "Convert" before them.
- An inner panel that the page itself scrolled down (RockAuto's catalog tree, opened on the chosen model) is listed from the part in view; what is above it, out of view, is counted in `[nascosti N in riquadro scorrevole…]` and shown with `scope:"all"` or `filter`. Before, the list started at the top of the panel (makes A, B…) and the engines of the chosen model came after hundreds of rows: with Sonnet 5.5, 5 runs out of 6 with Colibri (v9 and v10) and 2 out of 3 with Playwright left out the third engine.

**Forms**
- Fields without a `<label for>` get their name from the layout: the text in the column beside them (`text "Email (name@example.com)"` instead of `"name@example.com"`). With two fields in the same row ("Name": first and last) the placeholder wins. An explicit `title` still wins over the layout.
- React-select style comboboxes: name from the drawn placeholder (`"State and City (Select State)"`), value from the chosen-value element, multi-value widgets recognized.
- `browse_task`: checkbox groups take a list (`"Hobbies": "Sports, Music"`, exactly those are ticked), multi-selects and multi-value comboboxes too; dates written in words (`15 March 1990`, `March 15, 1990`, `15 marzo 1990`) are understood and typed in the format the field already shows (`06 Dec 2026` -> `15 Mar 1990`); a calendar opened by the field is closed (Esc, Tab, click outside) and the value checked; params with no field are retried on fields that appear later (City after State).
- Enter inside a form whose submit is `!c` no longer stops the batch: the key reaches the field (calendars, menus, tags) with the form submission suppressed, and the step says so. Submitting still needs `confirm:true` (on the Enter step or on the button).
- `confirm` is accepted as `"true"` and on the whole `browse_do` call (it then applies to the steps sent in that call, not to saved ones and never to Enter).
- `pick` without a list open types the text into the target (or the focused field) and waits for suggestions.
- `fill`/`type` on a name shared by a field and a button ("Cerca") write into the field. `Ctrl+A/C/V/X/Z` become Cmd on macOS.
- `read:"fields"` without `query` and `read:"describe"` without `target` list the form fields with their values instead of failing (also in `browse_read`; `describe` with only a `selector` reads that text).
- Checkboxes and radios without a `<label>` take the text that follows them (`☐ Checkbox 1`), never the text before (it belongs to the previous option); the group label is looked up from the group's container. Found on a site outside the development set, where 0.5.14 before this fix named each box after the previous one.
- `select` on a multi-select takes a list in one string (`"Item 1, Item 2"`) and picks the options with real clicks (the first plain, the others with Ctrl/Cmd), like a person: some pages react only to the click on the option, not to the change event. If the clicks do not work the value is set as before.
- `browse_task` with the `url` of the page already open no longer reloads it (fields filled before stay filled).
- Calculation buttons are no longer `!c`: a submit in a form declared `method="get"` (calculators, filters, conversions) or named Calculate/Calcola/Compute/Convert… only reads. Names that do something (Submit, Invia, Pay, Delete…) still need `confirm`.
- `click` on a radio or checkbox hidden under a drawn label (zero size or transparent) clicks its label, like a person; before it failed after 5 s with "non e' visibile ora".
- A URL changed by the page itself while typing (history API, filters written into the address) is no longer a page change: the reply is the diff, not the whole page again.
- `fill` on a text field presses End after writing, so calendars that read the value only on key events (bootstrap-datepicker) keep the date when they close.
- `select` matches the option in the page first: same text or value, then the same number (`"1"` = `"01"`), then a month name in a menu of numbers (`"Gennaio"`/`"January"` = `"01"`, Italian, English, French, German, Spanish) or a number in a menu of month names (`"3"` = `"Marzo"`), and only then "contains". Sure matches are chosen at once, with no 3 s wait for an option that will never appear. Found on codicefiscale.com, where `"Gennaio"` failed on a 01-12 month menu.
- `select` with an option that does not exist lists the similar options in the error (`opzione non trovata: mile [mi] (simili: "mile [mi, mi(Int)]", "mile (statute) [mi, mi (US)]", …)`) instead of only pointing to `describe`; when exactly one option contains all the words asked for, it is chosen. Found on unitconverters.net, where the model guessed between two "mile" options.
- Drawn dropdowns that replace a hidden `<select>` (Choices.js and similar: a `div role=listbox aria-haspopup`) are listed as `combo` with the label of the hidden select and the chosen value (`combo "Start year" ="1996"`); before, they were not listed at all. `select` on a `combo` opens it and clicks the option (same matching as native menus; with a search box it types the text), and `browse_task` uses it for these menus. Found on inflationtool.com, where the start and end year took 8 to 12 calls (the model ended up guessing URLs).
- `pick` finds suggestion lists with no role or known library (`div.suggestions > div`, any list with a suggest/autocomplete/typeahead/results class under the field), choosing the innermost element with the text, closest to the field. When the field already holds the start of the text (written with `fill`, which presses no letter keys) it types a character and deletes it, because many autocompletes start only on key events; an empty field gets the searched part only (`"NAPOLI - NA"` -> `NAPOLI`). The field picked is shown with its final value in the diff.

**Reading**
- `browse_read` with a CSS `selector` matching several elements returns the count and one line per element (long inner blocks shortened, `max` for the full text), also with `url` in one call.
- `browse_read {url, mode:"find"}` searches the whole page (header and hero included), like `find` on the open page; before, a version number shown only in the page header was not found.
- `find`: a short label line ("• Total") carries the value on the next line and the header of its group (`Population (2026) › • Total | 905,050`).
- `find` on a table row carries the table header and up to two short lines above the table, usually the date or the unit: `4 December 2026 · All currencies quoted against the euro › Currency | Spot › USD US dollar | 1.0801`. Before, the model needed two more reads to find the date of an ECB rate.
- Dates shown only as "5 days ago" or "Dec 1" (GitHub `<relative-time>` with the text in the shadow DOM, `<time datetime>`) get the ISO date next to them in `text` and `find`: `released this 2026-12-01`, `13 Nov (2026-11-13)`. Nothing is added when the year is already visible; the page is left as it was. Before, a GitHub release date took up to 9 calls.
- `browse_read` with `url` applies `filter` to `text` and `table` (matching lines, table header kept), like on the open page; before, the filter was ignored and the whole text came back (3,018 characters instead of 143 on x-rates.com).
- `find` on a table: the table context is written once per table, not on every row; a row is joined to the next line only when that line is a short value wrapped in the cell (`USD US dollar | 1.0801`), not when it is another row or text after the table; a first row made of numbers is not taken as the header.
- `find` with several words that are not a phrase on the page (`"Napoli superficie km"`) no longer answers "no line contains": it returns the lines with the single words, those with more words first, each with the value on the next line when the line is a short label (274 characters on tuttitalia.it instead of a 3,159-character text read). A single word that is not there still answers "no line contains". In the benchmark runs 35 of 206 `find` calls found nothing, 13 of them with several words.
- Text reads no longer list every option of a visible menu, one per line (31 days, 12 months, 127 years on a date of birth: 4,185 characters on codicefiscale.com): the menu becomes its chosen option and the number of options (`1980 (menu: 128 opzioni)`); the list is still in `describe`.
- A text read with a short remainder (up to 1,500 characters) returns it at once instead of paging.
- Two links with the same destination (product image and title) are no longer "ambiguous": the first is used.
- A step that fails with no visible effect returns header and counts, not the whole page again.
- After an action that changes page, the header keeps the full query string (up to 300 characters, tracking parameters removed): the submitted values or the search are visible without another call. Before, a URL over 100 characters was cut to `page.html?…`.
- A cookie banner or overlay that covers the page no longer lists every covered element (`~ e16 "…" cop`, one line each, 12% of the characters returned in the benchmark): one line with the count and the first refs. The banner's informative text is left out of the diff (its buttons are still on the `! banner cookie aperto` line).

**Fewer tokens per session**: the server instructions are written to the prompt cache again at every session (they follow the per-session part of the prompt). Measured in the benchmark, first-call cache write: 990 tokens with 0.5.13, 634 now, 375 for a server without instructions (Playwright MCP, fetch); so the instructions went from about 615 to about 260 tokens. The details moved into the tool descriptions, which stay cached.

- Tests: `test/v0514.mjs` (54 checks, fixtures `v0514.html`, `v0514b.html` … `v0514g.html`); `test/functional.mjs` updated for the new Enter behaviour.

## 0.5.13

**Interrupted batches resume where they stopped.** The agent no longer rewrites the rest of the plan.

- When `browse_do` stops (a step fails, a `!c` action waits for your confirmation, or a CAPTCHA/verification has to be solved), the steps not yet run are saved and the answer says so: `3 passi successivi salvati: resume:true li esegue…`.
- New `resume:true` on `browse_do`: runs the steps you send (the fixed step, or the same step with `confirm:true`) and then the saved ones. With empty `steps` it retries the stopped step as it was.
- Same safety as before: a `confirm` applies only to the step it is on, never to other `!c` steps in the saved plan. Saved steps are valid once, in the same tab, for 10 minutes; `browse_open` and `browse_task` discard them.
- Tests: `test/v0513.mjs` (12 checks) and a resume flow on the real httpbin.org form in `npm run test:live`.

## 0.5.12

**Work in your own Chrome, in the tab you are looking at.** No new window, no new tab, no new logins.

- New `CB_MODE=attach`: Colibri finds the Chrome you already have open (the `DevToolsActivePort` file that Chrome writes when remote debugging is enabled at `chrome://inspect/#remote-debugging`, Chrome 144+) and connects to it. It never launches a browser. Profiles searched: Chrome, Beta, Canary, Edge, Brave, Chromium on Windows, macOS and Linux, or the folder in `CB_USER_DATA_DIR`. Chrome asks you to allow the connection: the wait for your click does not count against the tool time limits. Without a reachable Chrome the error explains the setup in one line.
- New `CB_TAB=active|new` (default `active` in `attach` and `cdp` modes): Colibri works in the tab you are looking at (focused window, then visible tab, then the most recently used one according to Chrome) instead of opening its own. The page is not reloaded; the change observer used for waits and diffs is added on the fly.
- New step `{"tab":"active"}`: follows you when you switch tab. If you close the tab Colibri is working in, it moves to the one you have in front of you.
- Your Chrome and your tabs are never closed: on exit Colibri closes only the tabs it opened itself.
- `npx -y github:t4zxxx1/colibri-mcp --attach` checks whether your Chrome is ready for the connection.
- Claude Desktop extension: new setting "Quale Chrome usare" (`launch` / `attach` / `cdp`).
- `browse_view` now also shows pending notices (connection, downloads, new tabs).

**Also in this release** (PR #1): local **code mode** — `browse_do {script}` runs a small JS script in a sandbox (node:vm in a worker: no host objects, hard timeout, call cap, result cap) and `CB_CODE_MODE=true` exposes a single `browse_code` tool (about 377 tokens of definitions instead of about 1,800); trigram similarity and section-aware matching in `browse_task` (also Shadow DOM); card titles for generic links; local `filter` for `browse_read` text/table (−58% tokens on real sites); a network-quiet window after actions for SPAs.

**Also in this release**: fixes from a real session driving phpMyAdmin (code editor, tables, script API).

**Code editors (CodeMirror, Monaco, Ace)**
- `fill` on an editor whose real input is a 1px textarea covered by the rendered text no longer times out: the element is focused by script and the text is inserted from the keyboard. The step says `editor coperto: testo inserito da tastiera, non verificabile dal campo` instead of a false `il campo non l'ha accettato` (editors keep the text in their own model and clear the textarea).
- `type` falls back to focusing the element when the click is blocked by an overlay. `click` with `force:true` now focuses the element too.
- `type` without a ref: `{"type":"focus","text":…}` writes into the element that already has focus, and `{"type":{"x":0.4,"y":0.3},"text":…}` clicks that point first. Password fields are refused.

**Safer writes**
- `fill`/`type` by name no longer pick a field "by similarity" below 97% confidence (before, `sql_query` filled the bookmark label "Aggiungi ai preferiti questa query SQL" at 71%). They now fail and list the closest candidates. Clicks keep the old behaviour.

**Tables and scripts**
- `read:"table"` without a target picks the visible table with the most rows instead of the first `<table>` of the DOM (often a hidden settings panel).
- Script docs: `colibri.text()` and `colibri.tables()` (there are no bare `text()`/`tables()` globals).

Tests: new `test/attach.mjs` (12 checks: attach via `DevToolsActivePort`, logins kept, no new tab, `tab:"active"`, user tabs survive, clear error without Chrome, `cdp` with the active tab, `CB_TAB=new`, `--attach`) and `test/v0512.mjs` (editors, safer writes), all previous suites green.

**IT** — Colibri lavora nel tuo Chrome già aperto e nella scheda che stai guardando, con i tuoi accessi: `CB_MODE=attach` (attiva una volta il debug remoto in `chrome://inspect/#remote-debugging` e clicca *Consenti*), `CB_TAB=active|new`, passo `tab:"active"` per seguire la scheda in cui passi, diagnostica `--attach`. Non chiude mai il tuo Chrome né le tue schede. Inoltre: modalità script locale (`CB_CODE_MODE`), editor di codice (CodeMirror) e scrittura più sicura (fill/type non scelgono più un campo "per somiglianza" sotto il 97%), read:"table" sceglie la tabella visibile con più righe.

## 0.5.11

Fixes from an analysis of 221 real calls on 0.5.10 (ministry portal, Fondimpresa, online shops).

**Filters and page alerts**
- `filter` with `|` now means "any of these" (`"percors|piano|ID"`) in `browse_view`, `browse_open` and cards (per word). Before, it was a literal substring and always returned nothing, which pushed the model to screenshots. When no interactive item matches, the matching lines of the page text are shown (data in Angular tables lives in cells).
- Page alerts: Struts/JSP classes (`errorMessage`, `actionError(s)`, `actionMessage(s)`, `fieldError`…) and texts starting with "Attenzione!/Errore:" are reported. `role=status` / `aria-live=polite` regions are kept only when they hold an outcome (error, saved, added…), so shop prices ("From €34,00"), counters ("Confronta 2 prodotti") and lone asterisks no longer appear as alerts.

**Actions that tell the truth**
- `fill`: after typing, the field is blurred so the site's validation runs, and the value is read back. If the site cleared or changed it, the step says `⚠ … il campo non l'ha accettato` with the text of any alert (`il sito ha risposto "usa il PUNTO…"`), and the header shows `⚠ 1 valore non accettato` instead of a plain "ok".
- `click` timeout: if the page changed anyway, the click counts as done ("clic lento ma riuscito"). Otherwise the error names what covers the element (`coperto da modale "Filtri": chiudilo … oppure "force": true`), also for fixed veils without classes, or says that it is not visible.

**Tabs and popups**
- New tabs become active only when a click/press/pick of the current step opened them from the active page. Tabs opened by ads during a `goto` stay in the background (`1 scheda aperta dalla pagina in sfondo`); blank or ad tabs that Colibri owns are closed.
- Promotional popups (newsletter, welcome discount, "personalised experience") are closed with their own Close/×/No thanks button when a page is opened, after a `goto`, and when a view finds them. Never windows with login, payment, confirmations, verification or more than one field. Disable with `CB_CLOSE_POPUPS=false`.

**Step aliases** (forms models often use, no longer rejected)
- `{read:"find", query}` is the `find` step; `{read:"describe", target}` returns the element description; `scroll:300`, `scroll:"-200"` and `scroll:{x,y}` scroll by pixels; `ref` is accepted as `target`.
- Stale refs are also matched by name without accents/case.

**Angular Material and old-style tables**
- Rows and cells with `cursor:pointer`, `aria-expanded` or an expand icon get a ref (`clk "123 · Percorso sicurezza · Approvato"`), without the `!c` confirmation meant for submit buttons.
- Icon-only buttons are named from `mattooltip`/`title` or the Material ligature (`delete` → `~elimina`, `expand_more` → `~espandi`).
- Fields whose only name is a binding (`ricercaAttivitaViewComponent.idPiano`) take the label of the neighbouring cell or column header (`Id Piano`), or a readable form of the binding.

Tests: new `test/v0511.mjs` (25 checks), all previous suites green, live 9/9.

**IT** — Correzioni dall'analisi di 221 chiamate reali: `filter` con `|` accetta alternative e ripiega sul testo della pagina; avvisi Struts e "Attenzione!" riconosciuti, niente falsi avvisi da prezzi e contatori; il `fill` riletto dopo la validazione del sito avvisa se il valore non è stato accettato (con il testo dell'alert); clic lenti considerati riusciti se la pagina è cambiata, altrimenti l'errore nomina il modale che copre; le schede aperte dalle pubblicità restano in sfondo; i popup promozionali si chiudono da soli (`CB_CLOSE_POPUPS`); alias `read:"find"`/`"describe"` e `scroll` numerico nei passi; righe Angular cliccabili, pulsanti con sola icona e campi in tabella con un nome leggibile.
## 0.5.10

**Hang limits that are really short** (fix of the 0.5.9 timeouts, which still allowed up to 180 s).
- `browse_do` now gets a time budget computed from its steps (15 s + a few seconds per step, 35 s per navigation, the `waitFor` timeout), capped at **90 s** instead of 180 s. Other tools: open/search 60 s, read 45 s, view/screenshot 30 s, task 90 s.
- `browse_do {tab:"list"}` answers in milliseconds: it lists the tabs without touching the pages and doesn't queue behind a stuck call (test: 3 ms with a frozen renderer and a call pending).
- Time spent waiting for the user to solve a verification (`CB_HUMAN_WAIT`) is not counted against the limit, so the CAPTCHA pause works as before.
- Test with a page whose renderer freezes: a step on it ends with an error after 23 s, then the tab is restored.

**IT** — Limiti di attesa davvero brevi: `browse_do` calcola il tempo massimo dai passi (al massimo 90 s, prima 180 s); `tab:"list"` risponde subito anche con una scheda bloccata e non aspetta le altre chiamate; l'attesa di una verifica risolta dall'utente non conta nel limite.

## 0.5.9

Shopping and comparison sites (Trovaprezzi, idealo, Unieuro, Amazon) and robustness after long sessions. Live check in real-Chrome mode: idealo category with 36 cards, sorted by total price in 0.6 s; `filter:"samsung"` + `maxPrice:500` gives 4 cards in 87 ms; a product page's fields are read in a background tab in 6.7 s and then come from the cache in 2 ms.

**Reliability**
- **Browser that hangs**: every tool has a timeout (45–180 s, longer when a human verification is pending), so a call no longer stays stuck for minutes. On `No frame with given id`, `Target closed`, a crashed renderer or a timeout, Colibri reopens the tab on the same URL. Reads, opens and searches are retried once by themselves; actions return "tab restored: repeat the step".
- **Cards on category pages**: when no group of similar siblings is found, cards fall back to repeated elements with a link spread over different containers, and grid rows that hold several products are split into single products.
- **Wrong URLs flagged**: `browse_open` reports HTTP 404/400/410 ("the URL doesn't exist: use `search`"). `browse_open {url, search:"..."}` opens the site and uses its own search box; when the result URL has the query in a parameter, it is saved as the site's search template for next time. Pages that reload themselves right after loading no longer give errors.
- **Hard blocks** (Access Denied, 403 pages of anti-bot services) are reported at once, with the suggestion to use real-Chrome mode, instead of waiting for a verification that will never appear. Nothing is bypassed.

**Fewer tokens on listings**
- **Total price**: cards show `tot 388,99€ (sped 19,99€)` when shipping is paid. Reference prices go to a separate field `rif 599€ consigliato -25%`, with `⚠ sconto non plausibile` above 50% and "(not a sale price)" for list/recommended prices. Conditional discounts ("10% extra in cart", coupons, with subscription) go to `cond:"…" non confermato` and are not applied to the price. Savings amounts ("Risparmi 9,87 € (-17%)") are not taken for prices.
- **Sort and filter while reading**: `read:"cards"` accepts `sort:"price"|"-price"` (total price), `filter:"nero -ricondizionato"` (words, `-` excludes) and `maxPrice`. Only matching cards are returned.
- **Only the fields you ask for**: `browse_read {mode:"fields", query:"prezzo, classe energetica, dimensioni"}` returns one line per key from spec tables, `dt/dd` and "Label: value" lines; `dimensioni` is composed from width/height/depth.
- **Cache**: pages read in the last 10 minutes are served from memory ("(dalla cache)"); `fresh:true` reloads.
- **Parallel reads**: `browse_read {url}` and `browse_search` run in separate background tabs (up to 3) without touching the active tab, so several of them can run together. `browse_search` also accepts `site`.
- **Coherence warnings**: when the same model shows a different value for the same field on another site, the line adds `⚠ … su altro-sito (stesso modello): verifica la fonte`.

**Privacy**
- `utm_*`, `gclid`, `gbraid`, `wbraid`, `fbclid`, `msclkid` and similar are removed from URLs opened by Colibri (`CB_STRIP_TRACKING=false` or the "Togli i parametri di tracciamento" option to keep them).

Tests: `test/v059.mjs` (39) and full suite green.

**IT** — Siti di confronto prezzi e robustezza nelle sessioni lunghe.
- Ogni strumento ha un timeout. Se il frame si perde o la scheda va in crash, Colibri la riapre sulla stessa pagina e ripete da solo letture, aperture e ricerche.
- `read:"cards"` funziona anche sulle pagine di categoria (griglie di prodotti, liste senza gruppi di fratelli).
- Gli URL che danno 404 o 400 vengono segnalati. `browse_open {search}` usa la ricerca del sito e ne ricorda il modello.
- Le schede mostrano il prezzo totale con la spedizione, il prezzo di riferimento separato (con avviso se lo sconto non è plausibile) e gli sconti condizionati come "non confermato".
- `read:"cards"` accetta `sort`, `filter` e `maxPrice`.
- `read:"fields"` estrae solo i campi chiesti.
- Le pagine viste negli ultimi 10 minuti arrivano dalla cache.
- Letture con `url` e ricerche girano in schede in background, in parallelo.
- Avviso quando due siti danno valori diversi per lo stesso modello.
- Vengono tolti i parametri di tracciamento (utm, gclid, gbraid...).

## 0.5.8

Fewer calls and tokens on real sites (Vinted, Amazon, Wikipedia, hotel calendars, checkout pages). On the same scenarios reproduced locally (`npm run bench:pages`), 0.5.7 needed 17 calls and ~2500 tokens, 0.5.8 needs 8 calls and ~690 tokens (-72%).

| Scenario | 0.5.7 | 0.5.8 |
|---|---|---|
| 8 listings with their links (Vinted) | 10 calls, ~534 tok | 2 calls, ~192 tok |
| Review text (Amazon, Wikipedia) | ~714 tok | ~287 tok |
| Opening a 2-month calendar (Meliá) | ~305 tok | ~104 tok |
| Discount code accepted or rejected | 3 calls, ~949 tok (screenshot) | 2 calls, ~110 tok |

- **Cards with links**: `read:"cards"` with `links:true` adds each result's URL. Tracking parameters (`utm_`, `ref`, `gclid`...), `/ref=` path segments and Amazon title slugs (`/dp/ASIN`) are removed; a shared origin is written once. No more one `describe` per result.
- **Main text only**: `read:"text"` skips nav, header, footer, sidebars, cookie banners and blocks made almost only of links. A note says how much was cut; `selector:"body"` gives everything. Lines of JavaScript/JSON that leak into page text are dropped (also from the new-text lines after a click).
- **Compact calendars and lists**: consecutive buttons with consecutive numbers and refs (days, pages, sizes) become one line per month: `e100..e130 btn "1".."31" (31, ...)`, in views and diffs.
- **Visible state without screenshots**: fields show `ok` (green/accepted) or `inv` plus their message, e.g. `e1 text "Codice sconto" ok »"Codice applicato: -10%"`. Success messages, progress bars (`! avanzamento Coda: 40%`) and a cookie banner that is still open (with its button refs) appear as `!` lines.
- **Filter URL memory**: when clicks change only the query of the same page (filters, sort), the resulting URL is saved per site with the path of clicks; `browse_open` on that site shows it as a template. URLs with tokens, sessions, codes or CAPTCHA responses are never saved.
- **Useless tabs closed**: tabs opened by a click that stay `about:blank` or land on ad/affiliate/tracking hosts are closed; at the end of `browse_do`, Colibri closes background tabs it opened that are junk or duplicates and keeps at most 3. The user's own tabs are never touched.
- **Tool profiles** (`CB_TOOLS` or the "Profilo dei tool" option): `all` (default, ~1715 tokens per turn), `lite` = search, open, do, read (~1060), `read` = search, open, read (~550), or a list like `search,open,read`. Instructions mention only the active tools.
- Amazon cards: leading/trailing boxes without prices (bestseller widgets, headers) are skipped, and text equal to a button label is not repeated.

Tests: `test/v058.mjs` (31), full suite (256), live tests green; new `npm run bench:pages`.

**IT** — Meno chiamate e token sui siti reali: negli scenari della sessione si passa da 17 chiamate e circa 2500 token a 8 chiamate e circa 690 token (−72%).
- `read:"cards"` con `links:true` dà l'URL di ogni risultato, senza parametri di tracciamento.
- `read:"text"` restituisce solo il contenuto principale, senza menu, intestazioni, piè di pagina, banner dei cookie e righe di codice.
- I calendari diventano una riga per mese.
- I campi mostrano `ok` o `inv` con il loro messaggio (codice sconto applicato o rifiutato) senza screenshot. Avanzamento e banner dei cookie aperto compaiono come righe `!`.
- L'URL dei filtri viene ricordato per sito e mostrato all'apertura.
- Le schede inutili (pubblicità, affiliazioni, `about:blank`) si chiudono da sole.
- Ci sono profili di tool (`CB_TOOLS`: all, lite, read) per pagare meno definizioni a ogni turno.
## 0.5.7

`read:"cards"` picks the real results on portals like Trenitalia. Before, it could return 20 filter chips (`[e130 1 cambio] | [e131] | [e132]`) instead of the 10 travel solutions, without times or prices.

Causes found and fixed (reproduced in `test/fixtures/soluzioni.html`):

- **`display:contents` components** (Angular/Lit hosts such as `<app-solution>`) have no box, so they counted as invisible. Visibility now looks at their children.
- **Variants split the group**: direct and with-change solutions had different classes. Siblings now group by tag plus any shared class, including the classes of their first child.
- **Screen-reader text inflated the score**: the chips looked rich because `innerText` counted hidden labels. The score now measures only visible text and gives extra weight to groups with times and prices.
- **Large pages**: only the first 8000 nodes were scanned, so results after a huge hidden menu were never seen. The scan now skips `display:none` branches and goes up to 40000 nodes.
- **Times marked `aria-hidden`** but visible were dropped. Visible text is now kept (icon ligatures are still skipped).
- **Screen-reader summaries** ("Soluzione n. 1 ; partenza ore 18:28 arrivo ore 19:16") are added to the row only when they carry times, prices or dates not visible on screen, so there is no duplication.
- Unlabeled buttons in a card take their hidden text as label. `selector` works on `display:contents` elements and returned only the first 4 matches before.

Tests: `test/v057.mjs` (11), full suite and live tests green. Same tokens and times on `npm run bench:task`.

**IT** — `read:"cards"` sceglie i risultati veri anche su portali come Trenitalia, invece delle 20 chip dei filtri. Le cause corrette:
- i componenti `display:contents` erano considerati invisibili;
- le varianti (diretto o con cambio) finivano in gruppi diversi;
- il testo per i lettori di schermo gonfiava il punteggio;
- venivano esaminati solo i primi 8000 nodi;
- gli orari visibili ma `aria-hidden` venivano scartati.

Il riassunto per i lettori di schermo entra nella riga solo se porta orari, prezzi o date che non si vedono.

## 0.5.6

Fixes found while using 0.5.5 on real sites (Trenitalia, Trovaprezzi). Each one has a regression test (`test/v056.mjs`) that fails on 0.5.5.

**English**
- **`browse_task` read after a submit that changes page**: when the submit leads to another page (even another domain) whose results appear in waves, the task now waits for the new document and retries `read:"cards"`/`"table"` for up to ~8 s instead of answering "no repeated card group".
- **Drop-down buttons**: a parameter that matches a collapsed button (for example the time on Trenitalia) is no longer just "none 100%": the question now says it is a drop-down and how to use it (`before:[{"click":"eN"},{"click":"<option>"}]`).
- **Fields called `id`, `name`, `title` or `action`**: on a form with such a field the browser returns the element instead of the text, which made the page read fail with `(s || "").replace is not a function`. Ids, names and titles are now read with `getAttribute`.

**Italiano**
- **Lettura di `browse_task` dopo un invio che cambia pagina**: quando l'invio porta a un'altra pagina (anche di un altro dominio) con risultati che arrivano a ondate, il task aspetta il nuovo documento e riprova `read:"cards"`/`"table"` fino a ~8 s invece di rispondere "nessun gruppo di schede ripetute".
- **Pulsanti a tendina**: un parametro che corrisponde a un pulsante chiuso (per esempio l'ora su Trenitalia) non è più solo "nessuno 100%": la domanda dice che è una tendina e come usarla (`before:[{"click":"eN"},{"click":"<opzione>"}]`).
- **Campi chiamati `id`, `name`, `title` o `action`**: in un modulo con un campo così il browser restituisce l'elemento al posto del testo, e la lettura della pagina falliva con `(s || "").replace is not a function`. Ora id, nomi e titoli si leggono con `getAttribute`.

## 0.5.5

Measured on a repeated real task: search trains Wien Hbf → Salzburg Hbf at 18:00 and find the cheapest (`npm run bench:task`, 3 runs, all correct):

| Version | `browse_task` (1 call) | Steps (open + do) | Tool definitions per turn |
|---|---|---|---|
| 0.5.0 | ~385 tokens | ~859 tokens | ~1447 tokens (7 tools) |
| 0.5.4 | ~291 tokens | ~774 tokens | ~1669 tokens (8 tools) |
| **0.5.5** | **~176 tokens** | **~228 tokens** (`rows:false`, no `wait`) | **~1666 tokens** (8 tools) |

**English**
- **Lighter `browse_open`**: `rows:false` returns only the header (url, title, alerts, CAPTCHA/login lines) and element counts, for when you already know the field names. `filter` returns only the matching rows. On the train shop this is 153 characters instead of 1214.
- **Cards with refs**: in `read:"cards"` every button or link inside a card comes back with its ref (`… | € 9,90 | [e54]`), and a card that is a link as a whole ends with `→e60`. Choosing a result no longer needs another view. Texts present in every card (stations, the button label) go into one `in tutte:` line instead of being repeated on each row.
- **No repetition after a read**: when `browse_do` or `browse_task` ends with `read`/`find`, the diff no longer repeats the result texts (`»` lines) or the new buttons already listed with their ref (`+ 6 nuovi gia' elencati…`). If the page changed, only the header and counts follow instead of the full view. `browse_task` with `read` drops the form button list.
- **Network-based waits before reading**: `read` and `find` (step or `browse_read`) wait for pending requests and, while the network is busy, for visible spinners. Results loaded after a click are read without `wait`/`waitFor`. A decorative spinner on an idle page adds no delay.
- Tool definitions shortened: the new options cost no extra tokens per turn compared with 0.5.4.
- New benchmark `test/bench-task.mjs` with a realistic SPA train shop (`test/fixtures/orari.html`): calls, tokens and seconds per version (`node test/bench-task.mjs path/to/old/index.js`).

**Italiano**
- **`browse_open` più leggero**: `rows:false` restituisce solo l'intestazione (url, titolo, avvisi, righe CAPTCHA/accesso) e il numero di elementi, quando conosci già i nomi dei campi. `filter` restituisce solo le righe che corrispondono. Sullo shop treni sono 153 caratteri invece di 1214.
- **Schede con i ref**: in `read:"cards"` ogni pulsante o link dentro una scheda esce con il suo ref (`… | € 9,90 | [e54]`), e una scheda che è un link intero finisce con `→e60`. Per scegliere un risultato non serve un'altra vista. I testi presenti in tutte le schede (stazioni, etichetta del pulsante) vanno in una riga `in tutte:` invece di ripetersi su ogni riga.
- **Niente ripetizioni dopo una lettura**: quando `browse_do` o `browse_task` finisce con `read`/`find`, il diff non ripete i testi dei risultati (righe `»`) né i nuovi pulsanti già elencati col loro ref (`+ 6 nuovi gia' elencati…`). Se la pagina è cambiata seguono solo intestazione e conteggi invece della vista completa. `browse_task` con `read` non elenca più i pulsanti del modulo.
- **Attese basate sulla rete prima di leggere**: `read` e `find` (passo o `browse_read`) aspettano la fine delle richieste in corso e, finché la rete è occupata, gli spinner visibili. I risultati caricati dopo un clic si leggono senza `wait`/`waitFor`. Uno spinner decorativo su una pagina ferma non aggiunge attese.
- Definizioni dei tool accorciate: le nuove opzioni non costano token in più a ogni turno rispetto alla 0.5.4.
- Nuovo banco di prova `test/bench-task.mjs` con uno shop treni SPA realistico (`test/fixtures/orari.html`): chiamate, token e secondi per versione (`node test/bench-task.mjs percorso/vecchio/index.js`).

## 0.5.4

**English**
- **Upload behind "drag here" areas**: a `<input type=file>` hidden inside a drop zone (`display:none`, no visible label) now gets a ref named after the visible area, for example `e12 file "Upload an image Click or drag and drop…"`. It was invisible to Colibri before (seen on IMGto3D.ai). `upload` aimed at the area itself tries, in order: the file input inside it, the file chooser opened by clicking it, then a file input right next to it. The note says which one was used. Upload still needs `"confirm": true`.
- **Clickable areas with no label**: `browse_view` with `scope:"areas"` finds elements that act like buttons but have no role or name: pointer-cursor blocks, icons, canvases and drop zones. Each gets a ref (`area "~cube.png 48x48 @0.12,0.40"` = image, size and centre 0-1 when there is no text). They stay available to `click`, `hover` and `upload` in later views. The scan only runs on request, so normal views cost nothing extra. Before this, the only option was a screenshot.
- `npm run test:live` also checks a real upload area (no file is sent).

**Italiano**
- **Upload dietro le aree "trascina qui"**: un `<input type=file>` nascosto dentro una drop-zone (`display:none`, senza etichetta visibile) ora riceve un ref col nome dell'area visibile, per esempio `e12 file "Carica un'immagine Fai clic per caricare o trascina…"`. Prima Colibri non lo vedeva (successo su IMGto3D.ai). Un `upload` sull'area stessa prova, in ordine: l'input file al suo interno, la finestra di scelta file aperta dal clic, poi un input file subito accanto. La nota dice quale è stato usato. L'upload richiede sempre `"confirm": true`.
- **Aree cliccabili senza etichetta**: `browse_view` con `scope:"areas"` trova gli elementi che si comportano da pulsanti ma non hanno ruolo né nome: blocchi col cursore a mano, icone, canvas e zone di trascinamento. Ognuno riceve un ref (`area "~cube.png 48x48 @0.12,0.40"` = immagine, misura e centro 0-1 quando non c'è testo). Restano utilizzabili da `click`, `hover` e `upload` nelle viste successive. La scansione parte solo su richiesta, quindi le viste normali non costano niente in più. Prima l'unica strada era uno screenshot.
- `npm run test:live` controlla anche un'area di caricamento reale (nessun file viene inviato).

## 0.5.3

**English**
- **`browse_search`**: web search without Google's CAPTCHAs. Returns one row per result (`n. title | url | snippet`) with real links (DuckDuckGo and Bing redirects unwrapped), and no ads or duplicates. About 440 characters for 3 results. DuckDuckGo comes first; if it asks for a check (it often does with a headless Chrome), Colibri moves to Bing by itself instead of stopping. A check on the last engine pauses for the user as usual and is never bypassed. `CB_SEARCH_URL` sets custom engines, and `CB_ALLOWED_DOMAINS` is respected.
- **Dates split across several fields** in `browse_task`. Day / month / year selects or inputs, with optional hour / minutes, are recognised as one date field from their name, `name`/`id`, placeholder, options, legend or group label. One value fills them all: `"departure": "12/06/2026 10:30"`. Months can be numbers or names (it/en/de/fr/es, abbreviations included). Minutes offered in steps snap to the nearest option and Colibri reports it. A missing year is a clear error, never a random choice. A nearby "Hours of training" field is not mistaken for the hour.
- The DuckDuckGo "bots use DuckDuckGo too" check is now detected as a human check.
- **Tests on real sites**: `npm run test:live` (opt-in, needs network) covers a real search, example.com, a public PDF, a real form submitted on httpbin, and Wikipedia without false blocks.
- In `cdp` mode, Colibri checks the port again before starting its own Chrome, so a user Chrome that is still starting is not missed.

**Italiano**
- **`browse_search`**: ricerca web senza i CAPTCHA di Google. Restituisce una riga per risultato (`n. titolo | url | estratto`) con link reali (reindirizzamenti di DuckDuckGo e Bing sciolti), senza annunci né duplicati. Circa 440 caratteri per 3 risultati. Prima prova DuckDuckGo; se chiede una verifica (capita spesso con Chrome invisibile), Colibri passa a Bing da solo invece di fermarsi. Una verifica sull'ultimo motore mette in pausa per l'utente come sempre e non viene mai aggirata. `CB_SEARCH_URL` imposta motori personalizzati e `CB_ALLOWED_DOMAINS` viene rispettato.
- **Date divise in più campi** in `browse_task`. Menu o campi giorno / mese / anno, con ore e minuti facoltativi, vengono riconosciuti come un'unica data da nome, `name`/`id`, placeholder, opzioni, legenda o etichetta del gruppo. Un solo valore li compila tutti: `"partenza": "12/06/2026 10:30"`. I mesi possono essere numeri o nomi (it/en/de/fr/es, anche abbreviati). I minuti a passi prendono l'opzione più vicina e Colibri lo segnala. Un anno assente dal menu dà un errore chiaro, mai una scelta a caso. Un campo vicino come "Ore di formazione" non viene scambiato per l'ora.
- La verifica di DuckDuckGo ("bots use DuckDuckGo too") ora viene riconosciuta come verifica umana.
- **Test su siti reali**: `npm run test:live` (facoltativo, serve la rete) prova una ricerca vera, example.com, un PDF pubblico, un modulo vero inviato su httpbin e Wikipedia senza falsi blocchi.
- In modalità `cdp` Colibri ricontrolla la porta prima di avviare un Chrome suo, così un Chrome dell'utente ancora in avvio non viene ignorato.

## 0.5.2

**English**
- **Real Chrome mode, guided.** With `CB_MODE=cdp`, Colibri starts a normal Chrome on port 9222 by itself if none is running (`CB_AUTO_CHROME`, profile `~/.colibri/real-chrome`). One-shot command: `npx -y github:t4zxxx1/colibri-mcp --chrome`. When a check blocks in launch mode, Colibri suggests real Chrome mode.
- **Your Chrome is never closed.** In `cdp` mode, a reconnect (`/mcp`) closes only the tabs Colibri opened. It reuses an existing blank tab instead of leaving an extra `about:blank`. The auto-started Chrome is detached from the agent's process tree.
- **More precise block detection.** If the Cloudflare clearance cookie (`cf_clearance`) is present and the page shows real content, Colibri does not pause again. A "Just a moment" title alone on a full page is no longer treated as a wall.
- **Fewer useless confirmations.** `!c` no longer blocks buttons that only open a menu (`aria-haspopup`, `aria-expanded`) or quantity steppers such as "remove passenger".
- **Stale refs recovered in `browse_do`.** If an element is redrawn (e.g. inside a dialog, e554 → e611), the step finds it again by role and name.
- **`read: "cards"`**: result lists as one compact row per card (`10:05 | 13:40 | 3h35 | 1 change | €29.90`).
- **`read: "pdf"`**: text of a downloaded or open PDF, paged, with no external tools. Downloads that start from `browse_open` no longer fail.
- **Smarter waiting.** `wait: "idle"` and the settle logic wait for spinners, skeletons and `aria-busy` instead of fixed delays.
- `extension/server/package-lock.json` aligned. Release notes now include this changelog.

**Italiano**
- **Modalità Chrome reale guidata.** Con `CB_MODE=cdp` Colibri avvia da solo un Chrome normale sulla porta 9222 se non ce n'è uno attivo (`CB_AUTO_CHROME`, profilo `~/.colibri/real-chrome`). Comando unico: `npx -y github:t4zxxx1/colibri-mcp --chrome`. Quando una verifica blocca in modalità normale, Colibri suggerisce la modalità Chrome reale.
- **Il tuo Chrome non viene mai chiuso.** In modalità `cdp` una riconnessione (`/mcp`) chiude solo le schede aperte da Colibri. Riusa una scheda vuota esistente invece di lasciare un `about:blank` in più. Il Chrome avviato in automatico è separato dall'albero dei processi dell'agente.
- **Rilevamento dei blocchi più preciso.** Se c'è il cookie di superamento Cloudflare (`cf_clearance`) e la pagina mostra contenuto vero, Colibri non si rimette in pausa. Un titolo "Just a moment" su una pagina piena non è più considerato un blocco.
- **Meno conferme inutili.** `!c` non blocca più i pulsanti che aprono solo un menu (`aria-haspopup`, `aria-expanded`) né i contatori come "rimuovi passeggero".
- **Riferimenti scaduti recuperati anche in `browse_do`.** Se un elemento viene ridisegnato (ad esempio dentro una finestra, e554 → e611), il passo lo ritrova per ruolo e nome.
- **`read: "cards"`**: liste di risultati come una riga compatta per scheda (`10:05 | 13:40 | 3h35 | 1 cambio | 29,90 €`).
- **`read: "pdf"`**: testo di un PDF scaricato o aperto, a pagine, senza strumenti esterni. I download avviati da `browse_open` non danno più errore.
- **Attesa più intelligente.** `wait: "idle"` e la logica di assestamento aspettano spinner, skeleton e `aria-busy` invece di attese fisse.
- `extension/server/package-lock.json` allineato. Le note di rilascio ora includono questo changelog.

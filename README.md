<div align="center" id="top">

<img src="docs/assets/hero.svg" alt="Colibri MCP — the hummingbird browser for AI agents" width="100%"/>

<h3>🐦 The hummingbird browser for AI agents — tiny, fast, precise.</h3>

<p><b>Your agent reads web pages as a few hundred tokens of text, not screenshots or 5,000-token accessibility dumps.</b><br/>
Same task, measured: <b>83× fewer tokens</b> than screenshots · <b>11× fewer</b> than Playwright MCP · <b>2× fewer</b> than Playwright CLI.<br/>
With a real model on 25 real-site tasks: <b>68–74% cheaper</b> than Playwright CLI, with as many runs solved outside logins, which Colibri leaves to you.</p>

<p>
<a href="https://www.npmjs.com/package/@t4zxxx1/colibri-mcp"><img alt="npm" src="https://img.shields.io/npm/v/@t4zxxx1/colibri-mcp?style=for-the-badge&logo=npm&color=cb3837&labelColor=0d1117"/></a>
<a href="https://github.com/t4zxxx1/colibri-mcp/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/t4zxxx1/colibri-mcp?style=for-the-badge&color=22d3ee&labelColor=0d1117"/></a>
<a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-a78bfa?style=for-the-badge&labelColor=0d1117"/></a>
<a href="https://modelcontextprotocol.io"><img alt="MCP" src="https://img.shields.io/badge/MCP-stdio-34d399?style=for-the-badge&labelColor=0d1117"/></a>
<a href="docs/benchmark.md"><img alt="Benchmark" src="https://img.shields.io/badge/benchmark-11_methods-f59e0b?style=for-the-badge&labelColor=0d1117"/></a>
<a href="https://github.com/t4zxxx1/colibri-mcp/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/t4zxxx1/colibri-mcp?style=for-the-badge&color=f472b6&labelColor=0d1117"/></a>
<a href="https://glama.ai/mcp/servers/t4zxxx1/colibri-mcp"><img alt="Colibri MCP server on Glama" src="https://glama.ai/mcp/servers/t4zxxx1/colibri-mcp/badges/score.svg" height="28"/></a>
<a href="https://github.com/sponsors/t4zxxx1"><img alt="Sponsor Colibri" src="https://img.shields.io/badge/sponsor-%E2%99%A5-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white&labelColor=0d1117"/></a>
</p>

<p>
<a href="https://insiders.vscode.dev/redirect/mcp/install?name=colibri&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40t4zxxx1%2Fcolibri-mcp%22%5D%7D"><img alt="Install in VS Code" src="https://img.shields.io/badge/VS_Code-Install-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white"/></a>
<a href="https://cursor.com/en/install-mcp?name=colibri&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkB0NHp4eHgxL2NvbGlicmktbWNwIl19"><img alt="Install in Cursor" src="https://img.shields.io/badge/Cursor-Install-000000?style=flat-square&logo=cursor&logoColor=white"/></a>
<a href="https://github.com/t4zxxx1/colibri-mcp/releases/latest/download/colibri.mcpb"><img alt="Claude Desktop" src="https://img.shields.io/badge/Claude_Desktop-.mcpb-D97757?style=flat-square&logo=anthropic&logoColor=white"/></a>
<a href="#install"><img alt="Claude Code" src="https://img.shields.io/badge/Claude_Code-1_line-D97757?style=flat-square&logo=anthropic&logoColor=white"/></a>
<a href="#install"><img alt="OpenAI Codex" src="https://img.shields.io/badge/Codex-1_line-412991?style=flat-square"/></a>
<a href="#install"><img alt="Copilot CLI" src="https://img.shields.io/badge/Copilot_CLI-1_line-24292f?style=flat-square&logo=githubcopilot&logoColor=white"/></a>
<a href="#install"><img alt="Gemini CLI" src="https://img.shields.io/badge/Gemini_CLI-1_line-4285F4?style=flat-square&logo=googlegemini&logoColor=white"/></a>
</p>

<b>One line, any agent</b> — no account, no API key, no build:

</div>

```bash
claude mcp add colibri -- npx -y @t4zxxx1/colibri-mcp     # or: codex / copilot / gemini mcp add …
```

<div align="center">

**[Why](#why)** · **[Install](#install)** · **[Examples](#examples)** · **[Benchmarks](#benchmarks)** · **[vs alternatives](#vs-alternatives)** · **[How it works](#how-it-works)** · **[Tools](#tools)** · **[Safety](#safety)** · **[FAQ](#faq)** · **[Support](#support)**

**English** · [Italiano](README.it.md)

</div>

---

<a id="why"></a>

## ✨ Why Colibri

Browsing agents burn tokens in the most expensive way possible: a **screenshot costs ~1,366 tokens**, an accessibility-tree snapshot **4,400–7,700 tokens per page**, and every extra tool call makes the model **re-read the whole conversation**.

**Colibri turns each page into a few hundred tokens of plain rows** — fields, values, state and risk flags — runs **up to 40 steps in one call**, answers with **only what changed**, and fills forms with a **local engine** that needs no API key and costs **zero tokens**.

- ⚡ **Cheaper, faster.** A 22-field, two-page application in **3 calls, 29,750 tokens, ~20 s** — vs 318,910 tokens with Playwright MCP and 2.48 M with screenshots
- 🧠 **Fills forms by itself.** Pass the user's own labels (`"VAT": "…"`, `"start date": "03/11/2026"`); a calibrated local engine maps them to fields — **98.6%** accuracy on 419 cases, no API key
- 🔌 **Works everywhere.** Claude Code, Claude Desktop, Codex, Copilot (CLI & VS Code), Gemini CLI, Cursor, Cline, Windsurf — any MCP client, no shell needed
- 🛡️ **Safe by default.** Submit / pay / delete wait for your OK (`!c`); passwords, cards and OTPs are **never** typed by the AI (`!x`)
- 🏠 **100% local.** Your Chrome, your profile, your logins. Can even attach to the Chrome you already have open. Nothing goes through third-party servers

<div align="center">
<img src="docs/assets/terminal.svg" alt="browse_task demo: 21 user labels mapped to 21 fields without reading the page" width="100%"/>
</div>

<div align="right"><a href="#top">↑ back to top</a></div>

---

<a id="install"></a>

## 🚀 Install

<div align="center">
<img src="docs/assets/agents.svg" alt="One line, any agent: Claude Code, Codex, Copilot CLI, Gemini CLI, VS Code, Claude Desktop, Cursor, Windsurf" width="100%"/>
</div>

You only need **Node.js ≥ 18** and **Chrome or Edge**. `npx` fetches Colibri from GitHub and runs it on your machine.

| Your agent | Install |
|---|---|
| **Claude Code** | `claude mcp add colibri -- npx -y @t4zxxx1/colibri-mcp` |
| **OpenAI Codex** (CLI + IDE extension) | `codex mcp add colibri -- npx -y @t4zxxx1/colibri-mcp` |
| **GitHub Copilot CLI** | `copilot mcp add colibri -- npx -y @t4zxxx1/colibri-mcp` |
| **GitHub Copilot in VS Code** | [**one click**](https://insiders.vscode.dev/redirect/mcp/install?name=colibri&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22github%3At4zxxx1%2Fcolibri-mcp%22%5D%7D) · or `code --add-mcp …` — [all the ways](#vs-code) |
| **Gemini CLI** | `gemini mcp add -s user colibri npx -y @t4zxxx1/colibri-mcp` |
| **Claude Desktop** | download [**colibri.mcpb**](https://github.com/t4zxxx1/colibri-mcp/releases/latest/download/colibri.mcpb) → double-click |
| **Cursor** | [**one click**](https://cursor.com/en/install-mcp?name=colibri&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImdpdGh1Yjp0NHp4eHgxL2NvbGlicmktbWNwIl19) |
| **Cline** (VS Code) | paste the JSON in *MCP Servers → Configure* — [step by step](#vs-code) |
| **Windsurf · Roo · any other client** | paste the [3-line JSON](#manual-configuration) |

Chrome opens on the first call; you log in once, it remembers.

<a id="vs-code"></a>

### VS Code — step by step

<details>
<summary><b>GitHub Copilot</b> (Agent mode)</summary>

Pick **one** of these:

1. **One click** — [**Install in VS Code**](https://insiders.vscode.dev/redirect/mcp/install?name=colibri&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22github%3At4zxxx1%2Fcolibri-mcp%22%5D%7D) → VS Code opens → **Install**.
2. **Terminal** — adds Colibri to your user profile, for every project:

   ```bash
   # macOS / Linux
   code --add-mcp '{"name":"colibri","command":"npx","args":["-y","@t4zxxx1/colibri-mcp"]}'
   ```
   ```powershell
   # Windows PowerShell
   code --add-mcp '{\"name\":\"colibri\",\"command\":\"npx\",\"args\":[\"-y\",\"@t4zxxx1/colibri-mcp\"]}'
   ```
   ```bat
   :: Windows cmd
   code --add-mcp "{\"name\":\"colibri\",\"command\":\"npx\",\"args\":[\"-y\",\"@t4zxxx1/colibri-mcp\"]}"
   ```
   Using VS Code Insiders? Replace `code` with `code-insiders`.
3. **Command Palette** — `Ctrl+Shift+P` (`⌘⇧P` on Mac) → **MCP: Add Server** → **Command (stdio)** → paste `npx -y @t4zxxx1/colibri-mcp` → name it `colibri` → **Global**.
4. **Only for one project** — create `.vscode/mcp.json` in the project folder:

   ```json
   {
     "servers": {
       "colibri": {
         "type": "stdio",
         "command": "npx",
         "args": ["-y", "@t4zxxx1/colibri-mcp"]
       }
     }
   }
   ```

Then open **Copilot Chat**, switch to **Agent** mode, click the 🔧 **tools** icon and make sure **colibri** (8 tools) is ticked. The first time, VS Code asks you to trust the server: say yes.
</details>

<details>
<summary><b>Cline</b></summary>

1. Open the **Cline** panel → click the **MCP Servers** icon → **Installed** tab → **Configure MCP Servers**.
2. `cline_mcp_settings.json` opens: paste this (or add just the `"colibri"` block next to your other servers) and save:

   ```json
   {
     "mcpServers": {
       "colibri": {
         "command": "npx",
         "args": ["-y", "@t4zxxx1/colibri-mcp"]
       }
     }
   }
   ```

3. Colibri appears in the list with a green dot and its 8 tools. Ask Cline: *"Use Colibri to open example.com"*.
</details>

> **Windows:** if your client says `npx` is not found, use `"command": "cmd"` and `"args": ["/c", "npx", "-y", "@t4zxxx1/colibri-mcp"]`.

<a id="manual-configuration"></a>

### Manual configuration

<details>
<summary><b><code>mcpServers</code> JSON</b> — Cursor, Windsurf, Cline, Roo, Gemini CLI, Claude Desktop…</summary>

`~/.cursor/mcp.json`, `~/.codeium/windsurf/mcp_config.json`, `~/.gemini/settings.json`, `claude_desktop_config.json`…

```json
{
  "mcpServers": {
    "colibri": {
      "command": "npx",
      "args": ["-y", "@t4zxxx1/colibri-mcp"],
      "env": { "CB_ALLOWED_DOMAINS": "" }
    }
  }
}
```
</details>

<details>
<summary><b>OpenAI Codex</b> — <code>~/.codex/config.toml</code></summary>

```toml
[mcp_servers.colibri]
command = "npx"
args = ["-y", "@t4zxxx1/colibri-mcp"]
```
</details>

<details>
<summary><b>From source</b> — no npx, fastest startup</summary>

```bash
git clone https://github.com/t4zxxx1/colibri-mcp
cd colibri-mcp && npm ci --omit=dev
# then point your client to:  node /path/to/colibri-mcp/extension/server/index.js
```
</details>

<div align="right"><a href="#top">↑ back to top</a></div>

---

<a id="examples"></a>

## 💬 What you can ask

Just talk to your agent — Colibri picks the right tool.

| You say | What happens |
|---|---|
| *"Fill in the supplier application with these details: …"* | `browse_task` maps your labels to the form, asks only when unsure, waits for your OK before submitting |
| *"Find a train Naples → Rome tomorrow after 9 am, cheapest first"* | One call: open, fill the search, read the results as one row per train with prices |
| *"Open project PF-2026-115 and read me its editions"* | Opens the list, clicks the right row's link, reads the table — 2 calls |
| *"Compare the price of this TV on three shops"* | Reads only the fields you ask (`price, energy class, size`) on each page in background tabs |
| *"Sum the invoices over €1,000 on all 6 pages"* | A local script loops the pages and sums exactly; only the result enters the chat |
| *"Work in the tab I have open"* | Attach mode drives your everyday Chrome, with all your logins |

<div align="right"><a href="#top">↑ back to top</a></div>

---

<a id="benchmarks"></a>

## 📊 Benchmarks

Same pages, same tasks, **11 methods**. Every method completed every task, verified automatically. **"Total context"** is the sum of tokens the model re-reads across all turns — what actually drives cost and latency.

<div align="center">
<img src="docs/assets/token-race.svg" alt="Total context tokens for task T1 across eleven browser methods" width="100%"/>
</div>

| Total context tokens · time | **T1** 22-field form, 2 pages | **T2** list → detail table | **T3** navigate a heavy home |
|---|---|---|---|
| Screenshots (computer use) | 2,480,688 · 154 s | 34,630 · 13 s | 23,809 · 10 s |
| agent-browser MCP (Vercel) | 1,374,984 · 102 s | 167,751 · 17 s | 148,169 · 17 s |
| Playwright MCP (Microsoft) | 318,910 · 52 s | 73,371 · 15 s | 69,739 · 15 s |
| playwright-slim | 290,040 · 55 s | 73,336 · 17 s | 67,092 · 17 s |
| Fast Playwright MCP | 120,557 · 57 s | 37,480 · 12 s | 36,481 · 12 s |
| agent-browser CLI, no guide | 84,276 · 34 s | 36,987 · 11 s | 26,555 · 11 s |
| Playwright CLI (Microsoft), no guide | 63,728 · 36 s | 35,264 · 12 s | 29,192 · 12 s |
| **Colibri** | **29,750 · 20 s** | **22,242 · 10 s** | **13,877 · 8 s** |

| Per call | Screenshots | Playwright MCP | Playwright CLI | agent-browser CLI | **Colibri** |
|---|---|---|---|---|---|
| Reading one form page | 1,366 (image) | 5,285 | 5,465 | 4,430 | **628** |
| Tool definitions, every turn | — | 4,536 | ~1,559 | ~2,295 | **1,861** (code mode: **377**) |

**How it was measured.** Real browsers, real tool responses, Claude's public tokenizer; each rival is driven the way its own docs recommend (CLI tools even get all commands of a step chained in a single shell call). Reproduce it with `npm run bench`. Full tables, per-call data and the issues each rival hit: [docs/benchmark.md](docs/benchmark.md).

> **Honest note.** The test pages were built alongside Colibri, modelled on public-administration portals — it plays at home. The rivals' numbers are real, but on other sites results can move either way. Against the best command-line tools the gap is about **2×**, not 11×. Reports from other sites are very welcome in [Issues](https://github.com/t4zxxx1/colibri-mcp/issues).

### With a real model, on real sites

The tables above use scripted agents. So I also let a real model decide every step:
- **Setup:** Claude Code headless with Claude Sonnet 5.5 and Claude Haiku 5.5, 25 tasks on real sites, 3 runs each.
- **Order:** same day, tools in rotating order.
- **Cost:** what Claude Code reports, cache included. It also counts the reasoning the model spends deciding what to do.

| 75 runs per tool | Colibri 0.5.13 | **Colibri 0.5.14** | Playwright CLI 0.1.25 |
|---|---|---|---|
| Sonnet 5.5: solved · cost | 62/75 · $1.871 | **72/75 · $1.234** | 74/75 · $4.822 |
| Haiku 5.5: solved · cost | 60/75 · $0.171 | **70/75 · $0.136** | 72/75 · $0.419 |

- **Against Playwright CLI** (with its official skill loaded):
  - cost: **74% lower with Sonnet, 68% with Haiku**;
  - time: 35–39% lower.
- **Solved runs:** Playwright CLI solved 2 more per model, all of them logins. Colibri leaves logins to you on purpose: it never types passwords.
  - Without the login task: 72/72 vs 71/72 with Sonnet, 70/72 vs 69/72 with Haiku.
- **Against 0.5.13:** 10 more runs solved with each model. Cost is 34% lower with Sonnet and 20% lower with Haiku.

> **Honest note.** These results have limits:
> - One of the three task sets was built from weak spots raised in comments on the dev.to article.
> - Two of the sets are not blind for 0.5.14, because some fixes came from them.
> - The verifier was corrected after the results, the same way for every tool.
>
> On blind sets against Playwright MCP the picture is mixed:
> - **Sonnet:** Colibri cost 34% less, with 111/117 runs solved vs 113/117.
> - **Haiku:** Playwright MCP solved more, 69/69 vs 63/69.
>
> Full tables, every failure checked by hand, and every change to the verifier are in [docs/real-model.md](docs/real-model.md).

<div align="right"><a href="#top">↑ back to top</a></div>

---

<a id="vs-alternatives"></a>

## 🆚 Colibri vs the alternatives

Measured on task T1 (22-field form on two pages). Everything here comes from the benchmark above.

| | Screenshots | Playwright MCP | Playwright CLI¹ | agent-browser CLI¹ | Fast Playwright MCP | **Colibri** |
|---|---|---|---|---|---|---|
| Works without a shell (Claude Desktop, Cursor, VS Code…) | built-in tool | ✅ | ❌ needs a shell | ❌ needs a shell | ✅ | ✅ |
| Many actions in one call | ❌ | forms only | via `&&` | ✅ `batch` | ✅ | ✅ up to 40 |
| To see the result of an action | new screenshot | new full snapshot | new snapshot or `find` | delta snapshot | diff | **diff, in the same call** |
| Fills a form from the user's labels, without reading it | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ `browse_task` |
| Tool calls for T1 | 54 | 14 | 4 | 5 | 7 | **3** |
| Total context for T1 | 2.48 M | 318,910 | 63,728 | 84,276 | 120,557 | **29,750** |

¹ Without loading their agent skill/guide, i.e. their cheapest configuration.

**Where the others shine:** Playwright MCP is the reference implementation and very robust; Playwright CLI and agent-browser CLI are excellent in a terminal agent like Claude Code; screenshots are the only option for canvas, maps and charts (Colibri falls back to a small screenshot there too).

<div align="right"><a href="#top">↑ back to top</a></div>

---

<a id="how-it-works"></a>

## ⚙️ How it works

<div align="center">
<img src="docs/assets/pipeline.svg" alt="Agent → Colibri (rows, engine, safety gate) → Chrome" width="100%"/>
</div>

1. **Page → rows.** A script inside the page keeps only what you can act on: fields, menus, buttons, links, checkboxes — with name, value, state (`req`, `inv`, `off`) and a risk flag. Header, nav and footer are folded; repeated table rows are compressed.
2. **Many steps, one call.** `browse_do` runs up to 40 steps (fill, select, check, click, wait, read) and keeps going across page changes, because targets can be named.
3. **Diff only.** After acting, the model gets verified writes, changed/new elements, form errors and new text (`»Application sent, protocol n. …`) — not the whole page again.
4. **Guided tasks.** With `browse_task` the model doesn't even look at the form: it passes the user's own labels and the local engine decides which field is which, with a calibrated probability. Above the threshold it acts; below, it asks.

<details>
<summary><b>What the model actually sees</b></summary>

```
http://127.0.0.1:8811/domanda1.html | Nuova domanda - passo 1 di 2
h1: Richiesta di contributo per piano formativo · scroll 0/1747
[fs "Dati dell'azienda"]
e28 text "Ragione sociale" req
e31 sel "Codice ATECO" ="Seleziona" opz:97 req
e33 sel "Provincia" ="Seleziona prima la regione" off req
e34 combo "Comune" req col
[fs "Dichiarazioni"]
e54 chk "Dichiaro di aver letto l'informativa privacy e accetto il t…" [ ] req !c
e56 btn "Salva bozza" !c
e57 btn "Avanti"
[nascosti 73 in hdr,search,nav,ftr: scope:"all" o filter]
```

After 22 steps in **one** call, the entire answer is:

```
ok 22/22
---
16 campi impostati come richiesto · 5 altre variazioni
~ e31 "Codice ATECO" ="62 - Industrie alimentari (62)" req
~ e33 "Provincia" ="Napoli" req
~ e34 "Comune" ="Pozzuoli" req col
```

Tool descriptions are in terse English for the model; page output keeps the page's language. It works on any site, in any language — keywords for submit, consent, passwords, cards and cookie banners are recognised in English, Italian, French, Spanish, German and Portuguese.
</details>

### A local "System One" engine, Jev-style

[Jev](https://jevai.net) popularised the **"System One" idea**: answer typed questions with a calibrated confidence and act only above a threshold. Colibri ships the same idea as a **local engine**, specialised for the one decision a browsing agent makes all the time: *which form field does this piece of data go into?*

<div align="center">
<img src="docs/assets/jev-vs-local.svg" alt="Jev 1.14 vs local engine: accuracy, calibration, AUROC, latency, cost" width="100%"/>
</div>

| | Jev 1.14 ([System One Bench](https://systemonebench.dev)) | **Colibri local engine v0.4** |
|---|---|---|
| Choice accuracy | 75.7% | **98.6%** (419 cases) · **87.9%** on the independent Test 5 |
| Calibration error (ECE) | 8.4% (choice) · 6.0% overall | **5.9%** · **4.6%** on Test 5 |
| Confidence AUROC | 0.81 | **0.95** |
| Latency | 136 ms p50 · 175 ms p95 | **1.7 ms p50 · 8.3 ms p95** |
| Cost | $0.028 per 1,000 calls + API key | **$0, no key, no network** |
| Wrong autonomous actions | — | **0** (100% precision when it acts alone) |
| Scope | any domain (trained model) | web forms only (heuristics + vocabulary) |

> The datasets differ: Jev 1.14 was measured on 2,450 general choice questions, the local engine on 419 form-matching cases from test pages written by the author (the independent Test 5 was written *after* the engine changes and measured once). Read it as an order of magnitude, not a leaderboard. Method: [docs/calibrazione.md](docs/calibrazione.md).

<div align="right"><a href="#top">↑ back to top</a></div>

---

<a id="tools"></a>

## 🧰 Tools

| Tool | What it does |
|---|---|
| `browse_open` | Open a URL, reject optional cookies, return the page as rows (`rows:false` = header only, `filter` = matching rows, `search` = use the site's own search box) |
| `browse_search` | Web search without CAPTCHAs: one row per result `title \| url \| snippet`, no ads (DuckDuckGo, Bing fallback) |
| `browse_view` | Rows of the current page, with filters, paging and refs for unlabeled clickable areas |
| `browse_do` | Up to 40 steps in order, answers with the diff only; if a step fails, is blocked or hits a CAPTCHA, `resume:true` continues the saved remaining steps; optional local `script` for loops, filters and exact sums |
| `browse_read` | Read without acting: `text`, `table`, `cards` (one row per result, prices split), `fields`, `find`, `pdf` — also on other pages in background tabs |
| `browse_task` | Guided task: data by human labels, `submit`, `expect`, typed `extract` — a whole search or form in one call |
| `browse_screenshot` | Small JPEG (~900 tokens) of the window, an element or a region — only when text is not enough |
| `browse_stats` | Tokens used this session vs screenshots |

<details>
<summary><b>Full reference</b> — every option of every tool</summary>

| Tool | Details |
|---|---|
| `browse_open` | Opens a URL (auto-starts Chrome), rejects non-essential cookies, returns the rows. `rows:false` = header and counts only (~150 chars), `filter` = matching rows only. Shows the filter URLs you already used on that site as templates. `search:"..."` uses the site's own search box (and remembers its URL template); 404/400 pages are flagged instead of looking valid. `utm_*`, `gclid`, `gbraid`... are stripped |
| `browse_search` | One row per result `n. title \| url \| snippet`, real links, no ads. DuckDuckGo first, Bing as automatic fallback if a check appears. Runs in a background tab (several in parallel); `site:"idealo.it"` limits to one site |
| `browse_view` | Rows of the current page, with `filter` (alias `match`), `scope:"all"` and paging. `scope:"areas"` gives refs to clickable areas with no label (icons, canvases, "drag here" zones). Generic links repeated in cards ("Read more", "Details") get the card title as context: `@"Card title": e12 link "Read more"` |
| `browse_do` | Up to 40 steps in order; returns only the diff. If it stops (error, `!c` action awaiting confirmation, verification to solve), the steps not yet run are saved for 10 minutes: `{"steps":[<fixed or confirmed step>], "resume":true}` runs that step and then the saved ones, so the agent never resends the whole plan. Waits for the DOM and for requests started by each step to go quiet (no manual `wait` on SPA forms). Optional `script`: an async JS body that runs **locally** after the steps in a `node:vm` sandbox and returns only its result — loops (pagination), `.filter()/.map()`, exact sums: `{"steps":[], "script":"const t = await colibri.tables(); return t.slice(1).filter(r => +r[2] > 1000).length"}`. See [Local script sandbox](#local-script-sandbox) |
| `browse_read` | `text` (main content only: no menus, header, footer, cookie banners or stray JavaScript; `selector:"body"` for everything), `table`, `find`, `describe`, `cards` (one row per result card with button refs: `21:39 \| 23:01 \| 2 h 25 \| direct \| € 9,90 \| [e54]`; `links:true` adds each result's clean URL; prices split into `tot` with shipping, `rif` reference price with an implausible-discount warning and `cond:` conditional discounts; `sort:"price"`, `filter:"nero -ricondizionato"`, `maxPrice`), `fields` (only the keys you ask: `query:"prezzo, classe energetica, dimensioni"`, warns when another site gives a different value for the same model), `pdf` (text of a downloaded or open PDF, paged). `filter` on `text`/`table` keeps only matching lines or rows. With `url` it reads another page in a background tab without leaving the current one (parallel, cached 10 min, `fresh:true` to reload) |
| `browse_task` | Params by human labels (same-name fields in different sections are told apart: `"address registered office"` vs `"address shipping"`, also inside Shadow DOM), `answers`, `submit`, `expect`, typed `extract` (text, number, money, date, url, table). Dates split into day / month / year (+ hour / minutes) fields are filled from one value: `"departure": "12/06/2026 10:30"`. A whole search in 1 call: `{url, params:{from, to, date, time}, submit:"Search", read:"cards"}` → ~176 tokens |
| `browse_screenshot` | Small JPEG of the window, an element or a region, with refs drawn on it |
| `browse_stats` | Tokens used this session vs screenshots |
</details>

<div align="right"><a href="#top">↑ back to top</a></div>

---

<a id="safety"></a>

## 🛡️ Safety

- **`!c` side effects** — submit, confirm, save, delete, pay, accept terms, upload: blocked until the user says OK, then repeated with `"confirm": true`. Buttons that only open a menu and quantity steppers are not blocked.
- **`!x` secrets** — passwords, card numbers, CVV, OTP, IBAN: the AI can never type them, not even with confirmation. You type them in the window.
- **Guided tasks** act alone only above the confidence threshold; submit never fires with open questions, errors or empty required fields.
- **Allowed domains**, no `file://` / `javascript:`, page text treated as untrusted data (prompt-injection resistant), refs unique per session.

<a id="local-script-sandbox"></a>

<details>
<summary><b>Local script sandbox</b></summary>

`browse_do.script` and `browse_code` (`CB_CODE_MODE=1`) run the agent's JavaScript in a `node:vm` context **inside a separate worker thread** with a memory cap and a hard timeout (60 s, at most 60 Colibri calls, result capped at ~6,000 tokens with `--- TRUNCATED ---`).

- No `process`, `require`, `import()`, `fetch`, `fs`, `child_process`, timers or host `globalThis`; `eval`/`new Function` are disabled (`codeGeneration: { strings: false, wasm: false }`). The only API is the `colibri` object, built inside the sandbox and talking to the server with plain JSON strings.
- Every `colibri.*` call goes through the same handlers and checks as the tools: `!x` fields stay blocked, `!c` actions stay blocked. A `confirm:true` written **inside** the script is dropped: it only counts when it is on the MCP call itself, i.e. after the user's OK.
- `node:vm` alone is not a security boundary (Node says so); here it is combined with the worker (killed on timeout) and with no host object reachable from the script.
</details>

<div align="right"><a href="#top">↑ back to top</a></div>

---

## 🔧 Configuration

<details>
<summary><b>Environment variables</b></summary>

| Env var | Default | |
|---|---|---|
| `CB_ALLOWED_DOMAINS` | all | comma-separated allow-list |
| `CB_CONFIRM_SENSITIVE` | `true` | keep it on |
| `CB_HEADLESS` | `false` | invisible browser |
| `CB_PROFILE_DIR` | `~/.colibri/profile` | logins and cookies live here |
| `CB_DOWNLOADS_DIR` | `~/Downloads` | |
| `CB_CHROME_PATH` | auto | only if Chrome/Edge is not found |
| `CB_ALLOW_SCREENSHOT` | `true` | |
| `CB_HUMAN_WAIT` | `50` | seconds Colibri waits for you to solve a CAPTCHA / human check (`0` = don't wait) |
| `CB_TOOLS` | `all` | tool profile: `all`, `lite` (search, open, do, read: ~1,240 tokens per turn instead of ~1,860), `read` (search, open, read: ~640), or a list like `search,open,read` |
| `CB_STRIP_TRACKING` | `true` | remove `utm_*`, `gclid`, `gbraid`, `fbclid`... from URLs Colibri opens |
| `CB_CLOSE_POPUPS` | `true` | close promotional popups (newsletter, welcome discount) with their own Close/× button; never login, payment or multi-field windows |
| `CB_HUMAN_SHOW` | `true` | when headless and a check doesn't clear on its own, reopen Chrome visibly on the same page |
| `CB_MODE` / `CB_CDP_URL` | `launch` | `attach` = **your everyday Chrome, already open** (logins kept, see FAQ) · `cdp` = **real Chrome mode**: a normal Chrome on `--remote-debugging-port=9222` |
| `CB_TAB` | `active` (`attach`/`cdp`), `new` (`launch`) | `active` = work in the tab you are looking at · `new` = Colibri's own tab, closed on exit |
| `CB_USER_DATA_DIR` | auto | in `attach` mode, the Chrome profile folder to look in (default: Chrome, Beta, Canary, Edge, Brave, Chromium) |
| `CB_AUTO_CHROME` | `true` | in `cdp` mode, start the real Chrome by itself if nothing is listening on the port |
| `CB_REAL_PROFILE_DIR` | `~/.colibri/real-chrome` | profile used by the real Chrome that Colibri starts |
| `CB_SEARCH_URL` | DuckDuckGo, then Bing | search page(s) for `browse_search`, `{q}` = query; several separated by spaces are tried in order |
| `CB_CODE_MODE` | `0` | `1` = **code mode**: one tool, `browse_code {code, confirm?}`, with compact TypeScript-like signatures of the others. ~80% fewer definition tokens per turn; no screenshots in this mode |
</details>

### Limits

- Charts, canvas and maps have no text: the agent falls back to the small screenshot (with refs drawn on it) and relative-coordinate clicks.
- Local scripts (`script`, `browse_code`) have no network, files or timers and stop after 60 s; `CB_CODE_MODE=1` has no screenshot tool.
- The `browse_task` engine is a calibrated vocabulary, not a trained model: with unknown jargon it asks more often (never acts wrongly). Answers are remembered per site.
- CAPTCHAs and logins are done by you, in the window: Colibri never bypasses them, it pauses and resumes on its own (see FAQ).

<div align="right"><a href="#top">↑ back to top</a></div>

---

<a id="faq"></a>

## ❓ FAQ

<details>
<summary><b>Do I need an account, an API key or a paid plan?</b></summary>

No. Colibri and its form engine run locally. You only use the agent you already have (Claude, Copilot, Codex, Gemini…).
</details>

<details>
<summary><b>Which browser does it drive? Will it see my logins?</b></summary>

Chrome or Edge, with a dedicated profile in `~/.colibri/profile`: log in once and it remembers. To work **in your own Chrome, in the tab you already have open** (with all your logins), use `CB_MODE=attach`: see the next question.
</details>

<details>
<summary><b>Can Colibri use my Chrome and the tab I'm on, instead of opening a new one?</b></summary>

Yes, with **attach mode** (Chrome 144+). No new window, no new tab, no new logins: Colibri works in the tab you are looking at.

1. In your Chrome open `chrome://inspect/#remote-debugging` and turn on **"Allow remote debugging for this browser instance"** (once; Chrome remembers it).
2. Add `"env": { "CB_MODE": "attach" }` to the Colibri entry in your agent's MCP config.
3. On the first call Chrome asks you to **allow** the connection: click *Allow*.

Colibri finds the running Chrome by itself and picks the focused/visible tab. If you switch tab, the step `{"tab":"active"}` follows you. It never closes your Chrome or your tabs; only tabs it opened itself are closed on exit. Check the setup with `npx -y @t4zxxx1/colibri-mcp --attach`. Prefer a separate tab? Add `"CB_TAB": "new"`.
</details>

<details>
<summary><b>Why not just use Playwright MCP or Playwright CLI?</b></summary>

Both are great, general-purpose tools. Colibri is narrower and cheaper for browsing and form work: pages come back as compact rows instead of a full accessibility tree, many steps fit in one call, and after acting you get only the diff. On the same tasks that is about 11× less context than Playwright MCP and about 2× less than Playwright CLI ([numbers](#benchmarks)). With a real model on real sites, Colibri 0.5.14 cost 68–74% less than Playwright CLI. Playwright CLI solved 2 more runs per model, all logins. Colibri also works in clients without a shell (Claude Desktop, Cursor, VS Code), where a CLI tool can't run.
</details>

<details>
<summary><b>How do I update or pin a version?</b></summary>

`npx -y @t4zxxx1/colibri-mcp` always fetches the latest version from npm. To pin one use `@t4zxxx1/colibri-mcp@0.5.14`; to follow `main` before a release use `github:t4zxxx1/colibri-mcp`. Claude Desktop users download the new `.mcpb` from [Releases](https://github.com/t4zxxx1/colibri-mcp/releases).
</details>

<details>
<summary><b>Can it run invisibly, on a server or in CI?</b></summary>

Yes: `CB_HEADLESS=true`. Logins and CAPTCHAs still need a visible window the first time.
</details>

<details>
<summary><b>What happens when a site asks for a CAPTCHA or "verify you are human"?</b></summary>

Colibri recognises the check (Cloudflare "Just a moment" / Turnstile, reCAPTCHA, hCaptcha, DataDome, PerimeterX "press & hold", AWS WAF, Arkose, GeeTest, Friendly Captcha, image captchas) and **does not try to cheat it**. Instead it:

1. waits a few seconds: many checks (e.g. Cloudflare) clear by themselves;
2. otherwise shows a bar on top of the page — *"🐦 Colibri is paused: complete the check below"* — and brings the window to the front (if it was running headless it reopens Chrome visibly on the same page);
3. resumes **automatically** as soon as you solve it, and continues the remaining steps;
4. for a CAPTCHA inside a form it fills everything else, then waits for you before pressing *Submit*.

If you don't solve it within `CB_HUMAN_WAIT` seconds (default 50) the agent is told to ask you, and `browse_view` resumes waiting. Sites with very strict bot protection work best in **real Chrome mode** (next question).
</details>

<details>
<summary><b>The Cloudflare check keeps looping. What is "real Chrome mode"?</b></summary>

By default Colibri starts Chrome through Playwright, which marks the browser as automated, so some sites loop on "verify you are human". Real Chrome mode makes Colibri drive a **normal Chrome** instead. No stealth tricks: it is simply a regular browser.

1. Add `"env": { "CB_MODE": "cdp" }` to the Colibri entry in your agent's MCP config.
2. That's it: on the first call Colibri starts a normal Chrome on port 9222 (profile in `~/.colibri/real-chrome`). To start it yourself: `npx -y @t4zxxx1/colibri-mcp --chrome`.

In this mode Colibri **never closes your Chrome**: on reconnect (`/mcp`) it only closes the tabs it opened. When a check blocks in the default mode, Colibri itself suggests switching.
</details>

<details>
<summary><b>Can the AI pay, submit or type my password by mistake?</b></summary>

No. Side effects (`!c`) need your explicit OK, secrets (`!x`) can never be typed by the AI. See [Safety](#safety).
</details>

<details>
<summary><b>What is code mode and when should I use it?</b></summary>

With `CB_CODE_MODE=1` the model sees a single tool, `browse_code`, and writes a short async script (`await colibri.open({url}); const t = await colibri.tables({filter:"2026"}); return t.length`). Tool definitions drop from about 1,860 to about 380 tokens per turn and loops/filters/sums happen locally, so only the final result enters the chat. It is opt-in: the default 8 tools are unchanged, and `browse_do` accepts the same scripts through `script`.
</details>

<div align="right"><a href="#top">↑ back to top</a></div>

---

## 🛠️ Development

```bash
npm ci              # dev + runtime deps
npm test            # 360+ end-to-end tests over the real MCP protocol (needs Chrome or Edge)
npm run test:live   # optional checks on real sites: search, PDF, httpbin form, Wikipedia, upload area
npm run bench       # 11 methods: screenshots, Playwright MCP/CLI, playwright-slim, agent-browser, Fast Playwright MCP
npm run bench:report  # rebuild the benchmark tables and chart from the results
npm run calibrate   # engine calibration (VERIFY5=1 adds the independent Test 5)
npm run build       # dist/colibri.mcpb
```

Docs (Italian): [how it works](docs/come-funziona.md) · [benchmark](docs/benchmark.md) · [calibration & Jev comparison](docs/calibrazione.md).
Release: bump `version` in `package.json`, `extension/manifest.json`, `extension/server/package.json`, then `git tag vX.Y.Z && git push --tags` — CI tests, builds the `.mcpb` and publishes it.

### Contributing

Bug reports, sites that don't work and pull requests are all welcome. The most useful contribution right now: **try Colibri on a site you use every day and open an issue** with what worked and what didn't. Please run `npm test` before a pull request.

---

<a id="support"></a>

## 💛 Support the project

Colibri is free, MIT-licensed and built by one developer in Italy. If it saves you tokens:

- ⭐ **Star the repo** — it's the best way to help other people find it.
- 🗣️ **Tell someone** — a post, a comment, a mention in your team's chat.
- 💖 **Sponsor the work** — a one-time or monthly sponsorship on [GitHub Sponsors](https://github.com/sponsors/t4zxxx1), or a coffee on [Ko-fi](https://ko-fi.com/t4zxxx1) (PayPal or card, no account needed), keeps it maintained. Using Colibri at your company? [Get in touch](https://github.com/t4zxxx1/colibri-mcp/issues) about sponsoring.

<a href="https://github.com/sponsors/t4zxxx1"><img alt="Sponsor Colibri on GitHub" src="https://img.shields.io/badge/Sponsor%20Colibri-GitHub%20Sponsors-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white"/></a>

### Sponsors

No sponsors yet. [Be the first](https://github.com/sponsors/t4zxxx1): from $3 a month or a one-time coffee, and your name goes here. ☕


<a href="https://star-history.com/#t4zxxx1/colibri-mcp&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=t4zxxx1/colibri-mcp&type=Date&theme=dark"/>
    <img alt="Star history" src="https://api.star-history.com/svg?repos=t4zxxx1/colibri-mcp&type=Date" width="600"/>
  </picture>
</a>

Made with care in Italy by **[@t4zxxx1](https://github.com/t4zxxx1)** · Roca Software.

## License

MIT — see [LICENSE](LICENSE). © 2026 Roca Software.

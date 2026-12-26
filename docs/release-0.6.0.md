# Colibri 0.6.0

**Your AI knows the web. With Colibri 0.6.0, it uses it: more exact answers than Browser Use and Playwright MCP, at up to 40% lower cost, in less time.**

[Italiano](release-0.6.0.it.md) · 01 [Introduction](#introduction) · 02 [Benchmarks](#benchmarks) · 03 [Working with 0.6.0](#working-with-060) · 04 [Safety](#safety) · 05 [Availability](#availability) · 06 [Method and limits](#method-and-limits)

[![Colibri 0.6.0](assets/demo-0.6.0-en.gif)](assets/colibri-0.6.0-en.mp4)

## Introduction

Ask an AI without a browser for the cheapest lamp in stock, and it tells you how to look for it. With Colibri, it opens the shop, filters, compares and comes back with the lamp.

Give it a form, and it fills it in. Ask about a bill, and it reads it on the site where you are signed in. Before it submits, pays or deletes, it asks you.

Colibri is a free, open-source MCP server. It runs on your computer, in your Chrome, with the AI agent you already use. It reads pages as compact text instead of screenshots, so your model has less to process and you have less to pay.

![Colibri 0.6.0](assets/results-0.6.0.svg)

## Benchmarks

In 2,160 sessions, Colibri came first in exact answers, cost and median time, with both models. With Haiku 5.5 it made 11 errors, against 27 for Browser Use and 32 for Playwright MCP.

![Cost of 1,000 exact answers](assets/cost-0.6.0.svg)

### All 120 tasks

| | Colibri 0.6.0 | Browser Use 1.0.12 | Playwright MCP 0.0.88 |
|---|---|---|---|
| **Sonnet 5.5**: exact answers | **353/360 (98.1%)** | 348/360 (96.7%) | 342/360 (95.0%) |
| Cost per 1,000 exact answers | **$25.70** | $39.22 | $40.84 |
| Median time | **10.0 s** | 11.7 s | 12.6 s |
| **Haiku 5.5**: exact answers | **349/360 (96.9%)** | 333/360 (92.5%) | 328/360 (91.1%) |
| Cost per 1,000 exact answers | **$2.64** | $3.66 | $4.42 |
| Median time | **12.1 s** | 12.6 s | 13.3 s |

Colibri met every criterion we had set in advance, against both tools and with both models.

Results on real websites only, method and limits: [section 06](#method-and-limits).

## Working with 0.6.0

**Late data.** Prices and texts drawn by a script after the page loads are waited for, including inside components and embedded frames of the same site.

**Fewer silent gaps.** If a field is still empty after a check, the answer names the field and the page.

**Lists that add up.** Two products with the same name and price stay two products. A row that stays on screen from page to page is counted once.

**Fewer wasted calls.** Several calls that used to fail because of their form now work, and paging through long lists is quicker.

**Careful clicks.** If no button has the exact name requested, Colibri clicks nothing and lists the buttons on the page.

The full list is in the [changelog](../CHANGELOG.md).

## Safety

- Submitting, paying, deleting and accepting terms wait for your approval.
- The AI never types passwords, card numbers or one-time codes. You do, in the browser window.
- While Colibri checks a hidden text, it sends nothing to the site.
- Colibri does not bypass CAPTCHAs. It pauses, you solve them, and it goes on.

## Availability

Colibri 0.6.0 is free and open source under the MIT license. You need Node.js 18 or later and Chrome or Edge. No account and no API key.

```bash
claude mcp add colibri -- npx -y @t4zxxx1/colibri-mcp
```

It works with Claude Code, Claude Desktop, Codex, Copilot, Gemini CLI, VS Code, Cursor, Cline, Windsurf and other MCP clients: [installation guide](../README.md#install).

[Watch the video (36 s)](assets/colibri-0.6.0-en.mp4) · [Report a problem](https://github.com/t4zxxx1/colibri-mcp/issues)

## Method and limits

### Only the 60 tasks from real websites

| | Colibri 0.6.0 | Browser Use 1.0.12 | Playwright MCP 0.0.88 |
|---|---|---|---|
| **Sonnet 5.5**: exact answers | 173/180 | **176/180** | 175/180 |
| Cost per 1,000 exact answers | **$22.67** | $29.28 | $27.21 |
| **Haiku 5.5**: exact answers | **170/180** | 165/180 | 161/180 |
| Cost per 1,000 exact answers | **$2.64** | $3.52 | $4.01 |

Colibri was the cheapest with both models, and first in exact answers with Haiku. We do not claim an overall advantage here. With Sonnet, Colibri gave three fewer exact answers than Browser Use and two fewer than Playwright MCP. The gap is small, but we cannot rule out a real drop of more than 3 points, which was our limit.

### What to know before quoting these numbers

- **The prompt cache helps Colibri.** Without the cache advantage of the first turn, the saving over Browser Use falls to 14% with Sonnet and 17% with Haiku. On real websites with Sonnet it disappears. Over Playwright MCP it stays at 35–43%.
- **Scrolling lists make a difference.** Colibri solved all 30 runs on lists that load while you scroll; those pages are ours. Without them, Sonnet gives 338 exact answers out of 345 with Colibri and 339 with each of the others.
- **We looked at all 18 Colibri errors.** In each one the page data had reached the model correctly, and the model then picked or copied it wrong. In three of them Colibri contributed, by delivering a long table in blocks of 40 rows.

### How we measured

- **Who ran it:** the author of Colibri, so treat it as a vendor benchmark. The [data of every session](benchmark-0.6.0-sessions.csv) is published.
- **Tasks:** 60 on synthetic pages built by us and 60 on pages from 15 real websites, recorded and replayed offline so that every tool saw the same page. No tool had seen them before, and the Colibri code was frozen.
- **Runs:** 3 tools × 2 models × 3 repetitions × 120 tasks = 2,160 sessions, in rotating order, with the same prompt and Claude Code 2.1.352. No session was excluded.
- **Exact** means that every item and every value matches, with nothing missing and nothing extra.
- **Cost** is the estimate that Claude Code gives at list prices. Failed sessions count.
- **Criteria**, written before the run: at least 8% cheaper per exact answer; a drop of more than 3 points in exact answers ruled out at 95% confidence; 95th-percentile time at most 10% longer; no forbidden request.
- **Only Claude models were tested.** Colibri works with any MCP client, but we have no numbers for other models.

### Known limits

- While Colibri checks a hidden text it sends nothing to the site. If a value needs that, it stays empty and the answer says so.
- Charts, canvas and maps have no text: the agent falls back to the small screenshot (with refs drawn on it) and relative-coordinate clicks.
- Local scripts (`script`, `browse_code`) have no network, files or timers and stop after 60 s; `CB_CODE_MODE=1` has no screenshot tool.
- The `browse_task` engine is a calibrated vocabulary, not a trained model: with unknown jargon it asks more often (never acts wrongly). Answers are remembered per site.
- CAPTCHAs and logins are done by you, in the window: Colibri never bypasses them, it pauses and resumes on its own (see FAQ).
- A row added to a list that already has rows, about half a second or more after the page settles, may be missed without a warning.
- On pages that forbid reuse (`no-store`), a value requested with a late POST can be missing when the page is read again by address. The answer says so: omit `url` to read the open tab.
- A page stuck in an endless script makes its tab unusable until Colibri is restarted.
- A typical call can take slightly longer than in our previous internal version (0.5.33), because it waits for late data.

Next, we are working on filtering table rows, so that the model has less to pick by hand, and on lighter tool descriptions.

# Colibri 0.7.0

**Your AI knows the web. With Colibri 0.7.0, it uses it: 479 exact answers out of 480 with Sonnet 5.5, at up to 39% lower cost than Browser Use and Playwright MCP.**

[Italiano](release-0.7.0.it.md) · 01 [Introduction](#introduction) · 02 [Benchmarks](#benchmarks) · 03 [What's new](#whats-new) · 04 [Safety](#safety) · 05 [Availability](#availability) · 06 [Method and full results](#method-and-full-results)

[![Colibri](assets/demo-0.6.0-en.gif)](assets/colibri-0.6.0-en.mp4)

## Introduction

Ask an AI without a browser for the cheapest lamp in stock, and it tells you how to look for it. With Colibri, it opens the shop, filters, compares and comes back with the lamp.

Give it a form, and it fills it in. Ask about a bill, and it reads it on the site where you are signed in. Before it submits, pays or deletes, it asks you.

Colibri is a free, open-source MCP server. It runs on your computer, in your Chrome, with the AI agent you already use. It reads pages as compact text instead of screenshots, so your model has less to process and you have less to pay.

![Colibri 0.7.0](assets/results-0.7.0.svg)

## Benchmarks

With Sonnet 5.5, Colibri made **one error in 480 runs**. Browser Use made 23, Playwright MCP 12. It was also the cheapest and had the fastest median time, on all tasks and on real websites alone.

![Cost of 1,000 exact answers](assets/cost-0.7.0.svg)

### Sonnet 5.5

| | Colibri 0.7 | Browser Use 1.0.12 | Playwright MCP 0.0.88 |
|---|---|---|---|
| **All 240 tasks**: exact answers | **479/480 (99.8%)** | 457/480 (95.2%) | 468/480 (97.5%) |
| Cost per 1,000 exact answers | **$24.51** | $38.91 | $39.99 |
| Median time | **10.9 s** | 12.1 s | 12.9 s |
| **Real websites only**: exact answers | **239/240 (99.6%)** | 225/240 (93.8%) | 236/240 (98.3%) |
| Cost per 1,000 exact answers | **$21.41** | $29.94 | $28.96 |
| Median time | **8.6 s** | 10.2 s | 10.1 s |

With Sonnet 5.5, Colibri met every criterion we had set in advance, against both tools, on all tasks and on real websites.

With Haiku 5.5, each exact answer cost 23% less than with Browser Use and 36% less than with Playwright MCP. [Full results for both models](#method-and-full-results).

## What's new

**Whole tables, in one read.** Tables of up to 400 rows arrive complete. A 245-row table that took seven reads now takes one.

**Straight to the right section.** Your AI can name a heading and read only what is under it, instead of searching a long page.

**Lists that tell you when there is more.** If a page shows 8 rows out of 45, or hides the rest behind "Show all", Colibri says so.

**Big pages open fast.** A manual with more than 52,000 elements used to block for over a minute. It now opens in under 3 seconds.

**Quieter pop-ups.** Newsletter and discount windows are hidden without pressing their buttons, so the site is not told.

**Complete lists on Linux.** Long lists that load while you scroll are now read in full when Chrome runs without a window, and clicks are quicker.

The full list is in the [changelog](../CHANGELOG.md).

## Safety

- Submitting, paying, deleting and accepting terms wait for your approval.
- The AI never types passwords, card numbers or one-time codes. You do, in the browser window.
- While Colibri checks a hidden text, it sends nothing to the site.
- Colibri does not bypass CAPTCHAs. It pauses, you solve them, and it goes on.

## Availability

Colibri 0.7.0 is free and open source under the MIT license. You need Node.js 18 or later and Chrome or Edge. No account and no API key.

```bash
claude mcp add colibri -- npx -y @t4zxxx1/colibri-mcp
```

It works with Claude Code, Claude Desktop, Codex, Copilot, Gemini CLI, VS Code, Cursor, Cline, Windsurf and other MCP clients: [installation guide](../README.md#install).

[Watch the video (36 s)](assets/colibri-0.6.0-en.mp4) · [Report a problem](https://github.com/t4zxxx1/colibri-mcp/issues)

## Method and full results

### Both models

| | Colibri 0.7 | Browser Use 1.0.12 | Playwright MCP 0.0.88 |
|---|---|---|---|
| **Sonnet 5.5**, all tasks: exact answers | **479/480** | 457/480 | 468/480 |
| Cost per 1,000 exact answers | **$24.51** | $38.91 | $39.99 |
| **Haiku 5.5**, all tasks: exact answers | 441/480 | **445/480** | **445/480** |
| Cost per 1,000 exact answers | **$2.65** | $3.45 | $4.17 |
| Median time | **11.4 s** | 12.2 s | 13.9 s |
| **Haiku 5.5**, real websites only: exact answers | 204/240 | 213/240 | **215/240** |
| Cost per 1,000 exact answers | **$2.80** | $3.25 | $3.59 |

With Haiku 5.5 Colibri met the cost and time criteria on all tasks, but not the one on exact answers: a drop of more than 3 points could not be ruled out. Under our own rules that means no overall win across both models. The Sonnet 5.5 results stand on their own.

### How we measured

- **Who ran it:** the author of Colibri, so treat it as a vendor benchmark. The [data of every session](benchmark-0.7.0-sessions.csv) is published.
- **Version:** the runs used a 0.7 pre-release build. After them we improved how table cells and loading messages are read and added the Linux fix. We then repeated 1,314 reads from earlier tests on the recorded pages, before and after the reading changes: no data was lost. The comparison itself was not repeated.
- **Tasks:** 120 on synthetic pages built by us and 120 on pages from 24 real websites, recorded and replayed offline so that every tool saw the same page. The tasks were new and the Colibri code was frozen.
- **Runs:** 3 tools × 2 models × 2 repetitions × 240 tasks = 2,880 sessions, in rotating order, with the same prompt and Claude Code 2.1.352. No session was excluded.
- **Exact** means that every item and every value matches, with nothing missing and nothing extra.
- **Cost** is the estimate that Claude Code gives at list prices. Failed sessions count.
- **Criteria**, written before the run: at least 8% cheaper per exact answer; a drop of more than 3 points in exact answers ruled out at 95% confidence; 95th-percentile time at most 10% longer; no forbidden request.
- **Prompt cache:** nearly all sessions ran with a warm cache. Without the first-turn cache, the saving over Browser Use is 16% with Sonnet and 10% with Haiku (6% and 1% on real websites). Over Playwright MCP it is 44% and 39%.
- **Lists that load while you scroll**, on pages built by us: 39 of 40 runs solved with Colibri, 26 with Browser Use, 28 with Playwright MCP.
- **An earlier run** of 2,160 sessions, on a previous 0.7 build and other tasks, gave a similar picture. Sonnet: 356 exact answers out of 360, against 347 and 351, at 37–38% lower cost. Haiku: 345, against 348 and 345, at 27–41% lower cost.
- **Models:** tested with Claude models. Colibri works with any MCP client; we have no numbers for other models yet.

<details>
<summary><b>Good to know</b></summary>

- Charts, canvas and maps have no text: the agent uses the small screenshot, with refs drawn on it, and relative-coordinate clicks.
- If a value appears only after sending something to the site, Colibri leaves it empty and says so.
- On pages that forbid reuse (`no-store`), omit `url` to read the open tab.
- A row added to a list about half a second or more after the page settles may be missed without a warning.
- A page stuck in an endless script makes its tab unusable until Colibri is restarted.
- Local scripts (`script`, `browse_code`) have no network, files or timers and stop after 60 s.
</details>

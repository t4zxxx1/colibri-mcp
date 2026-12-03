---
title: I measured 11 ways to give an AI agent a browser. The token bill ranged from 30k to 2.5M
published: false
description: Same task, same pages, eleven browser tools for AI agents. What actually drives token cost, and what I built after measuring it.
tags: mcp, ai, playwright, opensource
cover_image: https://raw.githubusercontent.com/t4zxxx1/colibri-mcp/main/docs/assets/cover-devto.png
---

Browser automation is where AI agents burn tokens fastest. A form that takes a human two minutes can cost an agent hundreds of thousands of tokens, and most of it is not "thinking": it is the model re-reading page dumps it has already seen.

I wanted numbers instead of impressions, so I ran the same three tasks through eleven ways of giving an agent a browser and counted every token that entered the context. Disclosure up front: one of the eleven is [Colibri](https://github.com/t4zxxx1/colibri-mcp), the open-source MCP server I built, and the test pages are mine. Both points matter for how you read the results, and I come back to them at the end.

## The setup

**Three tasks:**

- **T1 — a grant application on two pages.** Reject cookies, fill 22 fields (text, numbers, dates, four dropdowns, one of them dependent on another, a town autocomplete, a radio choice), tick two declarations, go to page 2, read the summary, submit through a confirmation modal, read the protocol number.
- **T2 — list → detail.** In a list of 25 projects, open one and read its table.
- **T3 — navigation.** From a heavy home page, open the project list and read how many there are.

**Eleven methods:** screenshots (computer use), Playwright MCP, playwright-slim, Playwright CLI (with and without loading its skill), agent-browser CLI (with and without its guide), agent-browser MCP, Fast Playwright MCP, and Colibri in two modes.

Each tool was driven the most efficient way its own docs suggest, and the agents were simulated with hand-written sequences that execute for real in a browser. When a step failed, the simulated agent did what a real one would do: read the error, fix it, retry. The extra call was counted. Tokens were counted with Claude's public tokenizer, and screenshots with the official width × height / 750 formula.

The metric that matters most is **total context re-read**: on every turn the model re-reads the whole conversation, so a 5k-token snapshot on turn 3 is paid again on turns 4, 5, 6…

## Results

![Total context tokens to finish T1](https://raw.githubusercontent.com/t4zxxx1/colibri-mcp/main/docs/assets/token-race.png)

| T1 (22-field form, 2 pages) | Calls | Tokens returned by tools | Total context re-read |
|---|---|---|---|
| Screenshots | 54 | 74,304 | 2,480,688 |
| agent-browser MCP | 40 | 16,981 | 1,374,984 |
| Playwright MCP | 14 | 23,421 | 318,910 |
| playwright-slim | 15 | 23,455 | 290,040 |
| agent-browser CLI | 6 | 19,010 | 149,555 |
| Fast Playwright MCP | 7 | 13,622 | 120,557 |
| Playwright CLI | 5 | 13,175 | 92,872 |
| agent-browser CLI, no guide | 5 | 9,396 | 84,276 |
| Playwright CLI, no guide | 4 | 8,706 | 63,728 |
| Colibri, explicit steps | 4 | 1,108 | 39,427 |
| Colibri, `browse_task` | 3 | 612 | 29,750 |

On the short tasks the gaps shrink, as they should: in T2 Colibri re-read 22,292 tokens against 35,264 for Playwright CLI without its guide and 73,371 for Playwright MCP.

## What actually drives the cost

**1. Number of turns beats size of each response.** Screenshots are not that big individually (~1.4k tokens each), but one action per call means 54 turns, and the conversation is re-read 54 times. agent-browser's MCP profile has the same problem: its default `core` profile has no batch command, so 40 calls.

**2. Full snapshots after every page change.** Playwright MCP is solid. It hit no errors at all in my runs. But it returns a full accessibility snapshot whenever the page changes, and on a real form that is thousands of tokens each time.

**3. Smaller tool definitions help less than you'd think.** playwright-slim cuts Playwright MCP's tool definitions by 63% (4,536 → 1,689 tokens), a real gain. But the pages stay the same size, so over a whole task the total drops by only 9%.

**4. CLIs are efficient, but the guide is a hidden cost.** Playwright CLI and agent-browser CLI were the strongest competitors, because snapshots go to a file and the agent reads only what it asks for. But loading their guides costs ~4.6k and ~9.6k tokens, which on short tasks eats most of the saving. They also need an agent with a shell (Claude Code, Codex…). In Claude Desktop, Cursor or VS Code chat you are back to MCP tools.

**5. Errors are expensive.** Every failed step is one more full turn. A few reproducible ones:
- agent-browser: `fill` on a native date input answers "Done" but leaves it empty; `select` on a dependent dropdown fails instead of waiting for it to fill.
- playwright-slim: the published schema says `ref`, but the server wants `target`, so the first click of every task fails.
- Fast Playwright MCP: a click that navigates after ~200 ms breaks the state capture ("Execution context was destroyed").

## What I built from this

Colibri attacks exactly those five points:

- **Pages as compact rows, not trees.** Each interactive element is one line: role, name, value, state (`req`, `inv`, `off`…), plus flags for risky actions. A form page is a few hundred tokens.
- **Many steps in one call, diff back.** The agent sends all the foreseeable steps at once (fill, select, click, wait, read) and gets back only what changed.
- **A local form engine (`browse_task`).** The agent passes the user's data by label (`{"Town": "Ischia", "Start date": "2026-03-01"}`) and a small local matcher decides which field gets what, including dependent menus, autocompletes and dates. If it isn't confident, it asks instead of guessing. No API key, zero model tokens for the matching.
- **Safety in the server, not in the prompt.** The model can never type into password, card, CVV, OTP or IBAN fields. Submit, pay and delete buttons are blocked until the user says OK.
- **Your real browser if you want it.** `CB_MODE=attach` drives the Chrome you already have open, logins included.

Installing it is one line:

```bash
claude mcp add colibri -- npx -y @t4zxxx1/colibri-mcp
```

It works with any MCP client (Claude Desktop/Code, Codex, Copilot, Cursor, VS Code, Gemini CLI).

## Where it plays at home (please read)

- **I built the test pages while developing Colibri**, modelled on public-administration portals. My tool plays at home. The competitors' errors listed above are real and reproducible, but on other sites the numbers can move in either direction.
- The agents are simulated. A real model may make more mistakes (more calls) or find shortcuts (fewer).
- `browse_task` shines on forms with vocabulary it knows. On unfamiliar pages it asks questions, and every question is one more call.
- CLI tools were favoured: every command of a step was chained into a single shell call, which real agents don't always do.

Everything is reproducible: the benchmark script, the pages and the raw results are in the repo ([methodology and full tables](https://github.com/t4zxxx1/colibri-mcp/blob/main/docs/benchmark.md)). If you run it on your own sites, or catch me being unfair to a competitor, open an issue and I'll update the numbers.

---

*Colibri is MIT-licensed and maintained in my spare time. If it saves you tokens, a ⭐ on [GitHub](https://github.com/t4zxxx1/colibri-mcp) or [sponsoring the work](https://github.com/sponsors/t4zxxx1) helps a lot.*

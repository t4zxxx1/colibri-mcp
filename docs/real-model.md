# Test with a real model (6-7 December 2026)

The main benchmark ([benchmark.md](benchmark.md), in Italian) uses scripted agents, with hand-written sequences, on pages I built. This test answers the two main objections to it: here a real model decides every step, and the sites are real.

**How it was run**
- **Models:** Claude Code headless (`claude -p`) with Claude Sonnet 5.5 and Claude Haiku 5.5.
  - Every run uses a new session, a single tool and a new browser profile.
- **Cost:** what Claude Code reports for each run, computed on the real tokens, cache included. So it also counts the reasoning the model spends deciding what to do.
- **Automatic check:** the answer must be right, and the data must appear in what the tool returned. Knowing it from memory is not enough.
  - Every failure was checked by hand.
- **Repetitions:** 3 runs per task and tool, in rotating order.

## Side-by-side, same day (7 December)

25 tasks on real sites, in three sets:
- **set 10:** 7 sites never used during development;
- **set 7:** the cases asked for in the comments on the dev.to article (JavaScript `prompt` dialogs, iframes, uploads, infinite scroll, dependent menus, login, cookie banners without "Reject");
- **set 2:** 8 sites.

Playwright CLI 0.1.25 is used as in Claude Code:
- its official skill is loaded;
- `playwright-cli` commands are approved automatically;
- curl and python are blocked, so the model goes through the browser, as with Colibri, which has no shell.

| Sonnet 5.5, 75 runs | Colibri 0.5.13 | Colibri 0.5.14 | Playwright CLI 0.1.25 | Playwright MCP 0.0.86¹ |
|---|---|---|---|---|
| solved | 62/75 | 72/75 | **74/75** | 74/75 |
| solved without the login task | 62/72 | **72/72** | 71/72 | 71/72 |
| cost | $1.871 | **$1.234** | $4.822 | $2.056 |
| time | 1,362 s | **959 s** | 1,572 s | 981 s |
| tool calls | 351 | **224** | 346 | 383 |

| Haiku 5.5, 75 runs | Colibri 0.5.13 | Colibri 0.5.14 | Playwright CLI 0.1.25 | Playwright MCP 0.0.86¹ |
|---|---|---|---|---|
| solved | 60/75 | 70/75 | **72/75** | 69/75 |
| solved without the login task | 60/72 | **70/72** | 69/72 | 66/72 |
| cost | $0.171 | **$0.136** | $0.419 | $0.269 |
| time | 1,473 s | **1,240 s** | 1,908 s | 1,424 s |
| tool calls | 482 | **374** | 514 | 626 |

¹ Playwright MCP (`--headless --isolated`) was measured on the same tasks on earlier days, not on the same day: the comparison is only indicative.

- **0.5.14 against Playwright CLI:**
  - cost: -74% with Sonnet, -68% with Haiku;
  - time: -39% and -35%;
  - tool calls: -35% and -27%.
- **Solved runs:** Playwright CLI solved 2 more with each model, all on the login task. Colibri leaves logins to the user on purpose: it never types passwords.
- **0.5.14 against 0.5.13:** 10 more runs solved with each model.
  - With Sonnet: cost -34%, time -30%, tool calls -36%.
  - With Haiku: cost -20%, time -16%, tool calls -22%.

| set | model | Colibri 0.5.13 | Colibri 0.5.14 | Playwright CLI 0.1.25 |
|---|---|---|---|---|
| 10 (blind) | Sonnet | 18/21, $0.501 | 21/21, $0.402 | 21/21, $1.289 |
| 10 (blind) | Haiku | 21/21, $0.049 | 21/21, $0.040 | 21/21, $0.118 |
| 7 (dev.to) | Sonnet | 20/30, $0.892 | 27/30, $0.559 | 29/30, $2.135 |
| 7 (dev.to) | Haiku | 17/30, $0.088 | 25/30, $0.070 | 29/30, $0.176 |
| 2 | Sonnet | 24/24, $0.478 | 24/24, $0.273 | 24/24, $1.398 |
| 2 | Haiku | 22/24, $0.035 | 24/24, $0.026 | 22/24, $0.125 |

**Failures, checked by hand:**
- **Colibri 0.5.14:**
  - login: 6, by design;
  - wheel-size.com with Haiku: 2, because the Year field stays disabled after choosing the make.
- **Playwright CLI:**
  - wheel-size.com: 1, the site answered 403;
  - LambdaTest multi-select menu with Haiku: 2, the page did not register the choice;
  - the-internet dynamic controls with Haiku: 1, a message was missed.
- **Colibri 0.5.13:**
  - JavaScript `prompt` dialog: 6;
  - login: 6;
  - upload inside an iframe: 5;
  - form inside an iframe: 4;
  - wheel-size.com: 2;
  - Wikidata: 2;
  - multi-select menu: 2;
  - ptable: 1.

## Blind sets against Playwright MCP

Each set was frozen before testing the development version it measures: for that version the sites were never seen.

| set | tasks | model | Colibri (development version) | Playwright MCP 0.0.86 |
|---|---|---|---|---|
| 2 | 8 | Sonnet | 22/24, $0.406 | 24/24, $0.808 |
| 3 | 8 | Sonnet | 24/24, $0.425 | 24/24, $0.651 |
| 8 | 9 | Sonnet | 23/27, $0.466 | 24/27, $0.618 |
| 8 | 9 | Haiku | 24/27, $0.058 | 27/27, $0.059 |
| 9 | 7 | Sonnet | 21/21, $0.447 | 20/21, $0.730 |
| 9 | 7 | Haiku | 18/21, $0.040 | 21/21, $0.067 |
| 10 | 7 | Sonnet | 21/21, $0.435 | 21/21, $0.481 |
| 10 | 7 | Haiku | 21/21, $0.038 | 21/21, $0.069 |

- **With Sonnet:** 111/117 runs solved against 113/117, at 34% lower cost ($2.179 against $3.288).
- **With Haiku**, on sets 8-10, Playwright MCP is more reliable: 69/69 against 63/69. Colibri costs 30% less ($0.136 against $0.195).
  - After the fixes, 0.5.14 solves 26/27 on set 8 and 20/21 on set 9.
  - Those runs are no longer blind, because the fixes came from those sites.
- **The 2 failures on set 2** are a CAPTCHA that PyPI shows at random to headless browsers.

## Without a browser

Reading without a browser (Claude Code's WebFetch) was measured with Sonnet only. It is the cheapest option, but it fails where the page is drawn by JavaScript or where the task needs to act (forms, calendars):

| set | solved |
|---|---|
| 7 | 7/30 |
| 8 | 20/27 |
| 9 | 17/21 |
| 10 | 15/21 |

## Limits and transparency

- **Sets that are not blind:** set 7 was chosen on purpose from the weak spots raised in the comments. Sets 7 and 2 are not blind for 0.5.14, because some fixes came from them. Set 10 is blind.
- **The checker was corrected after seeing the results,** always in the same way for every tool.
  - Example: the line numbers that `grep -n` adds to Playwright CLI's output.
  - Effect: 0.5.13 +7 runs, Playwright CLI +3, 0.5.14 +1.
- **Commands refused to Playwright CLI: 65.**
  - 55 were curl or python, to download the data without going through the browser.
  - 10 were harmless shell constructs that a user would have approved. This is a small disadvantage for the CLI.
- **One Playwright CLI run was stuck for 12 minutes** on a background command, after it had already found the answer. The tables count the time reported by Claude Code (1.4 s), in the CLI's favour.
- **One 0.5.14 run was repeated** because the computer went to sleep halfway through.
- **The published 0.5.14 adds two small fixes** to the measured build: new text with `view:"none"`, and computation buttons such as "Encrypt" without confirmation. They are covered by tests, not measured with a model.
- **The sites are real:** pages change, and some (wheel-size.com, PyPI) sometimes show a CAPTCHA.

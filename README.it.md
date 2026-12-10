<div align="center" id="top">

<img src="docs/assets/hero.svg" alt="Colibri MCP — il browser colibrì per agenti AI" width="100%"/>

<h3>🐦 Il browser colibrì per agenti AI — piccolo, veloce, preciso.</h3>

<p><b>Il tuo agente legge le pagine web come poche centinaia di token di testo, non come screenshot o alberi di accessibilità da 5.000 token.</b><br/>
Stesso compito, misurato: <b>83× meno token</b> degli screenshot · <b>11× meno</b> di Playwright MCP · <b>2× meno</b> di Playwright CLI.<br/>
Con un modello vero, su 25 compiti in siti reali: <b>dal 68 al 74% più economico</b> di Playwright CLI, con almeno le stesse prove riuscite fuori dai login, che Colibri lascia a te.</p>

<p>
<a href="https://www.npmjs.com/package/@t4zxxx1/colibri-mcp"><img alt="npm" src="https://img.shields.io/npm/v/@t4zxxx1/colibri-mcp?style=for-the-badge&logo=npm&color=cb3837&labelColor=0d1117"/></a>
<a href="https://github.com/t4zxxx1/colibri-mcp/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/t4zxxx1/colibri-mcp?style=for-the-badge&color=22d3ee&labelColor=0d1117"/></a>
<a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/licenza-MIT-a78bfa?style=for-the-badge&labelColor=0d1117"/></a>
<a href="https://modelcontextprotocol.io"><img alt="MCP" src="https://img.shields.io/badge/MCP-stdio-34d399?style=for-the-badge&labelColor=0d1117"/></a>
<a href="docs/benchmark.md"><img alt="Benchmark" src="https://img.shields.io/badge/benchmark-11_metodi-f59e0b?style=for-the-badge&labelColor=0d1117"/></a>
<a href="https://github.com/t4zxxx1/colibri-mcp/stargazers"><img alt="Stelle" src="https://img.shields.io/github/stars/t4zxxx1/colibri-mcp?style=for-the-badge&color=f472b6&labelColor=0d1117"/></a>
<a href="https://glama.ai/mcp/servers/t4zxxx1/colibri-mcp"><img alt="Colibri MCP server on Glama" src="https://glama.ai/mcp/servers/t4zxxx1/colibri-mcp/badges/score.svg" height="28"/></a>
<a href="https://github.com/sponsors/t4zxxx1"><img alt="Sostieni Colibrì" src="https://img.shields.io/badge/sostieni-%E2%99%A5-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white&labelColor=0d1117"/></a>
</p>

<p>
<a href="https://insiders.vscode.dev/redirect/mcp/install?name=colibri&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40t4zxxx1%2Fcolibri-mcp%22%5D%7D"><img alt="Installa in VS Code" src="https://img.shields.io/badge/VS_Code-Installa-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white"/></a>
<a href="https://cursor.com/en/install-mcp?name=colibri&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkB0NHp4eHgxL2NvbGlicmktbWNwIl19"><img alt="Installa in Cursor" src="https://img.shields.io/badge/Cursor-Installa-000000?style=flat-square&logo=cursor&logoColor=white"/></a>
<a href="https://github.com/t4zxxx1/colibri-mcp/releases/latest/download/colibri.mcpb"><img alt="Claude Desktop" src="https://img.shields.io/badge/Claude_Desktop-.mcpb-D97757?style=flat-square&logo=anthropic&logoColor=white"/></a>
<a href="#installazione"><img alt="Claude Code" src="https://img.shields.io/badge/Claude_Code-1_riga-D97757?style=flat-square&logo=anthropic&logoColor=white"/></a>
<a href="#installazione"><img alt="OpenAI Codex" src="https://img.shields.io/badge/Codex-1_riga-412991?style=flat-square"/></a>
<a href="#installazione"><img alt="Copilot CLI" src="https://img.shields.io/badge/Copilot_CLI-1_riga-24292f?style=flat-square&logo=githubcopilot&logoColor=white"/></a>
<a href="#installazione"><img alt="Gemini CLI" src="https://img.shields.io/badge/Gemini_CLI-1_riga-4285F4?style=flat-square&logo=googlegemini&logoColor=white"/></a>
</p>

<b>Una riga, qualsiasi agente</b> — niente account, niente chiave API, niente compilazione:

</div>

```bash
claude mcp add colibri -- npx -y @t4zxxx1/colibri-mcp     # oppure: codex / copilot / gemini mcp add …
```

<div align="center">

**[Perché](#perche)** · **[Installazione](#installazione)** · **[Esempi](#esempi)** · **[Benchmark](#benchmark)** · **[Confronto](#confronto)** · **[Come funziona](#come-funziona)** · **[Tool](#tool)** · **[Sicurezza](#sicurezza)** · **[FAQ](#faq)** · **[Sostieni](#sostieni)**

[English](README.md) · **Italiano**

</div>

---

<a id="perche"></a>

## ✨ Perché Colibri

Gli agenti che navigano consumano token nel modo più costoso possibile: uno **screenshot costa ~1.366 token**, uno snapshot dell'albero di accessibilità **4.400–7.700 token per pagina**, e ogni chiamata in più costringe il modello a **rileggere tutta la conversazione**.

**Colibri trasforma ogni pagina in poche centinaia di token di righe semplici** — campi, valori, stato e segnali di rischio — esegue **fino a 40 passi in una chiamata**, risponde con **solo ciò che è cambiato** e compila i moduli con un **motore locale** che non richiede chiavi API e costa **zero token**.

- ⚡ **Più economico, più veloce.** Una domanda di 22 campi su due pagine in **3 chiamate, 29.750 token, ~20 s** — contro 318.910 token con Playwright MCP e 2,48 milioni con gli screenshot
- 🧠 **Compila i moduli da solo.** Passi i dati con le etichette dell'utente (`"P.IVA": "…"`, `"data inizio": "03/11/2026"`); un motore locale calibrato li abbina ai campi — **98,6%** di accuratezza su 419 casi, senza chiave API
- 🔌 **Funziona ovunque.** Claude Code, Claude Desktop, Codex, Copilot (CLI e VS Code), Gemini CLI, Cursor, Cline, Windsurf — qualsiasi client MCP, senza bisogno di un terminale
- 🛡️ **Sicuro per impostazione.** Invio / pagamento / eliminazione aspettano il tuo ok (`!c`); password, carte e OTP non vengono **mai** scritti dall'AI (`!x`)
- 🏠 **100% locale.** Il tuo Chrome, il tuo profilo, i tuoi accessi. Può anche collegarsi al Chrome che hai già aperto. Niente passa da server di terzi

<div align="center">
<img src="docs/assets/terminal.svg" alt="Demo di browse_task: 21 etichette dell'utente abbinate a 21 campi senza leggere la pagina" width="100%"/>
</div>

<div align="right"><a href="#top">↑ torna su</a></div>

---

<a id="installazione"></a>

## 🚀 Installazione

<div align="center">
<img src="docs/assets/agents.svg" alt="Una riga, qualsiasi agente: Claude Code, Codex, Copilot CLI, Gemini CLI, VS Code, Claude Desktop, Cursor, Windsurf" width="100%"/>
</div>

Servono solo **Node.js ≥ 18** e **Chrome o Edge**. `npx` scarica Colibri da GitHub e lo avvia sul tuo computer.

| Il tuo agente | Installazione |
|---|---|
| **Claude Code** | `claude mcp add colibri -- npx -y @t4zxxx1/colibri-mcp` |
| **OpenAI Codex** (CLI + estensione IDE) | `codex mcp add colibri -- npx -y @t4zxxx1/colibri-mcp` |
| **GitHub Copilot CLI** | `copilot mcp add colibri -- npx -y @t4zxxx1/colibri-mcp` |
| **GitHub Copilot in VS Code** | [**un clic**](https://insiders.vscode.dev/redirect/mcp/install?name=colibri&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22github%3At4zxxx1%2Fcolibri-mcp%22%5D%7D) · oppure `code --add-mcp …` — [tutti i modi](#vs-code) |
| **Gemini CLI** | `gemini mcp add -s user colibri npx -y @t4zxxx1/colibri-mcp` |
| **Claude Desktop** | scarica [**colibri.mcpb**](https://github.com/t4zxxx1/colibri-mcp/releases/latest/download/colibri.mcpb) → doppio clic |
| **Cursor** | [**un clic**](https://cursor.com/en/install-mcp?name=colibri&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsImdpdGh1Yjp0NHp4eHgxL2NvbGlicmktbWNwIl19) |
| **Cline** (VS Code) | incolla il JSON in *MCP Servers → Configure* — [passo per passo](#vs-code) |
| **Windsurf · Roo · qualsiasi altro client** | incolla il [JSON di 3 righe](#configurazione-manuale) |

Chrome si apre alla prima chiamata; fai l'accesso una volta e se lo ricorda.

<a id="vs-code"></a>

### VS Code — passo per passo

<details>
<summary><b>GitHub Copilot</b> (modalità Agent)</summary>

Scegli **uno** di questi modi:

1. **Un clic** — [**Installa in VS Code**](https://insiders.vscode.dev/redirect/mcp/install?name=colibri&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22github%3At4zxxx1%2Fcolibri-mcp%22%5D%7D) → si apre VS Code → **Install**.
2. **Da terminale** — aggiunge Colibri al tuo profilo utente, per tutti i progetti:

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
   Usi VS Code Insiders? Sostituisci `code` con `code-insiders`.
3. **Dal Command Palette** — `Ctrl+Shift+P` (`⌘⇧P` su Mac) → **MCP: Add Server** → **Command (stdio)** → incolla `npx -y @t4zxxx1/colibri-mcp` → chiamalo `colibri` → **Global**.
4. **Solo per un progetto** — crea `.vscode/mcp.json` nella cartella del progetto:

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

Poi apri **Copilot Chat**, passa alla modalità **Agent**, clicca l'icona 🔧 **strumenti** e controlla che **colibri** (8 strumenti) sia spuntato. La prima volta VS Code ti chiede se ti fidi del server: rispondi di sì.
</details>

<details>
<summary><b>Cline</b></summary>

1. Apri il pannello di **Cline** → clicca l'icona **MCP Servers** → scheda **Installed** → **Configure MCP Servers**.
2. Si apre `cline_mcp_settings.json`: incolla questo (oppure aggiungi solo il blocco `"colibri"` accanto agli altri server) e salva:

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

3. Colibri compare nell'elenco con il pallino verde e i suoi 8 strumenti. Chiedi a Cline: *"Con Colibri apri example.com"*.
</details>

> **Su Windows:** se il client non trova `npx`, usa `"command": "cmd"` e `"args": ["/c", "npx", "-y", "@t4zxxx1/colibri-mcp"]`.

<a id="configurazione-manuale"></a>

### Configurazione manuale

<details>
<summary><b>JSON <code>mcpServers</code></b> — Cursor, Windsurf, Cline, Roo, Gemini CLI, Claude Desktop…</summary>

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
<summary><b>Dal sorgente</b> — senza npx, avvio più rapido</summary>

```bash
git clone https://github.com/t4zxxx1/colibri-mcp
cd colibri-mcp && npm ci --omit=dev
# poi nel client:  node /percorso/colibri-mcp/extension/server/index.js
```
</details>

<div align="right"><a href="#top">↑ torna su</a></div>

---

<a id="esempi"></a>

## 💬 Cosa puoi chiedere

Parla con il tuo agente come sempre: Colibri sceglie il tool giusto.

| Tu dici | Cosa succede |
|---|---|
| *"Compila la domanda del portale fornitori con questi dati: …"* | `browse_task` abbina le tue etichette al modulo, chiede solo se ha dubbi, aspetta il tuo ok prima di inviare |
| *"Trovami un treno Napoli → Roma domani dopo le 9, dal più economico"* | Una chiamata: apre, compila la ricerca, legge i risultati con una riga per treno e i prezzi |
| *"Apri il progetto PF-2026-115 e leggimi le edizioni"* | Apre l'elenco, clicca il collegamento della riga giusta, legge la tabella — 2 chiamate |
| *"Confronta il prezzo di questo televisore su tre negozi"* | Legge solo i campi che chiedi (`prezzo, classe energetica, dimensioni`) su ogni pagina, in schede in background |
| *"Somma le fatture sopra i 1.000 € su tutte le 6 pagine"* | Uno script locale scorre le pagine e somma in modo esatto; in chat entra solo il risultato |
| *"Lavora nella scheda che ho aperto"* | La modalità attach usa il tuo Chrome di tutti i giorni, con tutti i tuoi accessi |

<div align="right"><a href="#top">↑ torna su</a></div>

---

<a id="benchmark"></a>

## 📊 Benchmark

Stesse pagine, stessi compiti, **11 metodi**. Tutti hanno completato tutti i compiti, con verifica automatica. **"Contesto totale"** è la somma dei token che il modello rilegge in tutti i turni — ciò che determina davvero costo e lentezza.

<div align="center">
<img src="docs/assets/token-race.svg" alt="Token di contesto totali per il compito T1 con undici metodi" width="100%"/>
</div>

| Contesto totale (token) · tempo | **T1** modulo di 22 campi, 2 pagine | **T2** elenco → tabella di dettaglio | **T3** navigazione da una home pesante |
|---|---|---|---|
| Screenshot (computer use) | 2.480.688 · 154 s | 34.630 · 13 s | 23.809 · 10 s |
| agent-browser MCP (Vercel) | 1.374.984 · 102 s | 167.751 · 17 s | 148.169 · 17 s |
| Playwright MCP (Microsoft) | 318.910 · 52 s | 73.371 · 15 s | 69.739 · 15 s |
| playwright-slim | 290.040 · 55 s | 73.336 · 17 s | 67.092 · 17 s |
| Fast Playwright MCP | 120.557 · 57 s | 37.480 · 12 s | 36.481 · 12 s |
| agent-browser CLI, senza guida | 84.276 · 34 s | 36.987 · 11 s | 26.555 · 11 s |
| Playwright CLI (Microsoft), senza guida | 63.728 · 36 s | 35.264 · 12 s | 29.192 · 12 s |
| **Colibri** | **29.750 · 20 s** | **22.242 · 10 s** | **13.877 · 8 s** |

| Per chiamata | Screenshot | Playwright MCP | Playwright CLI | agent-browser CLI | **Colibri** |
|---|---|---|---|---|---|
| Lettura di una pagina di modulo | 1.366 (immagine) | 5.285 | 5.465 | 4.430 | **628** |
| Definizioni dei tool, a ogni turno | — | 4.536 | ~1.559 | ~2.295 | **1.861** (modalità script: **377**) |

**Come è stato misurato.** Browser veri, risposte vere dei tool, tokenizer pubblico di Claude; ogni concorrente è usato come suggerisce la sua documentazione (agli strumenti da riga di comando viene perfino concesso di concatenare tutti i comandi di un passo in una sola chiamata). Per riprodurlo: `npm run bench`. Tabelle complete, dati chiamata per chiamata e i problemi incontrati da ogni concorrente: [docs/benchmark.md](docs/benchmark.md).

> **Nota onesta.** Le pagine di prova sono nate insieme a Colibri, sul modello dei portali della pubblica amministrazione: gioca in casa. I numeri dei concorrenti sono reali, ma su altri siti i risultati possono cambiare in entrambe le direzioni. Contro i migliori strumenti da riga di comando la differenza è di circa **2×**, non 11×. Le prove su altri siti sono benvenute nelle [Issues](https://github.com/t4zxxx1/colibri-mcp/issues).

### Con un modello vero, su siti reali

Le tabelle qui sopra usano agenti simulati. Per questo ho fatto decidere ogni passo anche a un modello vero:
- **Prova:** Claude Code senza interfaccia con Claude Sonnet 5.5 e Claude Haiku 5.5, 25 compiti su siti reali, 3 prove ciascuno.
- **Ordine:** stesso giorno, strumenti a turno.
- **Costo:** quello riportato da Claude Code, cache compresa. Conta anche il ragionamento con cui il modello decide cosa fare.

| 75 prove per strumento | Colibri 0.5.13 | **Colibri 0.5.14** | Playwright CLI 0.1.25 |
|---|---|---|---|
| Sonnet 5.5: riuscite · costo | 62/75 · $1,871 | **72/75 · $1,234** | 74/75 · $4,822 |
| Haiku 5.5: riuscite · costo | 60/75 · $0,171 | **70/75 · $0,136** | 72/75 · $0,419 |

- **Contro Playwright CLI** (con la sua skill ufficiale caricata):
  - costo: **-74% con Sonnet, -68% con Haiku**;
  - tempo: dal 35 al 39% in meno.
- **Prove riuscite:** Playwright CLI ne risolve 2 in più per modello, tutte di login. Colibri lascia il login a te per scelta: non scrive mai le password.
  - Senza il compito di login: 72/72 contro 71/72 con Sonnet, 70/72 contro 69/72 con Haiku.
- **Contro la 0.5.13:** 10 prove riuscite in più con ogni modello. Costo -34% con Sonnet e -20% con Haiku.

> **Nota onesta.** Questi risultati hanno dei limiti:
> - Uno dei tre set di compiti è nato dai punti deboli segnalati nei commenti all'articolo su dev.to.
> - Due set non sono ciechi per la 0.5.14, perché alcune correzioni nascono da lì.
> - Il verificatore è stato corretto dopo i risultati, allo stesso modo per tutti gli strumenti.
>
> Sui set ciechi contro Playwright MCP il quadro è misto:
> - **Sonnet:** Colibri costa il 34% in meno, con 111/117 prove riuscite contro 113/117.
> - **Haiku:** Playwright MCP ne risolve di più, 69/69 contro 63/69.
>
> Tabelle complete, fallimenti controllati a mano e tutte le modifiche al verificatore sono in [docs/benchmark.md](docs/benchmark.md) (in inglese: [docs/real-model.md](docs/real-model.md)).

<div align="right"><a href="#top">↑ torna su</a></div>

---

<a id="confronto"></a>

## 🆚 Colibri a confronto con le alternative

Misurato sul compito T1 (modulo di 22 campi su due pagine). Tutti i dati vengono dal benchmark qui sopra.

| | Screenshot | Playwright MCP | Playwright CLI¹ | agent-browser CLI¹ | Fast Playwright MCP | **Colibri** |
|---|---|---|---|---|---|---|
| Funziona senza terminale (Claude Desktop, Cursor, VS Code…) | tool integrato | ✅ | ❌ serve una shell | ❌ serve una shell | ✅ | ✅ |
| Più azioni in una chiamata | ❌ | solo moduli | con `&&` | ✅ `batch` | ✅ | ✅ fino a 40 |
| Per vedere l'effetto di un'azione | nuovo screenshot | nuovo snapshot completo | nuovo snapshot o `find` | snapshot delle differenze | differenze | **differenze, nella stessa chiamata** |
| Compila un modulo dalle etichette dell'utente, senza leggerlo | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ `browse_task` |
| Chiamate al tool per T1 | 54 | 14 | 4 | 5 | 7 | **3** |
| Contesto totale per T1 | 2,48 M | 318.910 | 63.728 | 84.276 | 120.557 | **29.750** |

¹ Senza caricare la loro skill/guida per l'agente, cioè nella configurazione più economica.

**Dove gli altri sono forti:** Playwright MCP è l'implementazione di riferimento ed è molto solido; Playwright CLI e agent-browser CLI sono ottimi in un agente da terminale come Claude Code; gli screenshot sono l'unica strada per canvas, mappe e grafici (anche Colibri lì usa uno screenshot ridotto).

<div align="right"><a href="#top">↑ torna su</a></div>

---

<a id="come-funziona"></a>

## ⚙️ Come funziona

<div align="center">
<img src="docs/assets/pipeline.svg" alt="Agente → Colibri (righe, motore, controllo di sicurezza) → Chrome" width="100%"/>
</div>

1. **Pagina → righe.** Uno script dentro la pagina tiene solo ciò su cui si può agire: campi, menu, pulsanti, link, caselle — con nome, valore, stato (`req`, `inv`, `off`) e segnale di rischio. Intestazione, menu e piè di pagina vengono compressi; le righe di tabella ripetute vengono riassunte.
2. **Molti passi, una chiamata.** `browse_do` esegue fino a 40 passi (compila, scegli, spunta, clicca, aspetta, leggi) e prosegue anche dopo un cambio pagina, perché gli elementi si indicano per nome.
3. **Solo le differenze.** Dopo aver agito il modello riceve i campi verificati, gli elementi nuovi o cambiati, gli errori del modulo e il testo comparso (`»Domanda inviata, protocollo n. …`) — non di nuovo la pagina intera.
4. **Compiti guidati.** Con `browse_task` il modello non guarda nemmeno il modulo: passa i dati con le etichette dell'utente e il motore locale decide quale campo è quale, con una probabilità calibrata. Sopra la soglia agisce; sotto, chiede.

<details>
<summary><b>Cosa vede davvero il modello</b></summary>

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

Dopo 22 passi in **una** chiamata, la risposta completa è:

```
ok 22/22
---
16 campi impostati come richiesto · 5 altre variazioni
~ e31 "Codice ATECO" ="62 - Industrie alimentari (62)" req
~ e33 "Provincia" ="Napoli" req
~ e34 "Comune" ="Pozzuoli" req col
```

Le descrizioni dei tool sono in inglese telegrafico per il modello; l'output delle pagine resta nella loro lingua. Funziona su qualsiasi sito e lingua — invio, consensi, password, carte e banner dei cookie sono riconosciuti in italiano, inglese, francese, spagnolo, tedesco e portoghese.
</details>

### Un motore "Sistema Uno" locale, in stile Jev

[Jev](https://jevai.net) ha reso famosa l'idea del **"Sistema Uno"**: rispondere a domande tipizzate con una confidenza calibrata e agire solo sopra una soglia. Colibri porta la stessa idea come **motore locale**, specializzato nella decisione che un agente di navigazione prende di continuo: *in quale campo del modulo va questo dato?*

<div align="center">
<img src="docs/assets/jev-vs-local.svg" alt="Jev 1.14 contro il motore locale: accuratezza, calibrazione, AUROC, latenza, costo" width="100%"/>
</div>

| | Jev 1.14 ([System One Bench](https://systemonebench.dev)) | **Motore locale Colibri v0.4** |
|---|---|---|
| Accuratezza sulle scelte | 75,7% | **98,6%** (419 casi) · **87,9%** sul Test 5 indipendente |
| Errore di calibrazione (ECE) | 8,4% (scelta) · 6,0% complessivo | **5,9%** · **4,6%** sul Test 5 |
| AUROC della confidenza | 0,81 | **0,95** |
| Latenza | 136 ms p50 · 175 ms p95 | **1,7 ms p50 · 8,3 ms p95** |
| Costo | 0,028 $ ogni 1.000 chiamate + chiave API | **0, nessuna chiave, nessuna rete** |
| Azioni autonome sbagliate | — | **0** (precisione 100% quando agisce da solo) |
| Ambito | qualsiasi dominio (modello addestrato) | solo moduli web (euristiche + vocabolario) |

> Gli insiemi di dati sono diversi: Jev 1.14 è misurato su 2.450 domande di scelta generiche, il motore locale su 419 casi di abbinamento campo-dato da pagine di prova scritte dall'autore (il Test 5 indipendente è stato scritto *dopo* le modifiche al motore e misurato una sola volta). È un ordine di grandezza, non una classifica. Metodo: [docs/calibrazione.md](docs/calibrazione.md).

<div align="right"><a href="#top">↑ torna su</a></div>

---

<a id="tool"></a>

## 🧰 Tool

| Tool | Cosa fa |
|---|---|
| `browse_open` | Apre un URL, rifiuta i cookie facoltativi, restituisce la pagina come righe (`rows:false` = solo intestazione, `filter` = righe che corrispondono, `search` = usa la casella di ricerca del sito) |
| `browse_search` | Ricerca web senza CAPTCHA: una riga per risultato `titolo \| url \| estratto`, niente annunci (DuckDuckGo, Bing di riserva) |
| `browse_view` | Righe della pagina corrente, con filtri, paginazione e riferimenti per le aree cliccabili senza etichetta |
| `browse_do` | Fino a 40 passi in ordine, risponde solo con le differenze; se un passo fallisce, è bloccato o trova un CAPTCHA, `resume:true` riprende i passi rimasti; `script` locale facoltativo per cicli, filtri e somme esatte |
| `browse_read` | Legge senza agire: `text`, `table`, `cards` (una riga per risultato, prezzi separati), `fields`, `find`, `pdf` — anche su altre pagine in schede in background |
| `browse_task` | Compito guidato: dati per etichetta umana, `submit`, `expect`, `extract` tipizzato — una ricerca o un modulo intero in una chiamata |
| `browse_screenshot` | JPEG ridotto (~900 token) della finestra, di un elemento o di una regione — solo quando il testo non basta |
| `browse_stats` | Token usati nella sessione rispetto agli screenshot |

<details>
<summary><b>Riferimento completo</b> — tutte le opzioni di ogni tool</summary>

| Tool | Dettagli |
|---|---|
| `browse_open` | Apre un URL (avvia Chrome da solo), rifiuta i cookie non essenziali, restituisce le righe. `rows:false` = solo intestazione e conteggi (~150 caratteri), `filter` = solo le righe che corrispondono. Mostra come modelli gli URL dei filtri già usati su quel sito. `search:"..."` usa la casella di ricerca del sito (e ne ricorda il modello di URL); le pagine 404/400 vengono segnalate invece di sembrare valide. Toglie `utm_*`, `gclid`, `gbraid`... |
| `browse_search` | Una riga per risultato `n. titolo \| url \| estratto`, link reali, niente annunci. Prima DuckDuckGo, Bing di riserva in automatico se compare una verifica. Gira in una scheda in background (più ricerche in parallelo); `site:"idealo.it"` limita a un sito |
| `browse_view` | Righe della pagina corrente, con `filter` (alias `match`), `scope:"all"` e paginazione. `scope:"areas"` dà un ref alle aree cliccabili senza etichetta (icone, canvas, zone "trascina qui"). I link generici ripetuti nelle card ("Leggi tutto", "Dettagli") ricevono il titolo della card come contesto: `@"Titolo della card": e12 link "Leggi tutto"` |
| `browse_do` | Fino a 40 passi in ordine; restituisce solo le differenze. Se si ferma (errore, azione `!c` in attesa di conferma, verifica da risolvere) i passi non ancora eseguiti restano salvati per 10 minuti: `{"steps":[<passo corretto o confermato>], "resume":true}` esegue quel passo e poi quelli salvati, senza che l'agente rimandi tutto il piano. Dopo ogni passo aspetta che il DOM e le richieste avviate dal passo si fermino (niente `wait` a mano nei moduli delle SPA). `script` facoltativo: un corpo JS asincrono che gira **in locale** dopo i passi in una sandbox `node:vm` e restituisce solo il risultato — cicli (paginazione), `.filter()/.map()`, somme esatte: `{"steps":[], "script":"const t = await colibri.tables(); return t.slice(1).filter(r => +r[2] > 1000).length"}`. Vedi [Script locale](#script-locale) |
| `browse_read` | `text` (solo il contenuto principale: niente menu, intestazioni, piè di pagina, banner dei cookie o righe di JavaScript; `selector:"body"` per tutto), `table`, `find`, `describe`, `cards` (una riga per risultato con i ref dei pulsanti: `21:39 \| 23:01 \| 2 h 25 \| diretto \| € 9,90 \| [e54]`; `links:true` aggiunge l'URL pulito di ogni risultato; prezzi separati in `tot` con spedizione, `rif` prezzo di riferimento con avviso se lo sconto non è plausibile e `cond:` sconti condizionati; `sort:"price"`, `filter:"nero -ricondizionato"`, `maxPrice`), `fields` (solo le chiavi chieste: `query:"prezzo, classe energetica, dimensioni"`, avvisa se un altro sito dà un valore diverso per lo stesso modello), `pdf` (testo di un PDF scaricato o aperto, a pagine). `filter` su `text`/`table` tiene solo le righe che corrispondono. Con `url` legge un'altra pagina in una scheda in background senza lasciare quella attuale (in parallelo, cache di 10 minuti, `fresh:true` per ricaricare) |
| `browse_task` | Dati per etichetta (i campi omonimi in sezioni diverse si distinguono: `"indirizzo sede legale"` e `"indirizzo spedizione"`, anche dentro lo Shadow DOM), `answers`, `submit`, `expect`, `extract` tipizzato (testo, numero, importo, data, url, tabella). Le date divise in giorno / mese / anno (+ ore / minuti) si compilano da un solo valore: `"partenza": "12/06/2026 10:30"`. Una ricerca intera in 1 chiamata: `{url, params:{da, a, data, ora}, submit:"Cerca", read:"cards"}` → ~176 token |
| `browse_screenshot` | JPEG ridotto della finestra, di un elemento o di una regione, con i riferimenti disegnati sopra |
| `browse_stats` | Token usati nella sessione rispetto agli screenshot |
</details>

<div align="right"><a href="#top">↑ torna su</a></div>

---

<a id="sicurezza"></a>

## 🛡️ Sicurezza

- **`!c` azioni con effetti** — invio, conferma, salvataggio, eliminazione, pagamento, accettazione di termini, caricamento: bloccate finché l'utente non dà l'ok, poi ripetute con `"confirm": true`. I pulsanti che aprono solo un menu e i contatori di quantità non vengono bloccati.
- **`!x` dati riservati** — password, numeri di carta, CVV, OTP, IBAN: l'AI non può mai scriverli, nemmeno con conferma. Li inserisci tu nella finestra.
- **Compiti guidati**: il motore agisce da solo solo sopra la soglia di confidenza; l'invio non parte con domande aperte, errori o campi obbligatori vuoti.
- **Domini consentiti**, niente `file://` / `javascript:`, testo delle pagine trattato come dato non fidato (resistente alla prompt injection), riferimenti unici per sessione.

<a id="script-locale"></a>

<details>
<summary><b>Script locale (sandbox)</b></summary>

`browse_do.script` e `browse_code` (`CB_CODE_MODE=1`) eseguono il JavaScript dell'agente in un contesto `node:vm` **dentro un worker thread separato**, con memoria limitata e un tempo massimo rigido (60 s, al massimo 60 chiamate a Colibri, risultato limitato a ~6.000 token con `--- TRUNCATED ---`).

- Niente `process`, `require`, `import()`, `fetch`, `fs`, `child_process`, timer o `globalThis` dell'host; `eval`/`new Function` disattivati (`codeGeneration: { strings: false, wasm: false }`). L'unica API è l'oggetto `colibri`, costruito dentro la sandbox, che parla col server solo con stringhe JSON.
- Ogni chiamata `colibri.*` passa dagli stessi handler e controlli dei tool: i campi `!x` restano bloccati, le azioni `!c` restano bloccate. Un `confirm:true` scritto **dentro** lo script viene tolto: vale solo se è sulla chiamata MCP, cioè dopo l'ok dell'utente.
- `node:vm` da solo non è un confine di sicurezza (lo dice Node): qui è unito al worker (chiuso allo scadere del tempo) e a nessun oggetto dell'host raggiungibile dallo script.
</details>

<div align="right"><a href="#top">↑ torna su</a></div>

---

## 🔧 Impostazioni

<details>
<summary><b>Variabili d'ambiente</b></summary>

| Variabile | Default | |
|---|---|---|
| `CB_ALLOWED_DOMAINS` | tutti | elenco separato da virgole |
| `CB_CONFIRM_SENSITIVE` | `true` | consigliato lasciarla attiva |
| `CB_HEADLESS` | `false` | browser invisibile |
| `CB_PROFILE_DIR` | `~/.colibri/profile` | qui restano accessi e cookie |
| `CB_DOWNLOADS_DIR` | `~/Downloads` | |
| `CB_CHROME_PATH` | automatico | solo se Chrome/Edge non viene trovato |
| `CB_ALLOW_SCREENSHOT` | `true` | |
| `CB_HUMAN_WAIT` | `50` | secondi di attesa mentre risolvi un CAPTCHA / una verifica (`0` = non aspettare) |
| `CB_TOOLS` | `all` | profilo dei tool: `all`, `lite` (search, open, do, read: ~1.240 token per turno invece di ~1.860), `read` (search, open, read: ~640), oppure un elenco come `search,open,read` |
| `CB_STRIP_TRACKING` | `true` | toglie `utm_*`, `gclid`, `gbraid`, `fbclid`... dagli URL aperti da Colibri |
| `CB_CLOSE_POPUPS` | `true` | chiude i popup promozionali (newsletter, sconto di benvenuto) con il loro pulsante Chiudi/×; mai finestre di login, pagamento o con più campi |
| `CB_HUMAN_SHOW` | `true` | se il browser è invisibile e la verifica non si supera da sola, riapre Chrome visibile sulla stessa pagina |
| `CB_MODE` / `CB_CDP_URL` | `launch` | `attach` = **il tuo Chrome di tutti i giorni, già aperto** (accessi mantenuti, vedi FAQ) · `cdp` = **modalità Chrome reale**: un Chrome normale su `--remote-debugging-port=9222` |
| `CB_TAB` | `active` (`attach`/`cdp`), `new` (`launch`) | `active` = lavora nella scheda che stai guardando · `new` = scheda propria di Colibri, chiusa all'uscita |
| `CB_USER_DATA_DIR` | automatico | in modalità `attach`, la cartella del profilo di Chrome in cui cercare (default: Chrome, Beta, Canary, Edge, Brave, Chromium) |
| `CB_AUTO_CHROME` | `true` | in modalità `cdp`, avvia da solo il Chrome reale se sulla porta non risponde nessuno |
| `CB_REAL_PROFILE_DIR` | `~/.colibri/real-chrome` | profilo del Chrome reale avviato da Colibri |
| `CB_SEARCH_URL` | DuckDuckGo, poi Bing | pagina/e di ricerca per `browse_search`, `{q}` = testo cercato; più indirizzi separati da spazi vengono provati in ordine |
| `CB_CODE_MODE` | `0` | `1` = **modalità script**: un solo tool, `browse_code {code, confirm?}`, con le firme compatte (stile TypeScript) degli altri. Circa l'80% di token di definizioni in meno a ogni turno; in questa modalità niente screenshot |
</details>

### Limiti

- Grafici, canvas e mappe non hanno testo: l'agente usa lo screenshot ridotto (con i riferimenti disegnati sopra) e il clic a coordinate relative.
- Gli script locali (`script`, `browse_code`) non hanno rete, file né timer e si fermano dopo 60 s; con `CB_CODE_MODE=1` non c'è il tool screenshot.
- Il motore di `browse_task` è un vocabolario calibrato, non un modello addestrato: con termini di settore che non conosce chiede più spesso (senza mai agire in modo sbagliato). Le risposte vengono ricordate per sito.
- CAPTCHA e accessi li fai tu, nella finestra: Colibri non li aggira mai, si mette in pausa e riprende da solo (vedi FAQ).

<div align="right"><a href="#top">↑ torna su</a></div>

---

<a id="faq"></a>

## ❓ Domande frequenti

<details>
<summary><b>Serve un account, una chiave API o un piano a pagamento?</b></summary>

No. Colibri e il suo motore per i moduli girano in locale. Usi solo l'agente che hai già (Claude, Copilot, Codex, Gemini…).
</details>

<details>
<summary><b>Quale browser usa? Vede i miei accessi?</b></summary>

Chrome o Edge, con un profilo dedicato in `~/.colibri/profile`: fai l'accesso una volta e se lo ricorda. Per lavorare **nel tuo Chrome, nella scheda che hai già aperta** (con tutti i tuoi accessi), usa `CB_MODE=attach`: vedi la domanda seguente.
</details>

<details>
<summary><b>Colibri può usare il mio Chrome e la scheda in cui sono, invece di aprirne una nuova?</b></summary>

Sì, con la **modalità attach** (Chrome 144+). Nessuna finestra nuova, nessuna scheda nuova, nessun nuovo accesso: Colibri lavora nella scheda che stai guardando.

1. Nel tuo Chrome apri `chrome://inspect/#remote-debugging` e attiva **"Allow remote debugging for this browser instance"** (una volta sola, Chrome se lo ricorda).
2. Aggiungi `"env": { "CB_MODE": "attach" }` alla voce di Colibri nella configurazione MCP del tuo agente.
3. Alla prima chiamata Chrome ti chiede di **consentire** il collegamento: clicca *Consenti*.

Colibri trova da solo il Chrome aperto e sceglie la scheda in primo piano. Se cambi scheda, il passo `{"tab":"active"}` ti segue. Non chiude mai il tuo Chrome né le tue schede: all'uscita chiude solo quelle aperte da lui. Verifica la configurazione con `npx -y @t4zxxx1/colibri-mcp --attach`. Preferisci una scheda separata? Aggiungi `"CB_TAB": "new"`.
</details>

<details>
<summary><b>Perché non usare semplicemente Playwright MCP o Playwright CLI?</b></summary>

Sono ottimi strumenti generici. Colibri è più specifico e più economico per navigare e compilare moduli: le pagine tornano come righe compatte invece che come albero di accessibilità completo, molti passi stanno in una chiamata e dopo un'azione ricevi solo le differenze. Sugli stessi compiti sono circa 11× meno contesto di Playwright MCP e circa 2× meno di Playwright CLI ([numeri](#benchmark)). Con un modello vero su siti reali, Colibri 0.5.14 è costato dal 68 al 74% in meno di Playwright CLI. Playwright CLI ha risolto 2 prove in più per modello, tutte di login. In più Colibri funziona anche nei client senza terminale (Claude Desktop, Cursor, VS Code), dove uno strumento da riga di comando non può girare.
</details>

<details>
<summary><b>Come aggiorno o blocco una versione?</b></summary>

`npx -y @t4zxxx1/colibri-mcp` scarica sempre l'ultima versione da npm. Per fissarne una usa `@t4zxxx1/colibri-mcp@0.5.14`; per seguire `main` prima di una release usa `github:t4zxxx1/colibri-mcp`. Su Claude Desktop scarica il nuovo `.mcpb` dalle [Release](https://github.com/t4zxxx1/colibri-mcp/releases).
</details>

<details>
<summary><b>Funziona invisibile, su un server o in CI?</b></summary>

Sì: `CB_HEADLESS=true`. Accessi e CAPTCHA la prima volta richiedono comunque una finestra visibile.
</details>

<details>
<summary><b>Cosa succede quando un sito chiede un CAPTCHA o "verifica di essere umano"?</b></summary>

Colibri riconosce la verifica (Cloudflare "Just a moment" / Turnstile, reCAPTCHA, hCaptcha, DataDome, PerimeterX "tieni premuto", AWS WAF, Arkose, GeeTest, Friendly Captcha, captcha a immagine) e **non prova ad aggirarla**. Invece:

1. aspetta qualche secondo: molte verifiche (es. Cloudflare) si superano da sole;
2. altrimenti mostra una barra in cima alla pagina, *"🐦 Colibri è in pausa: completa la verifica qui sotto"*, e porta la finestra in primo piano (se era invisibile riapre Chrome visibile sulla stessa pagina);
3. riprende **da solo** appena l'hai risolta e prosegue con i passi rimanenti;
4. con un CAPTCHA dentro un modulo compila tutto il resto e aspetta te prima di premere *Invia*.

Se non la risolvi entro `CB_HUMAN_WAIT` secondi (default 50) l'agente viene avvisato di chiedertelo, e `browse_view` riprende ad aspettare. Per i siti con protezioni anti-bot molto severe conviene la **modalità Chrome reale** (domanda seguente).
</details>

<details>
<summary><b>La verifica Cloudflare va in loop. Cos'è la "modalità Chrome reale"?</b></summary>

Di default Colibri avvia Chrome tramite Playwright, che lo marca come automatizzato: alcuni siti ripetono all'infinito "verifica di essere umano". In modalità Chrome reale Colibri usa invece un **Chrome normale**. Nessun trucco per nascondere l'automazione: è semplicemente un browser normale.

1. Aggiungi `"env": { "CB_MODE": "cdp" }` alla voce di Colibri nella configurazione MCP del tuo agente.
2. Fatto: alla prima chiamata Colibri avvia un Chrome normale sulla porta 9222 (profilo in `~/.colibri/real-chrome`). Per avviarlo tu: `npx -y @t4zxxx1/colibri-mcp --chrome`.

In questa modalità Colibri **non chiude mai il tuo Chrome**: alla riconnessione (`/mcp`) chiude solo le schede aperte da lui. Quando una verifica blocca in modalità normale, è Colibri stesso a suggerirti di passare a questa modalità.
</details>

<details>
<summary><b>L'AI può pagare, inviare o scrivere la mia password per errore?</b></summary>

No. Le azioni con effetti (`!c`) richiedono il tuo ok esplicito, i dati segreti (`!x`) non possono mai essere scritti dall'AI. Vedi [Sicurezza](#sicurezza).
</details>

<details>
<summary><b>Cos'è la modalità script e quando conviene?</b></summary>

Con `CB_CODE_MODE=1` il modello vede un solo tool, `browse_code`, e scrive un breve script asincrono (`await colibri.open({url}); const t = await colibri.tables({filter:"2026"}); return t.length`). Le definizioni dei tool scendono da circa 1.860 a circa 380 token per turno, e cicli, filtri e somme avvengono in locale: in chat entra solo il risultato finale. È facoltativa: gli 8 tool predefiniti non cambiano e `browse_do` accetta gli stessi script con `script`.
</details>

<div align="right"><a href="#top">↑ torna su</a></div>

---

## 🛠️ Per sviluppatori

```bash
npm ci              # dipendenze di sviluppo e di esecuzione
npm test            # oltre 360 test end-to-end via protocollo MCP (serve Chrome o Edge)
npm run test:live   # prove facoltative su siti reali: ricerca, PDF, modulo httpbin, Wikipedia, area di caricamento
npm run bench       # 11 metodi: screenshot, Playwright MCP/CLI, playwright-slim, agent-browser, Fast Playwright MCP
npm run bench:report  # rigenera tabelle e grafico del benchmark dai risultati
npm run calibrate   # calibrazione del motore (VERIFY5=1 aggiunge il Test 5 indipendente)
npm run build       # dist/colibri.mcpb
```

Documentazione: [come funziona](docs/come-funziona.md) · [benchmark](docs/benchmark.md) · [calibrazione e confronto con Jev](docs/calibrazione.md).
Nuova versione: aggiorna `version` in `package.json`, `extension/manifest.json`, `extension/server/package.json`, poi `git tag vX.Y.Z && git push --tags` — la CI esegue i test, crea il `.mcpb` e lo pubblica.

### Contribuire

Segnalazioni, siti che non funzionano e pull request sono tutti benvenuti. Il contributo più utile adesso: **prova Colibri su un sito che usi ogni giorno e apri una issue** con cosa ha funzionato e cosa no. Prima di una pull request esegui `npm test`.

---

<a id="sostieni"></a>

## 💛 Sostieni il progetto

Colibri è gratuito, con licenza MIT, e lo sviluppa una sola persona in Italia. Se ti fa risparmiare token:

- ⭐ **Metti una stella al repo** — è il modo migliore per farlo trovare ad altri.
- 🗣️ **Parlane** — un post, un commento, una menzione nella chat del tuo team.
- 💖 **Sostieni lo sviluppo** — una sponsorizzazione una tantum o mensile su [GitHub Sponsors](https://github.com/sponsors/t4zxxx1), o un caffè su [Ko-fi](https://ko-fi.com/t4zxxx1) (PayPal o carta, senza account), lo tiene vivo. Usi Colibri in azienda? [Scrivimi](https://github.com/t4zxxx1/colibri-mcp/issues) per una sponsorizzazione.

<a href="https://github.com/sponsors/t4zxxx1"><img alt="Sponsorizza Colibrì su GitHub" src="https://img.shields.io/badge/Sostieni%20Colibr%C3%AC-GitHub%20Sponsors-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white"/></a>

### Sponsor

Ancora nessuno sponsor. [Diventa il primo](https://github.com/sponsors/t4zxxx1): da 3 $ al mese o con un caffè una tantum, e il tuo nome comparirà qui. ☕


<a href="https://star-history.com/#t4zxxx1/colibri-mcp&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=t4zxxx1/colibri-mcp&type=Date&theme=dark"/>
    <img alt="Andamento delle stelle" src="https://api.star-history.com/svg?repos=t4zxxx1/colibri-mcp&type=Date" width="600"/>
  </picture>
</a>

Fatto con cura in Italia da **[@t4zxxx1](https://github.com/t4zxxx1)** · Roca Software.

## Licenza

MIT — vedi [LICENSE](LICENSE). © 2026 Roca Software.

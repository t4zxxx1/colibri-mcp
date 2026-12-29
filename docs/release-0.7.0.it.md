# Colibri 0.7.0

**La tua AI conosce il web. Con Colibri 0.7.0 lo usa: 479 risposte esatte su 480 con Sonnet 5.5, a un costo fino al 39% più basso di Browser Use e Playwright MCP.**

[English](release-0.7.0.md) · 01 [Introduzione](#introduzione) · 02 [Benchmark](#benchmark) · 03 [Le novità](#le-novità) · 04 [Sicurezza](#sicurezza) · 05 [Disponibilità](#disponibilità) · 06 [Metodo e risultati completi](#metodo-e-risultati-completi)

[![Colibri](assets/demo-0.6.0-it.gif)](assets/colibri-0.6.0-it.mp4)

## Introduzione

Chiedi a un'AI senza browser la lampada disponibile più economica, e ti spiega come cercarla. Con Colibri apre il negozio, filtra, confronta e torna con la lampada.

Dalle un modulo e lo compila. Chiedile di una bolletta e la legge sul sito dove hai già fatto l'accesso. Prima di inviare, pagare o eliminare, ti chiede l'ok.

Colibri è un server MCP gratuito e open source. Gira sul tuo computer, nel tuo Chrome, con l'agente AI che usi già. Legge le pagine come testo compatto invece che come screenshot, così il modello ha meno da elaborare e tu meno da pagare.

![Colibri 0.7.0](assets/results-0.7.0.it.svg)

## Benchmark

Con Sonnet 5.5 Colibri ha fatto **un solo errore in 480 prove**. Browser Use 23, Playwright MCP 12. È stato anche il più economico e il più veloce per tempo mediano, sia su tutti i compiti sia sui soli siti reali.

![Costo di 1.000 risposte esatte](assets/cost-0.7.0.it.svg)

### Sonnet 5.5

| | Colibri 0.7 | Browser Use 1.0.12 | Playwright MCP 0.0.88 |
|---|---|---|---|
| **Tutti i 240 compiti**: risposte esatte | **479/480 (99,8%)** | 457/480 (95,2%) | 468/480 (97,5%) |
| Costo di 1.000 risposte esatte | **24,51 $** | 38,91 $ | 39,99 $ |
| Tempo mediano | **10,9 s** | 12,1 s | 12,9 s |
| **Solo siti reali**: risposte esatte | **239/240 (99,6%)** | 225/240 (93,8%) | 236/240 (98,3%) |
| Costo di 1.000 risposte esatte | **21,41 $** | 29,94 $ | 28,96 $ |
| Tempo mediano | **8,6 s** | 10,2 s | 10,1 s |

Con Sonnet 5.5 Colibri ha superato tutti i criteri fissati in anticipo, contro entrambi gli strumenti, su tutti i compiti e sui siti reali.

Con Haiku 5.5 ogni risposta esatta è costata il 23% in meno che con Browser Use e il 36% in meno che con Playwright MCP. [Risultati completi con entrambi i modelli](#metodo-e-risultati-completi).

## Le novità

**Tabelle intere, in una sola lettura.** Le tabelle fino a 400 righe arrivano complete. Una tabella di 245 righe che richiedeva sette letture ora ne richiede una.

**Dritto alla sezione giusta.** La tua AI può indicare un titolo e leggere solo quello che c'è sotto, invece di cercare in una pagina lunga.

**Elenchi che ti dicono se c'è dell'altro.** Se una pagina mostra 8 righe su 45, o nasconde il resto dietro "Mostra tutto", Colibri lo dice.

**Le pagine enormi si aprono in fretta.** Un manuale con oltre 52.000 elementi restava bloccato per più di un minuto. Ora si apre in meno di 3 secondi.

**Popup più discreti.** Le finestre di newsletter e sconti vengono nascoste senza premere i loro pulsanti, così il sito non viene avvisato.

**Elenchi completi su Linux.** Gli elenchi lunghi che si caricano scorrendo ora vengono letti per intero anche quando Chrome gira senza finestra, e i clic sono più rapidi.

L'elenco completo è nel [changelog](../CHANGELOG.md) (in inglese).

## Sicurezza

- Inviare, pagare, eliminare e accettare condizioni aspettano il tuo ok.
- L'AI non scrive mai password, numeri di carta o codici usa e getta. Lo fai tu, nella finestra del browser.
- Mentre Colibri controlla un testo nascosto, non invia nulla al sito.
- Colibri non aggira i CAPTCHA. Si ferma, li risolvi tu, e poi riprende.

## Disponibilità

Colibri 0.7.0 è gratuito e open source, con licenza MIT. Servono Node.js 18 o successivo e Chrome o Edge. Nessun account e nessuna chiave API.

```bash
claude mcp add colibri -- npx -y @t4zxxx1/colibri-mcp
```

Funziona con Claude Code, Claude Desktop, Codex, Copilot, Gemini CLI, VS Code, Cursor, Cline, Windsurf e altri client MCP: [guida all'installazione](../README.it.md#installazione).

[Guarda il video (36 s)](assets/colibri-0.6.0-it.mp4) · [Segnala un problema](https://github.com/t4zxxx1/colibri-mcp/issues)

## Metodo e risultati completi

### Entrambi i modelli

| | Colibri 0.7 | Browser Use 1.0.12 | Playwright MCP 0.0.88 |
|---|---|---|---|
| **Sonnet 5.5**, tutti i compiti: risposte esatte | **479/480** | 457/480 | 468/480 |
| Costo di 1.000 risposte esatte | **24,51 $** | 38,91 $ | 39,99 $ |
| **Haiku 5.5**, tutti i compiti: risposte esatte | 441/480 | **445/480** | **445/480** |
| Costo di 1.000 risposte esatte | **2,65 $** | 3,45 $ | 4,17 $ |
| Tempo mediano | **11,4 s** | 12,2 s | 13,9 s |
| **Haiku 5.5**, solo siti reali: risposte esatte | 204/240 | 213/240 | **215/240** |
| Costo di 1.000 risposte esatte | **2,80 $** | 3,25 $ | 3,59 $ |

Con Haiku 5.5 Colibri ha superato i criteri di costo e di tempo su tutti i compiti, ma non quello sulle risposte esatte: non si poteva escludere un calo di oltre 3 punti. Secondo le nostre regole, quindi, non c'è un vantaggio complessivo su entrambi i modelli. I risultati con Sonnet 5.5 valgono da soli.

### Come abbiamo misurato

- **Chi l'ha fatto:** l'autore di Colibri, quindi va letto come un benchmark di parte. I [dati di ogni sessione](benchmark-0.7.0-sessions.csv) sono pubblici.
- **Versione:** le prove usano una versione preliminare della 0.7. Dopo abbiamo migliorato la lettura delle celle delle tabelle e dei messaggi di caricamento e aggiunto la correzione per Linux. Abbiamo poi rifatto 1.314 letture di prove precedenti sulle pagine registrate, prima e dopo le modifiche alla lettura: nessun dato perso. Il confronto non è stato ripetuto.
- **Compiti:** 120 su pagine sintetiche costruite da noi e 120 su pagine di 24 siti reali, registrate e riprodotte offline perché ogni strumento vedesse la stessa pagina. I compiti erano nuovi e il codice di Colibri era congelato.
- **Prove:** 3 strumenti × 2 modelli × 2 ripetizioni × 240 compiti = 2.880 sessioni, in ordine a rotazione, con lo stesso prompt e Claude Code 2.1.352. Nessuna sessione esclusa.
- **Esatta** vuol dire che ogni elemento e ogni valore coincidono, senza niente in meno e niente in più.
- **Costo:** la stima di Claude Code a prezzi di listino. Le sessioni fallite contano.
- **Criteri**, scritti prima della prova: almeno l'8% in meno per risposta esatta; un calo di oltre 3 punti nelle risposte esatte escluso con il 95% di confidenza; tempo al 95° percentile al massimo più lungo del 10%; nessuna richiesta vietata.
- **Cache del prompt:** quasi tutte le sessioni avevano la cache già calda. Senza la cache del primo turno, il risparmio su Browser Use è del 16% con Sonnet e del 10% con Haiku (6% e 1% sui siti reali). Su Playwright MCP è del 44% e del 39%.
- **Elenchi che si caricano scorrendo**, su pagine costruite da noi: 39 prove risolte su 40 con Colibri, 26 con Browser Use, 28 con Playwright MCP.
- **Una prova precedente** di 2.160 sessioni, su un'altra versione preliminare della 0.7 e altri compiti, ha dato un quadro simile. Sonnet: 356 risposte esatte su 360, contro 347 e 351, a un costo del 37-38% più basso. Haiku: 345, contro 348 e 345, a un costo del 27-41% più basso.
- **Modelli:** provato con modelli Claude. Colibri funziona con qualsiasi client MCP; per gli altri modelli non abbiamo ancora numeri.

<details>
<summary><b>Buono a sapersi</b></summary>

- Grafici, canvas e mappe non hanno testo: l'agente usa lo screenshot ridotto, con i riferimenti disegnati sopra, e il clic a coordinate relative.
- Se un valore compare solo dopo aver inviato qualcosa al sito, Colibri lo lascia vuoto e lo dice.
- Sulle pagine che vietano il riuso (`no-store`), ometti `url` per leggere la scheda aperta.
- Una riga che si aggiunge a un elenco circa mezzo secondo o più dopo che la pagina si è fermata può non essere letta, senza avviso.
- Una pagina bloccata in uno script senza fine rende inutilizzabile la sua scheda finché non riavvii Colibri.
- Gli script locali (`script`, `browse_code`) non hanno rete, file né timer e si fermano dopo 60 s.
</details>

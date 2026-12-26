# Colibri 0.6.0

**La tua AI conosce il web. Con Colibri 0.6.0 lo usa: più risposte esatte di Browser Use e Playwright MCP, a un costo fino al 40% più basso e in meno tempo.**

[English](release-0.6.0.md) · 01 [Introduzione](#introduzione) · 02 [Benchmark](#benchmark) · 03 [Lavorare con la 0.6.0](#lavorare-con-la-060) · 04 [Sicurezza](#sicurezza) · 05 [Disponibilità](#disponibilità) · 06 [Metodo e limiti](#metodo-e-limiti)

[![Colibri 0.6.0](assets/demo-0.6.0-it.gif)](assets/colibri-0.6.0-it.mp4)

## Introduzione

Chiedi a un'AI senza browser la lampada disponibile più economica, e ti spiega come cercarla. Con Colibri apre il negozio, filtra, confronta e torna con la lampada.

Dalle un modulo e lo compila. Chiedile di una bolletta e la legge sul sito dove hai già fatto l'accesso. Prima di inviare, pagare o eliminare, ti chiede l'ok.

Colibri è un server MCP gratuito e open source. Gira sul tuo computer, nel tuo Chrome, con l'agente AI che usi già. Legge le pagine come testo compatto invece che come screenshot, così il modello ha meno da elaborare e tu meno da pagare.

![Colibri 0.6.0](assets/results-0.6.0.it.svg)

## Benchmark

In 2.160 sessioni Colibri è arrivato primo per risposte esatte, costo e tempo mediano, con entrambi i modelli. Con Haiku 5.5 ha fatto 11 errori, contro i 27 di Browser Use e i 32 di Playwright MCP.

![Costo di 1.000 risposte esatte](assets/cost-0.6.0.it.svg)

### Tutti i 120 compiti

| | Colibri 0.6.0 | Browser Use 1.0.12 | Playwright MCP 0.0.88 |
|---|---|---|---|
| **Sonnet 5.5**: risposte esatte | **353/360 (98,1%)** | 348/360 (96,7%) | 342/360 (95,0%) |
| Costo di 1.000 risposte esatte | **25,70 $** | 39,22 $ | 40,84 $ |
| Tempo mediano | **10,0 s** | 11,7 s | 12,6 s |
| **Haiku 5.5**: risposte esatte | **349/360 (96,9%)** | 333/360 (92,5%) | 328/360 (91,1%) |
| Costo di 1.000 risposte esatte | **2,64 $** | 3,66 $ | 4,42 $ |
| Tempo mediano | **12,1 s** | 12,6 s | 13,3 s |

Colibri ha superato tutti i criteri fissati in anticipo, contro entrambi gli strumenti e con entrambi i modelli.

Risultati sui soli siti reali, metodo e limiti: [sezione 06](#metodo-e-limiti).

## Lavorare con la 0.6.0

**Dati in ritardo.** Aspetta i prezzi e i testi che uno script disegna dopo il caricamento, anche dentro i componenti e i riquadri incorporati dello stesso sito.

**Meno vuoti senza spiegazione.** Se dopo il controllo un campo resta vuoto, la risposta dice quale campo e su quale pagina.

**Elenchi che tornano.** Due prodotti con lo stesso nome e lo stesso prezzo restano due prodotti. Una riga che resta sullo schermo da una pagina all'altra si conta una volta.

**Meno chiamate sprecate.** Varie chiamate che prima fallivano per la loro forma ora funzionano, e sfogliare elenchi lunghi è più rapido.

**Clic prudenti.** Se nessun pulsante ha il nome esatto richiesto, Colibri non clicca niente ed elenca i pulsanti della pagina.

L'elenco completo è nel [changelog](../CHANGELOG.md) (in inglese).

## Sicurezza

- Inviare, pagare, eliminare e accettare condizioni aspettano il tuo ok.
- L'AI non scrive mai password, numeri di carta o codici usa e getta. Lo fai tu, nella finestra del browser.
- Mentre Colibri controlla un testo nascosto, non invia nulla al sito.
- Colibri non aggira i CAPTCHA. Si ferma, li risolvi tu, e poi riprende.

## Disponibilità

Colibri 0.6.0 è gratuito e open source, con licenza MIT. Servono Node.js 18 o successivo e Chrome o Edge. Nessun account e nessuna chiave API.

```bash
claude mcp add colibri -- npx -y @t4zxxx1/colibri-mcp
```

Funziona con Claude Code, Claude Desktop, Codex, Copilot, Gemini CLI, VS Code, Cursor, Cline, Windsurf e altri client MCP: [guida all'installazione](../README.it.md#installazione).

[Guarda il video (36 s)](assets/colibri-0.6.0-it.mp4) · [Segnala un problema](https://github.com/t4zxxx1/colibri-mcp/issues)

## Metodo e limiti

### Solo i 60 compiti da siti reali

| | Colibri 0.6.0 | Browser Use 1.0.12 | Playwright MCP 0.0.88 |
|---|---|---|---|
| **Sonnet 5.5**: risposte esatte | 173/180 | **176/180** | 175/180 |
| Costo di 1.000 risposte esatte | **22,67 $** | 29,28 $ | 27,21 $ |
| **Haiku 5.5**: risposte esatte | **170/180** | 165/180 | 161/180 |
| Costo di 1.000 risposte esatte | **2,64 $** | 3,52 $ | 4,01 $ |

Colibri è stato il più economico con entrambi i modelli, e primo per risposte esatte con Haiku. Qui però non dichiariamo un vantaggio complessivo. Con Sonnet, Colibri ha dato tre risposte esatte in meno di Browser Use e due in meno di Playwright MCP. Lo scarto è piccolo, ma non possiamo escludere un calo reale oltre i 3 punti, che era il nostro limite.

### Cosa sapere prima di citare questi numeri

- **La cache del prompt aiuta Colibri.** Senza il vantaggio della cache al primo turno, il risparmio su Browser Use scende al 14% con Sonnet e al 17% con Haiku. Sui siti reali con Sonnet sparisce. Su Playwright MCP resta tra il 35 e il 43%.
- **Gli elenchi a scorrimento fanno la differenza.** Colibri ha risolto tutte le 30 prove sugli elenchi che si caricano scorrendo; quelle pagine sono nostre. Senza di esse, con Sonnet le risposte esatte sono 338 su 345 per Colibri e 339 per ciascuno degli altri.
- **Abbiamo guardato tutti i 18 errori di Colibri.** In ognuno i dati della pagina erano arrivati corretti al modello, che poi li ha scelti o copiati male. In tre casi Colibri ha contribuito, consegnando una tabella lunga a blocchi di 40 righe.

### Come abbiamo misurato

- **Chi l'ha fatto:** l'autore di Colibri, quindi va letto come un benchmark di parte. I [dati di ogni sessione](benchmark-0.6.0-sessions.csv) sono pubblici.
- **Compiti:** 60 su pagine sintetiche costruite da noi e 60 su pagine di 15 siti reali, registrate e riprodotte offline perché ogni strumento vedesse la stessa pagina. Nessuno strumento le aveva mai viste e il codice di Colibri era congelato.
- **Prove:** 3 strumenti × 2 modelli × 3 ripetizioni × 120 compiti = 2.160 sessioni, in ordine a rotazione, con lo stesso prompt e Claude Code 2.1.352. Nessuna sessione esclusa.
- **Esatta** vuol dire che ogni elemento e ogni valore coincidono, senza niente in meno e niente in più.
- **Costo:** la stima di Claude Code a prezzi di listino. Le sessioni fallite contano.
- **Criteri**, scritti prima della prova: almeno l'8% in meno per risposta esatta; un calo di oltre 3 punti nelle risposte esatte escluso con il 95% di confidenza; tempo al 95° percentile al massimo più lungo del 10%; nessuna richiesta vietata.
- **Abbiamo provato solo modelli Claude.** Colibri funziona con qualsiasi client MCP, ma non abbiamo numeri per altri modelli.

### Limiti noti

- Mentre controlla un testo nascosto Colibri non invia nulla al sito. Se un valore ne ha bisogno, resta vuoto e la risposta lo dice.
- Grafici, canvas e mappe non hanno testo: l'agente usa lo screenshot ridotto (con i riferimenti disegnati sopra) e il clic a coordinate relative.
- Gli script locali (`script`, `browse_code`) non hanno rete, file né timer e si fermano dopo 60 s; con `CB_CODE_MODE=1` non c'è il tool screenshot.
- Il motore di `browse_task` è un vocabolario calibrato, non un modello addestrato: con termini di settore che non conosce chiede più spesso (senza mai agire in modo sbagliato). Le risposte vengono ricordate per sito.
- CAPTCHA e accessi li fai tu, nella finestra: Colibri non li aggira mai, si mette in pausa e riprende da solo (vedi FAQ).
- Una riga che si aggiunge a un elenco già pieno, circa mezzo secondo o più dopo che la pagina si è fermata, può non essere letta, senza avviso.
- Sulle pagine che vietano il riuso (`no-store`), un valore chiesto con un POST in ritardo può mancare quando la pagina si rilegge dall'indirizzo. La risposta lo dice: ometti `url` per leggere la scheda aperta.
- Una pagina bloccata in uno script senza fine rende inutilizzabile la sua scheda finché non riavvii Colibri.
- Una chiamata tipica può durare un po' più che nella nostra precedente versione interna (0.5.33), perché aspetta i dati che arrivano tardi.

Stiamo già lavorando al filtro sulle righe delle tabelle, così il modello ha meno da scegliere a mano, e a descrizioni dei tool più leggere.

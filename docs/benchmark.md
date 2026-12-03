# Confronto con gli altri metodi

Undici modi di far usare un browser a un agente AI, misurati sugli stessi compiti e sulle stesse pagine. Tutti hanno completato tutti i compiti (verifica automatica dello stato finale: riepilogo letto, protocollo ricevuto, dati giusti).

Ultima misura completa: 2 dicembre 2026, Colibri 0.5.12, Windows 11, Chrome stabile. Per riprodurre: `npm ci && npm run bench` (serve Google Chrome installato), poi `node scripts/bench-report.mjs` rigenera tabelle e grafico. Risultati completi, chiamata per chiamata: [benchmark-results.json](benchmark-results.json).

## I metodi

| Metodo | Dove si usa | Come lavora nel benchmark |
|---|---|---|
| **Screenshot** | computer use, Claude in Chrome a screenshot | Un'azione per chiamata (clic a coordinate, digitazione, scorrimento) e uno screenshot 1280×800 dopo ognuna. Simulato con Playwright eseguendo davvero ogni azione. |
| **Playwright MCP** 0.0.83 (Microsoft) | Claude Desktop, Claude Code | Snapshot YAML della pagina quando servono riferimenti o risultati; `browser_fill_form` per più campi insieme. |
| **playwright-slim** 0.0.54-slim.1.10 | Claude Desktop, Claude Code | Proxy su Playwright MCP (ultima versione) con i tool raggruppati in 4 (`navigation`, `capture`, `interaction`, `control`) per pesare meno nelle definizioni. Stessa sequenza di Playwright MCP. |
| **Playwright CLI** 0.1.25 (Microsoft) | Claude Code (comandi nella shell) | Come chiede la sua skill: `snapshot` per i riferimenti, azioni per riferimento, `snapshot "main"` e `find` per leggere. Le azioni non restituiscono la pagina (finisce in un file). A favore del concorrente, più comandi sono concatenati con `&&` in **una sola** chiamata Bash. |
| **Playwright CLI senza guida** | idem | Stessa sequenza, ma l'agente conosce già i comandi e non carica la skill (circa 4.600 token in meno). |
| **Colibri** (questo progetto) | qualsiasi client MCP | Tabella compatta, passi in blocco, risposta con le sole differenze. |
| **Colibri, `browse_task`** | qualsiasi client MCP | Stesso server, ma l'agente passa i dati con le etichette dell'utente e il motore locale decide campi, menu, autocompletamenti e date (vedi [calibrazione.md](calibrazione.md)). In T1 la pagina non viene mai mostrata per intero; in T3 il nome del collegamento è quello della richiesta dell'utente ("apri l'elenco progetti"). |
| **agent-browser CLI** 0.41 (Vercel) | Claude Code (comandi nella shell) | Come chiede la sua skill: carica la guida `skills get core`, poi `batch` di comandi, `snapshot -i` (solo elementi interattivi), `snapshot -i --delta` per vedere solo i cambiamenti, `find` e `get text`. |
| **agent-browser CLI senza guida** | idem | Stessa sequenza, ma l'agente conosce già i comandi e non carica la guida (circa 9.600 token in meno). |
| **agent-browser MCP** 0.41, profilo `core` | Claude Desktop | La configurazione MCP predefinita. Il profilo `core` non contiene il comando in blocco, quindi un'azione per chiamata. |
| **Fast Playwright MCP** 0.2 | Claude Desktop, Claude Code | Catalogo adattivo (7 tool visibili), `browser_batch_execute` con snapshot disattivato e diff minimo, lettura limitata a `main`. |

Ogni concorrente è usato nel modo più efficiente che la sua documentazione suggerisce. Quando un passo fallisce, l'agente simulato fa ciò che farebbe un agente vero (legge l'errore, corregge, ripete i passi rimasti) e la chiamata in più viene contata.

**Non misurati sui compiti:** WebClaw (`webclaw-mcp` 0.10) richiede una sua estensione installata nel Chrome personale, quindi non entra in un benchmark automatico e isolato: misurate solo le definizioni (21 tool, 2.591 token). Stagehand e gli altri strumenti "ad azioni in linguaggio naturale" chiamano un secondo modello dentro ogni azione: i loro token non passano dal contesto dell'agente e non sono confrontabili con questo metodo.

## I compiti

- **T1 — Domanda su due pagine.** Rifiutare i cookie, compilare 22 campi (testo, numeri, date, 4 menu di cui uno dipendente dalla regione, autocompletamento del comune, scelta radio), spuntare le due dichiarazioni dopo la conferma dell'utente, passare alla pagina 2, leggere il riepilogo, inviare con conferma nella finestra modale, leggere il numero di protocollo.
- **T2 — Elenco → dettaglio.** In un elenco di 25 progetti aprire il dettaglio di PF-2026-115 e leggere la tabella delle edizioni.
- **T3 — Navigazione.** Dalla home (intestazione, menu e piè di pagina pesanti) aprire l'elenco progetti e leggere quanti sono.

## Risultati

Colonne: chiamate al tool; token restituiti dai tool; risposta singola più grande; contesto alla fine; contesto riletto in totale (somma su tutti i turni, è ciò che pesa di più su consumo e lentezza); token generati dal modello; tempo nel browser; tempo totale stimato.

<p align="center"><img src="assets/token-race.svg" alt="Contesto riletto in totale per il compito T1, undici metodi" width="100%"/></p>

### T1 — Domanda su due pagine

| Metodo | Chiamate | Token pagine | Max singola | Contesto finale | Riletto in totale | Generati | Browser | Totale |
|---|---|---|---|---|---|---|---|---|
| Screenshot | 54 | 74.304 | 1.366 | 83.725 | 2.480.688 | 3.071 | 19,9 s | 153,6 s |
| agent-browser MCP | 40 | 16.981 | 4.483 | 41.927 | 1.374.984 | 2.219 | 3,8 s | 102,3 s |
| Playwright MCP | 14 | 23.421 | 5.354 | 34.198 | 318.910 | 1.391 | 5,8 s | 51,5 s |
| playwright-slim | 15 | 23.455 | 5.354 | 31.504 | 290.040 | 1.510 | 5,5 s | 54,6 s |
| agent-browser CLI | 6 | 19.010 | 9.614 | 27.496 | 149.555 | 1.341 | 4,0 s | 36,8 s |
| Fast Playwright MCP | 7 | 13.622 | 5.283 | 22.631 | 120.557 | 1.748 | 15,3 s | 56,5 s |
| Playwright CLI | 5 | 13.175 | 5.465 | 20.387 | 92.872 | 803 | 16,0 s | 38,4 s |
| agent-browser CLI senza guida | 5 | 9.396 | 4.595 | 17.832 | 84.276 | 1.291 | 3,1 s | 33,6 s |
| Playwright CLI senza guida | 4 | 8.706 | 5.465 | 15.870 | 63.728 | 755 | 16,0 s | 36,1 s |
| **Colibri** | 4 | 1.108 | 628 | 8.553 | 39.427 | 734 | 4,3 s | 24,0 s |
| **Colibri, `browse_task`** | 3 | 612 | 309 | 7.874 | 29.750 | 551 | 4,9 s | 20,1 s |

### T2 — Elenco → dettaglio

| Metodo | Chiamate | Token pagine | Max singola | Contesto finale | Riletto in totale | Generati | Browser | Totale |
|---|---|---|---|---|---|---|---|---|
| Screenshot | 3 | 4.128 | 1.366 | 10.809 | 34.630 | 331 | 1,5 s | 13,1 s |
| agent-browser MCP | 5 | 7.627 | 7.266 | 30.754 | 167.751 | 400 | 0,9 s | 16,6 s |
| Playwright MCP | 4 | 10.698 | 6.944 | 20.434 | 73.371 | 350 | 1,3 s | 14,6 s |
| playwright-slim | 5 | 10.725 | 6.944 | 17.691 | 73.336 | 427 | 1,2 s | 17,3 s |
| agent-browser CLI | 3 | 17.146 | 9.614 | 24.673 | 73.274 | 382 | 1,0 s | 13,3 s |
| Fast Playwright MCP | 2 | 8.069 | 6.942 | 15.647 | 37.480 | 317 | 2,1 s | 11,8 s |
| Playwright CLI | 3 | 12.728 | 7.118 | 19.469 | 55.374 | 332 | 3,0 s | 14,6 s |
| agent-browser CLI senza guida | 2 | 7.532 | 7.295 | 15.009 | 36.987 | 332 | 0,9 s | 10,9 s |
| Playwright CLI senza guida | 2 | 8.259 | 7.118 | 14.952 | 35.264 | 284 | 3,0 s | 12,3 s |
| **Colibri** | 2 | 891 | 631 | 7.878 | 22.292 | 276 | 1,3 s | 10,4 s |
| **Colibri, `browse_task`** | 2 | 835 | 634 | 7.825 | 22.242 | 279 | 1,3 s | 10,5 s |

### T3 — Navigazione

| Metodo | Chiamate | Token pagine | Max singola | Contesto finale | Riletto in totale | Generati | Browser | Totale |
|---|---|---|---|---|---|---|---|---|
| Screenshot | 2 | 2.752 | 1.366 | 9.369 | 23.809 | 267 | 1,2 s | 10,2 s |
| agent-browser MCP | 5 | 3.382 | 2.155 | 26.506 | 148.169 | 397 | 1,1 s | 16,7 s |
| Playwright MCP | 4 | 12.301 | 7.703 | 22.034 | 69.739 | 347 | 1,4 s | 14,7 s |
| playwright-slim | 5 | 12.328 | 7.703 | 19.289 | 67.092 | 422 | 1,3 s | 17,3 s |
| agent-browser CLI | 3 | 11.821 | 9.614 | 19.354 | 62.842 | 388 | 0,9 s | 13,4 s |
| Fast Playwright MCP | 2 | 9.678 | 5.342 | 17.255 | 36.481 | 316 | 1,9 s | 11,6 s |
| Playwright CLI | 3 | 9.256 | 4.513 | 16.003 | 49.302 | 338 | 3,0 s | 14,7 s |
| agent-browser CLI senza guida | 2 | 2.207 | 2.186 | 9.690 | 26.555 | 338 | 0,9 s | 11,0 s |
| Playwright CLI senza guida | 2 | 4.787 | 4.513 | 11.486 | 29.192 | 290 | 3,0 s | 12,4 s |
| **Colibri** | 2 | 481 | 453 | 7.469 | 21.704 | 277 | 1,4 s | 10,6 s |
| **Colibri, `browse_task`** | 1 | 73 | 73 | 7.016 | 13.877 | 232 | 1,4 s | 8,2 s |

### Peso di una lettura del modulo (pagina 1 di T1)

| Metodo | Token |
|---|---|
| Colibri | 628 |
| Screenshot | 1.366 per schermata (il modulo intero ne richiede 3) |
| agent-browser MCP, `snapshot` interattivo | 4.396 |
| agent-browser CLI, `snapshot -i` | 4.430 |
| Fast Playwright MCP, snapshot alla navigazione | 5.283 |
| Playwright MCP e playwright-slim, `browser_snapshot` | 5.285 |
| Playwright CLI, `snapshot` | 5.465 |

La differenza viene da: menu, intestazione e piè di pagina compressi; opzioni dei menu lunghi riassunte (97 codici ATECO diventano `opz:97`); nessun nodo strutturale; righe di tabella ripetute riassunte e, se hanno gli stessi elementi della precedente, ridotte ai soli ref.

### Definizioni sempre presenti nel contesto

| Metodo | Token |
|---|---|
| Colibri (8 tool, `browse_task` e istruzioni del server compresi) | 1.861 |
| Colibri, `CB_CODE_MODE=1` (un solo tool `browse_code`) | 377 |
| Playwright CLI | ~1.559 (tool Bash, ipotesi 1.500, più nome e descrizione della skill; la skill intera, ~4.600 token, si carica quando serve) |
| playwright-slim | 1.689 |
| agent-browser CLI | ~2.295 (skill installata 795 + tool Bash, ipotesi 1.500) |
| Fast Playwright MCP | 2.411 |
| WebClaw MCP | 2.591 |
| Playwright MCP | 4.536 |
| agent-browser MCP, profilo `core` | 17.877 (con i comandi in blocco, profilo `core,debug`: circa 48.000) |

## In sintesi

- **Compito lungo (T1).** Con `browse_task` bastano 3 chiamate: 612 token di risposte, 29.750 di contesto riletto, circa 20 secondi. Il concorrente più vicino è **Playwright CLI senza guida**: 63.728 di contesto riletto (2,1× di più), 8.706 token di risposte (14× di più) e circa 36 secondi. Rispetto a Playwright MCP il contesto riletto è 10,7× più piccolo, rispetto agli screenshot 83×.
- **Elenco → dettaglio (T2).** `browse_task` non aiuta: l'agente deve comunque vedere l'elenco per sapere quale collegamento aprire. Due chiamate, come i metodi a blocchi migliori; Colibri resta il più leggero (22.292 di contesto riletto contro 34.630 degli screenshot e 35.264 di Playwright CLI senza guida).
- **Navigazione (T3).** Una sola chiamata (apertura, clic e numero estratto) e 73 token di risposta: 13.877 di contesto riletto contro 23.809 degli screenshot e 26.555 di agent-browser CLI senza guida.
- **Gli strumenti da riga di comando** (Playwright CLI, agent-browser CLI) sono i concorrenti più efficienti, ma solo in Claude Code e simili, dove l'agente ha una shell; e costano soprattutto la prima lettura della pagina (5.000-9.600 token). In Claude Desktop, Cursor o VS Code senza terminale restano gli strumenti MCP: lì il più vicino è Fast Playwright MCP, con snapshot 8-10 volte più grandi.
- **playwright-slim** riduce davvero le definizioni (1.689 token contro 4.536 di Playwright MCP, -63%), ma le pagine restano le stesse: su un compito intero il contesto riletto scende solo del 9% (290.040 contro 318.910 in T1).

## Problemi incontrati dai concorrenti (riproducibili)

- **agent-browser**: `select` sul menu Provincia, che si riempie dopo la scelta della Regione, fallisce invece di attendere; serve un nuovo tentativo con attesa. `fill` su un campo data nativo risponde "Done" ma lascia il campo vuoto: l'errore emerge solo quando il portale rifiuta il modulo (nel benchmark l'agente usa direttamente `eval`, senza contare i tentativi falliti). `diff snapshot` da riga di comando restituisce l'albero completo a ogni chiamata in questa versione; funziona invece `snapshot -i --delta`. Le risposte MCP includono circa 440 caratteri di dati di servizio per ogni azione.
- **Fast Playwright MCP**: i selettori per ruolo e testo non trovano i campi etichettati (servono i riferimenti dello snapshot); un testo ambiguo ("Ischia" e "Barano d'Ischia") ferma il blocco; un clic che cambia pagina dopo 200 ms manda in errore la cattura dello stato ("Execution context was destroyed") e servono riletture, con un numero di token che varia tra un'esecuzione e l'altra (11-14 mila in T1).
- **playwright-slim**: lo schema pubblicato chiede il parametro `ref`, ma il server sottostante vuole `target`: il primo clic di ogni compito fallisce e l'agente deve correggersi leggendo l'errore (una chiamata in più, contata). L'azione `navigate` non compare tra quelle ammesse dallo schema di `navigation`, anche se funziona.
- **Playwright CLI**: nessun errore; il tempo nel browser è più alto (16 s in T1) perché ogni comando è un processo separato.
- **Playwright MCP**: nessun problema; più chiamate perché dopo ogni cambio di pagina serve uno snapshot completo.

## Ipotesi

- Contesto iniziale di 5.000 token (prompt di sistema e richiesta) più le definizioni dei tool.
- 40 token generati per ogni chiamata oltre agli argomenti; 150 token di risposta finale.
- 1,5 s di attesa più 60 token/s di generazione per ogni turno del modello.
- Le conferme dell'utente (dichiarazioni, invio) sono uguali per tutti i metodi e non contate come chiamate.
- Token contati con il tokenizer pubblico di Claude; screenshot con la formula ufficiale larghezza × altezza / 750.

## Limiti del confronto

- **Le pagine di prova le ho costruite io mentre sviluppavo il browser compatto**, sul modello dei portali istituzionali: il mio tool gioca in casa. I difetti dei concorrenti elencati sopra sono comportamenti reali, ma su siti diversi i numeri e gli errori possono cambiare in entrambe le direzioni.
- Gli strumenti da riga di comando sono favoriti: tutti i comandi di un passo stanno in una sola chiamata Bash, cosa che un agente vero non sempre fa.
- Gli agenti sono simulati con sequenze scritte a mano: un modello vero può sbagliare di più (più chiamate) o trovare scorciatoie (meno chiamate).
- Con `browse_task` il risultato di T1 dipende dal motore di abbinamento: su questa pagina abbina da solo tutti i 21 dati, ma su pagine con un vocabolario che non conosce farà domande, e ogni domanda costa una chiamata in più (vedi [calibrazione.md](calibrazione.md)).
- I tempi del browser variano tra un'esecuzione e l'altra, soprattutto per agent-browser CLI (da 4 a 10 secondi in T1 su due esecuzioni).
- Claude in Chrome può leggere la pagina come testo e fare più azioni per turno, quindi nella pratica sta tra la riga "Screenshot" e quelle degli strumenti a testo; non è misurato direttamente.
- I modelli Claude più recenti contano circa il 30% di token in più sul testo rispetto al tokenizer pubblico: le cifre dei metodi testuali salirebbero, quelle degli screenshot no.

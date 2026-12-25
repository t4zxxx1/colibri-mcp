// 0.5.30: English text for error messages that are still written in Italian at the throw site.
// Applied only at the MCP error boundary and only when the English messages are on (CB_READ_LANG not "it").
// Unknown messages pass through unchanged.
const RULES = [
  [/^(browse_\w+) oltre (\d+) s: pagina non risponde/, '$1 over $2 s: the page does not respond'],
  [/^serve "query": chiavi separate da virgola/, 'needs "query": comma-separated keys'],
  [/^serve "query"/, 'needs "query"'],
  [/^con "url": mode text, find, fields, cards o table/, 'with "url": mode text, find, fields, cards or table'],
  [/^URL non valido: /, 'Invalid URL: '],
  [/^schema (\S+) non consentito \(solo http\/https\)/, 'scheme $1 not allowed (http/https only)'],
  [/^(\S+) non e' tra i domini consentiti/, '$1 is not among the allowed domains'],
  [/^HTTP (\d+): pagina inesistente o non accessibile/, 'HTTP $1: page missing or not accessible'],
  [/^nessuna scheda aperta/, 'No tab open'],
  [/^scheda (\S+) inesistente \(aperte: (\d+)\)/, 'tab $1 does not exist (open: $2)'],
  [/^la scheda e' cambiata dal blocco interrotto: invia di nuovo i passi/, 'the tab changed since the interrupted block: send the steps again'],
  [/^nessun blocco interrotto da riprendere: invia i passi/, 'no interrupted block to resume: send the steps'],
  [/^(\S+) non piu' presente: ref scaduto/, '$1 no longer present: stale ref'],
  [/^(\S+ ".*") non e' visibile ora \(dimensione zero\): apri prima la sezione che lo contiene/, '$1 is not visible now (zero size): open the section that contains it first'],
  [/^(\S+) coperto da (.*): chiudilo \(Chiudi\/×\/Esc\) oppure ripeti con "force": true/, '$1 covered by $2: close it (Close/×/Esc) or retry with "force": true'],
  [/^(\S+ ".*") non risponde al clic entro 5 s e la pagina non e' cambiata: ripeti con "force": true o usa browse_view/, '$1 did not respond to the click within 5 s and the page did not change: retry with "force": true or use browse_view'],
  [/^data non accettata: per i campi data nativi usa il formato AAAA-MM-GG/, 'date not accepted: native date fields need YYYY-MM-DD'],
  [/^manca "option": es\./, 'missing "option": e.g.'],
  [/^(\S+) non e' un <select>: per menu personalizzati usa "click" e poi "pick"/, '$1 is not a <select>: for custom menus use "click" then "pick"'],
  [/^opzione non trovata: /, 'option not found: '],
  [/^(\S+) non e' una casella/, '$1 is not a checkbox'],
  [/^nessun suggerimento visibile con /, 'no visible suggestion with '],
  [/^file non trovato: /, 'file not found: '],
  [/^(\S+) non apre la scelta dei file e non ha un campo file vicino: indica il campo \(browse_view scope:"areas"\)/, '$1 does not open a file chooser and has no file field nearby: name the field (browse_view scope:"areas")'],
  [/^PDF non scaricabile: /, 'PDF not downloadable: '],
  [/^solo PDF nella cartella download/, 'only PDFs in the downloads folder'],
  [/^nessun PDF: indica "query" con il percorso o l'URL/, 'no PDF: give "query" with the path or URL'],
  [/^non e' un PDF/, 'not a PDF'],
  [/^valute diverse: filtra le schede per valuta prima di confrontare i prezzi/, 'different currencies: filter the cards by currency before comparing prices'],
  [/\(la pagina mostra un blocco del sito: browse_view\)/, '(the page shows a site block: browse_view)'],
  [/\(la pagina mostra una verifica (\S+): browse_view\)/, '(the page shows a $1 check: browse_view)'],
  [/^target mancante: usa un ref \(es\. "e12"\) o un testo/, 'missing target: use a ref (e.g. "e12") or a text'],
  [/^(.+) non trovato: ref scaduto \(pagina cambiata\) o elemento non visibile ora/, '$1 not found: stale ref (the page changed) or element not visible now'],
  [/^selettore CSS non valido/, 'invalid CSS selector'],
  [/^(\S+) non trovato/, '$1 not found'],
  [/^Chrome non trovato: indica il percorso con CB_CHROME_PATH/, 'Chrome not found: set its path with CB_CHROME_PATH'],
  [/^Nessun Chrome in ascolto su /, 'No Chrome listening on '],
];
export function toEnglish(msg) {
  for (const [re, en] of RULES) if (re.test(msg)) return msg.replace(re, en);
  return msg;
}

// Regressioni su contenuto abbreviato, metadati dei cataloghi e tabelle.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';

const dir = mkdtempSync(join(tmpdir(), 'colibri-519-'));
const title = "Corso d’autore!: Analisi delle serie storiche e delle previsioni meteo -";
const card = (i, label, attrs, stars) => '<article><a href="">Stato</a><h3><a href="/detail/'+i+'" '+attrs+'>'+label+'</a></h3>'+
  '<p '+stars+'></p><span>£'+(30+i)+'.90</span><a href="#">Indisponibile</a></article>';
const catalog = card(1, 'Corso d’autore!...', 'title="'+title+'"', 'class="star-rating Five"')+
  card(2, 'Racconti…','aria-label="Racconti di viaggio"','class="rating-4"')+
  card(3, 'Poesie ...','title="Altra cosa"','aria-label="3 out of 5 stars"')+
  card(4, 'Un titolo intero che deve conservare anche la punteggiatura finale -','', 'class="rating-2"')+
  '<article><h3><a href="/detail/5">Diario...<img alt="Diario di bordo"></a></h3><p class="star-rating One"></p><span>£35.90</span></article>';
const many = n => Array.from({length:n},(_,i)=>'<article><h2>Voce '+(i+1)+'</h2><p>€ '+(i+1)+',99</p></article>').join('');
const long = 'Descrizione che supera i sessanta caratteri e mantiene anche il valore conclusivo 123.';
const table = '<table class="records"><caption>Dettagli</caption><tr><th>Nome</th><th>Descrizione</th></tr>'+
  Array.from({length:25},(_,i)=>'<tr><th scope="row">Voce '+(i+1)+'</th><td>'+(i===24?long:'Testo '+i)+'</td></tr>').join('')+'</table>';
const other = '<table><tr><th>Categoria</th></tr><tr><td>Frutta</td></tr><tr><td>Verdura</td></tr></table>';
const pages={
  '/cards':catalog,
  '/small':many(32),
  '/large':many(65),
  '/head': table,
  '/plain':'<table><tr><td>Prima</td></tr><tr><td>Seconda</td></tr></table>',
  '/multi':'<nav><table>'+('<tr><td>Indice</td></tr>'.repeat(45))+'</table></nav>'+other+table,
  '/headers':'<table><thead><tr><th colspan="2">Totale</th></tr><tr><th>A</th><th>B</th></tr></thead><tr><td>1</td><td>2</td></tr></table>',
  '/grid':'<div role="grid"><div role="row"><div role="columnheader">Codice</div></div><div role="row"><div role="gridcell">AB</div></div></div>',
  '/empty':'<h1>Test</h1><p></p><p></p><img alt="Testo immagine">',
};
const hits=new Map();
const server=createServer((req,res)=>{
  hits.set(req.url,(hits.get(req.url)||0)+1);
  res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'public'});
  res.end('<!doctype html><title>Test</title><style>article,p{display:block;min-height:12px}</style>'+ (pages[req.url]||''));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let c,pass=0;
function ok(value,msg,detail=''){
  assert.ok(value,msg+' '+String(detail).slice(0,600));
  console.log('OK  ',msg);pass++;
}
try{
  c=await connect({CB_MODE:'launch',CB_TOOLS:'all',CB_CODE_MODE:'0',CB_PROFILE_DIR:dir,CB_ALLOWED_DOMAINS:'127.0.0.1',CB_HUMAN_WAIT:'0'});
  const call=async(tool,args)=>{
    const r=await c.call(tool,args);
    assert.ok(!r.isError,r.text);
    return r.text;
  };
  const read=args=>call('browse_read',args);
  const tab=(path,extra={})=>read({mode:'table',url:base+path,...extra});
  const cards=(path,extra={})=>read({mode:'cards',url:base+path,selector:'article',...extra});
  const data=await cards('/cards');
  ok(data.includes(title),'Titolo da attributo e punteggiatura originale',data);
  ok(data.includes('Racconti di viaggio'),'Titolo da aria-label',data);
  ok(data.includes('Diario di bordo'),'Titolo da alt',data);
  ok(data.includes('Poesie ...') && !data.includes('Altra cosa'),'Nessuna sostituzione con attributo discordante');
  ok(data.includes('anche la punteggiatura finale -'),'Titolo lungo con trattino finale');
  ok(data.includes('5/5 ★') && data.includes('4/5 ★') && data.includes('3/5 ★'),'Stelle da classe e aria-label');
  ok((data.match(/url:\/detail\//g)||[]).length===5,'Solo link reali delle schede',data);
  const noLinks=await cards('/cards',{links:false});
  ok(noLinks.includes(title)&&!noLinks.includes('url:') && hits.get('/cards')===1,'Disattivare i link riusa la cache');
  ok((await cards('/cards',{links:true})).includes('url:/detail/5'),'La cache conserva i collegamenti');
  const none=await c.call('browse_read',{mode:'text'});
  ok(none.isError && /nessuna pagina aperta.*url/.test(none.text),'La lettura in background non crea una scheda attiva');
  const small=await cards('/small');
  ok(small.includes('1-32 di 32') && small.includes('Voce 32'),'32 schede complete con limite implicito');
  const slice=await cards('/small',{max:20});
  ok(slice.includes('ALTRE 12 SCHEDE NON MOSTRATE') && slice.includes('offset:20') && !slice.includes('Voce 21'),'Limite esplicito e avviso');
  ok((await cards('/small',{offset:20})).includes('21-32 di 32'),'Seconda pagina');
  ok((await cards('/large')).includes('1-20 di 65'),'Budget conservato per cataloghi estesi');
  ok((await cards('/large',{sort:'-price',max:1})).includes('Voce 65'),'Ordinamento prima della paginazione');
  const t=await tab('/head',{max:25});
  ok(t.includes('righe 1-25 di 25') && t.includes('Voce 25\t'+long) && !t.includes('offset:'),'25 righe di dati oltre al titolo e cella intera',t);
  const tail=await tab('/head',{offset:24,max:1});
  ok(tail.includes('Nome\tDescrizione\nVoce 25') && hits.get('/head')===1,'Intestazione ripetuta e offset in cache');
  ok((await tab('/head',{filter:'conclusivo'})).includes('Voce 25\t'+long),'Filtro su cella lunga');
  ok((await tab('/plain',{filter:'Prima'})).includes('Prima'),'Prima riga senza intestazione ricercabile');
  ok((await tab('/headers',{max:1})).includes('righe 1-1 di 1\nTotale\nA\tB\n1\t2'),'Intestazione multipla fuori conteggio');
  ok((await tab('/grid')).includes('righe 1-1 di 1\nCodice\nAB'),'Griglia ARIA');
  const multi=await tab('/multi');
  ok(multi.includes('tabella @3 di 3') && multi.includes('Voce 25'),'Preferenza per dati rispetto a navigazione',multi);
  ok((await tab('/multi',{filter:'Verdura'})).includes('Categoria\nVerdura'),'Tabella pertinente al filtro dopo una prima lettura diversa');
  const index=await tab('/multi',{selector:'@0'});
  ok(index.includes('@2 (2) Categoria') && index.includes('@3 (25) Dettagli'),'Indice con conteggi e didascalia',index);
  ok((await tab('/multi',{selector:'@2'})).includes('Frutta'),'Scelta numerica');
  ok(hits.get('/multi')===2,'Elenco e tabella scelta già in cache');
  ok((await tab('/multi',{selector:'table.records',max:1})).includes('Voce 1\tTesto 0'),'Scelta CSS');
  const invalid=await c.call('browse_read',{mode:'table',url:base+'/multi',selector:'@20'});
  ok(invalid.isError && invalid.text.includes('@0'),'Indice fuori intervallo');
  const view=await call('browse_open',{url:base+'/cards'});
  ok(view.includes(title),'Titolo completo nella vista dei link',view);
  const multiTitle=await read({selector:'h3 a[title]'});
  ok(multiTitle.includes(title) && !multiTitle.includes('Altra cosa'),'Titolo completo con selettore multiplo',multiTitle);
  ok((await read({selector:'h3'})).includes('Racconti di viaggio'),'Attributo del link nel titolo');
  ok((await read({selector:'article:first-of-type a[title]'})).includes(title),'Titolo singolo');
  const rating=await read({selector:'article p'});
  ok(rating.includes('5/5 ★') && rating.includes('4/5 ★') && rating.includes('3 out of 5'),'Valutazioni senza righe vuote',rating);
  const active=await read({mode:'cards',selector:'article',links:true});
  ok(active.includes(title) && active.includes('5/5 ★') && active.includes('url:/detail/1'),'Scheda attiva con titolo, stelle e collegamento',active);
  const article=await read({selector:'article'});
  ok(article.includes(title) && article.includes('5/5 ★'),'Articolo selezionato con titolo e voto',article);
  await call('browse_open',{url:base+'/head',rows:false});
  const current=await read({mode:'table',max:1,offset:24});
  ok(current.includes('Nome\tDescrizione\nVoce 25\t'+long),'Tabella su scheda attiva');
  const step=await call('browse_do',{steps:[{read:'table',max:1,offset:24}],view:'none'});
  ok(step.includes('Voce 25\t'+long),'Stesse regole nei passi');
  ok((await read({url:base+'/empty',selector:'img'})).includes('Testo immagine'),'Immagine senza testo con alt');
  ok((await read({url:base+'/empty',selector:'p'})).includes('[senza testo]'),'Elementi privi di etichetta segnalati');
  ok((await read({url:base+'/empty',selector:'p:first-of-type'})).includes('nessun testo leggibile'),'Un elemento vuoto è una lettura valida');
  ok((await read({selector:'body',offset:999999})).includes('fine testo'),'Oltre la fine nessuna risposta vuota');
  console.log(pass+' superati, 0 falliti');
}finally{
  if(c)await c.close();
  server.close();
  rmSync(dir,{recursive:true,force:true,maxRetries:3});
}

// Confirm native form submissions consistently. Read authored datalists without touching the field.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {connect} from './mcp-client.mjs';

const root=mkdtempSync(join(tmpdir(),'colibri-527-'));
const hits=[];
const options='<datalist id=places><option value="Avola"><option value="Visso"><option value="Noli"></datalist>';
const field='<label>City <input name="city" list="places" placeholder="Type to search..."></label>';
const submit='<button type="submit">Submit</button>';
const form=(content,extra='')=>'<form id="f" action="/receipt" method="post" '+extra+'>'+content+'</form>';
const component=content=>'<div id="mount"></div><script>document.getElementById("mount").attachShadow({mode:"open"}).innerHTML='+
  JSON.stringify(form(content)+options)+'</script>';
const pages={
  '/form':form(field+submit)+options,
  '/implicit':form('<input aria-label="City" placeholder="Type to search...">'),
  '/outside':form('')+'<input aria-label="City" name="q" form="f"><input type="submit" form="f" value="Submit">',
  '/mixed':form('<input type="search" aria-label="City"><input name="email">'+submit),
  '/search':'<form role="search" action="/results"><input type="search" name="q" aria-label="Query"><button>Search</button></form>',
  '/widget':form('<input aria-label="City" onkeydown="if(event.key===\'Enter\'){event.preventDefault();this.value=\'Ready\'}">'+submit),
  '/notes':form('<textarea aria-label="Notes"></textarea>'+submit),
  '/disabled':form(field+'<button disabled>Submit</button>')+options,
  '/frame':'<iframe height=260 width=480 title="Location" src="/form"></iframe>',
  '/shadow':component(field+submit),
  '/shadow-implicit':component(field),
  '/values':'<input aria-label="Code" list=codes value="B"><datalist id=codes>'+
    '<option value=""><option disabled value="Muted"><option value="A" label="A | alpha">'+
    '<option value="B">Beta</option><option value="A"><option value="Ü &quot;à&quot;"></datalist>',
  '/single':'<input aria-label="City" list="places"><datalist id="places"><option value="Solo"></datalist>',
  '/many':field+'<datalist id="places">'+Array.from({length:64},(_,i)=>'<option value="Entry '+i+'">').join('')+'</datalist>',
  '/empty':field+'<datalist id="places"><option value=""><option disabled value="Hidden"></datalist>',
  '/dynamic':field+options+'<button onclick="document.getElementById(\'places\').replaceChildren(new Option(\'New\',\'New\'))">Refresh</button>',
  '/ordinary':'<label>Town <input></label><select aria-label="Mode"><option>One</option><option>Two</option></select>',
  '/results':'<h1>Results</h1>', '/receipt':'<h1>Receipt</h1>'
};
const server=createServer((req,res)=>{
  const path=req.url.split('?')[0];
  if (path==='/receipt'||path==='/results') hits.push(req.method+' '+path);
  req.resume();
  res.writeHead(pages[path]?200:404,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});
  res.end('<!doctype html><title>Location</title><body>'+(pages[path]||'missing'));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const base='http://127.0.0.1:'+server.address().port;
let c,checks=0;
const ok=(v,label,text='')=>{
  assert.ok(v,label+' '+String(text).slice(0,600));
  console.log('OK  ',label);checks++;
};
const call=async (tool,args)=>{
  const r=await c.call('browse_'+tool,args);
  assert.ok(!r.isError,r.text);
  return r.text;
};
const open=(path,args={})=>call('open',{url:base+path,...args});
const read=args=>call('read',args);
const step=(...steps)=>call('do',{steps,view:'none'});
const ref=(text,label='City')=>{
  const id=text.split('\n').find(l=>l.includes('"'+label+'"'))?.match(/\b(?:f\d+)?e\d+\b/)?.[0];
  assert.ok(id,text);return id;
};
try {
 c=await connect({CB_READ_LANG:'en',CB_PROFILE_DIR:root,CB_MODE:'launch',CB_CONFIRM_SENSITIVE:'1',CB_HUMAN_WAIT:'0'});
 let v=await open('/form');
 let id=ref(v);
 ok(v.includes('suggestions(3)=["Avola","Visso","Noli"]') && v.includes('value=""'),'First view has values in order and empty current value',v);
 ok(v.includes('Submit" !c'),'Explicit sensitive action retained',v);
 for(const args of [{mode:'fields'},{mode:'describe'},{mode:'describe',ref:id},
                     {mode:'text',selector:'datalist'},{mode:'text',selector:'datalist option'},
                     {mode:'text',selector:'input[list]'},{mode:'text',ref:id}]){
   const out=await read(args);
   ok(/Avola[\s\S]*Visso[\s\S]*Noli/.test(out),'Suggestions in '+JSON.stringify(args),out);
 }
 ok(!hits.length,'Read-only inspection');
 v=await open('/values');id=ref(v,'Code');
 ok(v.includes('value="B"') && v.includes('suggestions(4)') && !v.includes('Muted'),'Current value distinct, empty and disabled omitted',v);
 const desc=await read({mode:'describe',ref:id});
 assert.deepEqual(JSON.parse(desc.split('\n').find(l=>l.startsWith('suggestions ')).split(': ').slice(1).join(': ')),
   [{value:'A',label:'A | alpha'},{value:'B',label:'Beta'},'A','Ü "à"']);
 ok(true,'Value, label, duplicates, Unicode and quotes preserved');
 const single=await open('/single');
 ok(single.includes('suggestions(1)=["Solo"]'),'One option',single);
 const empty=await open('/empty');
 ok(empty.includes('suggestions(0)=[]') && !empty.includes('Hidden'),'Empty list',empty);
 v=await open('/many');id=ref(v);
 ok(v.includes('suggestions(64)') && v.includes('offset:8') && !v.includes('Entry 8'),'Bounded initial preview',v);
 const first=await read({mode:'describe',ref:id,max:10});
 const last=await read({mode:'describe',ref:id,offset:60});
 ok(first.includes('offset:10') && !first.includes('Entry 10"'),'Next offset',first);
 ok(last.includes('61-64/64') && last.includes('Entry 63') && !last.includes('offset:'),'Last page',last);
 const batch=await step({read:'describe',target:id,offset:10,max:3});
 ok(batch.includes('Entry 10"')&&batch.includes('offset:13'),'Batch continuation',batch);
 v=await open('/dynamic');id=ref(v);
 const changes=await call('do',{steps:[{click:'Refresh'}]});
 ok(changes.includes('New')&&!changes.includes('Avola'),'Change visible in diff',changes);
 ok((await read({mode:'describe',ref:id})).includes('["New"]'),'Describe reads current options');
 const ordinary=await open('/ordinary');
 ok(!ordinary.includes('suggestions')&&ordinary.includes('opz:One|Two'),'Unchanged ordinary controls',ordinary);

 for (const path of ['/form','/implicit','/outside','/mixed','/frame','/shadow','/shadow-implicit']){
   for(const explicit of [true,false]){
     const view=await open(path);
     const target=ref(view);
     const out=await step({fill:target,text:'QA'},{press:'Enter',...(explicit?{target}:{})});
     ok(!hits.length && /suppressed|!c/.test(out),'Submission protected '+path+' '+(explicit?'target':'focus'),out);
   }
 }
 v=await open('/form');id=ref(v);
 const arrow=await step({click:id},{press:'ArrowDown'},{press:'Enter'});
 ok(!hits.length && /!c|suppressed/.test(arrow),'Dropdown keys do not submit',arrow);
 const block=await step({click:'Submit'});
 ok(!hits.length && block.includes('!c'),'Submit click still requires confirmation',block);
 const key=await step({press:'Enter',target:'Submit'});
 ok(!hits.length && key.includes('!c'),'Direct button key requires confirmation',key);
 const space=await step({press:'Tab',target:id},{press:'Space'});
 ok(!hits.length && space.includes('!c'),'Focused button requires confirmation on Space',space);
 const numpad=await step({press:'NumpadEnter',target:id});
 ok(!hits.length && numpad.includes('!c'),'Numpad Enter protected',numpad);
 await open('/form',{search:'QA'});
 ok(!hits.length,'Site search refuses ambiguous location field');
 v=await open('/widget');id=ref(v);
 await step({press:'Enter',target:id});
 ok(!hits.length && (await read({mode:'describe',ref:id})).includes('Ready'),'Widget still handles Enter');
 v=await open('/notes');id=ref(v,'Notes');
 await step({fill:id,text:'QA'},{press:'Enter',target:id});
 ok(!hits.length,'Textarea remains editable');
 v=await open('/disabled');id=ref(v);
 await step({press:'Enter',target:id});
 ok(!hits.length,'Disabled button not activated');
 v=await open('/form');id=ref(v);
 await step({fill:id,text:'QA'},{press:'Enter',target:id,confirm:true});
 ok(hits.join()==='POST /receipt','Confirmed step submits exactly once',hits);
 v=await open('/form');id=ref(v);
 await step({press:'Enter',target:id});
 ok(hits.length===1,'Confirmation is not reused');
 v=await open('/search');id=ref(v,'Query');
 await step({fill:id,text:'QA'},{press:'Enter'});
 ok(hits.length===2&&hits[1]==='GET /results','Plain search submitted once',hits);
 await open('/search',{search:'QA'});
 ok(hits.length===3&&hits[2]==='GET /results','Search shortcut submitted once',hits);
 v=await open('/shadow');id=ref(v);
 await step({press:'Enter',target:id});
 ok(hits.length===3 && v.includes('suggestions(3)'),'Read and guard inside a shadow root',v);
 await step({press:'Enter',target:id,confirm:true});
 ok(hits.length===4 && hits[3]==='POST /receipt','Guard removed for next approved action inside same component',hits);
 console.log('v0527:',checks,'passed');
}finally{
 if(c)await c.close();
 server.close();
 rmSync(root,{recursive:true,force:true});
}

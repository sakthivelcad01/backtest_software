import {identity,account} from './auth.mjs';
import {beginRange,advanceRange} from './range.mjs';
import {newGuest,guestPage,guestFor,leave} from './guests.mjs';
import {executeBar,pipSize,grossUsd} from './execution.mjs';
import {validate} from './strategy.mjs';
import {market,periodsFor,symbols} from './market.mjs';
import {compilePine} from './pine.mjs';
import {Worker} from 'node:worker_threads';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {existsSync,readFileSync} from 'node:fs';

import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
for(const file of ['.env','.env.server','.env.client']){
 if(existsSync(file))process.loadEnvFile(file);
}
const page=readFileSync('replay.html');
const publicMode=process.env.REPLAY_PUBLIC==='1';
const publicOrigin=publicMode?new URL(process.env.REPLAY_ORIGIN).origin:null;
const localDb=publicMode?null:new DatabaseSync(process.env.REPLAY_DB || 'replay.sqlite');
localDb?.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL');
localDb?.exec('CREATE TABLE IF NOT EXISTS sessions(id TEXT PRIMARY KEY, state TEXT NOT NULL)');
localDb?.exec('CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, result TEXT NOT NULL)');
const accountMarkup=readFileSync('account.html','utf8');
function prepareOwners(db){
 for(const table of ['runs','sessions']){
  if(!db.prepare('PRAGMA table_info('+table+')').all().some(c=>c.name==='owner'))db.exec("ALTER TABLE "+table+" ADD COLUMN owner TEXT NOT NULL DEFAULT ''");
 }
}
if(localDb)prepareOwners(localDb);
function check(ok,msg){if(!ok) throw Error(msg)}
function snapshot(s){
 if(s.chart){
  const {chart,next,...state}=s,last=chart.at(-1)[4],p=s.position;
  return {...state,bars:chart,done:!next,equity:s.balance+(p?grossUsd(p,last+(p.side<0?s.spread:0),s.symbol):0)};
 }
 const bars=market(s.period,s.symbol).get(s.day);
 const last=bars[s.i][4],p=s.position;
 return {...s,bars:bars.slice(Math.max(0,s.i-79),s.i+1),done:s.i===bars.length-1,equity:s.balance+(p?grossUsd(p,last+(p.side<0?s.spread:0),s.symbol):0)};
}
function advance(s){
 if(s.chart)return advanceRange(s);
 const bars=market(s.period,s.symbol).get(s.day);
 check(s.i+1<bars.length,'Session finished');
 executeBar(s,bars[++s.i],s.i===bars.length-1?'End of day':null);
}
const port=Number(process.env.REPLAY_PORT||process.env.PORT||4173);
let running=false;
async function backtest(config,script='./run-worker.mjs',signal){
 if(running)throw Object.assign(Error('A backtest is running. Try again after it finishes.'),{status:429});
 running=true;
 try{
  return await new Promise((resolve,reject)=>{
   const worker=new Worker(new URL(script,import.meta.url),{workerData:config});
   const stop=()=>worker.terminate();
   signal?.addEventListener('abort',stop,{once:true});worker.once('exit',()=>signal?.removeEventListener('abort',stop));if(signal?.aborted)stop();
   worker.once('message',message=>message.error?reject(Error(message.error)):resolve(message));
   worker.once('error',reject);
   worker.once('exit',code=>reject(Error('Backtest worker exited ('+code+')')));
  });
 }finally{running=false}
}
const server=http.createServer(async(req,res)=>{
 try{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  const host=req.headers.host;
  const allowed=['localhost','127.0.0.1'].some(name=>host===name+':'+port||(port===80&&host===name));
  if(publicMode?host!==new URL(publicOrigin).host:!allowed)throw Object.assign(Error('Invalid local host'),{status:403});
  if(publicMode&&req.method==='POST'&&req.headers.origin&&req.headers.origin!==publicOrigin)throw Object.assign(Error('Invalid origin'),{status:403});
  if(!publicMode&&req.method==='POST'&&req.headers.origin&&req.headers.origin!=='null'&&req.headers.origin!=='http://'+host)throw Object.assign(Error('Invalid origin'),{status:403});
  const url=new URL(req.url,'http://localhost'),path=url.pathname;
  res.setHeader('Cache-Control','no-store');
  const user=identity(req),owner=user?.owner||'';
  if(path.startsWith('/auth/')){
   res.setHeader('Content-Type','application/json');
   return res.end(JSON.stringify(await account(req,res,path,publicMode&&publicOrigin.startsWith('https:'))));
  }
  const withAccount=html=>String(html).replace('</header>',()=>accountMarkup+'</header>');
  if(req.method==='GET'&&path==='/client-config'){
   res.setHeader('Content-Type','application/json');
   return res.end(JSON.stringify({
    SUPABASE_URL:process.env.SUPABASE_URL||'',
    SUPABASE_PUBLISHABLE_KEY:process.env.SUPABASE_PUBLISHABLE_KEY||''
   }));
  }
  if(!publicMode&&req.method==='GET'&&path==='/local-status'){
   res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({app:'Replay Desk',mode:'local'}));
  }
  if(!publicMode&&req.method==='GET'&&path==='/workspace'){
   res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(withAccount(readFileSync('workspace.html')));
  }
  if(!publicMode&&req.method==='GET'&&path==='/recent'){
   const sessions=localDb.prepare("SELECT id,json_extract(state,'$.symbol') symbol,json_extract(state,'$.day') day,json_extract(state,'$.balance') balance FROM sessions WHERE owner=? ORDER BY rowid DESC LIMIT 100").all(owner);
   const runs=localDb.prepare("SELECT id,json_extract(result,'$.config.symbol') symbol,json_extract(result,'$.config.from') start,json_extract(result,'$.config.to') end,json_extract(result,'$.net') net,json_array_length(result,'$.trades') trades FROM runs WHERE owner=? ORDER BY rowid DESC LIMIT 100").all(owner);
   res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({sessions,runs}));
  }
  const render=html=>publicMode?guestPage(String(html),newGuest()):String(html).replace("</header>",'<a style="color:#cdb4ff" href="/workspace">Saved work</a></header>');
  if(req.method==='GET'&&path==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(withAccount(render(page)))}
  const send=x=>{res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(x))};
  if(req.method==='GET'&&path==='/tester'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(withAccount(render(readFileSync('tester.html','utf8').replace('/* SHARED_PINE_COMPILER */',()=>readFileSync('pine.mjs','utf8').replace(/^export /,'')))))}
  const token=req.headers['x-replay-guest'];
  if(publicMode&&req.method==='POST'&&path==='/leave'){leave(token);return send({ok:true})}
  const guest=publicMode?guestFor(token):null,db=guest?.db||localDb;
  if(req.method==='GET'&&['/run','/trade-chart'].includes(path)){
   const row=db.prepare('SELECT result FROM runs WHERE id=? AND owner=?').get(url.searchParams.get('id'),owner);if(!row)throw Object.assign(Error('Unknown run'),{status:404});const run=JSON.parse(row.result);
   if(path==='/trade-chart'){
    const index=url.searchParams.get('index');
    check(/^\d+$/.test(index)&&Number(index)<run.trades.length,'Unknown trade');
    return send(await backtest({config:run.config,trade:run.trades[Number(index)],sources:run.sources},'./chart-worker.mjs',guest?.controller.signal));
   }
   return send(run);
  }
  if(req.method==='GET'&&path==='/symbols')return send(symbols);
  const selected=url.searchParams.get('symbol')??'AUDUSD';
  if(req.method==='GET'&&path==='/periods') return send(periodsFor(selected));
  if(req.method==='GET'&&path==='/days') return send([...market(url.searchParams.get('period'),selected)].filter(([,bars])=>bars.length>=2).map(([day])=>day));
  if(req.method==='GET'&&path==='/session'){
   const row=db.prepare('SELECT state FROM sessions WHERE id=? AND owner=?').get(url.searchParams.get('id'),owner);if(!row)throw Object.assign(Error('Unknown session'),{status:404});return send(snapshot(JSON.parse(row.state)));
  }
  check(req.method==='POST'&&['/session','/run'].includes(path)&&req.headers['content-type']==='application/json','Unknown request');
  let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>65536)throw Object.assign(Error('Request exceeds 64 KiB'),{status:413});chunks.push(chunk)}
  const body=Buffer.concat(chunks).toString('utf8');
  const a=JSON.parse(body);check(a && typeof a==='object' && !Array.isArray(a),'Expected a JSON object');let s;
  if(path==='/run'){
   if(Object.hasOwn(a,'pineSource')){check(typeof a.pineSource==='string','Invalid Pine source');Object.assign(a,compilePine(a.pineSource))}
   validate(a);
   const result=await backtest(a,undefined,guest?.controller.signal);
   Object.assign(result,{id:randomUUID(),engine:'1.2',config:a});
   db.prepare('INSERT INTO runs(id,result,owner) VALUES(?,?,?)').run(result.id,JSON.stringify(result),owner);
   return send(result);
  }
  if(a.action==='new'){
   const range=a.from!==undefined||a.to!==undefined;
   const bars=range?null:market(a.period,a.symbol).get(a.day);
   check((range||bars?.length>=2)&&Number.isFinite(a.balance)&&a.balance>0&&Number.isFinite(a.spread)&&a.spread>=0,'Check session settings');
   s={id:randomUUID(),version:0,symbol:a.symbol??'AUDUSD',period:a.period,day:a.day,i:range?0:Math.min(29,bars.length-2),balance:a.balance,initial:a.balance,spread:a.spread*pipSize(a.symbol),peak:a.balance,drawdown:0,trades:[],pending:null,position:null};
   if(range){Object.assign(s,{from:a.from,to:a.to,minutes:a.minutes??1});beginRange(s)}
   db.prepare('INSERT INTO sessions(id,state,owner) VALUES(?,?,?)').run(s.id,JSON.stringify(s),owner);
  }else{
   const row=db.prepare('SELECT state FROM sessions WHERE id=? AND owner=?').get(a.id,owner);if(!row)throw Object.assign(Error('Unknown session'),{status:404});s=JSON.parse(row.state);
   if(s.version!==a.version)throw Object.assign(Error('Session changed. Reload the page.'),{status:409});
   if(a.action==='step') advance(s);
   else{
    check(a.action==='order'&&!s.pending&&!snapshot(s).done,'Order unavailable');
    check([1,-1,0].includes(a.side)&&(a.side===0?!!s.position:!s.position),'Position conflict');
    if(a.side!==0) check(Number.isSafeInteger(a.units)&&a.units>0&&[a.sl,a.tp].every(x=>Number.isFinite(x)&&x>=0),'Check order size and distances');
    s.pending={side:a.side,units:a.units,sl:a.sl,tp:a.tp};
   }
   s.version++;const changed=db.prepare('UPDATE sessions SET state=? WHERE id=? AND state=?').run(JSON.stringify(s),s.id,row.state);
   if(!changed.changes)throw Object.assign(Error('Session changed. Reload the page.'),{status:409});
  }
  send(snapshot(s));
 }catch(e){res.writeHead(e.status||400,{'Content-Type':'application/json'});res.end(JSON.stringify({error:e.message}))}
});
server.listen(port,publicMode?'0.0.0.0':'127.0.0.1',()=>{console.log('Replay running on port '+port);if(!publicMode&&process.platform==='win32'&&process.env.REPLAY_OPEN_BROWSER==='1')spawn('explorer.exe',['http://127.0.0.1:'+port+'/workspace'],{stdio:'ignore',windowsHide:true}).on('error',()=>console.log('Open http://127.0.0.1:'+port+'/workspace'))});

function shutdown(){server.close(()=>localDb?.close());server.closeIdleConnections()}
process.once('SIGTERM',shutdown);
process.once('SIGINT',shutdown);
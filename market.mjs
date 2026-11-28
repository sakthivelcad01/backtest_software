import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const dataDir=fileURLToPath(new URL('./HistData_M1/',import.meta.url));
const demoPairs=["AUDUSD","EURUSD","GBPUSD","NZDUSD","USDCAD","USDCHF","USDJPY","XAGUSD","XAUUSD"];
const catalog=new Map();
const demoPaths=new Map();
for(const pair of demoPairs){
 const symbol='Synthetic '+pair;
 const name='synthetic-'+pair.toLowerCase()+'.txt';
 catalog.set(symbol,new Map([['202611',name]]));
 demoPaths.set(symbol,fileURLToPath(new URL(name,import.meta.url)));
}
for(const name of (existsSync(dataDir)?readdirSync(dataDir).sort():[])){
 const m=/^HISTDATA_COM_ASCII_([A-Z]{6})_M1(\d{4}(?:\d{2})?)\.zip$/i.exec(name);
 if(!m)continue;
 const symbol=m[1].toUpperCase();
 if(!catalog.has(symbol))catalog.set(symbol,new Map());
 catalog.get(symbol).set(m[2],name);
}
export const symbols=[...catalog.keys()];
export function periodsFor(symbol='AUDUSD'){
 check(catalog.has(symbol),'Unknown symbol');
 return [...catalog.get(symbol).keys()];
}
export function* strategyBars(config, sources){
 const symbol=config.symbol??'AUDUSD',periods=periodsFor(symbol);
 const first=periods.findIndex(p=>config.from.slice(0,p.length)<=p);
 check(first>=0,'No archive covers the selected range');
 for(const period of periods.slice(Math.max(0,first-1))){
  if(period>config.to.slice(0,period.length))break;
  const name=catalog.get(symbol).get(period);
  sources.push({name,sha256:createHash('sha256').update(readFileSync(demoPaths.get(symbol)??join(dataDir,name))).digest('hex')});
  for(const [day,bars] of market(period,symbol))if(day<=config.to)yield* bars;
 }
}
let cachedPeriod, days;
export function market(period,symbol='AUDUSD'){
 const periods=periodsFor(symbol),cacheKey=symbol+period;
 if(!periods.includes(period)) throw Error('Unknown archive');
 if(cacheKey!==cachedPeriod){
  const path=join(dataDir,catalog.get(symbol).get(period));
  function archiveText(){
   const entry=execFileSync(process.platform==='win32'?'tar':'bsdtar',['-tf',path],{encoding:'utf8'}).split(/\r?\n/).find(n=>/\.csv$/i.test(n));
   return execFileSync(process.platform==='win32'?'tar':'bsdtar',['-xOf',path,entry],{encoding:'utf8',maxBuffer:96*1024*1024});
  }
  const raw=demoPaths.has(symbol)?readFileSync(demoPaths.get(symbol),'utf8'):archiveText();
  const next=new Map();
  for(const line of raw.split(/\r?\n/)){
   const [stamp,...fields]=line.trim().split(';');
   if(!/^\d{8} \d{6}$/.test(stamp)||fields.length<4) continue;
   const prices=fields.slice(0,4).map(Number);
   if(!prices.every(p=>Number.isFinite(p)&&p>0)) continue;
   const day=stamp.slice(0,8);
   if(!next.has(day)) next.set(day,[]);
   const bars=next.get(day);
   if(!bars.length||bars.at(-1)[0]<stamp) bars.push([stamp,...prices]);
  }
  days=next;cachedPeriod=cacheKey;
 }
 return days;
}
function check(ok,msg){if(!ok) throw Error(msg)}

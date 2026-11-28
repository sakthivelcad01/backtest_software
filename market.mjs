import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {readFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const dataDir=fileURLToPath(new URL('./HistData_M1/',import.meta.url));
const archives=readdirSync(dataDir).filter(n=>/^HISTDATA_COM_ASCII_AUDUSD_M1\d{4}(\d{2})?\.zip$/i.test(n)).sort();
export const periods=archives.map(n=>n.match(/M1(\d+)\.zip/i)[1]);
export function* strategyBars(config, sources){
 const first=periods.findIndex(p=>config.from.slice(0,p.length)<=p);
 check(first>=0,'No archive covers the selected range');
 for(const period of periods.slice(Math.max(0,first-1))){
  if(period>config.to.slice(0,period.length))break;
  const name=archives[periods.indexOf(period)];
  sources.push({name,sha256:createHash('sha256').update(readFileSync(join(dataDir,name))).digest('hex')});
  for(const [day,bars] of market(period))if(day<=config.to)yield* bars;
 }
}
let cachedPeriod, days;
export function market(period){
 if(!periods.includes(period)) throw Error('Unknown archive');
 if(period!==cachedPeriod){
  const path=join(dataDir,archives[periods.indexOf(period)]);
  const entry=execFileSync(process.platform==='win32'?'tar':'bsdtar',['-tf',path],{encoding:'utf8'}).split(/\r?\n/).find(n=>/\.csv$/i.test(n));
  const raw=execFileSync(process.platform==='win32'?'tar':'bsdtar',['-xOf',path,entry],{encoding:'utf8',maxBuffer:96*1024*1024});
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
  days=next;cachedPeriod=period;
 }
 return days;
}
function check(ok,msg){if(!ok) throw Error(msg)}

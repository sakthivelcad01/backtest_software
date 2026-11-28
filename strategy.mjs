import {executeBar,pipSize} from './execution.mjs';

const operators=['above','below','crosses above','crosses below'];
function requireValue(ok,message){if(!ok)throw Error(message)}
export function validate(c){
 for(const date of [c.from,c.to]){
  requireValue(typeof date==='string'&&/^\d{8}$/.test(date),'Select valid dates');
  const iso=date.slice(0,4)+'-'+date.slice(4,6)+'-'+date.slice(6);
  requireValue(!isNaN(Date.parse(iso))&&new Date(iso).toISOString().startsWith(iso),'Invalid date');
 }
 requireValue(c.from<=c.to,'End date precedes start');
 requireValue([1,5,15,30,60,240,1440].includes(c.minutes),'Unsupported timeframe');
 requireValue(Number.isSafeInteger(c.units)&&c.units>0&&Number.isFinite(c.balance)&&c.balance>0,'Invalid size or balance');
 for(const key of ['spread','slippage','fee','sl','tp','dailyLimit'])requireValue(Number.isFinite(c[key])&&c[key]>=0,'Invalid '+key);
 requireValue(Number.isInteger(c.dailyLimit)&&typeof c.overnight==='boolean','Invalid holding settings');
 for(const group of [c.long,c.short]){
  requireValue(['AND','OR'].includes(group.join)&&Array.isArray(group.rules)&&group.rules.length<=12,'Invalid condition group');
  for(const r of group.rules){
   requireValue(operators.includes(r.op),'Unknown operator');
   for(const x of [r.left,r.right])requireValue(['Close','EMA','SMA'].includes(x.kind)&&Number.isInteger(x.length)&&x.length>=1&&x.length<=500,'Invalid indicator length (1-500)');
  }
 }
 requireValue(c.long.rules.length+c.short.rules.length>0,'Add an entry condition');
}
export function indicator({kind,length}){
 let queue=[],sum=0,last=null;
 return close=>{
  if(kind==='Close')return close;
  if(kind==='EMA'&&last!==null)return last+=(close-last)*2/(length+1);
  queue.push(close);sum+=close;
  if(queue.length>length)sum-=queue.shift();
  if(queue.length<length)return null;
  return last=sum/length;
 };
}
function condition(rule){
 const left=indicator(rule.left),right=indicator(rule.right);
 let previous=null;
 return close=>{
  const a=left(close),b=right(close),prior=previous;
  previous=a===null||b===null?null:[a,b];
  const up=rule.op.endsWith('above');
  const ok=!!previous&&(up?a>b:a<b)&&(!rule.op.startsWith('crosses')||!!prior&&(up?prior[0]<=prior[1]:prior[0]>=prior[1]));
  return {a,b,prior,ok};
 };
}
export function bucketKey(stamp,minutes){return stamp.slice(0,8)+':'+Math.floor((Number(stamp.slice(9,11))*60+Number(stamp.slice(11,13)))/minutes)}
export function runStrategy(c,bars){
 validate(c);
 const groups=[c.long,c.short].map(g=>({...g,tests:g.rules.map(condition)}));
 const s={symbol:c.symbol,balance:c.balance,peak:c.balance,drawdown:0,trades:[],spread:c.spread*pipSize(c.symbol),slip:c.slippage*pipSize(c.symbol),fee:c.fee};
 const counts={minutes:0,signals:[0,0],conditions:groups.map(g=>g.rules.map(()=>0)),occupied:0,conflicts:0,dailyLimit:0};
 let prior=null,bucket='',daily=0;
 const key=stamp=>bucketKey(stamp,c.minutes);
 function process(bar,next){
  const stamp=bar[0],day=stamp.slice(0,8),active=day>=c.from;
  const dayEnd=!next||next[0].slice(0,8)!==day;
  if(active){
   counts.minutes++;
   executeBar(s,bar,!next?'End of test':dayEnd&&!c.overnight?'End of day':null);
  }
  if(!next||key(next[0])!==bucket){
   const values=groups.map(g=>g.tests.map(test=>test(bar[4])));
   if(active){
    const matches=groups.map((g,i)=>{
     values[i].forEach((v,j)=>{if(v.ok)counts.conditions[i][j]++});
     const match=g.tests.length>0&&(g.join==='AND'?values[i].every(v=>v.ok):values[i].some(v=>v.ok));
     if(match)counts.signals[i]++;
     return match;
    });
    if(matches.some(Boolean)&&next&&(!dayEnd||c.overnight)){
     if(matches.every(Boolean))counts.conflicts++;
     else if(s.position)counts.occupied++;
     else if(c.dailyLimit&&(dayEnd?0:daily)>=c.dailyLimit)counts.dailyLimit++;
     else{
      const index=matches[0]?0:1;
      s.pending={side:index===0?1:-1,units:c.units,sl:c.sl,tp:c.tp,signal:stamp,values:values[index]};
      if(!dayEnd)daily++;
     }
    }
   }
  }
  if(dayEnd)daily=s.pending?1:0;
 }
 for(const bar of bars){
  if(bar[0].slice(0,8)>c.to)break;
  if(prior)process(prior,bar);
  prior=bar;bucket=key(bar[0]);
 }
 if(prior)process(prior,null);
 requireValue(counts.minutes>0,'No candles in this date range');
 return {balance:s.balance,net:s.balance-c.balance,drawdown:s.drawdown,trades:s.trades,counts,ambiguous:s.trades.filter(t=>t.reason.startsWith('Both')).length};
}

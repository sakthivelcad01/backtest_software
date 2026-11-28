import {indicator,bucketKey} from './strategy.mjs';
export function tradeChart(config,t,bars){
 const rules=(t.side===1?config.long:config.short).rules;
 const definitions=new Map();
 for(const r of rules)for(const x of [r.left,r.right])if(x.kind!=='Close')definitions.set(x.kind+' '+x.length,x);
 const indicators=[...definitions.values()].map(indicator);
 const candles=[];let candle,key,after=0;
 function finish(){
  if(!candle)return;
  candle.values=indicators.map(update=>update(candle.close));
  if(candle.end<t.signal&&candles.length>=24)candles.shift();
  candles.push(candle);
  if(candle.start>t.time)after++;
 }
 for(const [stamp,o,h,l,c] of bars){
  const next=bucketKey(stamp,config.minutes);
  if(key!==next){
   finish();if(after>=10){candle=null;break}
   candle={start:stamp,end:stamp,open:o,high:h,low:l,close:c};key=next;
  }else{candle.high=Math.max(candle.high,h);candle.low=Math.min(candle.low,l);candle.close=c;candle.end=stamp}
 }
 finish();
 const locate=time=>candles.findIndex(b=>b.start<=time&&time<=b.end);
 const signal=locate(t.signal),entry=locate(t.opened),exit=locate(t.time);
 if(Math.min(signal,entry,exit)<0)throw Error('Archived candles do not cover this trade');
 return {candles,labels:[...definitions.keys()],signal,entry,exit};
}

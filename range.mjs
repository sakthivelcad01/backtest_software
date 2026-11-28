import {market,periodsFor} from './market.mjs';
export const frames=[1,5,15,30,60,240,1440];
export function frameStart(stamp,minutes){
 const minute=Number(stamp.slice(9,11))*60+Number(stamp.slice(11,13));
 const start=Math.floor(minute/minutes)*minutes;
 return stamp.slice(0,9)+String(Math.floor(start/60)).padStart(2,'0')+String(start%60).padStart(2,'0')+'00';
}
function firstCursor(s,after=''){
 for(const period of periodsFor(s.symbol)){
  if(period<s.from.slice(0,period.length)||period>s.to.slice(0,period.length)||period<after.slice(0,period.length))continue;
  for(const day of market(period,s.symbol).keys()){
   if(day>=s.from&&day<=s.to&&day>after)return {period,day,i:0};
  }
 }
 return null;
}
export function beginRange(s){
 for(const d of [s.from,s.to]){
  const iso=typeof d==='string'&&d.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
  if(!/^\d{8}$/.test(d)||!Number.isFinite(Date.parse(iso))||!new Date(iso).toISOString().startsWith(iso))throw Error('Select valid start and end dates');
 }
 if(s.from>s.to||!frames.includes(s.minutes))throw Error('Check date range and timeframe');
 s.next=firstCursor(s);s.chart=[];
 if(!s.next)throw Error('No candles in the selected dates');
 advanceRange(s);
}
import {executeBar} from './execution.mjs';
export function advanceRange(s){
 if(!s.next)throw Error('Session finished');
 const {period,day,i}=s.next,bars=market(period,s.symbol).get(day);
 const first=bars[i],stamp=frameStart(first[0],s.minutes);
 const candle=[stamp,first[1],first[2],first[3],first[4]];
 let j=i;
 while(j<bars.length&&frameStart(bars[j][0],s.minutes)===stamp){
  const bar=bars[j++];candle[2]=Math.max(candle[2],bar[2]);candle[3]=Math.min(candle[3],bar[3]);candle[4]=bar[4];
  if(j===bars.length)s.next=firstCursor(s,day);
  executeBar(s,bar,j===bars.length&&!s.next?'End of range':null);
  s.lastTime=bar[0];
 }
 if(j<bars.length)s.next={period,day,i:j};
 Object.assign(s,{period,day,i:j-1});s.chart.push(candle);if(s.chart.length>80)s.chart.shift();
}

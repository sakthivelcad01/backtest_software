export function pipSize(symbol='AUDUSD'){
 symbol=symbol.replace(/^Synthetic /,'');
 if(symbol.endsWith('JPY')||symbol==='XAUUSD')return .01;
 return symbol==='XAGUSD'?.001:.0001;
}
export function grossUsd(position,price,symbol='AUDUSD'){
 symbol=symbol.replace(/^Synthetic /,'');
 const quote=position.side*(price-position.entry)*position.units;
 return symbol.startsWith('USD')?quote/price:quote;
}
function close(s,price,time,reason){
 const p=s.position;
 if(!reason.startsWith('Target'))price-=p.side*(s.slip||0);
 const pnl=grossUsd(p,price,s.symbol)-2*(s.fee||0);
 s.trades.push({...p,exit:price,time,reason,pnl});s.balance+=pnl;s.position=null;
}
export function executeBar(s,bar,flatten){
 const [time,o,h,l,c]=bar,q=s.pending;
 if(q?.side===0) close(s,o+(s.position.side<0?s.spread:0),time,'Manual');
 else if(q){
  const entry=o+(q.side>0?s.spread:0)+q.side*(s.slip||0);
  s.position={...q,entry,opened:time,stop:q.sl?entry-q.side*q.sl*pipSize(s.symbol):null,target:q.tp?entry+q.side*q.tp*pipSize(s.symbol):null};
 }
 s.pending=null;
 const p=s.position;
 if(p){
  const adj=p.side<0?s.spread:0,open=o+adj;
  const stopped=p.stop!==null&&(p.side>0?l+adj<=p.stop:h+adj>=p.stop);
  const hit=p.target!==null&&(p.side>0?h+adj>=p.target:l+adj<=p.target);
  if(p.stop!==null&&(open-p.stop)*p.side<=0) close(s,open,time,'Stop at open');
  else if(p.target!==null&&(open-p.target)*p.side>=0) close(s,open,time,'Target at open');
  else if(stopped) close(s,p.stop,time,hit?'Both touched · stop first':'Stop');
  else if(hit) close(s,p.target,time,'Target');
  else if(flatten) close(s,c+adj,time,flatten);
 }
 const held=s.position; const eq=s.balance+(held?grossUsd(held,c+(held.side<0?s.spread:0),s.symbol)-(s.fee||0):0);s.peak=Math.max(s.peak,eq);s.drawdown=Math.max(s.drawdown,s.peak-eq);
}

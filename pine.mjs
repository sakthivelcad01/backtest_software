export function compilePine(source){
 const groups={long:{join:'AND',rules:[]},short:{join:'AND',rules:[]}};
 const series=new Map([['close',{kind:'Close',length:1}]]),conditions=new Map(),ids=new Set();
 let line=0,title=false,version=false,pending=null;
 function fail(message){throw Error('Line '+line+': '+message)}
 function operand(name){if(!series.has(name.trim()))fail('Unknown price series: '+name);return series.get(name.trim())}
 function condition(expr){
  if(conditions.has(expr))return conditions.get(expr);
  const joins=expr.match(/\s+(and|or)\s+/g)||[];
  const join=joins.length?joins[0].trim().toUpperCase():'AND';
  if(joins.some(j=>j.trim().toUpperCase()!==join))fail('Use one type of logical operator per group');
  const rules=expr.split(/\s+(?:and|or)\s+/).map(part=>{
   const alias=conditions.get(part);
   if(alias){if(alias.rules.length!==1)fail('Nested condition groups are unsupported');return alias.rules[0]}
   let m=part.match(/^ta\.(crossover|crossunder)\(\s*(\w+)\s*,\s*(\w+)\s*\)$/);
   if(m)return {left:operand(m[2]),op:m[1]==='crossover'?'crosses above':'crosses below',right:operand(m[3])};
   m=part.match(/^(\w+)\s*([<>])\s*(\w+)$/);
   if(!m)fail('Unsupported condition: '+part);
   return {left:operand(m[1]),op:m[2]==='>'?'above':'below',right:operand(m[3])};
  });
  if(rules.length>12)fail('Maximum 12 conditions per direction');
  return {join,rules};
 }
 for(const raw of source.split(/\r?\n/)){
  line++;
  if(raw.trim().startsWith('//@')){if(raw.trim()!=='//@version=6'||version||title)fail('Expected one //@version=6 header');version=true;continue}
  const text=raw.replace(/\s*\/\/.*$/,'').trim();if(!text)continue;
  if(!version)fail('Start with //@version=6');
  if(pending){
   const entry=text.match(/^strategy\.entry\(\s*"([\w -]+)"\s*,\s*strategy\.(long|short)\s*\)$/);
   if(!/^\s/.test(raw)||!entry)fail('Expected one indented strategy.entry("ID", strategy.long or strategy.short)');
   if(groups[entry[2]].rules.length||ids.has(entry[1]))fail('Use one unique entry per direction');
   ids.add(entry[1]);groups[entry[2]]=pending;pending=null;continue;
  }
  if(/^\s/.test(raw))fail('Unexpected indentation');
  if(!title){if(!/^strategy\(\s*"[^"]+"\s*\)$/.test(text))fail('Expected strategy("Title")');title=true;continue}
  if(text.startsWith('if ')){pending=condition(text.slice(3).trim());continue}
  const assign=text.match(/^([A-Za-z_]\w*)\s*=\s*(.+)$/);
  if(!assign)fail('Unsupported Pine statement: '+text);
  const [,name,value]=assign;
  if(series.has(name)||conditions.has(name))fail('Duplicate variable '+name);
  const ma=value.match(/^ta\.(ema|sma)\(\s*close\s*,\s*(\d+)\s*\)$/);
  if(ma){const length=Number(ma[2]);if(length<1||length>500)fail('Length must be 1–500');series.set(name,{kind:ma[1].toUpperCase(),length})}
  else conditions.set(name,condition(value));
 }
 if(pending||!ids.size)fail('Expected an entry block');
 return groups;
}

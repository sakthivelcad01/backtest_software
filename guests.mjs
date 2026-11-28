import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';

const guests=new Map();
const idle=15*60*1000;
export function leave(token){
 const guest=guests.get(token);
 if(!guest)return;
 guests.delete(token);
 guest.controller.abort();
 guest.db?.close();
}
export function newGuest(){
 if(guests.size>=500)throw Object.assign(Error('Guest capacity reached. Try again later.'),{status:503});
 const token=randomUUID();
 guests.set(token,{last:Date.now(),controller:new AbortController()});
 return token;
}
export function guestFor(token){
 const guest=guests.get(token);
 if(!guest||Date.now()-guest.last>=idle){leave(token);throw Object.assign(Error('Guest session ended. Refresh to start again.'),{status:410})}
 guest.last=Date.now();
 if(!guest.db){
  guest.db=new DatabaseSync(':memory:');
  guest.db.exec('CREATE TABLE sessions(id TEXT PRIMARY KEY,state TEXT NOT NULL,owner TEXT NOT NULL); CREATE TABLE runs(id TEXT PRIMARY KEY,result TEXT NOT NULL,owner TEXT NOT NULL)');
 }
 return guest;
}
setInterval(()=>{for(const [token,g] of guests)if(Date.now()-g.last>=idle)leave(token)},30000).unref();
export function guestPage(html,token){
 const script=`const guestToken='${token}';
function guestFetch(path,options={}){return fetch(path,{...options,headers:{...options.headers,'X-Replay-Guest':guestToken}})}
addEventListener('pagehide',()=>{fetch('/leave',{method:'POST',headers:{'X-Replay-Guest':guestToken},keepalive:true}).catch(()=>{})});
addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
`;
 const sponsor=process.env.REPLAY_SPONSOR_NAME,link=process.env.REPLAY_SPONSOR_URL;
 if(sponsor&&link){
  const url=new URL(link);
  if(url.protocol!=='https:')throw Error('Sponsor URL must use HTTPS');
  const escape=value=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  html=html.replace('</main>',()=>'<footer style="grid-column:1/-1;padding:16px;background:white;color:#292333">Advertisement · <a rel="sponsored noopener noreferrer" target="_blank" href="'+escape(url.href)+'">'+escape(sponsor)+'</a></footer></main>');
 }
 return html.replace('<script>','<script>'+script)
 .replace('await fetch(path,data?', 'await guestFetch(path,data?')
 .replace('await fetch(url,options)','await guestFetch(url,options)')
 .replace('function rememberedSession(){','function rememberedSession(){return null;')
 .replace('function rememberSession(id){','function rememberSession(id){return;')
 .replace('if(location.hash.length>1)','if(false)')
 .replace('location.hash=r.id;','')
 .replace('Run saved. Bookmark this URL to reopen it.','Run complete for this visit.')
 .replace('<main>','<main><p style="grid-column:1/-1;margin:0;padding:8px 16px;background:#eee6fb;color:#332942">Guest workspace · Leaving or refreshing clears this page’s work. Inactive sessions expire after 15 minutes.</p>');
}

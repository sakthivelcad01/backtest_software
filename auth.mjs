import {randomBytes} from 'node:crypto';
const sessions=new Map();
const invalid=(message,status)=>Object.assign(Error(message),{status});
const cookieId=req=>(req.headers.cookie||'').split(/;\s*/).find(v=>v.startsWith('rd_login='))?.slice(9);
export function identity(req){
 const id=cookieId(req),session=sessions.get(id);
 if(session&&session.until>Date.now())return session;
 sessions.delete(id);
 return null;
}
setInterval(()=>{for(const [id,s] of sessions)if(s.until<=Date.now())sessions.delete(id)},60000).unref();
export async function account(req,res,path,secure){
 const cookie=(id,seconds)=>res.setHeader('Set-Cookie','rd_login='+id+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+seconds+(secure?'; Secure':''));
 const current=identity(req);
 if(path==='/auth/me'&&req.method==='GET')return {email:current?.email||null};
 if(req.method!=='POST'||req.headers['content-type']!=='application/json')throw invalid('Expected JSON request',400);
 if(path==='/auth/logout'){sessions.delete(cookieId(req));cookie('',0);return {ok:true}}
 if(!['/auth/signup','/auth/login'].includes(path))throw invalid('Unknown account action',404);
 let body='',size=0;
 for await(const chunk of req){size+=chunk.length;if(size>4096)throw invalid('Input too long',413);body+=chunk.toString()}
 const {email,password}=JSON.parse(body);
 if(typeof email!=='string'||typeof password!=='string'||!email.trim()||!password)throw invalid('Enter email and password',400);
 const url=new URL(process.env.SUPABASE_URL);
 if(url.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(url.hostname))throw invalid('Check Supabase URL',503);
 const signup=path.endsWith('signup');let response;
 try{response=await fetch(new URL('/auth/v1/'+(signup?'signup':'token?grant_type=password'),url),{method:'POST',headers:{apikey:process.env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify({email:email.trim(),password}),signal:AbortSignal.timeout(10000)})}
 catch{throw invalid('Supabase is unreachable. Check your connection and try again.',503)}
 const data=await response.json();
 if(!response.ok)throw invalid(data.msg||data.message||data.error_description||'Authentication failed',response.status);
 if(signup&&!data.access_token)return {confirm:true};
 if(!data.access_token||!data.user?.id||!data.user.email)throw invalid('Incomplete authentication response',502);
 const id=randomBytes(32).toString('hex'),seconds=Math.min(Number(data.expires_in)||3600,86400);
 sessions.delete(cookieId(req));sessions.set(id,{owner:data.user.id,email:data.user.email,until:Date.now()+seconds*1000});
 cookie(id,seconds);return {email:data.user.email};
}

import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Problem, makeLookup, demo, custom } from './places.mjs';

const files={'/':['index.html','text/html; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/supper.webp':['supper.webp','image/webp'],'/icon.svg':['icon.svg','image/svg+xml']};
const maxAge=7*864e5, token=()=>randomBytes(24).toString('base64url'), hash=s=>createHash('sha256').update(s).digest('hex');
const str=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max?v.trim():null;
const bounded=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const api=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data))};
async function body(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))throw new Problem(415,'Send JSON.');
 const chunks=[];let len=0;
 for await(const b of req){len+=b.length;if(len>12000)throw new Problem(413,'This form is too large.');chunks.push(b)}
 try{const v=JSON.parse(Buffer.concat(chunks));if(!v||Array.isArray(v)||typeof v!=='object')throw Error();return v}catch{throw new Problem(400,'Could not read that form.')}
}
export function buildServer({path=':memory:',upstream}={}){
 if(path!==':memory:')mkdirSync(dirname(resolve(path)),{recursive:true});
 const db=new DatabaseSync(path);
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, title TEXT NOT NULL, size INTEGER NOT NULL, created INTEGER NOT NULL, deck TEXT NOT NULL, source TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS members(room TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE, seat INTEGER NOT NULL, secret TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(room,seat), UNIQUE(room,secret));
 CREATE TABLE IF NOT EXISTS votes(room TEXT NOT NULL, seat INTEGER NOT NULL, pick TEXT NOT NULL, yes INTEGER NOT NULL, PRIMARY KEY(room,seat,pick), FOREIGN KEY(room,seat) REFERENCES members(room,seat) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS cache(key TEXT PRIMARY KEY, data TEXT NOT NULL, expiry INTEGER NOT NULL);`);
 const look=makeLookup(db,upstream);
 const rooms=db.prepare('select * from rooms where code=? and created>?');
 const access=new Map();let sweep=0;
 function limit(req,kind){const key=kind+'|'+req.socket.remoteAddress,now=Date.now();const e=access.get(key);const cap={create:35,join:60}[kind];if(!e||e.exp<now){access.set(key,{exp:now+60000,count:1});return} if(++e.count>cap)throw new Problem(429,'Too many attempts. Try again in a minute.');}
 function room(code){const x=rooms.get(code,Date.now()-maxAge);if(!x)throw new Problem(404,'This invite was not found or the room expired.');return x}
 const people=code=>db.prepare('select seat,name from members where room=? order by seat').all(code);
 function auth(req,code){const v=req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{32})$/)?.[1];const m=v&&db.prepare('select seat,name from members where room=? and secret=?').get(code,hash(v));if(!m)throw new Problem(401,'Join this room again on your original device or ask the host for a new invite.');return m}
 function view(r,m){
  const deck=JSON.parse(r.deck), peopleList=people(r.code), all=db.prepare('select seat,count(*) count from votes where room=? group by seat').all(r.code), counts=new Map(all.map(v=>[v.seat,v.count]));
  const guests=peopleList.map(v=>({...v,done:counts.get(v.seat)===deck.length}));
  const finished=guests.length===r.size&&guests.every(v=>v.done);
  const self=m?db.prepare('select pick,yes from votes where room=? and seat=?').all(r.code,m.seat):[];
  let results=null;
  if(finished&&m){
   const sum=new Map(db.prepare('select pick,sum(yes) score from votes where room=? group by pick').all(r.code).map(v=>[v.pick,v.score]));
   results=deck.map((v,i)=>({...v,score:sum.get(v.id)||0,order:i})).sort((a,b)=>b.score-a.score||(a.miles??Infinity)-(b.miles??Infinity)||a.order-b.order).map(({order,...v})=>v);
  }
  return {code:r.code,title:r.title,size:r.size,source:r.source,joined:guests.length,done:guests.filter(x=>x.done).length,finished,me:m?.seat??null,guests:m?guests:undefined,deck:m?deck:undefined,myVotes:self.map(v=>v.pick),results};
 }
 const server=createServer(async(req,res)=>{
  res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','no-referrer');res.setHeader('x-frame-options','DENY');res.setHeader('permissions-policy','geolocation=(self)');
  res.setHeader('content-security-policy',"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:;");
  try{
   const resource=(req.url??'/').split('?')[0];
   if(resource==='/health'&&req.method==='GET')return api(res,200,{ok:true});
   if(!resource.startsWith('/api/')){
    const hit=files[resource]||(/^\/r\/[a-zA-Z0-9_-]{16}\/?$/.test(resource)?files['/']:null);
    if(!hit||!['GET','HEAD'].includes(req.method))return api(res,404,{error:'Not found.'});
    const [file,type]=hit;res.writeHead(200,{'content-type':type,'cache-control':file.endsWith('webp')?'public, max-age=86400':'no-cache'});return res.end(req.method==='HEAD'?undefined:readFileSync(new URL('./'+file,import.meta.url)));
   }
   const now=Date.now();if(now-sweep>3600000){sweep=now;db.prepare('delete from rooms where created<=?').run(now-maxAge);db.prepare('delete from cache where expiry<=?').run(now);for(const [k,e] of access)if(e.exp<now)access.delete(k)}
   if(req.method==='POST'&&req.headers['sec-fetch-site']==='cross-site')throw new Problem(403,'Open the invite directly.');
   if(req.method==='POST'&&resource==='/api/rooms'){
    limit(req,'create');const input=await body(req);const title=str(input.title,65),name=str(input.name,26);
    if(!title||!name||!bounded(input.size,2,12))throw new Problem(400,'Enter a name and event, and choose 2–12 total people, including you.');
    const src=input.mode==='demo'?'demo':input.mode==='custom'?'custom':'osm';
    const deck=src==='demo'?demo:src==='custom'?custom(input.picks):await look(input);
    if(deck.length<2)throw new Problem(422,'Fewer than two restaurants found. Increase the radius or add your own picks.');
    const code=randomBytes(12).toString('base64url'), secret=token();
    db.exec('BEGIN');try{
     db.prepare('insert into rooms values(?,?,?,?,?,?)').run(code,title,input.size,now,JSON.stringify(deck),src);
     db.prepare('insert into members values(?,?,?,?)').run(code,1,hash(secret),name);db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e}
    return api(res,201,{secret,room:view(room(code),{seat:1})});
   }
   const pathMatch=resource.match(/^\/api\/rooms\/([A-Za-z0-9_-]{16})(?:\/(join|vote))?$/);
   if(!pathMatch)return api(res,404,{error:'Not found.'});
   const [,code,action]=pathMatch, r=room(code);
   if(req.method==='GET'&&!action)return api(res,200,view(r,req.headers.authorization?auth(req,code):null));
   if(req.method==='POST'&&action==='join'){
    limit(req,'join');const name=str((await body(req)).name,26);if(!name)throw new Problem(400,'Enter a first name or nickname (maximum 26 characters).');
    const members=people(code);if(members.length>=r.size)throw new Problem(409,'All seats are taken. Ask the host to start a new room if you need more seats.');
    if(members.some(m=>m.name.toLowerCase()===name.toLowerCase()))throw new Problem(409,'That nickname is already in the room. Add an initial.');
    const seat=members.length+1,secret=token();
    db.prepare('insert into members values(?,?,?,?)').run(code,seat,hash(secret),name);
    return api(res,201,{secret,room:view(r,{seat})});
   }
   if(req.method==='POST'&&action==='vote'){
    const m=auth(req,code), {id,yes}=await body(req), deck=JSON.parse(r.deck);
    if(typeof yes!=='boolean'||!deck.some(v=>v.id===id))throw new Problem(400,'Choose a restaurant in this room.');
    const old=db.prepare('select yes from votes where room=? and seat=? and pick=?').get(code,m.seat,id);
    if(old&&old.yes!==Number(yes))throw new Problem(409,'That vote is already recorded. Refresh to continue.');
    db.prepare('insert or ignore into votes values(?,?,?,?)').run(code,m.seat,id,Number(yes));
    return api(res,200,view(r,m));
   }
   return api(res,405,{error:'Method not supported.'});
  }catch(e){if(!(e instanceof Problem))console.error('Unexpected server failure:',e.code??e.name);if(!res.headersSent)api(res,e instanceof Problem?e.code:500,{error:e instanceof Problem?e.message:'Something went wrong. Please try again.'});}
 });
 server.requestTimeout=40000;server.headersTimeout=15000;server.on('close',()=>db.close());return server;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const app=buildServer({path:process.env.DB_PATH||'./var/tablevote.sqlite'});
 app.listen(Number(process.env.PORT)||3000,process.env.HOST||'0.0.0.0',()=>console.log('TableVote is listening'));
}

import test from 'node:test';
import { strict as assert } from 'node:assert';
import { buildServer } from './server.mjs';
import { origin,miles } from './places.mjs';
import { mkdtemp,rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

async function fixture(opts,t){
 const server=buildServer(opts);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t?.after(()=>server.listening&&new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;
 return {server,base,hit:async(path,data,secret)=>{const res=await fetch(base+'/api'+path,{method:data?'POST':'GET',headers:{...(data?{'content-type':'application/json'}:{}),...(secret?{authorization:'Bearer '+secret}:{})},body:data?JSON.stringify(data):undefined});return [res.status,await res.json()]}};
}
const setup={name:'Ana',title:'Friday dinner',size:2,mode:'custom',picks:'Ember | Italian\nMoonrise | Japanese'};
test('two members make the same secret-ballot decision and result is private until completion',async t=>{
 const {hit}=await fixture({},t);
 const [status,h]=await hit('/rooms',setup);assert.equal(status,201);
 const loc='/rooms/'+h.room.code;
 const [,peek]=await hit(loc);assert.equal(peek.joined,1);assert.equal(peek.deck,undefined);assert.equal(peek.guests,undefined);
 const [,g]=await hit(loc+'/join',{name:'Lee'});assert.notEqual(g.secret,h.secret);
 assert.equal((await hit(loc+'/join',{name:'Unexpected guest'}))[0],409);
 assert.equal((await hit(loc+'/vote',{id:'pick0',yes:true}))[0],401);
 assert.equal((await hit(loc+'/vote',{id:'other',yes:true},h.secret))[0],400);
 await hit(loc+'/vote',{id:'pick0',yes:true},h.secret);
 await hit(loc+'/vote',{id:'pick0',yes:true},h.secret);
 assert.equal((await hit(loc+'/vote',{id:'pick0',yes:false},h.secret))[0],409);
 let [,mid]=await hit(loc+'/vote',{id:'pick1',yes:false},h.secret);assert.equal(mid.done,1);assert.equal(mid.results,null);
 await hit(loc+'/vote',{id:'pick0',yes:true},g.secret);
 let [,last]=await hit(loc+'/vote',{id:'pick1',yes:true},g.secret);
 assert.equal(last.finished,true);assert.equal(last.results[0].score,2);assert.equal(last.results[0].name,'Ember');
 assert.equal((await hit(loc))[1].results,null);
 assert.deepEqual((await hit(loc,undefined,h.secret))[1].results,last.results);
});
test('ZIP lookup, GPS distance limits, stale data and shortlist duplicates',async t=>{
 const point=origin({mode:'zip',zip:'77584'});assert.ok(Math.abs(point[0]-29.55)<.15);assert.ok(origin({mode:'zip',zip:'00601'}));
 assert.throws(()=>origin({mode:'zip',zip:'00000'}));
 assert.equal(miles(...point,...point),0);
 let calls=0;
 const items=[[0,'Close cafe',0,0],[1,'Close cafe',0,.0001],[2,'Second',.012,0],[3,'Far',.2,0]];
 const upstream=async u=>{calls++;assert.match(u.searchParams.get('data'),/"amenity"="restaurant"/);return new Response(JSON.stringify({elements:items.map(([id,name,x,y])=>({type:'node',id,lat:point[0]+x,lon:point[1]+y,tags:{name}}))}))};
 const {hit}=await fixture({upstream},t);
 const [s,x]=await hit('/rooms',{...setup,mode:'zip',zip:'77584',radius:3});assert.equal(s,201);assert.deepEqual(x.room.deck.map(p=>p.name),['Close cafe','Second']);
 const [a,y]=await hit('/rooms',{...setup,mode:'gps',lat:point[0],lon:point[1],radius:3});assert.equal(a,201);assert.equal(y.room.deck.length,2);assert.equal(calls,1);assert.ok(!('zip' in y.room));
 const down=await fixture({upstream:async()=>new Response('',{status:429})},t);
 assert.equal((await down.hit('/rooms',{...setup,mode:'zip',zip:'77584',radius:3}))[0],503);
});
test('private rooms survive a server restart',async t=>{
 const d=await mkdtemp(join(tmpdir(),'tablevote-'));t.after(()=>rm(d,{recursive:true,force:true}));
 const path=join(d,'trial.sqlite'), f=await fixture({path});
 const [,h]=await f.hit('/rooms',setup);await new Promise(r=>f.server.close(r));
 const g=await fixture({path},t);assert.equal((await g.hit('/rooms/'+h.room.code,undefined,h.secret))[1].title,setup.title);
});

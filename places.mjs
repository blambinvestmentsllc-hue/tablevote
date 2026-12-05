import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
export class Problem extends Error { constructor(code,msg){super(msg);this.code=code} }
const zips = new Map(gunzipSync(readFileSync(new URL('./us-zcta.csv.gz',import.meta.url))).toString().trim().split('\n').filter(Boolean).map(row=>{const [z,x,y]=row.split(',');return [z,[+x,+y]]}));
export function origin(input) {
  if(input.mode==='zip'){
    const zip=String(input.zip??'').trim();
    if(!/^\d{5}$/.test(zip))throw new Problem(400,'Enter a five-digit U.S. ZIP code.');
    const p=zips.get(zip);if(!p)throw new Problem(400,'That ZIP has no mapped center. Try a nearby ZIP or use location.');
    return p;
  }
  if(input.mode==='gps'&&Number.isFinite(input.lat)&&Number.isFinite(input.lon)&&Math.abs(input.lat)<=90&&Math.abs(input.lon)<=180)return [input.lat,input.lon];
  throw new Problem(400,'Choose ZIP code or allow location first.');
}
export function miles(a,b,c,d) {const r=Math.PI/180;return 3958.7613*2*Math.asin(Math.sqrt(Math.min(1,Math.sin((c-a)*r/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin((d-b)*r/2)**2)))}
const trim=(x,n=96)=>typeof x==='string'?x.trim().slice(0,n):'';
const nameKey=t=>t.normalize('NFKD').toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu,'');
export const demo=[
 ['Ember & Olive','Italian','Fictional neighborhood spot'],
 ['Golden Hour Tacos','Mexican','Fictional neighborhood spot'],
 ['Moonrise Noodles','Noodles','Fictional neighborhood spot'],
 ['The Buttered Bun','Burgers','Fictional neighborhood spot'],
 ['Juniper Table','Modern American','Fictional neighborhood spot'],
 ['Salt & Citrus','Mediterranean','Fictional neighborhood spot']
].map(([name,cuisine,address],i)=>({id:'demo'+i,name,cuisine,address,miles:null}));
export function custom(raw) {
 if(typeof raw!=='string'||raw.length>3800)throw new Problem(400,'Enter restaurant names, one per line.');
 const uniq=new Map();
 for(const line of raw.split(/\r?\n/)){
   const [n,c]=line.split('|'), name=trim(n), k=nameKey(name);
   if(k&&!uniq.has(k))uniq.set(k,{id:'pick'+uniq.size,name,cuisine:trim(c,50)||'Group pick',address:'',miles:null});
 }
 const list=[...uniq.values()];if(list.length<2||list.length>12)throw new Problem(400,'Add 2–12 distinct restaurant names.');
 return list;
}
export function parseOverpass(json){
 if(!Array.isArray(json.elements)||json.remark)throw Error('Invalid restaurant response');
 return json.elements.slice(0,25000).map(e=>{
  const a=e.lat??e.center?.lat,b=e.lon??e.center?.lon,t=e.tags??{};
  if(!['node','way','relation'].includes(e.type)||!Number.isSafeInteger(e.id)||!Number.isFinite(a)||!Number.isFinite(b)||!trim(t.name))return null;
  return {id:e.type+e.id,name:trim(t.name),lat:a,lon:b,cuisine:trim(t.cuisine?.replace?.(/[_;]/g,' '),50)||'Restaurant',address:trim([t['addr:housenumber'],t['addr:street']].filter(Boolean).join(' '),110)};
 }).filter(Boolean);
}
export function parseGeoapify(json){
 if(!Array.isArray(json.features))throw Error('Invalid restaurant response');
 return json.features.slice(0,500).flatMap(f=>{
  const p=f.properties??{}, a=p.lat??f.geometry?.coordinates?.[1], b=p.lon??f.geometry?.coordinates?.[0], id=trim(p.place_id,280), name=trim(p.name);
  if(!id||!name||!Number.isFinite(a)||!Number.isFinite(b))return [];
  return [{id:'geo-'+id,name,lat:a,lon:b,cuisine:trim(p.catering?.cuisine,50)||'Restaurant',address:trim([p.housenumber,p.street].filter(Boolean).join(' '),110)||trim(p.address_line2,110)}];
 });
}
export function makeLookup(db, upstream=fetch){
 let queue=Promise.resolve(), pending=new Map(), inflight=0, lastAt=0;
 const endpoint=process.env.OVERPASS_URL||'https://overpass.private.coffee/api/interpreter';
 const label=process.env.CONTACT_URL||'private-pilot';
 const providerKey=process.env.GEOAPIFY_KEY;
 return async input=>{
  const [lat,lon]=origin(input), radius=input.radius;
  if(![1,3,5,10,15].includes(radius))throw new Problem(400,'Choose one of the listed radiuses.');
  // Bucket ZIP/GPS searches. The upstream receives an approximate center; exact GPS
  // stays in request memory, is never logged or stored, and is used only for final filtering.
  const x=+lat.toFixed(2), y=+lon.toFixed(2), key=[providerKey?'geo':'osm',x,y,radius].join(':');
  let candidates=db.prepare('select data from cache where key=? and expiry>?').get(key,Date.now());
  if(candidates) candidates=JSON.parse(candidates.data);
  else {
   if(!pending.has(key)){
    if(inflight>=4)throw new Problem(503,'Restaurant search is busy. Try again shortly or add your own picks.');
    ++inflight;
    const job=queue.then(async()=>{
      const delay=Math.max(0,2500-(Date.now()-lastAt));if(delay)await new Promise(r=>setTimeout(r,delay));lastAt=Date.now();
      const meters=Math.round(radius*1609.344+900);
      const query=`[out:json][timeout:12];nwr(around:${meters},${x},${y})["amenity"="restaurant"]["name"];out center;`;
      try{
       const u=new URL(providerKey?'https://api.geoapify.com/v2/places':endpoint);
       const headers={'User-Agent':'TableVote/0.1 ('+label+')',Accept:'application/json'};
       if(providerKey){
        u.searchParams.set('categories','catering.restaurant');
        u.searchParams.set('filter',`circle:${y},${x},${meters}`);
        u.searchParams.set('bias',`proximity:${y},${x}`);
        u.searchParams.set('limit','80');headers['x-api-key']=providerKey;
       }else u.searchParams.set('data',query);
       const res=await upstream(u,{headers,signal:AbortSignal.timeout(16500)});
       if(!res.ok)throw Error();const json=await res.json();
       const rows=providerKey ? parseGeoapify(json) : parseOverpass(json);
       db.prepare('insert or replace into cache values(?,?,?)').run(key,JSON.stringify(rows),Date.now()+3600000);
       return rows;
      }catch{throw new Problem(503,'The restaurant directory is temporarily unavailable. Try again or add your own favorites.')}
    });
    queue=job.catch(()=>{});pending.set(key,job);job.finally(()=>{pending.delete(key);--inflight}).catch(()=>{});
   }
   candidates=await pending.get(key);
  }
  const sorted=candidates.map(({lat:a,lon:b,...v})=>({...v,point:[a,b],miles:miles(lat,lon,a,b)})).filter(v=>v.miles<=radius).sort((a,b)=>a.miles-b.miles||a.id.localeCompare(b.id));
  const chosen=[];
  for(const v of sorted){ if(chosen.some(w=>nameKey(v.name)===nameKey(w.name)&&miles(...v.point,...w.point)<.12))continue;chosen.push(v);if(chosen.length===12)break; }
  return chosen.map(({point,miles:m,...v})=>({...v,miles:Math.ceil(m*10)/10,point}));
 };
}

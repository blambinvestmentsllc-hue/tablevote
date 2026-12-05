const app=document.querySelector('#app'), announce=document.querySelector('#announce');
const pages=location.origin==='https://blambinvestmentsllc-hue.github.io'&&location.pathname.startsWith('/tablevote/');
const rootPath=pages?'/tablevote/':'/';
const apiOrigin=pages?'https://tablevote.bradford-lamb.chatgpt.site':'';
const code=pages?new URLSearchParams(location.search).get('room')?.match(/^[\w-]{16}$/)?.[0]:location.pathname.match(/^\/r\/([\w-]{16})\/?$/)?.[1];
const roomPath=code=>pages?rootPath+'?room='+encodeURIComponent(code):'/r/'+code;
const storage='tablevote:'+code;
const get=k=>{try{return localStorage.getItem(k)}catch{return null}};
const put=(k,v)=>{try{localStorage.setItem(k,v);return true}catch{return false}};
const del=k=>{try{localStorage.removeItem(k)}catch{}};
let secret=code?(get(storage)||(()=>{try{return sessionStorage.getItem(storage)}catch{return null}})()):null, room=null, busy=false, loading=false, message='', poll=null, viewKey='', serial=0, hostDraft='', hostOpen=false, hostStatus='';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const sym={heart:'<path d="M12 20s-8-4.7-8-10a4.2 4.2 0 0 1 8-1.9A4.2 4.2 0 0 1 20 10c0 5.3-8 10-8 10Z"/>',cross:'<path d="m6 6 12 12M18 6 6 18"/>',pin:'<path d="M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>',arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',star:'<path d="M12 1v22M1 12h22M4 4l16 16m0-16L4 20"/>'};
const icon=n=>'<svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+sym[n]+'</svg>';
async function api(path,{data,auth=secret}={}){
 const res=await fetch(apiOrigin+'/api'+path,{credentials:'omit',headers:{...(data?{'content-type':'application/json'}:{}),...(auth?{authorization:'Bearer '+auth}:{})},method:data?'POST':'GET',body:data?JSON.stringify(data):undefined});
 const j=await res.json();if(!res.ok){const err=new Error(j.error);err.status=res.status;throw err}return j;
}
function tell(s){announce.textContent=s}
function errorIn(el,s){el.textContent=s;el.hidden=!s;tell(s)}
function landing(){
 app.innerHTML=`<section class="hero"><div class="herocopy"><span class="upper kicker"><i></i> PICK A PLACE. KEEP THE PEACE.</span><h1>Good food.<br><em>Great company.</em></h1><p class="subtitle">Dinner plans without the 47-message group chat. Swipe on real places nearby and let the whole table pick.</p><div class="herolinks"><a href="#start" class="button primary">Start a table ${icon('arrow')}</a><button id="demo" class="button quiet">Try a solo demo</button><button id="share-site" class="button quiet" type="button">Share TableVote</button></div><div id="share-link" class="share-link" hidden><label>Homepage link<input id="share-url" readonly></label></div><div class="rulestrip"><span><b>01</b> Pick an area</span><span><b>02</b> Share the link</span><span><b>03</b> Find a match</span></div></div><div class="heroimage" role="img" aria-label="A warmly lit dinner table with pasta, tacos and cocktails"><span class="photoindex upper">THE ART OF GOING OUT</span><span class="seal">${icon('star')}<b>THE<br>GOOD<br>STUFF</b></span><div class="photobottom"><span>Tonight’s special</span><strong>Everybody eats.</strong></div></div></section>
 <section class="setup" id="start" aria-labelledby="setup-title"><div><span class="upper kicker"><i></i> THE INVITATION</span><h2 id="setup-title">Set the table.</h2><p>You choose the radius. Everyone gets the same deck. The place with the most yes votes wins.</p><p class="tiny">No account needed. Only the host sets the search location.</p></div>
 <form id="new" class="panel form"><div class="formgrid"><label>Event<input name="title" maxlength="65" placeholder="Friday night dinner" required></label><label>Your name<input name="name" maxlength="26" placeholder="Sam" required></label></div>
 <label>People, including you<select name="size">${[2,3,4,5,6,7,8,9,10,11,12].map(n=>'<option'+(n===4?' selected':'')+'>'+n+'</option>').join('')}</select></label>
 <fieldset><legend>Find restaurants by</legend><div class="segment"><label><input type="radio" name="mode" value="zip" checked><span>ZIP code</span></label><label><input type="radio" name="mode" value="gps"><span>My location</span></label><label><input type="radio" name="mode" value="custom"><span>My own list</span></label></div></fieldset>
 <div id="zip" class="formgrid"><label>U.S. ZIP code<input name="zip" inputmode="numeric" autocomplete="postal-code" maxlength="5" pattern="[0-9]{5}" placeholder="77584" required></label><label>Radius<select name="radius"><option value="1">1 mile</option><option value="3" selected>3 miles</option><option value="5">5 miles</option><option value="10">10 miles</option><option value="15">15 miles</option></select></label></div>
 <div id="gps" hidden><button id="locate" type="button" class="button outline">${icon('pin')} Allow location</button><p class="tiny" id="gps-note">Your browser asks first. Precise location isn’t stored or shown to friends.</p></div>
 <label id="custom" hidden>Restaurant names, one per line<textarea name="picks" rows="4" maxlength="3800" placeholder="Rose & Rye | Italian&#10;The Corner Table | American"></textarea><span class="tiny">2–12 names. Add an optional cuisine after a | symbol.</span></label>
 <p id="form-error" class="error" role="alert" hidden></p><button class="button primary full" type="submit">Create room ${icon('arrow')}</button><span class="tiny">Invites expire after 7 days. GPS requires HTTPS or localhost. Distance is straight-line, not drive time.</span></form></section>`;
 let coords=null;
 const form=document.querySelector('#new');
 const toggle=()=>{
   const mode=form.elements.mode.value;
   document.querySelector('#zip').hidden=mode==='custom'; form.elements.zip.closest('label').hidden=mode!=='zip';form.elements.zip.required=mode==='zip';form.elements.zip.disabled=mode!=='zip';
   document.querySelector('#gps').hidden=mode!=='gps';document.querySelector('#custom').hidden=mode!=='custom';form.elements.picks.required=mode==='custom';form.elements.picks.disabled=mode!=='custom';
 };
 form.addEventListener('change',toggle);toggle();
 document.querySelector('#locate').onclick=()=>{
   const n=document.querySelector('#gps-note');if(!navigator.geolocation||!isSecureContext)return errorIn(n,'Location requires HTTPS. Use a ZIP code instead.');
   n.textContent='Waiting for permission…';navigator.geolocation.getCurrentPosition(p=>{coords={lat:p.coords.latitude,lon:p.coords.longitude};n.textContent='Location ready. Your friends won’t see it.';tell(n.textContent)},()=>{coords=null;n.textContent='Location couldn’t be read. You can use a ZIP code instead.'},{timeout:10000,maximumAge:60000});
 };
 form.onsubmit=async e=>{
  e.preventDefault();const x=Object.fromEntries(new FormData(form));const submit=form.querySelector('button[type=submit]'),err=document.querySelector('#form-error');
  if(x.mode==='gps'&&!coords)return errorIn(err,'Allow location first, or choose ZIP code.');
  if(!put('tablevote:check','1'))return errorIn(err,'Enable browser storage before starting a table so your seat is not lost.');del('tablevote:check');
  submit.disabled=true;submit.textContent=x.mode==='custom'?'Setting the table…':'Finding restaurants…';errorIn(err,'');
  try{
   const r=await api('/rooms',{data:{...x,size:+x.size,radius:+x.radius,...(x.mode==='gps'?coords:{})}});
   const key='tablevote:'+r.room.code;if(!put(key,r.secret)){history.replaceState(null,'',roomPath(r.room.code));secret=r.secret;room=r.room;try{sessionStorage.setItem(key,r.secret)}catch{};window.location.replace(roomPath(r.room.code)+'#storage');return;}
   location.href=roomPath(r.room.code);
  }catch(e){errorIn(err,e.message);submit.disabled=false;submit.innerHTML='Create room '+icon('arrow')}
 };
 document.querySelector('#share-site').onclick=async e=>{
  const button=e.currentTarget,url=new URL(rootPath,location.origin).href;
  if(navigator.share)try{await navigator.share({title:'TableVote',text:'Pick dinner together.',url});return;}catch(err){if(err.name==='AbortError')return;}
  try{
   await navigator.clipboard.writeText(url);
   button.textContent='Homepage link copied';tell('Homepage link copied.');return;
  }catch{}
  const wrapper=document.querySelector('#share-link'),field=document.querySelector('#share-url');
  wrapper.hidden=false;field.value=url;field.focus();field.select();tell('Select and copy the homepage link.');
 };
 document.querySelector('#demo').onclick=()=>{sim={i:0,score:{}};sandbox()};
}
function shell(markup){app.innerHTML='<section class="roomlayout">'+markup+'</section>'}
const flavors=['rust','olive','plum','navy','teal','earth'];
const art=['✺','✿','✸','✦','❋','◆'];
function card(p,n,cap){
 return `<article class="foodcard ${flavors[n%flavors.length]}" id="swipe-card" aria-label="${esc(p.name)}"><div class="cardtop upper"><span>${esc(p.cuisine)}</span><span>${cap}</span></div><div class="plate" aria-hidden="true"><div><span>${art[n%art.length]}</span></div></div><span class="verdict" aria-hidden="true"></span><div class="cardcopy"><h2>${esc(p.name)}</h2><p>${p.miles===null?'':esc(p.miles)+' mi'+(p.address?' · ':'')}${esc(p.address||((p.miles===null)?'On the menu':''))}</p></div></article>`;
}
function actions(){return `<div class="actions"><button class="pick no" id="no" type="button" aria-label="Pass">${icon('cross')}<span>Pass</span></button><button class="pick yes" id="yes" type="button" aria-label="Yes">${icon('heart')}<span>Yes</span></button></div><p class="tiny passhelp">Swipe left to pass, right to say yes. Arrow keys work too.</p>`}
function wire(vote){
 document.querySelector('#yes').onclick=()=>vote(true);document.querySelector('#no').onclick=()=>vote(false);
 const el=document.querySelector('#swipe-card');let ptr=null, start=0,d=0,sy=0,vertical=false;
 el.onpointerdown=e=>{if(e.button!==0||ptr!==null)return;ptr=e.pointerId;start=e.clientX;sy=e.clientY;d=0;vertical=false;el.setPointerCapture(ptr)};
 el.onpointermove=e=>{
   if(e.pointerId!==ptr)return;d=e.clientX-start;
   if(Math.abs(e.clientY-sy)>22&&Math.abs(e.clientY-sy)>Math.abs(d))vertical=true;
   if(vertical)return;
   el.style.transform=`translateX(${Math.max(-135,Math.min(d,135))}px) rotate(${d/12}deg)`;
   const a=el.querySelector('.verdict');a.textContent=d>0?'YES!':'PASS';a.classList.toggle('red',d<0);a.style.opacity=Math.min(Math.abs(d)/90,1);
 };
 function end(e,use){if(ptr!==e.pointerId)return;ptr=null;el.style.transform='';el.querySelector('.verdict').style.opacity=0;if(use&&!vertical&&Math.abs(d)>65)vote(d>0)}
 el.onpointerup=e=>end(e,true);el.onpointercancel=e=>end(e,false);
}
function copied(){const target=document.querySelector('#invite');navigator.clipboard?.writeText(target.value).then(()=>{document.querySelector('#copy').textContent='Copied!';tell('Invite copied')},()=>{target.select();tell('Select and copy the invite link.')})??target.select()}
function render(force=false){
 if(!room)return;
 const activeHostInput=document.activeElement?.id==='host-restaurant';
 const key=JSON.stringify([room.deck?.length,room.canAddPicks,room.me,room.joined,room.done,room.guests?.map(x=>x.done),room.myVotes,room.finished,message]);
 if(!force&&key===viewKey)return;viewKey=key;
 if(room.me===null){
  shell(`<div class="intro roomintro"><span class="upper kicker"><i></i> YOU’RE INVITED</span><h1>${esc(room.title)}</h1><p>${room.joined} of ${room.size} seats taken.</p></div><form class="panel form" id="join"><h2>Pull up a chair.</h2><label>Your name<input required name="name" maxlength="26" autofocus placeholder="Sam"></label><p class="error" id="join-error" role="alert" hidden></p><button class="button primary full">Join and vote ${icon('arrow')}</button><span class="tiny">Your name is visible to the group, but individual votes stay private.</span></form>`);
  const form=document.querySelector('#join');form.onsubmit=async e=>{e.preventDefault();const b=form.querySelector('button');b.disabled=true;
   try{const j=await api('/rooms/'+code+'/join',{data:Object.fromEntries(new FormData(form)),auth:null});secret=j.secret;if(!put(storage,secret))tell('Keep this tab open; this browser cannot save your seat.');room=j.room;render(true);startPoll();}
   catch(e){errorIn(document.querySelector('#join-error'),e.message);b.disabled=false}};
  return;
 }
 const next=room.deck.find(x=>!room.myVotes.includes(x.id)), n=room.myVotes.length;
 const hostForm=room.canAddPicks?`<details class="panel host-picks"${hostOpen?' open':''}><summary>Add a restaurant</summary><form id="host-picks" class="form"><p class="tiny">Only the host can add picks. Everyone gets the updated list. It locks after the first vote.</p><div class="host-fields"><label>Restaurant name<input id="host-restaurant" name="name" required maxlength="96" value="${esc(hostDraft)}" placeholder="e.g. Your favorite taco spot"></label><button class="button outline" type="submit">Add to the list</button></div><p id="host-picks-error" class="error" role="alert" hidden></p><p id="host-picks-status" class="tiny" role="status"${hostStatus?'':' hidden'}>${esc(hostStatus)}</p></form></details>`:'';
 const roster=`<aside class="panel roster"><span class="upper kicker"><i></i> THE GUEST LIST</span><h3>${room.done} of ${room.size} ready</h3><p class="tiny">${room.joined} joined · Results unlock when everyone finishes.</p><ul>${room.guests.map(p=>`<li><span class="avatar">${esc([...p.name][0]?.toUpperCase())}</span><strong>${esc(p.name)}${p.seat===room.me?' (you)':''}</strong><span class="tiny">${p.done?'Ready':'Voting'}</span></li>`).join('')}</ul><label class="tiny" for="invite">Invite link</label><div class="invite"><input id="invite" readonly value="${esc(location.origin+roomPath(room.code))}"><button id="copy" class="button outline" type="button">Copy</button></div></aside>`;
 let content;
 if(room.finished&&room.results){
  const [winner,...rows]=room.results;
  const tied=rows.some(x=>x.score===winner.score);
  const map=winner.point?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(winner.name+' '+winner.point.join(',')):null;
  content=`<div class="reveal"><div class="upper kicker"><i></i> ${winner.score?'THE TABLE HAS SPOKEN':'NO MATCH THIS ROUND'}</div><h2>${winner.score?esc(winner.name):'Nobody said yes.'}</h2><p>${winner.score?winner.score+' of '+room.size+' said yes'+(winner.score===room.size?' · Unanimous!':''):'Start a new room with a bigger radius or a new list.'}</p>${tied&&winner.score?'<p class="tiny">Ties go to the closer restaurant, then to the first in the deck.</p>':''}${map&&winner.score?`<a class="button primary" href="${esc(map)}" target="_blank" rel="noopener noreferrer">Open in Maps ↗</a>`:''}</div><ol class="results">${room.results.map((p,i)=>`<li><span>0${i+1}</span><strong>${esc(p.name)}</strong><b>${p.score} / ${room.size}</b></li>`).join('')}</ol>`;
 } else if(next){
  content=`<div class="deck">${card(next,n,String(n+1).padStart(2,'0')+' / '+room.deck.length)}${actions()}<p id="vote-error" class="error" role="alert" hidden></p><div class="progress" aria-label="Voting progress">${room.deck.map((_,i)=>`<span class="${i<n?'done':''}"></span>`).join('')}</div></div>`;
 } else content=`<div class="reveal waiting"><div class="upper kicker"><i></i> VOTES IN</div><span class="waitstar" aria-hidden="true">✳</span><h2>Good taste takes time.</h2><p>Stay here or come back. The match appears after everyone votes.</p></div>`;
 shell(`<div class="intro roomintro"><span class="upper kicker"><i></i> ${room.source==='demo'?'FICTIONAL TEST ROOM':'THE DINNER TABLE'}</span><h1>${esc(room.title)}</h1><p>${room.deck.length} restaurants · ${room.size} people</p></div>${hostForm}<div class="roomgrid"><div>${content}</div>${roster}</div>`);
 document.querySelector('#copy').onclick=copied;
 const form=document.querySelector('#host-picks');
 if(form){
  const details=form.closest('details'),input=form.elements.name;
  details.ontoggle=()=>{hostOpen=details.open};
  input.oninput=()=>{hostDraft=input.value;hostStatus='';document.querySelector('#host-picks-status').hidden=true};
  if(activeHostInput)input.focus({preventScroll:true});
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;busy=true;++serial;
   const button=form.querySelector('button'),err=form.querySelector('#host-picks-error');
   const name=input.value.trim();button.disabled=true;errorIn(err,'');
   try{
    room=await api('/rooms/'+code+'/picks',{data:{name}});
    hostDraft='';hostOpen=true;hostStatus=name+' added to everyone’s list.';
    render(true);document.querySelector('#host-restaurant')?.focus({preventScroll:true});tell(hostStatus);
   }catch(e){errorIn(err,e.message);button.disabled=false;}
   finally{busy=false}
  };
 }

 if(next&&!room.finished)wire(async yes=>{
   if(busy)return;busy=true;const a=document.activeElement?.id;const errEl=document.querySelector('#vote-error');
   document.querySelectorAll('.pick').forEach(b=>b.disabled=true);
   try{++serial;room=await api('/rooms/'+code+'/vote',{data:{id:next.id,yes}});message='';render(true);if(a==='yes'||a==='no')document.querySelector('#'+a)?.focus({preventScroll:true});tell(room.finished?'The group result is ready.':yes?'Yes recorded.':'Pass recorded.')}
   catch(e){errorIn(errEl,e.message);document.querySelectorAll('.pick').forEach(b=>b.disabled=false)}
   finally{busy=false}
 });
}
function startPoll(){if(poll||!secret)return;poll=setInterval(async()=>{
 if(document.hidden||busy||loading||room?.finished)return;loading=true;const seq=serial;
 try{const r=await api('/rooms/'+code);if(seq===serial&&!busy){room=r;render()}}
 catch(e){if(e.status===404){clearInterval(poll);showError(e.message)}}finally{loading=false}
},2700)}
function showError(s){shell(`<div class="intro roomintro"><h1>Table not found.</h1><p>${esc(s)}</p><a href="${rootPath}" class="button primary">Start a table</a></div>`)}
let sim=null;
const demoDeck=[{name:'Ember & Olive',cuisine:'Italian'},{name:'Golden Hour Tacos',cuisine:'Mexican'},{name:'Moonrise Noodles',cuisine:'Japanese'},{name:'Juniper Table',cuisine:'New American'}].map((p,i)=>({...p,miles:null,id:i,address:'Fictional demo restaurant'}));
function sandbox(){
 const {i,score}=sim,d=demoDeck[i];const lead=demoDeck.filter(x=>score[x.id]).sort((a,b)=>score[b.id]-score[a.id])[0];
 shell(`<div class="intro roomintro"><span class="upper kicker"><i></i> SOLO DEMO · FICTIONAL PICKS</span><h1>Friday bites<span class="dot">.</span></h1><p>Two simulated friends vote with you. No room or data is saved.</p></div><div class="demo">${d?card(d,i,'0'+(i+1)+' / '+demoDeck.length)+actions():`<div class="reveal"><span class="upper kicker"><i></i> DEMO RESULT</span><h2>${esc(lead?.name??'No match')}</h2><p>${lead?score[lead.id]+' of 3 demo yes votes':'Everyone passed.'}</p><a href="${rootPath}#start" class="button primary">Start a real table ${icon('arrow')}</a></div>`}<button class="button quiet" id="back-demo">Back to home</button></div>`);
 if(d)wire(yes=>{score[i]=[2,1,0,1][i]+Number(yes);sim.i++;sandbox();document.querySelector(yes?'#yes':'#no')?.focus()});
 document.querySelector('#back-demo').onclick=()=>{sim=null;landing();scrollTo(0,0)};
}
document.addEventListener('keydown',e=>{
 if((e.key==='ArrowLeft'||e.key==='ArrowRight')&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName??'')){
  const b=document.querySelector(e.key==='ArrowRight'?'#yes':'#no');if(b&&!b.disabled){e.preventDefault();b.click()}
 }
});
if(code){
 if(location.hash==='#storage')tell('Your browser blocked local storage. Enable it to save a new seat.');
 api('/rooms/'+code).catch(e=>{if(e.status!==401)throw e;del(storage);secret=null;return api('/rooms/'+code,{auth:null})}).then(r=>{room=r;render();startPoll()}).catch(e=>showError(e.message));
}else {landing();if(location.hash==='#start')document.querySelector('#start').scrollIntoView();}

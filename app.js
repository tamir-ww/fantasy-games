// השורד האחרון — Last Man Standing on FPL points.
// Data: data.json (built from the FPL API by the GitHub Action) + Firebase (users, leagues, members, picks, gws locks).
import {CFG} from './config.js';
const SITE='https://tamir-ww.github.io/fantasy-games/';
const POS={1:'שוער',2:'מגן',3:'קשר',4:'חלוץ'};
const STATUS={d:'בספק',i:'פצוע',s:'מושעה',u:'לא זמין',n:'לא בסגל'};
const S={user:null,authReady:false,users:{},leagues:{},members:{},picks:{},gws:{},data:null,loaded:{},memo:{},
  lg:(()=>{try{return localStorage.getItem('lms-lg')||null}catch(e){return null}})(),view:'pick',joinCode:null,codeIn:'',
  f:{q:'',pos:0,team:0,sort:'total',avail:false,n:40},open:null,pending:null,busy:false,applyAll:true,
  nf:{name:'',start:null,thr:4},ef:{},shareOpen:null,editing:null,confirm:null,auth:{mode:'in',email:'',name:''},nameIn:'',setDirty:false};
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=()=>new Date().toISOString();
const now=()=>Date.now();
const fmt=new Intl.DateTimeFormat('he-IL',{weekday:'short',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'});
const fmtD=t=>t&&isFinite(t)?fmt.format(new Date(t)):'';
function toast(m,bad){const t=$('#toast');t.textContent=m;t.className='toast show'+(bad?' bad':'');clearTimeout(toast.h);toast.h=setTimeout(()=>{t.className='toast'},3600)}
function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
function cd(t){const d=t-now();if(!isFinite(d))return '';if(d<=0)return 'נעול';const m=Math.floor(d/6e4),h=Math.floor(m/60),D=Math.floor(h/24);if(D>=2)return `בעוד ${D} ימים`;if(D===1)return `בעוד יום ו-${h-24} שע׳`;if(h>=1)return `בעוד ${h} שע׳ ו-${m%60} דק׳`;return `בעוד ${m} דק׳`}
const AUTHERR={'auth/invalid-credential':'המייל או הסיסמה לא נכונים','auth/wrong-password':'הסיסמה לא נכונה','auth/user-not-found':'אין חשבון עם המייל הזה','auth/email-already-in-use':'כבר יש חשבון עם המייל הזה. נסו להתחבר.','auth/weak-password':'הסיסמה צריכה לפחות 6 תווים','auth/invalid-email':'כתובת המייל לא תקינה','auth/too-many-requests':'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.','auth/popup-closed-by-user':'חלון הכניסה נסגר','auth/unauthorized-domain':'הדומיין עוד לא מאושר ב-Firebase'};
const errMsg=e=>AUTHERR[e?.code]||(e?.code==='permission-denied'?'הפעולה נחסמה. ייתכן שהמחזור כבר ננעל.':'משהו השתבש, נסו שוב.');

// ---------- Firebase (or a test double) ----------
async function fbApi(c){const V='10.14.1';
  const [{initializeApp},A,F]=await Promise.all([import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)]);
  const app=initializeApp(c.firebase);const auth=A.getAuth(app);auth.languageCode='he';const db=F.getFirestore(app);
  const snapMap=q=>{const m={};q.forEach(d=>{m[d.id]=d.data()});return m};
  return {
    onAuth:cb=>A.onAuthStateChanged(auth,u=>cb(u&&{uid:u.uid,name:u.displayName||'',email:u.email||''})),
    google:async()=>{const p=new A.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});try{await A.signInWithPopup(auth,p)}catch(e){if(['auth/popup-blocked','auth/operation-not-supported-in-this-environment','auth/cancelled-popup-request'].includes(e.code))return A.signInWithRedirect(auth,p);throw e}},
    emailIn:(e,p)=>A.signInWithEmailAndPassword(auth,e,p),
    emailUp:async(e,p,name)=>{const r=await A.createUserWithEmailAndPassword(auth,e,p);if(name)await A.updateProfile(r.user,{displayName:name})},
    reset:e=>A.sendPasswordResetEmail(auth,e),
    out:()=>A.signOut(auth),
    sub:(col,cb,err)=>F.onSnapshot(F.collection(db,col),q=>cb(snapMap(q)),err),
    set:(path,data,merge)=>F.setDoc(F.doc(db,path),data,{merge:!!merge}),
    del:path=>F.deleteDoc(F.doc(db,path)),
    ts:d=>F.Timestamp.fromDate(d)
  }}
const API=window.__mockApi||await fbApi(CFG);
const isAdmin=()=>!!S.user&&!!CFG.admin&&S.user.email.toLowerCase()===CFG.admin.toLowerCase();

// ---------- data helpers ----------
const D=()=>S.data||{teams:[],events:[],locks:{},fix:[],players:[],l5g:[],points:{},snap:{}};
const lockT=g=>{const t=D().locks[g];return t?Date.parse(t):Infinity};
const dl=lockT;
const pl=id=>S.memo.pmap?S.memo.pmap.get(id):(S.memo.pmap=new Map(D().players.map(p=>[p.id,p]))).get(id);
const tshort=id=>S.memo.tm?.get(id)?.short||'?';
const tname=id=>S.memo.tm?.get(id)?.name||'?';
const ptsOf=(g,p)=>p==null?0:(D().points?.[g]?.[p]?.[0]??0);
const nm=u=>S.users[u]?.name||(u===S.user?.uid?'אני':'משתתף');
const fixFor=(team,g)=>D().fix.filter(f=>f[1]===g&&(f[2]===team||f[3]===team));
function leagueList(){if(S.memo.LG)return S.memo.LG;const out=[];for(const id in S.leagues){const x=S.leagues[id];if(x&&x.name&&x.startGw)out.push({id,name:String(x.name),startGw:+x.startGw,threshold:+x.threshold||4,owner:x.owner,global:!!x.global})}
  out.sort((a,b)=>(b.global-a.global)||String(a.name).localeCompare(b.name,'he'));return S.memo.LG=out}
const LG=id=>leagueList().find(l=>l.id===id)||null;
const GLOBAL=()=>LG('all');
function members(L){const k='m'+L.id;if(S.memo[k])return S.memo[k];return S.memo[k]=Object.values(S.members).filter(m=>m.league===L.id).map(m=>m.uid)}
const isMember=(L,u)=>!!u&&!!L&&members(L).includes(u);
const myLeagues=()=>leagueList().filter(L=>isMember(L,S.user?.uid));
const DUMMY={id:'all',name:'הליגה של כולם',startGw:D().start||13,threshold:4,global:true};
function CL(){const L=S.lg&&LG(S.lg);if(L&&isMember(L,S.user?.uid))return L;const m=myLeagues();return m[0]||GLOBAL()||DUMMY}
const thr=(L=CL())=>L.threshold??4;
const start=(L=CL())=>L.startGw;
const started=(L=CL())=>now()>=lockT(L.startGw);
const pkey=(u,L,g)=>`${u}_${L.id}_g${g}`;
const rawPick=(u,g,L=CL())=>S.picks[pkey(u,L,g)]||null;

function used(u,g,L=CL()){const k=L.id+'|u'+u+':'+g;if(S.memo[k])return S.memo[k];const s=new Set();for(let x=L.startGw;x<g;x++){const e=effPick(u,x,L);if(e&&e.p!=null)s.add(e.p)}return S.memo[k]=s}
function prevTeam(u,g,L=CL()){if(g-1<L.startGw)return null;const e=effPick(u,g-1,L);return e?e.t:null}
function reason(u,g,p,L=CL()){if(used(u,g,L).has(p.id))return 'כבר בחרת בו';const t=prevTeam(u,g,L);if(t!=null&&t===p.team)return 'קבוצה מהמחזור הקודם';return ''}
function autoPick(u,g,L=CL()){const k=L.id+'|a'+u+':'+g;if(k in S.memo)return S.memo[k];const t=prevTeam(u,g,L),us=used(u,g,L);const sn=D().snap?.[g];const ok=sn?new Set(sn):null;
  const c=D().players.filter(p=>(ok?ok.has(p.id):p.status==='a')&&!us.has(p.id)&&p.team!==t).sort((a,b)=>a.id-b.id);
  return S.memo[k]=c.length?(p=>({p:p.id,t:p.team,auto:true}))(c[hash(u+':'+g+':'+L.id)%c.length]):null}
function effPick(u,g,L=CL()){const p=rawPick(u,g,L);if(p)return p;if(g>=L.startGw&&now()>=lockT(g))return autoPick(u,g,L);return null}
// pass: reached the threshold and his match(es) ended; fail: matches over (bonus confirmed) and below it
function pickStatus(g,e,L){if(!e||e.p==null)return {pts:0,st:'fail'};const p=pl(e.p);const fx=fixFor(p?p.team:e.t,g);const pts=ptsOf(g,e.p);const T=thr(L);
  if(pts>=T&&fx.every(f=>f[8]))return {pts,st:'pass'};if(fx.every(f=>f[9]))return {pts,st:pts>=T?'pass':'fail'};return {pts,st:fx.some(f=>f[7])?'live':'wait'}}
function roundOf(g,L=CL()){const k='r|'+L.id+g;if(k in S.memo)return S.memo[k];S.memo[k]=null;if(g<L.startGw||now()<lockT(g)||!S.data)return null;
  const alive=aliveBefore(g,L);const res={};alive.forEach(u=>{const e=effPick(u,g,L);const s=pickStatus(g,e,L);res[u]={p:e?.p??null,t:e?.t??null,auto:!!e?.auto,pts:s.pts,st:s.st}});
  const pass=alive.filter(u=>res[u].st==='pass'),fail=alive.filter(u=>res[u].st==='fail');const complete=pass.length+fail.length===alive.length;
  let surv=pass,elim=pass.length?fail:[],rule='normal';
  if(complete&&!pass.length&&alive.length){const m=Math.max(...alive.map(u=>res[u].pts));surv=alive.filter(u=>res[u].pts===m);elim=alive.filter(u=>!surv.includes(u));rule='closest'}
  return S.memo[k]={gw:g,results:res,complete,survivors:surv,eliminated:elim,rule}}
function aliveBefore(g,L=CL()){const elim=new Set();for(let x=L.startGw;x<g;x++){const r=roundOf(x,L);if(!r)break;r.eliminated.forEach(u=>elim.add(u))}return members(L).filter(u=>!elim.has(u))}
function state(L=CL()){const k='s|'+L.id;if(S.memo[k])return S.memo[k];const ids=members(L);const elim={};let last=null,live=null;
  for(let g=L.startGw;g<=38;g++){const r=roundOf(g,L);if(!r)break;r.eliminated.forEach(u=>{if(!(u in elim))elim[u]=g});if(r.complete)last=g;else{live=g;break}}
  const alive=ids.filter(u=>!(u in elim));const winner=(last!==null||live!==null)&&alive.length===1&&ids.length>1?alive[0]:null;return S.memo[k]={ids,elim,last,live,alive,winner}}
function openGw(L=CL()){if(!S.data)return null;if(state(L).winner)return null;const e=D().events.filter(e=>e[0]>=L.startGw&&lockT(e[0])>now()).sort((a,b)=>a[0]-b[0])[0];return e?e[0]:null}
function otherTargets(p,g){const L0=CL(),me=S.user?.uid;if(now()>=lockT(g))return [];return myLeagues().filter(L=>L.id!==L0.id&&!(me in state(L).elim)&&openGw(L)===g&&!rawPick(me,g,L)&&!reason(me,g,p,L))}

// ---------- rendering ----------
let rq=0;function render(){if(rq)return;rq=requestAnimationFrame(()=>{rq=0;draw()})}
const VIEWS=['pick','board','leagues','rules','admin'];
function draw(){const a=document.activeElement,aid=a&&a.id,sel=a&&a.selectionStart;
  const inApp=!!S.user;$('#tabs').hidden=!inApp;$('#authv').hidden=inApp||!S.authReady;$('main').hidden=!inApp;
  renderHero();
  if(!inApp){renderAuth();renderSheet();return}
  document.querySelectorAll('#tabs a').forEach(x=>x.classList.toggle('on',x.dataset.v===S.view));
  $('#adminTab').hidden=!isAdmin();
  VIEWS.forEach(v=>{$('#v-'+v).hidden=v!==S.view});
  document.querySelectorAll('.thrv').forEach(x=>{x.textContent=thr()});
  if(needName()){renderName();VIEWS.forEach(v=>{$('#v-'+v).hidden=true});$('#v-name').hidden=false}else $('#v-name').hidden=true;
  if(!needName()){if(S.view==='pick')renderPick();if(S.view==='board')renderBoard();if(S.view==='leagues')renderLeagues();if(S.view==='admin')renderAdmin()}
  renderSheet();
  if(aid&&aid!==(document.activeElement&&document.activeElement.id)){const n=document.getElementById(aid);if(n&&n.tagName==='INPUT'){n.focus();try{if(sel!=null)n.setSelectionRange(sel,sel)}catch(e){}}}}
const needName=()=>S.user&&S.loaded.users&&!S.users[S.user.uid]?.name;

function renderHero(){const CLg=CL();
  $('#gsub').textContent=S.user&&S.data?`${CLg.name} · מחזור פתיחה ${CLg.startGw} · ${T4()} נקודות למעבר`:'בוחרים שחקן פרמייר ליג אחד בכל מחזור. צריך 4 נקודות FPL כדי לשרוד.';
  $('#who').innerHTML=S.user?`<span>${esc(nm(S.user.uid))}</span><button class="lgc" id="signout">יציאה</button>`:'';
  const ml=myLeagues();$('#lgsw').innerHTML=S.user&&S.data?(ml.length>1?ml.map(L=>`<button class="lgc${L.id===CLg.id?' on':''}" data-lg="${esc(L.id)}">${esc(L.name)}</button>`).join(''):'')+`<a class="lgc add" href="#leagues">${ml.length>1?'+ ליגה':'+ ליגה פרטית'}</a>`:'';
  const st=S.user?state():{ids:[],alive:[],elim:{}};const T=$('#torches');
  if(!st.ids.length){T.innerHTML=Array.from({length:5},()=>'<div class="who"><svg viewBox="0 0 40 100"><use href="#torch"/></svg></div>').join('')}
  else{const order=[...st.alive.slice().sort((a,b)=>nm(a).localeCompare(nm(b),'he')),...st.ids.filter(u=>u in st.elim).sort((a,b)=>st.elim[b]-st.elim[a])];const cap=36;
    T.innerHTML=order.slice(0,cap).map(u=>{const out=u in st.elim;return `<div class="who${out?' out':''}${u===S.user.uid?' me':''}" title="${esc(nm(u))}"><svg viewBox="0 0 40 100"><use href="#${out?'torchOut':'torch'}"/></svg><span>${esc(nm(u))}</span></div>`}).join('')+(order.length>cap?`<div class="more">+${order.length-cap}</div>`:'')}
  const L=$('#tally');
  if(!S.user){L.innerHTML='';return}
  if(!S.data){L.innerHTML=`<span>${S.dataErr?'לא הצלחנו לטעון את נתוני FPL. נסו לרענן.':'טוען…'}</span>`;return}
  if(st.winner){L.innerHTML=`<span><b>${esc(nm(st.winner))}</b> הוא השורד האחרון</span>`;return}
  const g=openGw();const left=st.ids.length?`<span><b>${st.alive.length}</b> שורדים מתוך ${st.ids.length}</span>`:'<span>עוד אין משתתפים בליגה.</span>';
  L.innerHTML=left+(st.live?`<span>מחזור ${st.live} בעיצומו</span>`:'')+(g?`<span>מחזור ${g} ננעל ${esc(fmtD(dl(g)))} · <span class="hot">${esc(cd(dl(g)))}</span></span>`:'')}

function renderAuth(){const a=S.auth,up=a.mode==='up',pending=S.joinCode?`<p class="okline" style="margin:0 0 14px">הוזמנת לליגה. התחברו כדי להצטרף.</p>`:'';
  $('#authv').innerHTML=`<div class="card authc">${pending}<h2>כניסה למשחק</h2>
    <button class="btn gbtn wide" id="gIn"${S.busy?' disabled':''}><svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>כניסה עם Google</button>
    <div class="or"><span>או עם מייל</span></div>
    <form id="emailForm" novalidate>
      ${up?`<label for="aName">איך לקרוא לך במשחק?</label><input id="aName" maxlength="20" autocomplete="nickname" value="${esc(a.name)}" required>`:''}
      <label for="aEmail">מייל</label><input id="aEmail" type="email" dir="ltr" autocomplete="email" value="${esc(a.email)}" required>
      <label for="aPass">סיסמה${up?' (לפחות 6 תווים)':''}</label><input id="aPass" type="password" dir="ltr" autocomplete="${up?'new-password':'current-password'}" required>
      <button class="btn fire wide" type="submit"${S.busy?' disabled':''}>${up?'פתיחת חשבון':'כניסה'}</button>
    </form>
    <div class="row authl"><button class="btn ghost" id="authMode">${up?'כבר יש לי חשבון':'אין לי חשבון, פתיחת חשבון'}</button>${up?'':'<button class="btn ghost" id="forgot">שכחתי סיסמה</button>'}</div></div>`}
function renderName(){$('#v-name').innerHTML=`<div class="card"><h2>איך לקרוא לך במשחק?</h2><p class="note" style="margin-top:0">השם יופיע לחברים בליגות ובטבלה.</p><input id="nameIn" maxlength="20" value="${esc(S.nameIn||S.user.name||'')}" autocomplete="nickname"><button class="btn fire" id="saveName" style="margin-top:12px">שמירה</button></div>`}

function box(t){return `<div class="card"><p style="margin:0">${t}</p></div>`}
const KIT={ARS:['#e3141b','#ffffff','sleeves'],AVL:['#6c1d45','#95bfe5','sleeves'],BOU:['#d71920','#151515','stripes'],BRE:['#e30613','#ffffff','stripes'],BHA:['#0057b8','#ffffff','stripes'],CHE:['#034694','#ffffff','solid'],COV:['#5fc4e8','#ffffff','solid'],CRY:['#1b458f','#c4122e','stripes'],EVE:['#003399','#ffffff','solid'],FUL:['#ffffff','#151515','solid'],HUL:['#f5a12d','#151515','stripes'],IPS:['#3a64a3','#ffffff','solid'],LEE:['#ffffff','#1d428a','solid'],LIV:['#c8102e','#f6eb61','solid'],MCI:['#6cabdd','#1c2c5b','solid'],MUN:['#da291c','#ffffff','solid'],NEW:['#151515','#ffffff','stripes'],NFO:['#dd0000','#ffffff','solid'],TOT:['#ffffff','#132257','solid'],SUN:['#eb172b','#ffffff','stripes'],WOL:['#fdb913','#231f20','solid'],WHU:['#7a263a','#1bb1e7','sleeves'],BUR:['#6c1d45','#99d6ea','sleeves'],LEI:['#003090','#fdbe11','solid'],SOU:['#d71920','#ffffff','stripes']};
const light=c=>{if(!/^#[0-9a-f]{6}$/i.test(c))return false;const n=parseInt(c.slice(1),16);return 0.299*(n>>16)+0.587*(n>>8&255)+0.114*(n&255)>186};
function kit(team,pos){if(pos===1)return ['#f4c20d','#1a1a1a','solid'];const s=tshort(team);return KIT[s]||[`hsl(${hash(s)%360} 55% 38%)`,'#ffffff','solid']}
function band(team){const k=kit(team,2);return light(k[0])?k[1]:k[0]}
let jid=0;const SHIRT='M31 14 L43 9 Q50 15 57 9 L69 14 L90 28 L80 45 L71 39 L71 93 L29 93 L29 39 L20 45 L10 28 Z';
function jersey(team,pos){const [b,a,pat]=kit(team,pos);const id='jc'+(++jid);let deco='';
  if(pat==='stripes')deco=`<g clip-path="url(#${id})">${[33,45,57].map(x=>`<rect x="${x}" y="0" width="7" height="100" fill="${a}"/>`).join('')}</g>`;
  if(pat==='sleeves')deco=`<path d="M31 14 L10 28 L20 45 L29 39 Z M69 14 L90 28 L80 45 L71 39 Z" fill="${a}"/>`;
  return `<svg class="j" viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="${id}"><path d="${SHIRT}"/></clipPath></defs><path d="${SHIRT}" fill="${b}"/>${deco}<path d="M43 9 Q50 15 57 9 Q50 21 43 9Z" fill="${a}"/><path d="${SHIRT}" fill="url(#jshade)"/><path d="${SHIRT}" fill="none" stroke="#00000040" stroke-width="1.6" stroke-linejoin="round"/><path d="M29 39 L31 14 M71 39 L69 14" stroke="#00000026" stroke-width="1.2"/></svg>`}
function oppInfo(team,g){if(!g)return null;return fixFor(team,g).map(f=>f[2]===team?{s:tshort(f[3]),h:1,d:f[4]}:{s:tshort(f[2]),h:0,d:f[5]})}
const oppHtml=o=>o.length?o.map(x=>`<b class="fdr d${x.d||3}">${esc(x.s)} ${x.h?'(ב)':'(ח)'}</b>`).join(''):'<b class="fdr none">אין משחק</b>';
const T4=(L)=>'⁦'+thr(L)+'+⁩';const hitN=p=>(p.l5||[]).filter(v=>v>=thr()).length;
function bars(l5,big){if(!l5||!l5.length)return '';const mx=Math.max(10,...l5);const f=x=>Math.max(0,x)/mx;
  return `<div class="l5${big?' big':''}" aria-label="נקודות ב-${l5.length} המחזורים האחרונים: ${l5.join(', ')}">${l5.map(v=>`<i class="${v>=thr()?'hit':''}" style="height:${(Math.max(.05,f(v))*100).toFixed(1)}%"><em>${v}</em></i>`).join('')}<s style="bottom:calc(${f(thr()).toFixed(3)} * (100% - 16px))"></s></div>`}
function pcard(p,g,me,sel){const why=me&&g?reason(me,g,p):'';const o=oppInfo(p.team,g);const st=STATUS[p.status];const l5=p.l5||[];
  return `<button class="pc${why?' off':''}${sel?' sel':''}" data-open="${p.id}" style="--tc:${band(p.team)}" aria-label="${esc(p.name)}, ${esc(tname(p.team))}">
    <span class="top"><span class="tl"><span class="posb">${POS[p.pos]}</span>${st?`<span class="flag ${p.status}">${st}${p.ch!=null&&p.ch<100?' '+p.ch+'%':''}</span>`:''}</span>${o?`<span class="opp">${oppHtml(o)}</span>`:''}${jersey(p.team,p.pos)}${sel?'<span class="mine">הבחירה שלך</span>':''}</span>
    <span class="body"><span class="nm">${esc(p.name)}</span><span class="tm">${esc(tname(p.team))}${p.cost!=null?` · £${p.cost}m`:''}</span>
      <span class="kv"><span><b>${p.total}</b>נק׳</span><span><b>${esc(p.form||'0')}</b>כושר</span><span><b>${l5.length?hitN(p)+'/'+l5.length:'—'}</b>${T4()}</span></span>${bars(l5)}</span>
    ${why?`<span class="why">${why}</span>`:''}</button>`}
function heroPick(p,g){const o=oppInfo(p.team,g);
  return `<div class="hp" style="--tc:${band(p.team)}" data-open="${p.id}" role="button" tabindex="0">${jersey(p.team,p.pos)}<div class="hp-i"><div class="lbl">הבחירה שלך למחזור ${g}</div><div class="nm">${esc(p.name)}</div><div class="tm">${esc(tname(p.team))} · ${POS[p.pos]}${p.l5&&p.l5.length?` · ${T4()} ב-${hitN(p)} מתוך ${p.l5.length} אחרונים`:''}</div>${o?`<div class="opp-i">${oppHtml(o)}</div>`:''}</div><div class="dl">נועל ${esc(fmtD(dl(g)))}<b>${esc(cd(dl(g)))}</b></div></div>`}
function emptyHero(g){return `<div class="hp empty"><svg class="j" viewBox="0 0 100 100" aria-hidden="true"><path d="${SHIRT}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="5 5" opacity=".45"/><text x="50" y="66" text-anchor="middle" font-size="34" fill="currentColor" opacity=".45" font-family="Secular One,Heebo">?</text></svg><div class="hp-i"><div class="lbl">הבחירה שלך למחזור ${g}</div><div class="nm">עוד לא בחרת</div><div class="tm">בלי בחירה עד שריקת הפתיחה, המערכת תגריל לך שחקן זמין</div></div><div class="dl">נועל ${esc(fmtD(dl(g)))}<b>${esc(cd(dl(g)))}</b></div></div>`}
const ST={pass:['ok','עבר'],fail:['bad','לא הגיע'],live:['live','במשחק'],wait:['wait','טרם שיחק']};
function liveCard(g){const me=S.user.uid,r=roundOf(g);if(!r||!r.results[me])return '';const x=r.results[me],p=pl(x.p);if(!p)return '';
  const out=r.eliminated.includes(me);const lbl=x.st==='pass'?'עברת את המחזור':out?'הודחת במחזור הזה':x.st==='fail'?'בסכנה: ממתינים לשאר המשחקים':x.st==='live'?'השחקן שלך משחק עכשיו':'השחקן שלך עוד לא שיחק';
  return `<div class="card livec ${x.st==='pass'?'okb':out?'badb':''}"><div class="lbl">מחזור ${g} בעיצומו${x.auto?' · בחירה אוטומטית':''}</div><div class="lvrow"><span class="tj big">${jersey(p.team,p.pos)}</span><div><div class="nm">${esc(p.name)}</div><div class="note">${esc(lbl)}</div></div><div class="lvp"><b>${x.pts}</b>נק׳</div></div></div>`}
function history(u){const items=[];const st=state();
  for(let g=start();g<=38;g++){if(u in st.elim&&st.elim[u]<g)break;const r=roundOf(g);if(!r)break;const x=r.results[u];if(!x||x.p==null)continue;const p=pl(x.p);if(!p)continue;
    const ok=r.survivors.includes(u),bad=r.eliminated.includes(u);
    items.push(`<div class="mini ${ok?'ok':bad?'bad':''}" style="--tc:${band(p.team)}" data-open="${p.id}" role="button" tabindex="0"><div class="mt">${jersey(p.team,p.pos)}</div><div class="mb"><div class="gw">מחזור ${g}${x.auto?' · אוטומטי':''}</div><div class="n">${esc(p.name)}</div><div><b>${x.pts}</b> נק׳ ${ok?'<span class="tag ok">עבר</span>':bad?'<span class="tag">הודח</span>':'<span class="tag auto">ממתין</span>'}</div></div></div>`)}
  return items.length?`<div class="card"><h3>המסע שלי</h3><div class="strip">${items.join('')}</div></div>`:''}

function renderPick(){const el=$('#v-pick');
  if(!S.data||!S.loaded.leagues||!S.loaded.members){el.innerHTML=box(S.dataErr?'לא הצלחנו לטעון את הנתונים. נסו לרענן.':'טוען…');return}
  const LL=CL(),me=S.user.uid,joined=isMember(LL,me),st=state();
  if(!joined){el.innerHTML=box(started(GLOBAL()||DUMMY)?'הליגה של כולם כבר התחילה, אז אי אפשר להצטרף אליה. אפשר לפתוח ליגה פרטית או להצטרף לאחת בלשונית <a href="#leagues">ליגות</a>.':'מצרפים אותך לליגה של כולם…');return}
  const lv=st.live?liveCard(st.live):'';
  if(st.winner){el.innerHTML=`<div class="card big-win"><h2>${st.winner===me?'ניצחת! אתה השורד האחרון':esc(nm(st.winner))+' ניצח'}</h2></div>`+history(me);return}
  if(me in st.elim){el.innerHTML=`<div class="card"><h2>הלפיד שלך כבה</h2><p style="margin:0">הודחת במחזור ${st.elim[me]}. אפשר להמשיך לעקוב בטבלת השורדים.</p></div>`+history(me);return}
  const g=openGw();if(!g){el.innerHTML=lv+box('אין כרגע מחזור פתוח לבחירה.')+history(me);return}
  const cur=rawPick(me,g),cp=cur&&pl(cur.p);
  const teams=[...S.memo.tm.values()].sort((a,b)=>a.name.localeCompare(b.name));const pt=prevTeam(me,g);
  const sorts=[['total','נקודות עונה'],['form','כושר'],['hit',T4()+' באחרונים'],['ppg','ממוצע למשחק'],['cost','מחיר']];
  const picker=`<div class="card"><h3>${cp?'רוצים להחליף?':'בוחרים שחקן'}</h3>
    <p class="note" style="margin-top:0">לחצו על שחקן כדי לראות את הנתונים שלו ולבחור בו.${pt!=null?` השחקנים של ${esc(tname(pt))} חסומים, כי בחרת משם במחזור הקודם.`:''}</p>
    <input id="q" type="search" placeholder="חיפוש לפי שם שחקן או קבוצה" value="${esc(S.f.q)}" autocomplete="off">
    <div class="chips">${[0,1,2,3,4].map(p=>`<button class="chip${S.f.pos===p?' on':''}" data-pos="${p}">${p?POS[p]:'הכל'}</button>`).join('')}<button class="chip${S.f.avail?' on':''}" data-avail="1">רק זמינים לבחירה</button></div>
    <div class="row"><select id="tm" aria-label="קבוצה"><option value="0">כל הקבוצות</option>${teams.map(t=>`<option value="${t.id}"${S.f.team===t.id?' selected':''}>${esc(t.name)}</option>`).join('')}</select>
    <select id="sort" aria-label="מיון">${sorts.map(s=>`<option value="${s[0]}"${S.f.sort===s[0]?' selected':''}>מיון: ${esc(s[1])}</option>`).join('')}</select></div>
    <div class="grid" id="plist">${listCards(me,g,cur)}</div></div>`;
  el.innerHTML=lv+(cp?heroPick(cp,g):emptyHero(g))+picker+history(me)}
function listCards(me,g,cur){const q=S.f.q.trim().toLowerCase();
  let l=D().players.filter(p=>(!S.f.pos||p.pos===S.f.pos)&&(!S.f.team||p.team===S.f.team)&&(!q||p.name.toLowerCase().includes(q)||tname(p.team).toLowerCase().includes(q)||tshort(p.team).toLowerCase()===q));
  if(S.f.avail)l=l.filter(p=>p.status==='a'&&!reason(me,g,p));
  const key={total:p=>p.total,form:p=>+p.form||0,ppg:p=>+p.ppg||0,hit:p=>hitN(p)*1000+(+p.form||0),cost:p=>p.cost||0}[S.f.sort]||(p=>p.total);
  const blk=new Map(l.map(p=>[p.id,reason(me,g,p)?1:0]));l.sort((a,b)=>blk.get(a.id)-blk.get(b.id)||key(b)-key(a)||b.total-a.total);const n=l.length;
  if(!n)return '<p class="note">לא נמצאו שחקנים.</p>';
  return l.slice(0,S.f.n).map(p=>pcard(p,g,me,cur&&cur.p===p.id)).join('')+(n>S.f.n?`<button class="btn more" id="more">עוד שחקנים (${n-S.f.n})</button>`:'')}

let lastOpen=null;
function renderSheet(){const sh=$('#sheet');const p=S.open!=null&&S.user&&pl(S.open);
  if(!p){sh.hidden=true;document.body.style.overflow='';if(lastOpen!=null){const b=document.querySelector(`[data-open="${lastOpen}"]`);lastOpen=null;b&&b.focus({preventScroll:true})}return}
  const g=openGw(),me=S.user.uid,st=state();const canPlay=!!(isMember(CL(),me)&&!(me in st.elim)&&g&&!st.winner);
  const why=canPlay?reason(me,g,p):'';const cur=canPlay&&rawPick(me,g);const o=oppInfo(p.team,g);const lg=D().l5g||[];const v=x=>x==null||x===''?'—':x;
  const tiles=[['נקודות עונה',p.total],['ממוצע למשחק',v(p.ppg)],['כושר',p.form||'0'],['מחיר',p.cost!=null?'£'+p.cost+'m':'—'],['שערים',v(p.g)],['בישולים',v(p.a)],p.pos<=2?['שערים נקיים',v(p.cs)]:['דקות',v(p.min)],['נבחר ב-FPL',p.sel!=null?p.sel+'%':'—']];
  let act='';if(canPlay){if(why)act=`<p class="why-l">${why}, אז אי אפשר לבחור בו במחזור ${g}.</p>`;else if(cur&&cur.p===p.id)act=`<p class="okline">זה השחקן שבחרת למחזור ${g}.</p>`;
    else{const ot=otherTargets(p,g);act=(ot.length?`<label class="chk"><input type="checkbox" id="applyAll"${S.applyAll?' checked':''}><span>לבחור בו גם ב${ot.length===1?'ליגה':'-'+ot.length+' ליגות'} ${ot.map(x=>'"'+esc(x.name)+'"').join(', ')}, שבה${ot.length>1?'ן':''} עוד לא בחרת</span></label>`:'')+
      `<button class="btn fire wide" id="pickNow"${S.busy?' disabled':''}>${cur?'החלפה ל'+esc(p.name):'בוחר ב'+esc(p.name)} למחזור ${g}</button>`+(myLeagues().length>1?`<p class="note" style="text-align:center">בליגה: ${esc(CL().name)}</p>`:'')}}
  $('#shPanel').innerHTML=`<div class="sh-top" style="--tc:${band(p.team)}"><button class="x" data-close="1" aria-label="סגירה">×</button>${jersey(p.team,p.pos)}<div class="sh-id"><span class="posb">${POS[p.pos]}</span><h2 id="shName">${esc(p.name)}</h2><div>${esc(tname(p.team))}</div></div></div>
    <div class="sh-body">${g?`<div class="nextm"><span>המשחק במחזור ${g}</span>${o?oppHtml(o):''}</div>`:''}
    ${STATUS[p.status]?`<p class="news"><b>${STATUS[p.status]}${p.ch!=null?` · ${p.ch}% לשחק`:''}</b>${p.news?' · <span dir="ltr">'+esc(p.news)+'</span>':''}</p>`:''}
    <div class="tiles">${tiles.map(t=>`<div><b>${esc(t[1])}</b>${t[0]}</div>`).join('')}</div>
    ${p.l5&&p.l5.length?`<h4>${p.l5.length} המחזורים האחרונים · ${T4()} ב-${hitN(p)} מהם</h4>${bars(p.l5,1)}<div class="gwl">${p.l5.map((_,i)=>`<span>${lg[i]?'מחזור '+lg[i]:''}</span>`).join('')}</div>`:''}
    ${act}</div>`;
  const first=sh.hidden;sh.hidden=false;document.body.style.overflow='hidden';if(first){lastOpen=p.id;const x=sh.querySelector('.x');x&&x.focus({preventScroll:true})}}

function renderBoard(){const el=$('#v-board');if(!S.data){el.innerHTML=box('טוען…');return}
  const L=CL(),st=state();if(!st.ids.length){el.innerHTML=box('עוד אין משתתפים בליגה.');return}
  const og=openGw();const cols=[];for(let g=L.startGw;g<=38;g++){if(roundOf(g))cols.push(g);else break}if(og&&!cols.includes(og))cols.push(og);
  const rows=[...st.alive.slice().sort((a,b)=>nm(a).localeCompare(nm(b),'he')),...st.ids.filter(u=>u in st.elim).sort((a,b)=>st.elim[b]-st.elim[a])];
  const cell=(u,g)=>{if(u in st.elim&&st.elim[u]<g)return '<td></td>';const r=roundOf(g);
    if(r&&r.results[u]){const x=r.results[u],p=pl(x.p);const c=r.survivors.includes(u)?'ok':r.eliminated.includes(u)?'bad':x.st==='fail'?'risk':'wait';
      return `<td class="cell ${c}">${p?`<span class="tj">${jersey(p.team,p.pos)}</span>`:''}${esc(p?.name||'—')} <b>${x.pts}</b>${x.auto?' <span class="tag auto">אוטו׳</span>':''}${!r.complete&&c!=='ok'&&c!=='bad'?` <span class="tag auto">${ST[x.st][1]}</span>`:''}</td>`}
    const mine=rawPick(u,g);if(u===S.user.uid){const mp=mine&&pl(mine.p);return `<td class="cell">${mp?`<span class="tj">${jersey(mp.team,mp.pos)}</span>`+esc(mp.name):'טרם בחרת'}</td>`}
    return `<td class="cell wait">${mine?'בחר':'טרם בחר'}</td>`};
  el.innerHTML=`<div class="card"><h2>טבלת שורדים · ${esc(L.name)}</h2><p class="note" style="margin-top:0">ירוק: עבר. אדום: הודח. כתום: לא הגיע לרף, וממתין לשאר המשחקים כי אף אחד עוד לא עבר. הבחירות של אחרים נחשפות בשריקת הפתיחה.</p>
    <div class="scroll"><table><thead><tr><th>משתתף</th><th>מצב</th>${cols.map(g=>`<th>מחזור ${g}</th>`).join('')}</tr></thead><tbody>
    ${rows.map(u=>`<tr><td><b>${esc(nm(u))}</b></td><td>${u in st.elim?`<span class="st dead">הודח ב-${st.elim[u]}</span>`:`<span class="st alive">${st.winner===u?'מנצח':'בחיים'}</span>`}</td>${cols.map(g=>cell(u,g)).join('')}</tr>`).join('')}</tbody></table></div></div>`}

function lgStatus(L){const st=state(L),me=S.user.uid;if(st.winner)return st.winner===me?'<span class="tag ok">ניצחת</span>':'<span class="tag auto">הוכרעה</span>';
  if(me in st.elim)return `<span class="tag">הודחת במחזור ${st.elim[me]}</span>`;return now()<lockT(L.startGw)?'<span class="tag auto">עוד לא התחילה</span>':'<span class="tag ok">בחיים</span>'}
function shareBox(L){const link=L.global?SITE:SITE+'#join-'+L.id;
  const txt=L.global?`בואו לשחק איתי בהשורד האחרון: בוחרים שחקן פרמייר ליג אחד בכל מחזור, והוא צריך לעשות ${L.threshold} נקודות FPL ומעלה. ${link}`:`הצטרפו לליגה "${L.name}" בהשורד האחרון. מתחילים במחזור ${L.startGw}, וצריך ${L.threshold} נקודות FPL ומעלה כדי לעבור. קוד: ${L.id} ${link}`;
  return `<div class="share">${L.global?'':`<div class="codebox"><span class="note">קוד הליגה</span><b dir="ltr">${esc(L.id)}</b></div>`}<input readonly value="${esc(link)}" dir="ltr" aria-label="קישור הזמנה">
    <div class="row"><button class="btn" data-copy="${esc(link)}">העתקת קישור</button>${L.global?'':`<button class="btn" data-copy="${esc(L.id)}">העתקת קוד</button>`}<a class="btn wa" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener">שליחה בווטסאפ</a>${navigator.share?`<button class="btn" data-nshare="${esc(L.id)}">שיתוף…</button>`:''}</div></div>`}
function futureGws(keep){return D().events.filter(e=>lockT(e[0])>now()||e[0]===keep).map(e=>e[0])}
function editForm(L){const pre=now()<lockT(L.startGw);const f=S.ef;const sv=f.start??L.startGw;
  return `<div class="editf"><label for="eName">שם הליגה</label><input id="eName" maxlength="30" value="${esc(f.name??L.name)}">
    ${pre?`<div class="row"><div><label for="eStart">מחזור פתיחה</label><select id="eStart">${futureGws(L.startGw).map(g=>`<option value="${g}"${g===+sv?' selected':''}>מחזור ${g} · ${esc(fmtD(lockT(g)))}</option>`).join('')}</select></div><div><label for="eThr">נקודות למעבר</label><input id="eThr" type="number" min="1" max="20" inputmode="numeric" value="${esc(f.thr??L.threshold)}"></div></div>`:'<p class="note">הליגה כבר התחילה, אז אפשר לשנות רק את השם.</p>'}
    <div class="row" style="margin-top:10px"><button class="btn fire" data-save="${esc(L.id)}"${S.busy?' disabled':''}>שמירה</button>${pre&&!L.global?`<button class="btn ghost danger" data-del="${esc(L.id)}">${S.confirm==='del'+L.id?'בטוח? למחוק את הליגה':'מחיקת הליגה'}</button>`:''}</div></div>`}
function lgCard(L){const st=state(L);const cur=CL().id===L.id;const own=!!L.owner&&L.owner===S.user.uid&&!L.global;const pre=now()<lockT(L.startGw);
  return `<div class="lg${cur?' cur':''}"><div class="lg-h"><div><h3>${esc(L.name)}</h3><p class="lgmeta">${L.global?'כל המשתתפים במשחק':`קוד <b dir="ltr">${esc(L.id)}</b>${own?' · אתה המנהל':` · נפתחה ע״י ${esc(nm(L.owner))}`}`}</p><p class="lgmeta">מחזור פתיחה ${L.startGw} · ${L.threshold} נק׳ למעבר · ${st.alive.length} שורדים מתוך ${st.ids.length}</p></div>${lgStatus(L)}</div>
    <div class="row lg-a"><button class="btn${cur?'':' fire'}" data-enter="${esc(L.id)}">${cur?'זו הליגה הפעילה':'כניסה לליגה'}</button><button class="btn" data-share="${esc(L.id)}">${S.shareOpen===L.id?'סגירה':'הזמנת חברים'}</button>${own?`<button class="btn ghost" data-edit="${esc(L.id)}">${S.editing===L.id?'ביטול':'עריכה'}</button>`:''}${!L.global&&!own&&pre?`<button class="btn ghost danger" data-leave="${esc(L.id)}">${S.confirm==='leave'+L.id?'בטוח? לעזוב':'עזיבה'}</button>`:''}</div>
    ${S.shareOpen===L.id?shareBox(L):''}${S.editing===L.id&&own?editForm(L):''}</div>`}
function renderLeagues(){const el=$('#v-leagues');if(!S.data||!S.loaded.leagues){el.innerHTML=box('טוען…');return}
  const me=S.user.uid;let h='';
  if(S.joinCode){const L=LG(S.joinCode);
    if(!L)h+=box(`לא מצאנו ליגה עם הקוד <b dir="ltr">${esc(S.joinCode)}</b>. בדקו שהקוד נכון.`);
    else{const mem=isMember(L,me);
      h+=`<div class="card lginv"><div class="lbl">הוזמנת לליגה</div><h2>${esc(L.name)}</h2>
        <div class="invg"><div><b>${L.startGw}</b>מחזור פתיחה</div><div><b>${L.threshold}</b>נק׳ למעבר</div><div><b>${members(L).length}</b>משתתפים</div></div>
        <p class="note">נפתחה ע״י ${esc(nm(L.owner))}. ${now()<lockT(L.startGw)?`ההצטרפות פתוחה עד ${esc(fmtD(lockT(L.startGw)))} (${esc(cd(lockT(L.startGw)))}).`:''}</p>
        ${mem?`<p class="okline">אתה כבר בליגה הזו.</p><button class="btn fire wide" data-enter="${esc(L.id)}">כניסה לליגה</button>`:started(L)?'<p class="why-l">הליגה כבר התחילה, אז ההצטרפות סגורה.</p>':`<button class="btn fire wide" data-join="${esc(L.id)}"${S.busy?' disabled':''}>הצטרפות לליגה</button>`}</div>`}}
  const mine=myLeagues();h+=`<div class="card"><h2>הליגות שלי</h2>${mine.length?mine.map(lgCard).join(''):'<p class="note">עוד לא הצטרפת לאף ליגה.</p>'}</div>`;
  const fut=futureGws();const nf=S.nf;const sv=nf.start??fut[0];
  h+=fut.length?`<div class="card"><h2>פתיחת ליגה פרטית</h2><p class="note" style="margin-top:0">כל ליגה היא משחק נפרד: שחקן שבחרת בליגה אחרת לא נחסם כאן. תקבלו קוד וקישור לשלוח לחברים.</p>
    <label for="nName">שם הליגה</label><input id="nName" maxlength="30" placeholder="למשל: החבר׳ה מהעבודה" value="${esc(nf.name)}">
    <div class="row"><div><label for="nStart">מתחילה במחזור</label><select id="nStart">${fut.map(g=>`<option value="${g}"${g===+sv?' selected':''}>מחזור ${g} · ${esc(fmtD(lockT(g)))}</option>`).join('')}</select></div>
    <div><label for="nThr">נקודות למעבר</label><input id="nThr" type="number" min="1" max="20" inputmode="numeric" value="${esc(nf.thr)}"></div></div>
    <button class="btn fire" id="createLg" style="margin-top:12px"${S.busy?' disabled':''}>פתיחת הליגה</button></div>`:'';
  h+=`<div class="card"><h2>הצטרפות עם קוד</h2><div class="row"><input id="codeIn" maxlength="8" placeholder="קוד בן 6 תווים" dir="ltr" autocapitalize="characters" autocomplete="off" value="${esc(S.codeIn)}" style="text-transform:uppercase;letter-spacing:.15em"><button class="btn fire" id="joinCode">חיפוש</button></div></div>`;
  el.innerHTML=h}

function renderAdmin(){const el=$('#v-admin');if(!isAdmin()){el.innerHTML=box('הלשונית הזו זמינה רק למנהל המשחק.');return}
  const d=S.data;const G=GLOBAL();const users=Object.keys(S.users);const lockSync=d?Object.keys(d.locks).filter(g=>+g>=d.start).every(g=>S.gws[g]&&Math.abs(tsMs(S.gws[g].lock)-Date.parse(d.locks[g]))<1000):false;
  el.innerHTML=`<div class="card"><h2>נתוני FPL</h2><p class="note" style="margin-top:0">${d?`עודכן ${esc(fmtD(Date.parse(d.built)))} (${esc(d.why||'')}) · ${d.players.length} שחקנים`:'עוד לא נטענו'}. העדכון רץ לבד: בשריקת הפתיחה של כל מחזור, בסיום כל משחק, ופעם ביום.</p>
    <p class="note">שעות נעילה במסד הנתונים: ${lockSync?'מסונכרנות':'מסתנכרנות עכשיו…'}</p></div>
    <div class="card"><h2>הליגה של כולם</h2>${G?`<p class="note" style="margin-top:0">מחזור פתיחה ${G.startGw} · ${G.threshold} נק׳ למעבר · ${members(G).length} משתתפים</p>`:'<p class="note">יוצרת את הליגה…</p>'}</div>
    <div class="card"><h2>משתתפים (${users.length})</h2><ul class="ent">${users.map(u=>`<li><span>${esc(nm(u))}</span><span class="note">${myLeaguesOf(u)} ליגות</span></li>`).join('')}</ul></div>`}
const myLeaguesOf=u=>leagueList().filter(L=>isMember(L,u)).length;
const tsMs=t=>t?(typeof t.toMillis==='function'?t.toMillis():t instanceof Date?t.getTime():Date.parse(t)):NaN;

// ---------- actions ----------
async function guard(fn){if(S.busy)return;S.busy=true;render();try{await fn()}catch(e){console.error(e);toast(errMsg(e),1)}finally{S.busy=false;render()}}
const saveLgPref=()=>{try{localStorage.setItem('lms-lg',S.lg||'')}catch(e){}};
async function copyTxt(t){try{await navigator.clipboard.writeText(t);toast('הועתק')}catch(e){toast('ההעתקה לא עבדה. סמנו את הטקסט והעתיקו ידנית.',1)}}
const genCode=()=>{const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';let c;do{c=Array.from(crypto.getRandomValues(new Uint32Array(6)),x=>A[x%A.length]).join('')}while(S.leagues[c]);return c};
const addMembership=code=>API.set(`members/${code}_${S.user.uid}`,{league:code,uid:S.user.uid,at:iso()});
const savePick=()=>guard(async()=>{const L=CL(),g=openGw(L),p=pl(S.pending);if(!g||!p)return;if(now()>=lockT(g)){toast('המחזור כבר ננעל',1);return}const why=reason(S.user.uid,g,p,L);if(why){toast(why,1);return}
  const ts=[L,...(S.applyAll?otherTargets(p,g):[])];for(const x of ts)await API.set('picks/'+pkey(S.user.uid,x,g),{uid:S.user.uid,league:x.id,gw:g,p:p.id,t:p.team,at:iso()});
  S.pending=null;S.open=null;toast(`${p.name} נבחר למחזור ${g}`+(ts.length>1?` ב-${ts.length} ליגות`:''))});
const createLg=()=>guard(async()=>{const name=String(S.nf.name||'').trim().slice(0,30);if(!name){toast('תנו שם לליגה',1);return}
  const startGw=+(S.nf.start??$('#nStart')?.value);const threshold=Math.min(20,Math.max(1,Math.round(+S.nf.thr)||4));if(!(lockT(startGw)>now())){toast('בחרו מחזור שעוד לא התחיל',1);return}
  const code=genCode();await API.set('leagues/'+code,{name,startGw,threshold,owner:S.user.uid,at:iso()});await addMembership(code);
  S.lg=code;saveLgPref();S.shareOpen=code;S.nf={name:'',start:null,thr:4};S.joinCode=null;toast(`הליגה נפתחה. הקוד: ${code}`)});
const joinLg=code=>guard(async()=>{const L=LG(code);if(!L){toast('הליגה לא נמצאה',1);return}if(isMember(L,S.user.uid)){S.lg=code;saveLgPref();return}if(started(L)){toast('הליגה כבר התחילה',1);return}
  await addMembership(code);S.lg=code;saveLgPref();S.joinCode=null;S.codeIn='';toast(`הצטרפת לליגה ${L.name}`);location.hash='pick'});
const leaveLg=code=>guard(async()=>{await API.del(`members/${code}_${S.user.uid}`);if(S.lg===code){S.lg='all';saveLgPref()}S.confirm=null;toast('עזבת את הליגה')});
const delLg=code=>guard(async()=>{await API.del(`members/${code}_${S.user.uid}`);await API.del('leagues/'+code);if(S.lg===code){S.lg='all';saveLgPref()}S.confirm=null;S.editing=null;toast('הליגה נמחקה')});
const saveLgEdit=code=>guard(async()=>{const L=LG(code);if(!L)return;const pre=now()<lockT(L.startGw);const name=String(S.ef.name??L.name).trim().slice(0,30)||L.name;
  const startGw=pre?+(S.ef.start??L.startGw):L.startGw;const threshold=pre?Math.min(20,Math.max(1,Math.round(+(S.ef.thr??L.threshold))||4)):L.threshold;
  if(pre&&!(lockT(startGw)>now())){toast('בחרו מחזור שעוד לא התחיל',1);return}
  await API.set('leagues/'+code,{name,startGw,threshold},true);S.editing=null;S.ef={};toast('הליגה עודכנה')});
const saveName=()=>guard(async()=>{const n=String(S.nameIn||S.user.name||'').trim().slice(0,20);if(n.length<2){toast('שם קצר מדי',1);return}await API.set('users/'+S.user.uid,{name:n,at:iso()},true)});

// automatic upkeep: profile from Google name, joining the global league, and (admin) lock times + global league doc
let upk=0;async function upkeep(){if(!S.user||S.busy||!['users','leagues','members','gws'].every(k=>S.loaded[k])||!S.data)return;const me=S.user.uid;
  try{
    if(!S.users[me]&&S.user.name&&!S.upName){S.upName=1;await API.set('users/'+me,{name:S.user.name.slice(0,20),at:iso()},true);return}
    if(isAdmin()){
      if(!S.leagues.all){await API.set('leagues/all',{name:'הליגה של כולם',startGw:S.data.start||13,threshold:4,owner:me,global:true,at:iso()});return}
      let w=0;for(const g in S.data.locks){if(+g<S.data.start)continue;const t=Date.parse(S.data.locks[g]);if(!S.gws[g]||Math.abs(tsMs(S.gws[g].lock)-t)>=1000){await API.set('gws/'+g,{lock:API.ts(new Date(t))});w++}}if(w)return}
    const G=GLOBAL();if(G&&S.users[me]?.name&&!isMember(G,me)&&now()<lockT(G.startGw)&&!S.upJoin){S.upJoin=1;await addMembership('all');return}
  }catch(e){console.warn('upkeep',e)}}
const kick=()=>{clearTimeout(upk);upk=setTimeout(upkeep,800)};

// ---------- events ----------
document.addEventListener('click',e=>{const t=e.target.closest('button,[data-open],[data-close]');if(!t)return;
  if(t.id==='gIn')return guard(()=>API.google());
  if(t.id==='authMode'){S.auth.mode=S.auth.mode==='up'?'in':'up';render();return}
  if(t.id==='forgot'){const em=($('#aEmail')?.value||'').trim();if(!em){toast('הקלידו קודם את המייל',1);return}return guard(async()=>{await API.reset(em);toast('שלחנו מייל לאיפוס סיסמה')})}
  if(t.id==='signout')return guard(()=>API.out());
  if(t.id==='saveName')return saveName();
  if(t.dataset.close){S.open=null;render();return}
  if(t.dataset.open){S.open=+t.dataset.open;render();return}
  if(t.id==='pickNow'){S.pending=S.open;return savePick()}
  if(t.dataset.lg){S.lg=t.dataset.lg;saveLgPref();S.f.n=40;render();return}
  if(t.dataset.enter){S.lg=t.dataset.enter;saveLgPref();S.joinCode=null;S.f.n=40;location.hash='pick';render();return}
  if(t.dataset.share){S.shareOpen=S.shareOpen===t.dataset.share?null:t.dataset.share;render();return}
  if(t.dataset.nshare){const L=LG(t.dataset.nshare);navigator.share({title:'השורד האחרון',text:`הצטרפו לליגה "${L.name}"`,url:L.global?SITE:SITE+'#join-'+L.id}).catch(()=>{});return}
  if(t.dataset.edit){S.editing=S.editing===t.dataset.edit?null:t.dataset.edit;S.ef={};render();return}
  if(t.dataset.save)return saveLgEdit(t.dataset.save);
  if(t.dataset.join)return joinLg(t.dataset.join);
  if(t.dataset.copy!=null)return copyTxt(t.dataset.copy);
  if(t.dataset.leave){if(S.confirm==='leave'+t.dataset.leave)return leaveLg(t.dataset.leave);S.confirm='leave'+t.dataset.leave;render();return}
  if(t.dataset.del){if(S.confirm==='del'+t.dataset.del)return delLg(t.dataset.del);S.confirm='del'+t.dataset.del;render();return}
  if(t.id==='createLg')return createLg();
  if(t.id==='joinCode'){const c=String(S.codeIn||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');if(c.length<4){toast('הקלידו קוד',1);return}S.joinCode=c;render();return}
  if(t.dataset.avail){S.f.avail=!S.f.avail;S.f.n=40;render();return}
  if(t.id==='more'){S.f.n+=40;render();return}
  if(t.dataset.pos!=null){S.f.pos=+t.dataset.pos;S.f.n=40;render();return}});
document.addEventListener('submit',e=>{if(e.target.id!=='emailForm')return;e.preventDefault();const em=$('#aEmail').value.trim(),pw=$('#aPass').value,name=($('#aName')?.value||'').trim();S.auth.email=em;S.auth.name=name;
  if(S.auth.mode==='up'&&name.length<2){toast('בחרו שם של לפחות 2 תווים',1);return}
  guard(async()=>{if(S.auth.mode==='up'){await API.emailUp(em,pw,name);S.nameIn=name}else await API.emailIn(em,pw)})});
document.addEventListener('input',e=>{const t=e.target;
  if(t.id==='q'){S.f.q=t.value;S.f.n=40;const g=openGw();const pl_=$('#plist');if(pl_&&g)pl_.innerHTML=listCards(S.user.uid,g,rawPick(S.user.uid,g));return}
  if(t.id==='nName')S.nf.name=t.value;if(t.id==='nThr')S.nf.thr=t.value;if(t.id==='eName')S.ef.name=t.value;if(t.id==='eThr')S.ef.thr=t.value;if(t.id==='codeIn')S.codeIn=t.value;if(t.id==='nameIn')S.nameIn=t.value;if(t.id==='aEmail')S.auth.email=t.value;if(t.id==='aName')S.auth.name=t.value});
document.addEventListener('change',e=>{const t=e.target;if(t.id==='tm'){S.f.team=+t.value;S.f.n=40;render()}if(t.id==='sort'){S.f.sort=t.value;render()}if(t.id==='nStart')S.nf.start=+t.value;if(t.id==='eStart')S.ef.start=+t.value;if(t.id==='applyAll')S.applyAll=t.checked});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.open!=null){S.open=null;render();return}const t=e.target;if((e.key==='Enter'||e.key===' ')&&t.dataset&&t.dataset.open&&t.tagName!=='BUTTON'){e.preventDefault();S.open=+t.dataset.open;render()}});
function route(){const h=location.hash.slice(1);const m=/^join-([A-Za-z0-9]{4,10})$/.exec(h);if(m){S.joinCode=m[1].toUpperCase();S.view='leagues';try{sessionStorage.setItem('lms-join',S.joinCode)}catch(e){}}else S.view=VIEWS.includes(h)?h:'pick';S.open=null;render()}
window.addEventListener('hashchange',route);
try{const j=sessionStorage.getItem('lms-join');if(j&&!location.hash)location.hash='join-'+j}catch(e){}
route();

// ---------- boot ----------
async function loadData(){try{const r=await fetch('data.json?'+Math.floor(now()/60000),{cache:'no-store'});if(!r.ok)throw 0;const d=await r.json();
  d.players=d.players.map(p=>({id:p[0],name:p[1],team:p[2],pos:p[3],status:p[4],total:p[5],form:p[6]||'',cost:p[7]??null,ppg:p[8]??null,g:p[9]??null,a:p[10]??null,cs:p[11]??null,min:p[12]??null,sel:p[13]??null,ch:p[14]??null,news:p[15]||'',l5:Array.isArray(p[16])?p[16]:[]}));
  S.data=d;S.dataErr=false;S.memo={};S.memo.tm=new Map(d.teams.map(t=>[t[0],{id:t[0],name:t[1],short:t[2]}]));render();kick()}catch(e){S.dataErr=true;render()}}
loadData();setInterval(loadData,5*60e3);document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadData()});
setInterval(()=>{const tm=S.memo.tm;S.memo={tm};render()},30e3);
let unsubs=[];
API.onAuth(u=>{S.user=u;S.authReady=true;unsubs.forEach(f=>{try{f()}catch(e){}});unsubs=[];S.loaded={};S.upName=0;S.upJoin=0;
  if(u){const tm=S.memo.tm;for(const col of ['users','leagues','members','picks','gws'])unsubs.push(API.sub(col,m=>{S[col]=m;S.loaded[col]=1;S.memo={tm};render();kick()},e=>{console.warn(col,e);toast('אין גישה לנתונים. נסו להתחבר מחדש.',1)}));
    try{if(sessionStorage.getItem('lms-join')){S.joinCode=sessionStorage.getItem('lms-join');sessionStorage.removeItem('lms-join');S.view='leagues'}}catch(e){}}
  render()});

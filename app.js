/* Fincap Bourse — suivi de portefeuille, analyse, plan et apprentissage. */
(function(){
'use strict';
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>{const n=parseFloat(String(v??'').replace(/\s/g,'').replace(',','.'));return isFinite(n)?n:0};
const nf=(n,d=2)=>Number(n||0).toLocaleString('fr-FR',{minimumFractionDigits:d,maximumFractionDigits:d});
const SYM={EUR:'€',USD:'$',GBP:'£',CHF:'CHF',JPY:'¥',CAD:'C$'};
const money=(n,cur='EUR',d=2)=>{const s=SYM[cur]||cur||'';return(cur==='USD'||cur==='CAD'?s+nf(n,d):nf(n,d)+' '+s).trim()};
const eur=(n,d=2)=>money(n,'EUR',d);
const sg=n=>n>0?'+':n<0?'−':'';
const seur=(n,d=2)=>sg(n)+eur(Math.abs(n),d);
const spc=(n,d=2)=>isFinite(n)?sg(n)+nf(Math.abs(n)*100,d)+' %':'—';
const cls=n=>n>0?'pos':n<0?'neg':'';
const uid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);
const today=()=>new Date().toISOString().slice(0,10);
const fdate=d=>{try{return new Date(d).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'})}catch(e){return d}};
const lsGet=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
const lsSet=(k,v)=>{try{localStorage.setItem(k,v);return true}catch(e){return false}};

/* ================= état ================= */
const LS='fincap-bourse-v1';
const ENV=['Simulation','PEA','CTO','Assurance-vie','Autre'];
const PAL=['#7c5cff','#22d3ee','#ff4fa3','#ff9f43','#1fd8a4','#ffd23f','#3b82f6','#c64dff','#ff6b6b','#14b8a6'];
function blank(){return{v:1,pfs:[],active:null,tx:[],watch:[],plan:{monthly:200,targets:[]},sim:{init:1000,month:150,years:20,rate:6},goal:{amount:20000,years:8,rate:5,have:0},learn:{done:[],best:0},manual:{},theme:'auto',updated:0}}
function norm(x){const b=blank();x=x&&typeof x==='object'?x:{};const o={...b,...x};
  o.plan={...b.plan,...(x.plan||{})};o.sim={...b.sim,...(x.sim||{})};o.goal={...b.goal,...(x.goal||{})};o.learn={...b.learn,...(x.learn||{})};
  for(const k of['pfs','tx','watch'])if(!Array.isArray(o[k]))o[k]=[];if(!Array.isArray(o.plan.targets))o.plan.targets=[];if(!Array.isArray(o.learn.done))o.learn.done=[];
  if(!o.manual||typeof o.manual!=='object')o.manual={};if(o.active&&!o.pfs.some(p=>p.id===o.active))o.active=null;if(!o.active&&o.pfs[0])o.active=o.pfs[0].id;return o}
let S=blank();
try{const x=lsGet(LS);if(x)S=norm(JSON.parse(x))}catch(e){}
let saveT=null;
function save(){S.updated=Date.now();lsSet(LS,JSON.stringify(S));if(SBC&&SBU){clearTimeout(saveT);status('Enregistrement…');saveT=setTimeout(flush,700)}}
async function flush(){if(!SBC||!SBU)return;try{const r=await SBC.from('bourse').upsert({user_id:SBU.id,state:S,updated_at:new Date().toISOString()});if(r.error)throw r.error;status('✓ Synchronisé')}catch(e){status('Hors connexion : enregistré sur cet appareil')}}
function status(t){const e=$('st');if(e)e.textContent=t}

/* ================= cours (via la fonction Supabase « cours ») ================= */
const SB_URL='https://jwvlfzcapduiqjczjqvt.supabase.co',SB_KEY='sb_publishable_0lX1x6tOg-v2kNdgjUkueg_v0THti0N',SITE='https://tdi931.github.io/fincap-bourse/';
const API=SB_URL+'/functions/v1/cours';
const RANGES={'1M':['1mo','1d'],'6M':['6mo','1d'],'1A':['1y','1d'],'5A':['5y','1wk'],'Max':['max','1mo']};
const mem={};
async function api(params,ttl){const k='fb:'+params,now=Date.now();
  if(mem[k]&&now-mem[k].t<ttl)return mem[k].v;
  try{const c=JSON.parse(lsGet(k)||'null');if(c&&now-c.t<ttl){mem[k]=c;return c.v}}catch(e){}
  let r;try{r=await fetch(API+'?'+params)}catch(e){throw new Error('Cours inaccessibles (réseau ou fonction « cours » non installée)')}
  let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok){const m=j&&j.chart&&j.chart.error&&j.chart.error.description;throw new Error(m||('Cours indisponibles ('+r.status+')'))}
  return j}
async function cached(k,ttl,fn){const now=Date.now();if(mem[k]&&now-mem[k].t<ttl)return mem[k].v;
  try{const c=JSON.parse(lsGet(k)||'null');if(c&&now-c.t<ttl){mem[k]=c;return c.v}}catch(e){}
  const v=await fn();const o={t:now,v};mem[k]=o;if(!lsSet(k,JSON.stringify(o))){pruneCache();lsSet(k,JSON.stringify(o))}return v}
function pruneCache(){try{const ks=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('fb:'))ks.push(k)}ks.forEach(k=>localStorage.removeItem(k))}catch(e){}}
function parseChart(j){const r=j&&j.chart&&j.chart.result&&j.chart.result[0];
  if(!r){const m=j&&j.chart&&j.chart.error&&j.chart.error.description;throw new Error(m||'Valeur introuvable')}
  const m=r.meta||{},ts=r.timestamp||[],q=(r.indicators&&r.indicators.quote&&r.indicators.quote[0])||{},cl=q.close||[];
  let div=1,cur=m.currency||'';if(cur==='GBp'||cur==='GBX'){div=100;cur='GBP'}if(cur==='ZAc'){div=100;cur='ZAR'}if(cur==='ILA'){div=100;cur='ILS'}
  const t=[],c=[];ts.forEach((x,i)=>{const v=cl[i];if(v!=null&&isFinite(v)){t.push(x*1000);c.push(v/div)}});
  const f=v=>v==null?null:v/div;
  return{sym:m.symbol,price:f(m.regularMarketPrice),prev:f(m.chartPreviousClose??m.previousClose),cur,name:m.longName||m.shortName||m.symbol,
    exch:m.fullExchangeName||m.exchangeName||'',type:m.instrumentType||'',time:(m.regularMarketTime||0)*1000,hi52:f(m.fiftyTwoWeekHigh),lo52:f(m.fiftyTwoWeekLow),t,c}}
function chart(sym,rk){const[r,i]=RANGES[rk]||[rk,'1d'];const ttl=(rk==='5A'||rk==='Max')?6*3600e3:15*60e3;
  return cached('fb:c:'+sym+':'+r,ttl,async()=>parseChart(await api('s='+encodeURIComponent(sym)+'&r='+r+'&i='+i,0)))}
function quote(sym){return cached('fb:q:'+sym,4*60e3,async()=>{const c=parseChart(await api('s='+encodeURIComponent(sym)+'&r=1d&i=15m',0));c.t=[];c.c=[];return c})}
async function search(q){const j=await cached('fb:s:'+q.toLowerCase(),24*3600e3,()=>api('q='+encodeURIComponent(q),0));
  return((j&&j.quotes)||[]).filter(x=>x.symbol&&['EQUITY','ETF','MUTUALFUND','INDEX','CRYPTOCURRENCY','FUTURE'].includes(x.quoteType))
    .map(x=>({sym:x.symbol,name:x.longname||x.shortname||x.symbol,exch:x.exchDisp||x.exchange||'',type:x.quoteType}))}

/* cache vivant des cours pour l'affichage */
const Q={},FX={EUR:1},infl={};
function needQuotes(syms){syms.forEach(s=>{if(!s)return;const q=Q[s];if((!q||Date.now()-q.at>240e3)&&!infl[s]){infl[s]=1;
  quote(s).then(v=>{Q[s]={...v,at:Date.now()};if(v.cur&&!(v.cur in FX))needFx(v.cur)}).catch(e=>{Q[s]={err:e.message||String(e),at:Date.now()}}).finally(()=>{delete infl[s];later()})}})}
function needFx(cur){if(!cur||cur in FX||infl['fx'+cur])return;infl['fx'+cur]=1;
  quote(cur+'EUR=X').then(v=>{if(v.price)FX[cur]=v.price}).catch(()=>{}).finally(()=>{delete infl['fx'+cur];later()})}
function priceOf(sym){const q=Q[sym],m=S.manual[sym];if(q&&q.price)return{p:q.price,prev:q.prev,cur:q.cur,src:'live',time:q.time};
  if(m&&m.p)return{p:m.p,prev:null,cur:m.cur||'EUR',src:'manual',time:m.d};return null}
async function getFx(cur){if(!cur||cur in FX)return FX[cur];try{const v=await quote(cur+'EUR=X');if(v.price)FX[cur]=v.price}catch(e){}return FX[cur]}
const fxOf=cur=>!cur||cur==='EUR'?1:(FX[cur]||null);
let laterT=null;
function later(){clearTimeout(laterT);laterT=setTimeout(()=>{const a=document.activeElement;if(a&&$('main').contains(a)&&/INPUT|SELECT|TEXTAREA/.test(a.tagName)){pendingRender=true;return}render()},120)}
let pendingRender=false;
document.addEventListener('focusout',()=>{if(pendingRender){pendingRender=false;setTimeout(render,50)}});

/* ================= calculs du portefeuille ================= */
const pfOf=id=>S.pfs.find(p=>p.id===id);
const txOf=id=>S.tx.filter(t=>t.pf===id).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:(a.at||0)-(b.at||0));
function book(pfId,until){const L={};let cash=0,dep=0,wd=0,divs=0,fees=0,realized=0,hasDep=false;
  for(const t of txOf(pfId)){if(until&&t.date>until)break;const fx=t.fx||1;
    if(t.type==='dep'){cash+=t.amount;dep+=t.amount;hasDep=true;continue}
    if(t.type==='wd'){cash-=t.amount;wd+=t.amount;continue}
    const l=L[t.sym]||(L[t.sym]={sym:t.sym,name:t.name,cur:t.cur||'EUR',kind:t.kind||'',qty:0,cost:0,realized:0,divs:0,fees:0});
    if(t.name)l.name=t.name;
    if(t.type==='buy'){const c=t.qty*t.price*fx+(t.fees||0);l.qty+=t.qty;l.cost+=c;l.fees+=t.fees||0;cash-=c;fees+=t.fees||0}
    else if(t.type==='sell'){const avg=l.qty>0?l.cost/l.qty:0,q=Math.min(t.qty,l.qty),gross=q*t.price*fx;const g=gross-(t.fees||0)-avg*q;
      l.realized+=g;realized+=g;l.cost-=avg*q;l.qty-=q;if(l.qty<1e-9){l.qty=0;l.cost=0}cash+=gross-(t.fees||0);l.fees+=t.fees||0;fees+=t.fees||0}
    else if(t.type==='div'){l.divs+=t.amount;divs+=t.amount;cash+=t.amount}}
  const lines=Object.values(L);
  let value=0,cost=0,day=0,missing=0;
  for(const l of lines){if(l.qty<=0){l.value=0;continue}const p=priceOf(l.sym),fx=p?fxOf(p.cur||l.cur):null;l.pru=l.cost/l.qty;cost+=l.cost;
    if(p&&fx){l.price=p.p;l.pcur=p.cur||l.cur;l.src=p.src;l.value=l.qty*p.p*fx;l.pl=l.value-l.cost;l.plp=l.cost?l.pl/l.cost:0;
      l.day=p.prev?l.qty*(p.p-p.prev)*fx:0;l.dayp=p.prev?p.p/p.prev-1:0;value+=l.value;day+=l.day}else{l.value=null;missing++}}
  const open=lines.filter(l=>l.qty>0).sort((a,b)=>(b.value??b.cost)-(a.value??a.cost));
  const latent=value-open.filter(l=>l.value!=null).reduce((s,l)=>s+l.cost,0);
  return{lines,open,cash,hasDep,dep,wd,divs,fees,realized,value,cost,latent,day,missing,total:value+(hasDep?cash:0)}}
function heldQty(pfId,sym,exceptId){let q=0;for(const t of txOf(pfId)){if(t.id===exceptId||t.sym!==sym)continue;if(t.type==='buy')q+=t.qty;if(t.type==='sell')q-=t.qty}return q}

/* ================= petits graphiques ================= */
const CH={};
function lineChart(id,series,o={}){const W=640,H=o.h||250,pl=8,pr=58,pt=12,pb=26;
  const all=series.flatMap(s=>s.pts);if(all.length<2)return`<div class="empty">${o.empty||'Pas assez de données pour tracer le graphique.'}</div>`;
  let x0=Math.min(...all.map(p=>p[0])),x1=Math.max(...all.map(p=>p[0])),y0=Math.min(...all.map(p=>p[1])),y1=Math.max(...all.map(p=>p[1]));
  if(o.zero)y0=Math.min(0,y0);if(y1===y0){y1+=1;y0-=1}const pad=(y1-y0)*.06;y1+=pad;if(!o.zero)y0-=pad;if(x1===x0)x1=x0+1;
  const X=x=>pl+(x-x0)/(x1-x0)*(W-pl-pr),Y=y=>pt+(1-(y-y0)/(y1-y0))*(H-pt-pb);
  const yf=o.yf||(v=>nf(v,v>=1000?0:2));
  let g='';for(let i=0;i<=3;i++){const v=y0+(y1-y0)*i/3,y=Y(v);g+=`<line x1="${pl}" x2="${W-pr}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${W-pr+6}" y="${y+4}" font-size="12" fill="var(--mute)">${esc(yf(v))}</text>`}
  const df=o.xf||(t=>new Date(t).toLocaleDateString('fr-FR',{month:'short',year:'2-digit'}));
  g+=`<text x="${pl}" y="${H-6}" font-size="12" fill="var(--mute)">${esc(df(x0))}</text><text x="${W-pr}" y="${H-6}" font-size="12" fill="var(--mute)" text-anchor="end">${esc(df(x1))}</text>`;
  if(o.base!=null&&o.base>y0&&o.base<y1)g+=`<line x1="${pl}" x2="${W-pr}" y1="${Y(o.base)}" y2="${Y(o.base)}" stroke="var(--mute)" stroke-dasharray="4 4"/>`;
  const paths=series.map((s,k)=>{const d=s.pts.map((p,i)=>(i?'L':'M')+X(p[0]).toFixed(1)+' '+Y(p[1]).toFixed(1)).join('');
    const area=(o.area&&k===0)?`<path d="${d}L${X(s.pts[s.pts.length-1][0]).toFixed(1)} ${H-pb}L${X(s.pts[0][0]).toFixed(1)} ${H-pb}Z" fill="${s.col}" opacity=".10"/>`:'';
    return area+`<path d="${d}" fill="none" stroke="${s.col}" stroke-width="${s.w||2.2}" ${s.dash?'stroke-dasharray="5 4"':''} stroke-linejoin="round" stroke-linecap="round"/>`}).join('');
  CH[id]={series,X,Y,x0,x1,W,H,pl,pr,pt,pb,yf:o.tf||yf,df:o.tipx||(t=>fdate(t))};
  const leg=series.length>1?`<div class="legend">${series.map(s=>`<span><i class="dot" style="background:${s.col}"></i>${esc(s.name)}</span>`).join('')}</div>`:'';
  return`<div class="lc" data-ch="${id}"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label||'Graphique')}">${g}${paths}<line class="cx" x1="0" x2="0" y1="${pt}" y2="${H-pb}" stroke="var(--ink)" opacity="0"/></svg></div>${leg}`}
function chartHover(e){const box=e.target.closest&&e.target.closest('.lc');const tip=$('tip');if(!box){tip.hidden=true;return}
  const c=CH[box.dataset.ch];if(!c)return;const svg=box.querySelector('svg'),r=svg.getBoundingClientRect();const pt=e.touches?e.touches[0]:e;
  const vx=(pt.clientX-r.left)/r.width*c.W;const tx=c.x0+(vx-c.pl)/(c.W-c.pl-c.pr)*(c.x1-c.x0);
  const rows=[];let nx=null;for(const s of c.series){let best=null;for(const p of s.pts)if(!best||Math.abs(p[0]-tx)<Math.abs(best[0]-tx))best=p;if(best){rows.push([s,best]);if(nx==null)nx=best[0]}}
  if(nx==null)return;const line=svg.querySelector('.cx');const lx=c.X(nx);line.setAttribute('x1',lx);line.setAttribute('x2',lx);line.setAttribute('opacity','.35');
  tip.innerHTML=`<b>${esc(c.df(nx))}</b>`+rows.map(([s,p])=>`<span><i class="dot" style="background:${s.col}"></i>${c.series.length>1?esc(s.name)+' : ':''}${esc(c.yf(p[1]))}</span>`).join('');
  tip.hidden=false;const tw=tip.offsetWidth;let left=r.left+lx/c.W*r.width+12;if(left+tw>innerWidth-8)left=r.left+lx/c.W*r.width-tw-12;
  tip.style.left=Math.max(8,left)+'px';tip.style.top=(r.top+window.scrollY+8)+'px'}
document.addEventListener('pointermove',chartHover,{passive:true});
document.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse')chartHover(e)},{passive:true});
document.addEventListener('scroll',()=>{$('tip').hidden=true;document.querySelectorAll('.lc .cx').forEach(l=>l.setAttribute('opacity','0'))},{passive:true});
function donut(parts,total){const r=62,C=2*Math.PI*r;let off=0;const segs=parts.filter(p=>p.v>0).map(p=>{const L=p.v/total*C,g=parts.length>1?2:0,el=`<circle cx="80" cy="80" r="${r}" fill="none" stroke="${p.col}" stroke-width="18" stroke-dasharray="${Math.max(0,L-g)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 80 80)"><title>${esc(p.l)}</title></circle>`;off+=L;return el}).join('');
  return`<div class="dwrap"><svg class="donut" viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="${r}" fill="none" stroke="var(--line)" stroke-width="18"/>${segs}</svg><div class="dleg">${parts.map(p=>`<span><i class="dot" style="background:${p.col}"></i>${esc(p.l)}<b>${nf(p.v/total*100,1)} %</b></span>`).join('')}</div></div>`}
function stats(c){const n=c.c.length;if(n<3)return null;const rets=[];for(let i=1;i<n;i++)rets.push(c.c[i]/c.c[i-1]-1);
  const m=rets.reduce((a,b)=>a+b,0)/rets.length,sd=Math.sqrt(rets.reduce((a,b)=>a+(b-m)**2,0)/(rets.length-1||1));
  const span=(c.t[n-1]-c.t[0])/n/864e5;const per=span>20?12:span>4?52:252;
  let peak=c.c[0],dd=0;for(const v of c.c){if(v>peak)peak=v;dd=Math.min(dd,v/peak-1)}
  return{perf:c.c[n-1]/c.c[0]-1,vol:sd*Math.sqrt(per),dd,hi:Math.max(...c.c),lo:Math.min(...c.c)}}

/* ================= interface commune ================= */
let armed=null,toastT=null,undoFn=null;
function toast(msg,fn){$('toastT').textContent=msg;undoFn=fn||null;$('toastU').hidden=!fn;$('toast').hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{$('toast').hidden=true;undoFn=null},5000)}
function openModal(html,wide){$('dlg').innerHTML=html;$('dlg').classList.toggle('wide',!!wide);$('ov').hidden=false;setTimeout(()=>{const f=$('dlg').querySelector('[autofocus]');f&&f.focus()},40)}
function closeModal(){if(authLock)return;$('ov').hidden=true;$('dlg').innerHTML='';TXD=null}
$('ov').addEventListener('click',e=>{if(e.target===$('ov'))closeModal()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('ov').hidden)closeModal()});
function applyTheme(){const r=document.documentElement;if(S.theme==='auto')r.removeAttribute('data-theme');else r.dataset.theme=S.theme}
const ICON={
  up:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 17 9 11 13 15 21 7"/><polyline points="15 7 21 7 21 13"/></svg>',
  book:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 21V5"/></svg>',
  check:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="5 12 10 17 19 7"/></svg>'};

/* ================= routeur ================= */
function route(){const h=decodeURIComponent((location.hash||'#portefeuille').slice(1));const[p,...rest]=h.split('/');return{p:p||'portefeuille',arg:rest.join('/')}}
function render(){applyTheme();const{p,arg}=route();
  document.querySelectorAll('#tabs a').forEach(a=>{const t=a.getAttribute('href').slice(1);a.toggleAttribute('aria-current',t===p||(p==='valeur'&&t==='explorer')||(p==='comparer'&&t==='explorer'));if(a.hasAttribute('aria-current'))a.setAttribute('aria-current','page')});
  $('gear').toggleAttribute('aria-current',p==='options');if(p==='options')$('gear').setAttribute('aria-current','page');
  $('fab').hidden=!(p==='portefeuille'&&S.pfs.length);
  const V={portefeuille:vPortfolio,explorer:vExplore,valeur:()=>vStock(arg),comparer:vCompare,suivis:vWatch,plan:vPlan,apprendre:vLearn,options:vOptions}[p]||vPortfolio;
  const y=window.scrollY;$('main').innerHTML=V();if(lastRoute===location.hash)window.scrollTo(0,y);else window.scrollTo(0,0);lastRoute=location.hash;
  after.splice(0).forEach(f=>{try{f()}catch(e){console.error(e)}})}
let lastRoute=null;const after=[];
window.addEventListener('hashchange',()=>{$('tip').hidden=true;render()});

/* ================= Portefeuille ================= */
let alloc='ligne';
function vPortfolio(){
  if(!S.pfs.length)return`<h2>Bienvenue 👋</h2><p class="sub">Suis tes investissements en actions et ETF, analyse des valeurs, planifie et apprends la bourse.</p>
    <div class="two" style="margin-top:22px">
    <div class="card"><h3>Pas encore de compte-titres ?</h3><p>Entraîne-toi sans risque avec un <b>portefeuille de simulation</b> : 10 000 € fictifs, de vrais cours, de vraies performances. Idéal pour apprendre avant d'ouvrir un PEA.</p><button class="pri" data-a="newsim">Créer ma simulation</button></div>
    <div class="card"><h3>Tu as déjà un compte ?</h3><p>Crée un portefeuille réel (PEA, compte-titres, assurance-vie) et ajoute tes achats pour suivre tes plus-values.</p><button data-a="newpf">Créer un portefeuille réel</button></div></div>
    <p class="note" style="margin-top:18px">Nouveau en bourse ? Commence par l'onglet <a href="#apprendre">Apprendre</a>.</p>`;
  const pf=pfOf(S.active)||S.pfs[0];const B=book(pf.id);needQuotes(B.open.map(l=>l.sym));B.open.forEach(l=>needFx(l.cur));
  const sel=`<div class="chips">${S.pfs.map(p=>`<button class="${p.id===pf.id?'on':''}" data-a="pf" data-id="${p.id}">${esc(p.name)}</button>`).join('')}<button data-a="newpf" aria-label="Nouveau portefeuille">＋</button></div>`;
  const loading=B.open.some(l=>!Q[l.sym]);
  const plTot=B.latent+B.realized+B.divs;
  const head=`<div class="gh" style="margin-top:0"><div><h2 style="margin:0">${esc(pf.name)}</h2><p class="sub">${esc(pf.env)}${pf.env==='Simulation'?' · argent fictif':''}</p></div><button class="mini" data-a="editpf" data-id="${pf.id}">Modifier</button></div>`;
  if(!txOf(pf.id).length)return sel+head+`<div class="empty" style="margin-top:14px">Aucune opération pour l'instant.<br><br><button class="pri" data-a="tx">Ajouter ma 1re opération</button><br><br><span class="note">Astuce : va dans <a href="#explorer">Explorer</a>, ouvre une valeur et touche « Acheter ».</span></div>`;
  const big=B.missing&&!B.value?'—':eur(B.total||B.value);
  const missingNote=B.missing?`<p class="note">${loading?'Mise à jour des cours…':`Cours indisponible pour ${B.missing} ligne${B.missing>1?'s':''} : <a href="#options">voir les réglages</a> ou saisis le cours dans la ligne.`}</p>`:'';
  const parts=allocParts(B);
  let h=sel+head+`<div class="hero" style="margin-top:12px"><div>
    <small class="note">Valeur ${B.hasDep?'totale (titres + liquidités)':'des titres'}</small><div class="big">${big}</div>
    <p class="${cls(B.day)}" style="margin:6px 0 0;font-weight:700">${B.day?seur(B.day)+' aujourd’hui':''}</p>
    <div class="kpis">
      <div class="kpi"><small>Investi (titres en cours)</small><strong>${eur(B.cost,0)}</strong></div>
      <div class="kpi"><small>Plus-value latente</small><strong class="${cls(B.latent)}">${seur(B.latent,0)}</strong><small>${B.cost?spc(B.latent/B.cost,1):''}</small></div>
      ${B.hasDep?`<div class="kpi"><small>Liquidités</small><strong>${eur(B.cash,0)}</strong></div>`:''}
      <div class="kpi"><small>Gains réalisés + dividendes</small><strong class="${cls(B.realized+B.divs)}">${seur(B.realized+B.divs,0)}</strong></div>
    </div>${missingNote}</div>
    <div class="card"><div class="seg">${[['ligne','Par ligne'],['type','Par type'],['devise','Par devise']].map(([k,l])=>`<button class="${alloc===k?'on':''}" data-a="alloc" data-k="${k}">${l}</button>`).join('')}</div>
    ${parts.length?donut(parts,parts.reduce((s,p)=>s+p.v,0)):'<p class="note">La répartition s’affiche dès que les cours sont chargés.</p>'}</div></div>`;
  h+=`<h3 class="grp">Mes lignes</h3>`+(B.open.length?`<div class="plist">${B.open.map((l,i)=>lineRow(l,i,B)).join('')}</div>`:'<p class="note">Aucune ligne ouverte.</p>');
  h+=`<div class="gh"><h3 class="grp">Évolution</h3></div><div class="card" id="evo"><p class="note">Calcul de l’historique…</p></div>`;
  after.push(()=>evolution(pf.id));
  h+=`<div class="gh"><h3 class="grp">Opérations</h3><button class="mini" data-a="tx">＋ Ajouter</button></div>${txList(pf.id)}`;
  h+=`<p class="note" style="margin-top:24px">Total des gains (latents + réalisés + dividendes) : <b class="${cls(plTot)}">${seur(plTot)}</b> · Frais payés : ${eur(B.fees)}. Montants en devise étrangère convertis au taux du jour.</p>`;
  return h}
function allocParts(B){const v=B.open.filter(l=>l.value>0);if(!v.length)return[];const grp={};
  for(const l of v){const k=alloc==='ligne'?l.name||l.sym:alloc==='type'?kindLabel(l.kind):(l.pcur||l.cur);grp[k]=(grp[k]||0)+l.value}
  if(B.hasDep&&B.cash>0.5)grp['Liquidités']=B.cash;
  return Object.entries(grp).sort((a,b)=>b[1]-a[1]).map(([l,v],i)=>({l,v,col:l==='Liquidités'?'var(--c-dons)':PAL[i%PAL.length]}))}
const kindLabel=k=>({ETF:'ETF',EQUITY:'Actions',MUTUALFUND:'Fonds',INDEX:'Indice',CRYPTOCURRENCY:'Crypto',FUTURE:'Matières premières'}[k]||'Autre');
const NICE={'GC=F':'Or (gold)','SI=F':'Argent (silver)','BTC-EUR':'Bitcoin','BTC-USD':'Bitcoin (USD)','ETH-EUR':'Ethereum'};
function lineRow(l){const p=l.value!=null;
  return`<a class="prow" href="#valeur/${encodeURIComponent(l.sym)}"><span class="pn"><b>${esc(l.name||l.sym)}</b><small>${esc(l.sym)} · ${nf(l.qty,l.qty%1?4:0)} × PRU ${money(l.pru/(fxOf(l.cur)||1),l.cur)}</small></span>
    <span class="pv"><b>${p?eur(l.value):'—'}</b>${p?`<small class="${cls(l.pl)}">${seur(l.pl)} · ${spc(l.plp,1)}</small>`:`<small>${l.src==='manual'?'cours manuel':'cours en attente'}</small>`}</span></a>`}
function txList(pfId){const T=txOf(pfId).slice().reverse();if(!T.length)return'<p class="note">Aucune opération.</p>';
  const lab={buy:'Achat',sell:'Vente',div:'Dividende',dep:'Versement',wd:'Retrait'};
  return`<div class="tlist">${T.slice(0,showAllTx?999:12).map(t=>{const amt=t.type==='buy'?-(t.qty*t.price*(t.fx||1)+(t.fees||0)):t.type==='sell'?t.qty*t.price*(t.fx||1)-(t.fees||0):t.type==='wd'?-t.amount:t.amount;
    return`<div class="trow"><span><b>${lab[t.type]}${t.sym?' · '+esc(t.name||t.sym):''}</b><small>${fdate(t.date)}${t.qty?' · '+nf(t.qty,t.qty%1?4:0)+' × '+money(t.price,t.cur):''}${t.fees?' · frais '+eur(t.fees):''}</small></span>
    <span class="num ${cls(amt)}">${seur(amt)}</span><button class="x" data-a="deltx" data-id="${t.id}" aria-label="Supprimer">${armed==='t'+t.id?'<small style="font-size:12px;color:var(--bad)">Sûr ?</small>':'×'}</button></div>`}).join('')}</div>
    ${T.length>12&&!showAllTx?`<button class="add" style="margin-top:8px" data-a="alltx">Voir les ${T.length} opérations</button>`:''}`}
let showAllTx=false;
const EVO={};
async function evolution(pfId){const box=$('evo');if(!box)return;const T=txOf(pfId);const key=pfId+':'+T.length+':'+(T[T.length-1]||{}).id;
  if(EVO[key]){box.innerHTML=EVO[key];return}
  const syms=[...new Set(T.filter(t=>t.sym&&t.type!=='div').map(t=>t.sym))];if(!syms.length){box.innerHTML='<p class="note">Ajoute des achats pour voir l’évolution.</p>';return}
  const first=T[0].date,age=(Date.now()-new Date(first))/864e5;const rk=age<=28?'1M':age<=180?'6M':age<=360?'1A':'5A';
  let ch;try{ch=await Promise.all(syms.map(s=>chart(s,rk)))}catch(e){box.innerHTML=`<p class="note">Historique indisponible : ${esc(e.message)}</p>`;return}
  const H={};syms.forEach((s,i)=>H[s]=ch[i]);await Promise.all([...new Set(ch.map(c=>c.cur))].map(getFx));
  const days=[...new Set(ch.flatMap(c=>c.t.map(t=>new Date(t).toISOString().slice(0,10))))].filter(d=>d>=first).sort();
  if(days.length<2){box.innerHTML='<p class="note">L’évolution apparaîtra après quelques jours de cotation.</p>';return}
  const ptr={};syms.forEach(s=>ptr[s]=0);const val=[],inv=[];let ti=0;const qty={},cost={};
  for(const d of days){while(ti<T.length&&T[ti].date<=d){const t=T[ti++];if(!t.sym)continue;const fx=t.fx||1;qty[t.sym]=qty[t.sym]||0;cost[t.sym]=cost[t.sym]||0;
      if(t.type==='buy'){qty[t.sym]+=t.qty;cost[t.sym]+=t.qty*t.price*fx+(t.fees||0)}else if(t.type==='sell'){const a=qty[t.sym]>0?cost[t.sym]/qty[t.sym]:0;cost[t.sym]-=a*t.qty;qty[t.sym]-=t.qty}}
    let v=0,c=0;for(const s of syms){const h=H[s];while(ptr[s]+1<h.t.length&&new Date(h.t[ptr[s]+1]).toISOString().slice(0,10)<=d)ptr[s]++;
      const px=new Date(h.t[ptr[s]]).toISOString().slice(0,10)<=d?h.c[ptr[s]]:null;const q=qty[s]||0;if(q>0){c+=cost[s];v+=q*(px??(cost[s]/q))*(fxOf(h.cur)||1)}}
    const ts=+new Date(d);val.push([ts,v]);inv.push([ts,c])}
  const last=val[val.length-1][1],lc=inv[inv.length-1][1];
  const html=lineChart('evo'+pfId,[{name:'Valeur des titres',col:'var(--acc)',pts:val},{name:'Montant investi',col:'var(--mute)',pts:inv,dash:1,w:1.6}],{area:1,yf:v=>nf(v,0)+' €',tf:v=>eur(v),label:'Évolution du portefeuille'})
    +`<p class="note">Valeur ${eur(last,0)} pour ${eur(lc,0)} investis (titres détenus, cours de clôture).</p>`;
  EVO[key]=html;const b2=$('evo');if(b2)b2.innerHTML=html}

/* ---- dialogue portefeuille ---- */
function pfDialog(p){const isNew=!p;p=p||{name:'',env:'PEA'};
  return`<h3>${isNew?'Nouveau portefeuille':'Modifier le portefeuille'}</h3><div style="display:grid;gap:10px">
  <label class="l">Nom<input id="pf-n" value="${esc(p.name)}" placeholder="Ex. Mon PEA" autofocus></label>
  <label class="l">Type d'enveloppe<select id="pf-e">${ENV.map(e=>`<option ${e===p.env?'selected':''}>${e}</option>`).join('')}</select></label>
  ${isNew?`<label class="l" id="pf-cw">Capital de départ fictif (simulation)<input id="pf-c" inputmode="decimal" value="10000"></label>`:''}</div>
  <div class="acts">${!isNew?`<button data-a="delpf" data-id="${p.id}" style="color:var(--bad);margin-right:auto">${armed==='pf'+p.id?'Confirmer la suppression':'Supprimer'}</button>`:''}<button data-a="close">Annuler</button><button class="pri" data-a="savepf" data-id="${p.id||''}">Enregistrer</button></div>`}
function createSim(){const id=uid();S.pfs.push({id,name:'Simulation',env:'Simulation',created:today()});S.tx.push({id:uid(),pf:id,type:'dep',amount:10000,date:today(),at:Date.now()});S.active=id;save();location.hash='#portefeuille';render();toast('Simulation créée avec 10 000 € fictifs')}

/* ---- dialogue opération ---- */
let TXD=null;
function txDialog(pre){const pf=pfOf(S.active);if(!pf)return;TXD={type:'buy',date:today(),qty:'',price:'',fees:'',fx:'',amount:'',sym:'',name:'',cur:'EUR',kind:'',...pre};
  if(TXD.sym)prefetch(TXD.sym);openModal(txHTML(),false)}
function txHTML(){const d=TXD,pf=pfOf(S.active),sim=pf&&pf.env==='Simulation';const t=d.type,sec=['buy','sell','div'].includes(t);
  const types=[['buy','Achat'],['sell','Vente'],['div','Dividende'],['dep','Dépôt'],['wd','Retrait']];
  const held=d.sym?heldQty(pf.id,d.sym):0;
  return`<h3>Nouvelle opération <small class="note">· ${esc(pf.name)}</small></h3><div class="seg t5">${types.map(([k,l])=>`<button class="${t===k?'on':''}" data-a="ttype" data-k="${k}">${l}</button>`).join('')}</div>
  <div style="display:grid;gap:10px">
  ${sec?`<div><label class="l">Valeur</label>${d.sym?`<div class="picked"><span><b>${esc(d.name||d.sym)}</b><small>${esc(d.sym)} · ${esc(d.cur)}${t==='sell'?' · tu détiens '+nf(held,held%1?4:0):''}</small></span><button class="mini" data-a="unpick">Changer</button></div>`
     :`<input id="tx-q" placeholder="Nom ou symbole (ex. CW8, Apple, LVMH)" autocomplete="off" autofocus><div id="tx-r" class="sres"></div>`}</div>`:''}
  <div class="f3"><label class="l">Date<input type="date" id="tx-d" value="${esc(d.date)}" max="${today()}"></label>
  ${t==='buy'||t==='sell'?`<label class="l">Quantité<input id="tx-qty" inputmode="decimal" value="${esc(d.qty)}" placeholder="0"></label>
    <label class="l">Prix unitaire (${esc(d.cur)})<input id="tx-p" inputmode="decimal" value="${esc(d.price)}" placeholder="0,00"></label>
    <label class="l">Frais (€)<input id="tx-f" inputmode="decimal" value="${esc(d.fees)}" placeholder="0"></label>
    ${d.cur!=='EUR'?`<label class="l">1 ${esc(d.cur)} = ? €<input id="tx-fx" inputmode="decimal" value="${esc(d.fx)}"></label>`:''}`
   :`<label class="l">Montant (€)${t==='div'?' net reçu':''}<input id="tx-a" inputmode="decimal" value="${esc(d.amount)}" placeholder="0,00"></label>`}</div>
  <p class="note" id="tx-sum" style="margin:0"></p></div>
  ${sim&&(t==='buy'||t==='sell')?'<p class="note">Simulation : le prix est prérempli avec le dernier cours connu.</p>':''}
  <div class="acts"><button data-a="close">Annuler</button><button class="pri" data-a="savetx">Enregistrer</button></div>`}
function txRead(){const g=id=>$(id)?$(id).value:undefined;const d=TXD;if(!d)return;
  if(g('tx-d')!==undefined)d.date=g('tx-d');if(g('tx-qty')!==undefined)d.qty=g('tx-qty');if(g('tx-p')!==undefined)d.price=g('tx-p');
  if(g('tx-f')!==undefined)d.fees=g('tx-f');if(g('tx-fx')!==undefined)d.fx=g('tx-fx');if(g('tx-a')!==undefined)d.amount=g('tx-a')}
function txSum(){const d=TXD,e=$('tx-sum');if(!d||!e)return;if(d.type==='buy'||d.type==='sell'){const fx=d.cur==='EUR'?1:num(d.fx)||0,tot=num(d.qty)*num(d.price)*fx;
  e.textContent=tot?`Total : ${eur(d.type==='buy'?tot+num(d.fees):tot-num(d.fees))}${d.type==='buy'?' (frais inclus)':' net de frais'}`:''}else e.textContent=''}
async function prefetch(sym){try{const q=await quote(sym);if(!TXD||TXD.sym!==sym)return;txRead();Q[sym]={...q,at:Date.now()};TXD.cur=q.cur||TXD.cur;if(!TXD.name)TXD.name=q.name;
    if(!TXD.price&&(TXD.type==='buy'||TXD.type==='sell'))TXD.price=String(+q.price.toFixed(4)).replace('.',',');
    if(TXD.cur!=='EUR'&&!TXD.fx){try{const f=await quote(TXD.cur+'EUR=X');FX[TXD.cur]=f.price;TXD.fx=String(+f.price.toFixed(5)).replace('.',',')}catch(e){}}
    if(!TXD.kind)TXD.kind=q.type;$('dlg').innerHTML=txHTML();txSum()}
  catch(e){if(TXD)txRead();const m=S.manual[sym];if(TXD&&!TXD.price&&m)TXD.price=String(m.p).replace('.',',');if(TXD){$('dlg').innerHTML=txHTML();const n=$('tx-sum');if(n)n.textContent='Cours en direct indisponible : saisis le prix toi-même.'}}}
function saveTx(){txRead();const d=TXD,pf=pfOf(S.active);if(!d||!pf)return;const err=m=>{const e=$('tx-sum');e.style.color='var(--bad)';e.textContent=m};
  if(!d.date)return err('Indique la date.');
  const t={id:uid(),pf:pf.id,type:d.type,date:d.date,at:Date.now()};
  if(['buy','sell','div'].includes(d.type)){if(!d.sym)return err('Choisis une valeur.');Object.assign(t,{sym:d.sym,name:d.name,cur:d.cur||'EUR',kind:d.kind||''})}
  if(d.type==='buy'||d.type==='sell'){t.qty=num(d.qty);t.price=num(d.price);t.fees=num(d.fees);t.fx=d.cur==='EUR'?1:num(d.fx);
    if(t.qty<=0)return err('Indique une quantité.');if(t.price<=0)return err('Indique le prix unitaire.');if(t.fx<=0)return err('Indique le taux de change.');
    if(d.type==='sell'){const h=heldQty(pf.id,d.sym);if(t.qty>h+1e-9)return err(`Tu ne détiens que ${nf(h,h%1?4:0)} titre(s).`)}
    if(d.type==='buy'&&pf.env==='Simulation'){const B=book(pf.id);const c=t.qty*t.price*t.fx+t.fees;if(B.hasDep&&c>B.cash+0.01)return err(`Liquidités fictives insuffisantes (${eur(B.cash)} disponibles).`)}}
  else{t.amount=num(d.amount);if(t.amount<=0)return err('Indique le montant.')}
  S.tx.push(t);save();TXD=null;closeModal();render();toast('Opération ajoutée',()=>{S.tx=S.tx.filter(x=>x.id!==t.id);save();render()})}
let txSearchT=null;
document.addEventListener('input',e=>{const id=e.target.id;
  if(id==='tx-q'){clearTimeout(txSearchT);const q=e.target.value.trim();const box=$('tx-r');if(q.length<2){box.innerHTML='';return}box.innerHTML='<p class="note">Recherche…</p>';
    txSearchT=setTimeout(async()=>{try{const r=await search(q);if($('tx-q')&&$('tx-q').value.trim()!==q)return;box.innerHTML=r.length?r.slice(0,8).map(x=>resBtn(x,'pick')).join(''):'<p class="note">Aucun résultat. Essaie le symbole (ex. CW8.PA).</p>'+manualPick(q)}
      catch(err){box.innerHTML=`<p class="note">${esc(err.message)}</p>`+manualPick(q)}},350);return}
  if(id&&id.startsWith('tx-')){txRead();txSum();return}
  if(id==='ex-q'){clearTimeout(txSearchT);const q=e.target.value.trim();const box=$('ex-r');if(q.length<2){box.innerHTML='';return}box.innerHTML='<p class="note">Recherche…</p>';
    txSearchT=setTimeout(async()=>{try{const r=await search(q);box.innerHTML=r.length?r.map(x=>resBtn(x,'open')).join(''):'<p class="note">Aucun résultat. Essaie le nom de l’entreprise ou son symbole (ex. MC.PA pour LVMH).</p>'}
      catch(err){box.innerHTML=`<p class="note">${esc(err.message)}</p>`}},350);return}
  if(id&&id.startsWith('sim-')){S.sim[id.slice(4)]=num(e.target.value);save();const b=$('simout');if(b)b.innerHTML=simOut();return}
  if(id&&id.startsWith('goal-')){S.goal[id.slice(5)]=num(e.target.value);save();const b=$('goalout');if(b)b.innerHTML=goalOut();return}
  if(id==='plan-m'){S.plan.monthly=num(e.target.value);save();const b=$('planout');if(b)b.innerHTML=planOut();return}
  if(id&&id.startsWith('tg-')){const i=+id.slice(3);if(S.plan.targets[i]){S.plan.targets[i].pct=num(e.target.value);save();const b=$('planout');if(b)b.innerHTML=planOut();const s=$('tgsum');if(s)s.innerHTML=tgSum()}return}
  if(id==='gl-q'){const q=e.target.value.trim().toLowerCase();document.querySelectorAll('.gl dt').forEach(dt=>{const dd=dt.nextElementSibling;const on=!q||(dt.textContent+dd.textContent).toLowerCase().includes(q);dt.hidden=dd.hidden=!on});return}});
const resBtn=(x,a)=>`<button class="xrow" data-a="${a}" data-sym="${esc(x.sym)}" data-name="${esc(x.name)}" data-kind="${esc(x.type)}"><span><b>${esc(x.name)}</b><small>${esc(x.sym)} · ${esc(x.exch)} · ${esc(kindLabel(x.type))}</small></span><span aria-hidden="true">›</span></button>`;
const manualPick=q=>/^[A-Za-z0-9.\-]{1,15}$/.test(q)?`<button class="linkb" data-a="pick" data-sym="${esc(q.toUpperCase())}" data-name="${esc(q.toUpperCase())}">Utiliser « ${esc(q.toUpperCase())} » tel quel</button>`:'';

/* ================= Explorer ================= */
const IDEAS=[['CW8.PA','MSCI World','Amundi · ~1 500 grandes entreprises de pays développés'],['DCAM.PA','MSCI World (PEA)','Amundi PEA Monde · version à petit prix unitaire'],['WPEA.PA','MSCI World (PEA)','iShares · monde développé'],
  ['ESE.PA','S&P 500','BNP Paribas Easy · 500 grandes entreprises américaines'],['PE500.PA','S&P 500 (PEA)','Amundi'],['PUST.PA','Nasdaq-100 (PEA)','Amundi · grandes valeurs tech américaines'],
  ['MEUD.PA','Stoxx Europe 600','Amundi · 600 entreprises européennes'],['C40.PA','CAC 40','Amundi · 40 grandes valeurs françaises'],['PAEEM.PA','Pays émergents (PEA)','Amundi']];
const INDICES=[['^FCHI','CAC 40'],['^STOXX50E','Euro Stoxx 50'],['^GSPC','S&P 500'],['^IXIC','Nasdaq'],['URTH','MSCI World (ETF US)'],['GC=F','Or'],['BTC-EUR','Bitcoin']];
function vExplore(){needQuotes(INDICES.map(x=>x[0]).concat(IDEAS.map(x=>x[0])));
  return`<h2>Explorer</h2><p class="sub">Cherche une action ou un ETF pour voir son graphique, ses performances et son risque.</p>
  <div style="margin:16px 0"><input id="ex-q" type="search" placeholder="Nom ou symbole (ex. Apple, MC.PA, CW8)" autocomplete="off" enterkeyhint="search"><div id="ex-r" class="sres"></div></div>
  <h3 class="grp">Les marchés</h3><div class="tiles">${INDICES.map(([s,l])=>tile(s,l)).join('')}</div>
  <div class="gh"><h3 class="grp">Exemples d'ETF connus</h3><a class="mini" href="#comparer" style="display:flex;align-items:center;text-decoration:none">Comparer</a></div>
  <p class="note" style="margin-top:-4px">Des points de départ pour explorer, pas des recommandations. Vérifie l’éligibilité PEA et les frais chez ton courtier.</p>
  <div class="plist">${IDEAS.map(([s,l,d])=>{const q=Q[s];return`<a class="prow" href="#valeur/${encodeURIComponent(s)}"><span class="pn"><b>${esc(l)}</b><small>${esc(s)} · ${esc(d)}</small></span><span class="pv">${q&&q.price?`<b>${money(q.price,q.cur)}</b><small class="${cls(q.price-q.prev)}">${spc(q.price/q.prev-1)}</small>`:'<small>…</small>'}</span></a>`}).join('')}</div>`}
function tile(s,l){const q=Q[s];return`<a class="tile" href="#valeur/${encodeURIComponent(s)}"><small>${esc(l)}</small><b>${q&&q.price?nf(q.price,q.price>1000?0:2):'…'}</b><span class="${q&&q.prev?cls(q.price-q.prev):''}">${q&&q.prev?spc(q.price/q.prev-1):q&&q.err?'indispo.':''}</span></a>`}

/* ---- fiche valeur ---- */
let vRange='1A';
function vStock(sym){if(!sym)return vExplore();needQuotes([sym]);const q=Q[sym];const pf=pfOf(S.active);
  const w=S.watch.some(x=>x.sym===sym);const name=NICE[sym]||(q&&q.name)||(S.watch.find(x=>x.sym===sym)||{}).name||sym;
  after.push(()=>stockChart(sym));
  let pos='';if(pf){const B=book(pf.id),l=B.open.find(x=>x.sym===sym);if(l)pos=`<div class="card" style="margin-top:16px"><h3>Ma position · ${esc(pf.name)}</h3><div class="kpis" style="margin-bottom:0">
    <div class="kpi"><small>Quantité</small><strong>${nf(l.qty,l.qty%1?4:0)}</strong></div><div class="kpi"><small>PRU</small><strong>${money(l.pru/(fxOf(l.cur)||1),l.cur)}</strong></div>
    <div class="kpi"><small>Valeur</small><strong>${l.value!=null?eur(l.value):'—'}</strong></div><div class="kpi"><small>Plus-value</small><strong class="${cls(l.pl)}">${l.value!=null?seur(l.pl):'—'}</strong><small>${l.value!=null?spc(l.plp,1):''}</small></div></div></div>`}
  const err=q&&q.err&&!q.price;const m=S.manual[sym];
  return`<a href="#explorer" class="back">‹ Explorer</a><div class="gh" style="margin-top:6px;align-items:flex-start"><div><h2 style="margin:0">${esc(name)}</h2><p class="sub">${esc(sym)}${q&&q.exch?' · '+esc(q.exch):''}${q&&q.cur?' · '+esc(q.cur):''}${q&&q.type?' · '+esc(kindLabel(q.type)):''}</p></div>
    <button class="mini ${w?'on':''}" data-a="watch" data-sym="${esc(sym)}" data-name="${esc(name)}" aria-pressed="${w}">${w?'★ Suivie':'☆ Suivre'}</button></div>
  ${err?`<div class="banner warn"><p>${esc(q.err)}</p></div>`:''}
  <div style="display:flex;align-items:baseline;gap:14px;flex-wrap:wrap;margin:8px 0"><div class="big" style="font-size:clamp(36px,7vw,56px)">${q&&q.price?money(q.price,q.cur):m?money(m.p,m.cur||'EUR'):'—'}</div>
    ${q&&q.prev?`<b class="${cls(q.price-q.prev)}">${sg(q.price-q.prev)}${nf(Math.abs(q.price-q.prev))} (${spc(q.price/q.prev-1)}) sur la dernière séance</b>`:''}</div>
  ${q&&q.time?`<p class="note" style="margin-top:0">Dernier cours : ${new Date(q.time).toLocaleString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})} (peut être différé).</p>`:''}
  <div class="seg" style="max-width:420px">${Object.keys(RANGES).map(k=>`<button class="${vRange===k?'on':''}" data-a="range" data-k="${k}">${k}</button>`).join('')}</div>
  <div class="card" id="sc"><p class="note">Chargement du graphique…</p></div>
  <div class="kpis" id="sk"></div>
  <div class="acts" style="justify-content:flex-start">${pf?`<button class="pri" data-a="buy" data-sym="${esc(sym)}" data-name="${esc(name)}">Acheter${pf.env==='Simulation'?' (simulation)':''}</button><button data-a="sell" data-sym="${esc(sym)}" data-name="${esc(name)}">Vendre</button>`:`<button class="pri" data-a="newsim">Créer une simulation pour l’acheter</button>`}
    <a class="mini" style="display:flex;align-items:center;text-decoration:none" href="#comparer/${encodeURIComponent(sym)}">Comparer</a>
    ${err||m?`<button class="mini" data-a="manual" data-sym="${esc(sym)}">Saisir le cours</button>`:''}</div>${pos}
  <p class="note" style="margin-top:18px">Les performances passées ne préjugent pas des performances futures. Volatilité = ampleur moyenne des variations sur un an ; plus elle est élevée, plus le prix bouge.</p>`}
async function stockChart(sym){const box=$('sc');if(!box)return;const rk=vRange;
  try{const[c,y]=await Promise.all([chart(sym,rk),rk==='1A'?null:chart(sym,'1A').catch(()=>null)]);if(!$('sc')||route().arg!==sym||vRange!==rk)return;
    const st=stats(c),sy=rk==='1A'?st:(y&&stats(y));const up=c.c[c.c.length-1]>=c.c[0];
    $('sc').innerHTML=lineChart('st',[{name:sym,col:up?'var(--ok)':'var(--bad)',pts:c.t.map((t,i)=>[t,c.c[i]])}],{area:1,yf:v=>nf(v,v>=1000?0:2),tf:v=>money(v,c.cur),xf:rk==='1M'?(t=>new Date(t).toLocaleDateString('fr-FR',{day:'numeric',month:'short'})):undefined,label:'Cours de '+sym});
    $('sk').innerHTML=st?`<div class="kpi"><small>Performance ${rk}</small><strong class="${cls(st.perf)}">${spc(st.perf,1)}</strong></div>
      <div class="kpi"><small>Volatilité (1 an)</small><strong>${sy?nf(sy.vol*100,1)+' %':'—'}</strong><small>${sy?volLabel(sy.vol):''}</small></div>
      <div class="kpi"><small>Pire baisse ${rk}</small><strong class="neg">${spc(st.dd,1)}</strong><small>du plus haut au plus bas</small></div>
      <div class="kpi"><small>Plus haut / bas ${rk}</small><strong style="font-size:18px">${nf(st.hi)} / ${nf(st.lo)}</strong></div>`:'';
    if(!Q[sym]||!Q[sym].name){Q[sym]={...(Q[sym]||{}),name:c.name,cur:c.cur,exch:c.exch,type:c.type,price:(Q[sym]&&Q[sym].price)||c.price,prev:(Q[sym]&&Q[sym].prev)||c.prev,at:Date.now()}}}
  catch(e){if($('sc'))$('sc').innerHTML=`<p class="note">Graphique indisponible : ${esc(e.message)}</p>`}}
const volLabel=v=>v<.1?'faible':v<.2?'modérée':v<.3?'élevée':'très élevée';

/* ---- comparer ---- */
let cmp=[],cRange='1A';
function vCompare(){const a=route().arg;if(a&&!cmp.includes(a)){cmp=[a,...cmp].slice(0,3)}if(!cmp.length)cmp=['CW8.PA','ESE.PA'];
  after.push(drawCompare);
  return`<a href="#explorer" class="back">‹ Explorer</a><h2>Comparer</h2><p class="sub">Jusqu'à 3 valeurs, base 100 au début de la période.</p>
  <div class="chips" style="margin-top:14px">${cmp.map(s=>`<button class="on" data-a="cmpdel" data-sym="${esc(s)}">${esc(s)} ✕</button>`).join('')}</div>
  ${cmp.length<3?`<input id="cmp-q" placeholder="Ajouter un symbole (ex. MEUD.PA) puis Entrée" autocomplete="off" style="max-width:420px">`:''}
  <div class="seg" style="max-width:420px;margin-top:12px">${Object.keys(RANGES).map(k=>`<button class="${cRange===k?'on':''}" data-a="crange" data-k="${k}">${k}</button>`).join('')}</div>
  <div class="card" id="cc"><p class="note">Chargement…</p></div><div id="ct"></div>`}
async function drawCompare(){const rk=cRange,list=cmp.slice();const res=await Promise.all(list.map(s=>chart(s,rk).then(c=>({s,c})).catch(e=>({s,e}))));
  if(!$('cc')||cRange!==rk)return;const ok=res.filter(r=>r.c&&r.c.c.length>1);
  const t0=Math.max(...ok.map(r=>r.c.t[0]));
  const series=ok.map((r,i)=>{const pts=r.c.t.map((t,k)=>[t,r.c.c[k]]).filter(p=>p[0]>=t0);const b=pts[0]?pts[0][1]:1;return{name:r.s,col:PAL[i],pts:pts.map(p=>[p[0],p[1]/b*100]),st:stats({t:pts.map(p=>p[0]),c:pts.map(p=>p[1])}),nm:r.c.name}});
  $('cc').innerHTML=lineChart('cmp',series,{base:100,yf:v=>nf(v,0),tf:v=>nf(v,1),label:'Comparaison base 100'})+res.filter(r=>r.e).map(r=>`<p class="note">${esc(r.s)} : ${esc(r.e.message)}</p>`).join('');
  $('ct').innerHTML=series.length?`<div class="scroll" style="margin-top:12px"><table><tr><th>Valeur</th><th>Perf. ${rk}</th><th>Volatilité</th><th>Pire baisse</th></tr>${series.map(s=>`<tr><td><i class="dot" style="background:${s.col}"></i> ${esc(s.nm||s.name)}</td><td class="${cls(s.st&&s.st.perf)}">${s.st?spc(s.st.perf,1):'—'}</td><td>${s.st?nf(s.st.vol*100,1)+' %':'—'}</td><td class="neg">${s.st?spc(s.st.dd,1):'—'}</td></tr>`).join('')}</table></div>`:''}
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.id==='cmp-q'){const v=e.target.value.trim().toUpperCase();if(v&&!cmp.includes(v)){cmp.push(v);cmp=cmp.slice(0,3);render()}}
  if(e.key==='Enter'&&e.target.id==='ex-q'){const b=document.querySelector('#ex-r [data-a=open]');if(b)b.click()}});

/* ================= Suivis ================= */
function vWatch(){needQuotes(S.watch.map(w=>w.sym));
  return`<h2>Mes suivis</h2><p class="sub">Les actions et ETF que tu surveilles.</p>`+(S.watch.length?`<div class="plist" style="margin-top:16px">${S.watch.map(w=>{const q=Q[w.sym];
    return`<div class="prow"><a class="pn" href="#valeur/${encodeURIComponent(w.sym)}" style="color:inherit;text-decoration:none"><b>${esc(w.name||w.sym)}</b><small>${esc(w.sym)}</small></a><span class="pv">${q&&q.price?`<b>${money(q.price,q.cur)}</b><small class="${cls(q.price-q.prev)}">${spc(q.price/q.prev-1)}</small>`:`<small>${q&&q.err?'indisponible':'…'}</small>`}</span><button class="x" data-a="unwatch" data-sym="${esc(w.sym)}" aria-label="Retirer">×</button></div>`}).join('')}</div>`
    :`<div class="empty" style="margin-top:16px">Rien à suivre pour l’instant.<br>Ouvre une valeur dans <a href="#explorer">Explorer</a> et touche « ☆ Suivre ».</div>`)}

/* ================= Plan ================= */
function vPlan(){const pf=pfOf(S.active);
  return`<h2>Planifier</h2><p class="sub">Simule l’effet du temps, fixe un objectif et répartis ton investissement mensuel.</p>
  <h3 class="grp">Simulateur d'intérêts composés</h3><div class="card"><div class="f3">
    <label class="l">Capital de départ (€)<input id="sim-init" inputmode="decimal" value="${S.sim.init}"></label>
    <label class="l">Chaque mois (€)<input id="sim-month" inputmode="decimal" value="${S.sim.month}"></label>
    <label class="l">Durée (années)<input id="sim-years" inputmode="numeric" value="${S.sim.years}"></label>
    <label class="l">Rendement annuel supposé (%)<input id="sim-rate" inputmode="decimal" value="${S.sim.rate}"></label></div>
    <div id="simout">${simOut()}</div></div>
  <h3 class="grp">Atteindre un objectif</h3><div class="card"><div class="f3">
    <label class="l">Objectif (€)<input id="goal-amount" inputmode="decimal" value="${S.goal.amount}"></label>
    <label class="l">Dans (années)<input id="goal-years" inputmode="numeric" value="${S.goal.years}"></label>
    <label class="l">Déjà investi (€)<input id="goal-have" inputmode="decimal" value="${S.goal.have}"></label>
    <label class="l">Rendement supposé (%)<input id="goal-rate" inputmode="decimal" value="${S.goal.rate}"></label></div>
    <div id="goalout">${goalOut()}</div></div>
  <h3 class="grp">Mon investissement mensuel</h3><div class="card">
    <p class="note" style="margin-top:0">Choisis une répartition cible : chaque mois, l’app te dit combien mettre sur chaque ligne pour t’en rapprocher${pf?' (d’après « '+esc(pf.name)+' »)':''}.</p>
    <label class="l" style="max-width:220px">Montant mensuel (€)<input id="plan-m" inputmode="decimal" value="${S.plan.monthly}"></label>
    <div style="margin-top:12px">${S.plan.targets.map((t,i)=>`<div class="row" style="grid-template-columns:minmax(0,1fr) 90px 44px"><span class="pn" style="display:grid"><b>${esc(t.name||t.sym)}</b><small class="note">${esc(t.sym)}</small></span><input id="tg-${i}" inputmode="decimal" value="${t.pct}" aria-label="Pourcentage cible"><button class="x" data-a="deltg" data-i="${i}" aria-label="Retirer">×</button></div>`).join('')}
    <p class="note" id="tgsum">${tgSum()}</p><button class="add" data-a="addtg">＋ Ajouter une ligne cible</button></div>
    <div id="planout">${planOut()}</div></div>
  <p class="note" style="margin-top:18px">Ces calculs utilisent un rendement constant hypothétique : en réalité les marchés montent et baissent. Ce n'est pas un conseil en investissement.</p>`}
function fv(init,m,years,rate){const i=Math.pow(1+rate/100,1/12)-1,pts=[],inv=[];let v=init,c=init;const n=Math.round(years*12);pts.push([0,v]);inv.push([0,c]);
  for(let k=1;k<=n;k++){v=v*(1+i)+m;c+=m;if(k%12===0||k===n){pts.push([k/12,v]);inv.push([k/12,c])}}return{v,c,pts,inv}}
function simOut(){const s=S.sim;if(s.years<=0||s.years>60)return'<p class="note">Choisis une durée entre 1 et 60 ans.</p>';const r=fv(s.init,s.month,s.years,s.rate);
  const alt=[2,s.rate,9].filter((x,i,a)=>a.indexOf(x)===i).sort((a,b)=>a-b).map(x=>[x,fv(s.init,s.month,s.years,x).v]);
  return`<div class="kpis"><div class="kpi"><small>Capital final estimé</small><strong>${eur(r.v,0)}</strong></div><div class="kpi"><small>Total versé</small><strong>${eur(r.c,0)}</strong></div><div class="kpi"><small>Gains des intérêts composés</small><strong class="pos">${seur(r.v-r.c,0)}</strong></div></div>
  ${lineChart('sim',[{name:'Valeur estimée',col:'var(--acc)',pts:r.pts},{name:'Total versé',col:'var(--mute)',pts:r.inv,dash:1,w:1.6}],{area:1,zero:1,yf:v=>nf(v/1000,0)+' k€',tf:v=>eur(v,0),xf:t=>t+' an'+(t>1?'s':''),tipx:t=>'Année '+t,label:'Simulation'})}
  <p class="note">Avec ${alt.map(([x,v])=>`${nf(x,0)} %/an → ${eur(v,0)}`).join(' · ')}. Avant impôts et frais.</p>`}
function goalOut(){const g=S.goal,n=Math.round(g.years*12);if(n<=0)return'';const i=Math.pow(1+g.rate/100,1/12)-1;const grow=g.have*Math.pow(1+i,n);
  const need=grow>=g.amount?0:i?(g.amount-grow)*i/(Math.pow(1+i,n)-1):(g.amount-grow)/n;
  return`<p style="font-size:19px;margin:14px 0 0">${need?`Il faut investir environ <b>${eur(Math.ceil(need),0)} par mois</b> pendant ${g.years} an${g.years>1?'s':''}.`:'Ton capital actuel suffit déjà avec ce rendement supposé 🎉'}</p>
  <p class="note">Total versé : ${eur(g.have+need*n,0)} · part apportée par les gains : ${eur(Math.max(0,g.amount-g.have-need*n),0)}.</p>`}
const tgSum=()=>{const t=S.plan.targets.reduce((s,x)=>s+num(x.pct),0);return S.plan.targets.length?`Total : <b class="${Math.abs(t-100)<.01?'pos':'neg'}">${nf(t,0)} %</b>${Math.abs(t-100)<.01?'':' (vise 100 %)'}`:''};
function planOut(){const T=S.plan.targets.filter(t=>num(t.pct)>0),M=num(S.plan.monthly);if(!T.length||M<=0)return'';needQuotes(T.map(t=>t.sym));
  const pf=pfOf(S.active),B=pf?book(pf.id):null;const cur=s=>{const l=B&&B.open.find(x=>x.sym===s);return l&&l.value||0};
  const tot=T.reduce((s,t)=>s+num(t.pct),0);const V=T.map(t=>cur(t.sym)),total=V.reduce((a,b)=>a+b,0)+M;
  let want=T.map((t,i)=>Math.max(0,total*num(t.pct)/tot-V[i]));const w=want.reduce((a,b)=>a+b,0)||1;want=want.map(x=>x/w*M);
  return`<h4>Ce mois-ci</h4>${T.map((t,i)=>{const p=priceOf(t.sym),fx=p&&fxOf(p.cur);const n=p&&fx?Math.floor(want[i]/(p.p*fx)):null;
    return`<div class="cbar"><span class="dot" style="background:${PAL[i%PAL.length]}"></span><div><div class="cbt"><b>${esc(t.name||t.sym)}</b><span class="num">${eur(want[i],0)}</span></div><small class="note">${n!=null?(n>0?`≈ ${n} part${n>1?'s':''} à ${money(p.p,p.cur)}`:`Moins d’une part (${money(p.p,p.cur)}) : garde ce montant pour le mois prochain`):'cours en attente'} · actuellement ${eur(V[i],0)}</small></div></div>`}).join('')}`}

/* ================= Apprendre ================= */
const LESSONS=[
 ['action','Une action, c’est quoi ?',`<p>Une action est une <b>petite part d’une entreprise</b>. En l’achetant, tu deviens copropriétaire : si l’entreprise grandit et fait des bénéfices, ta part vaut plus cher, et elle peut te verser une partie des bénéfices (le <b>dividende</b>).</p><p>Le prix bouge chaque jour selon l’offre et la demande : résultats, actualité, taux d’intérêt, humeur du marché… Une entreprise peut aussi faire faillite : on peut perdre tout ce qu’on a mis sur une seule action.</p>`],
 ['indice','Les indices boursiers',`<p>Un indice mesure la performance d’un <b>panier d’actions</b>. Exemples : le <b>CAC 40</b> (40 grandes entreprises françaises), le <b>S&P 500</b> (500 grandes entreprises américaines), le <b>MSCI World</b> (environ 1 500 entreprises de 23 pays développés).</p><p>On ne peut pas acheter un indice directement, mais on peut acheter un ETF qui le reproduit.</p>`],
 ['etf','Les ETF (trackers)',`<p>Un ETF est un fonds coté en bourse qui <b>copie un indice</b>. Avec une seule part d’un ETF MSCI World, tu possèdes indirectement un petit morceau de centaines d’entreprises.</p><ul><li><b>Diversifié</b> : le risque est réparti.</li><li><b>Frais faibles</b> : souvent 0,1 à 0,5 % par an (les « frais courants »).</li><li><b>Capitalisant</b> (les dividendes sont réinvestis automatiquement) ou <b>distribuant</b> (ils te sont versés).</li></ul><p>Beaucoup d’ETF « PEA » sur des indices mondiaux ou américains utilisent une technique de réplication (le <i>swap</i>) qui leur permet d’être éligibles au PEA.</p>`],
 ['risque','Risque, rendement et horizon',`<p>Plus un placement peut rapporter, plus il peut baisser. Les actions ont historiquement rapporté plus que les livrets sur le long terme, mais avec de fortes chutes temporaires (par exemple environ −50 % pour les grands indices en 2008-2009, −30 % en quelques semaines en 2020).</p><p>D’où la règle : <b>n’investis en actions que l’argent dont tu n’auras pas besoin avant 5 à 8 ans au moins</b>, et garde d’abord une épargne de précaution sur un livret.</p>`],
 ['diversif','Diversifier',`<p>Ne pas mettre tous ses œufs dans le même panier : plusieurs entreprises, secteurs, pays. Un ETF monde le fait pour toi. Le risque d’une seule entreprise peut ainsi être fortement réduit, mais <b>pas le risque du marché entier</b> : quand tout baisse, un ETF baisse aussi.</p>`],
 ['frais','Les frais, l’ennemi silencieux',`<p>Trois types de frais : <b>courtage</b> (à chaque achat/vente), <b>frais courants</b> de l’ETF (prélevés chaque année dans son prix) et éventuels <b>droits de garde</b> du compte.</p><p>1 % de frais en plus par an peut coûter une part importante du capital final sur 20-30 ans : compare les courtiers avant d’ouvrir un compte. Utilise le simulateur de l’onglet Plan avec un rendement réduit de 1 point pour voir l’effet.</p>`],
 ['enveloppes','PEA, compte-titres, assurance-vie',`<p><b>PEA</b> : actions européennes et ETF éligibles, versements jusqu’à 150 000 €. Après 5 ans, les gains sont exonérés d’impôt sur le revenu ; seuls les prélèvements sociaux s’appliquent (18,6 % depuis 2026). Un retrait avant 5 ans clôture en principe le plan, avec la flat tax de 31,4 % sur les gains.</p><p><b>Compte-titres (CTO)</b> : tout est achetable (actions du monde entier…), sans plafond, mais gains et dividendes sont taxés à la flat tax de 31,4 % (ou sur option au barème).</p><p><b>Assurance-vie</b> : on investit via des « unités de compte » (dont des ETF selon le contrat) ; fiscalité allégée après 8 ans (abattement annuel sur les gains), prélèvements sociaux restés à 17,2 %. Attention aux frais du contrat.</p><p class="note">Chiffres de la fiscalité 2026, à vérifier sur service-public.fr ou auprès de ton établissement avant de décider.</p>`],
 ['dca','Investir régulièrement (DCA)',`<p>Le <b>DCA</b> (investissement programmé) consiste à investir la même somme chaque mois, quoi qu’il arrive. Avantages : pas besoin de deviner le « bon moment », on achète plus de parts quand c’est bas, et on prend une habitude. C’est la stratégie la plus simple pour débuter avec un salaire ou un budget étudiant.</p>`],
 ['ordres','Passer un ordre',`<p><b>Ordre au marché</b> : exécuté tout de suite au prix disponible (risque de mauvais prix si peu d’échanges). <b>Ordre à cours limité</b> : tu fixes le prix maximum (achat) ou minimum (vente) ; plus sûr, conseillé pour les ETF.</p><p>Euronext Paris est ouvert en semaine de 9 h à 17 h 30. Évite d’acheter dans les premières minutes après l’ouverture, où les prix peuvent être instables.</p>`],
 ['pieges','Les pièges du débutant',`<ul><li><b>Vendre dans la panique</b> lors d’une baisse, et racheter plus cher ensuite.</li><li><b>Chercher le bon moment</b> : même les professionnels n’y arrivent pas régulièrement.</li><li><b>Trop concentrer</b> sur une action « à la mode » ou un conseil des réseaux sociaux.</li><li><b>Confondre investir et trader</b> : les CFD et produits à effet de levier amplifient les gains comme les pertes et la majorité des comptes particuliers y perdent de l’argent.</li><li><b>Négliger les frais</b> et la fiscalité.</li></ul>`],
 ['ouvrir','Ouvrir son premier compte',`<ol><li>Avoir une épargne de précaution (quelques mois de dépenses) sur un livret.</li><li>Choisir l’enveloppe : souvent le PEA pour un projet long terme en France, en plus d’une éventuelle assurance-vie.</li><li>Comparer les courtiers : frais de courtage, frais de tenue, ETF disponibles, application.</li><li>Ouvrir en ligne (pièce d’identité, justificatif de domicile, RIB), puis faire un premier versement.</li><li>Passer un premier ordre à cours limité, puis programmer un investissement mensuel.</li></ol><p>Ouvrir un PEA tôt, même avec peu d’argent, fait démarrer le compteur des 5 ans.</p>`]];
const QUIZ=[
 ['Qu’achète-t-on avec une action ?',['Un prêt à l’État','Une part d’une entreprise','Une part d’un indice','Un livret garanti'],1,'Une action est une part du capital d’une entreprise.'],
 ['Que fait un ETF MSCI World ?',['Il investit dans une seule entreprise','Il garantit le capital','Il réplique un indice de grandes entreprises de pays développés','Il est réservé aux professionnels'],2,'Un ETF copie un indice : ici environ 1 500 entreprises de pays développés.'],
 ['Au bout de combien d’années les gains d’un PEA sont-ils exonérés d’impôt sur le revenu ?',['1 an','3 ans','5 ans','8 ans'],2,'Après 5 ans ; les prélèvements sociaux restent dus.'],
 ['Quel est le plafond de versements d’un PEA classique ?',['22 950 €','75 000 €','150 000 €','Pas de plafond'],2,'150 000 € de versements pour un PEA classique.'],
 ['Un ETF « capitalisant »…',['verse ses dividendes chaque mois','réinvestit automatiquement les dividendes','ne contient aucune action','est garanti par l’État'],1,'Les dividendes restent dans le fonds et font grossir sa valeur.'],
 ['Qu’est-ce que la diversification réduit le mieux ?',['Le risque lié à une seule entreprise','Le risque du marché entier','Les impôts','Les frais de courtage'],0,'Elle dilue le risque spécifique, pas le risque global du marché.'],
 ['Tu as besoin de cet argent dans 1 an. Le placer en actions est…',['Idéal','Risqué : l’horizon est trop court','Sans risque','Obligatoire en PEA'],1,'Sur un an, une baisse de 20-30 % est possible : pour un horizon court, privilégie un livret.'],
 ['Que signifie « DCA » ?',['Acheter tout en une fois','Investir une somme fixe à intervalles réguliers','Vendre dès que ça baisse','Un type d’impôt'],1,'Investissement programmé : la même somme, régulièrement.'],
 ['Un ordre « à cours limité » à l’achat…',['achète à n’importe quel prix','fixe un prix maximum','ne s’exécute jamais','est interdit sur les ETF'],1,'Tu indiques le prix maximum que tu acceptes de payer.'],
 ['Les marchés chutent de 25 %. Le réflexe le plus souvent coûteux est…',['Ne rien faire','Continuer son plan mensuel','Tout vendre dans la panique','Relire sa stratégie'],2,'Vendre au plus bas transforme une baisse temporaire en perte définitive.'],
 ['Quel taux de flat tax (PFU) s’applique en 2026 aux plus-values d’un compte-titres ?',['12,8 %','17,2 %','30 %','31,4 %'],3,'12,8 % d’impôt + 18,6 % de prélèvements sociaux = 31,4 % depuis 2026.'],
 ['Pourquoi les frais comptent-ils autant sur le long terme ?',['Ils sont payés une seule fois','Ils réduisent le capital qui produit des intérêts composés chaque année','Ils sont remboursés après 5 ans','Ils ne comptent pas'],1,'Chaque euro de frais ne travaille plus pour toi pendant toutes les années suivantes.']];
const GLOSS=[['Action','Part du capital d’une entreprise.'],['Allocation','Répartition de ton argent entre différents placements.'],['Capitalisation boursière','Prix de l’action × nombre d’actions : la « taille » de l’entreprise en bourse.'],['Courtier','Intermédiaire (banque, appli) qui passe tes ordres en bourse.'],['DCA','Investir la même somme à intervalles réguliers.'],['Dividende','Part des bénéfices versée aux actionnaires.'],['Drawdown','Baisse depuis un plus haut. La « pire baisse » d’une période.'],['ETF / tracker','Fonds coté qui réplique un indice.'],['Flat tax (PFU)','Impôt forfaitaire sur les revenus du capital : 31,4 % en 2026.'],['Frais courants (TER)','Frais annuels d’un fonds, déduits de sa valeur.'],['Indice','Panier d’actions servant de référence (CAC 40, S&P 500…).'],['ISIN','Code unique d’un titre, ex. FR0010315770.'],['Liquidités','Argent non investi sur ton compte.'],['Obligation','Prêt à une entreprise ou un État, rémunéré par des intérêts.'],['Ordre à cours limité','Ordre exécuté seulement à ton prix ou mieux.'],['PEA','Plan d’épargne en actions, fiscalité avantageuse après 5 ans.'],['Plus-value latente','Gain « sur le papier » d’une ligne que tu n’as pas vendue.'],['Plus-value réalisée','Gain encaissé lors d’une vente.'],['PRU','Prix de revient unitaire : prix moyen payé par titre, frais inclus.'],['Rééquilibrage','Ramener son portefeuille vers sa répartition cible.'],['Rendement','Ce que rapporte un placement, en % par an.'],['Spread','Écart entre le meilleur prix d’achat et de vente.'],['Swap (ETF synthétique)','Technique par laquelle un ETF obtient la performance d’un indice via un contrat avec une banque.'],['Volatilité','Ampleur des variations de prix ; mesure courante du risque.']];
let qz=null;
function vLearn(){const done=S.learn.done.length;
  return`<h2>Apprendre la bourse</h2><p class="sub">Des fiches courtes, un quiz et un glossaire. ${done}/${LESSONS.length} fiches lues.</p><div class="bar"><i style="width:${done/LESSONS.length*100}%"></i></div>
  <h3 class="grp">Les fiches</h3>${LESSONS.map(([id,t,b],i)=>{const d=S.learn.done.includes(id);return`<details class="sec" ${openLesson===id?'open':''}><summary><span class="ic" style="--ic:${d?'var(--ok)':'var(--acc)'}">${d?ICON.check:i+1}</span><span class="st">${esc(t)}</span></summary><div class="in lesson">${b}
    <button class="${d?'':'pri'}" data-a="learned" data-id="${id}">${d?'✓ Lu':'J’ai compris'}</button></div></details>`}).join('')}
  <h3 class="grp">Quiz</h3><div class="card" id="quiz">${quizHTML()}</div>
  <h3 class="grp">Glossaire</h3><input id="gl-q" type="search" placeholder="Chercher un mot" style="max-width:360px;margin-bottom:10px"><dl class="gl">${GLOSS.map(([a,b])=>`<dt>${esc(a)}</dt><dd>${esc(b)}</dd>`).join('')}</dl>
  <p class="note" style="margin-top:20px">Contenu pédagogique général, pas un conseil personnalisé. Pour une décision importante, renseigne-toi auprès de sources officielles (AMF, service-public.fr).</p>`}
let openLesson=null;
function quizHTML(){if(!qz)return`<p>${QUIZ.length} questions pour vérifier ce que tu as retenu.${S.learn.best?` Meilleur score : <b>${S.learn.best}/${QUIZ.length}</b>.`:''}</p><button class="pri" data-a="qstart">Commencer le quiz</button>`;
  if(qz.i>=QUIZ.length)return`<p style="font-size:22px;font-weight:800;margin:0">${qz.score}/${QUIZ.length}</p><p>${qz.score>=10?'Excellent, tu maîtrises les bases !':qz.score>=7?'Bien joué. Relis les fiches pour les points manqués.':'Relis les fiches puis retente ta chance.'}</p><button data-a="qstart">Recommencer</button>`;
  const[q,o,a,ex]=QUIZ[qz.i];
  return`<div class="dots">${QUIZ.map((_,k)=>`<i class="${k<=qz.i?'on':''}"></i>`).join('')}</div><p style="font-weight:700;font-size:18px">${esc(q)}</p><div class="qopts">${o.map((x,k)=>`<button class="${qz.pick==null?'':k===a?'good':k===qz.pick?'bad':''}" data-a="qpick" data-k="${k}" ${qz.pick!=null?'disabled':''}>${esc(x)}</button>`).join('')}</div>
  ${qz.pick!=null?`<p class="note" style="font-size:15px">${qz.pick===a?'✓ Bonne réponse. ':'✗ '}${esc(ex)}</p><button class="pri" data-a="qnext">${qz.i+1<QUIZ.length?'Question suivante':'Voir mon score'}</button>`:''}`}

/* ================= Réglages ================= */
function vOptions(){return`<h2>Réglages</h2><div class="col">
  <h3 class="grp">Compte</h3><div class="card">${SBU?`<p style="margin-top:0">Connecté : <b>${esc(SBU.email)}</b>. Tes portefeuilles sont synchronisés entre ton téléphone et ton ordi (même compte que Fincap).</p><button data-a="sbout">${armed==='sbout'?'Confirmer la déconnexion':'Se déconnecter'}</button>`
    :`<p style="margin-top:0">Données enregistrées seulement sur cet appareil.</p>${SBC?'<button class="pri" data-a="login">Se connecter / créer un compte</button>':'<p class="note">Connexion en ligne indisponible ici.</p>'}`}</div>
  <h3 class="grp">Cours de bourse</h3><div class="card"><p style="margin-top:0">Les cours viennent de Yahoo Finance via la fonction « cours » de ton projet Supabase. Ils peuvent être différés de quelques minutes.</p><button data-a="testapi">Tester la connexion aux cours</button><p class="note" id="apires"></p></div>
  <h3 class="grp">Affichage</h3><div class="seg" style="max-width:360px">${[['auto','Auto'],['light','Clair'],['dark','Sombre']].map(([k,l])=>`<button class="${S.theme===k?'on':''}" data-a="theme" data-k="${k}">${l}</button>`).join('')}</div>
  <h3 class="grp">Mes données</h3><div class="acts" style="justify-content:flex-start"><button data-a="export">Exporter (JSON)</button><button data-a="import">Importer</button><button data-a="wipe" style="color:var(--bad)">${armed==='wipe'?'Confirmer : tout effacer':'Tout effacer'}</button></div>
  <h3 class="grp">À propos</h3><p class="note">Fincap Bourse est un outil de suivi et d’apprentissage. Il ne passe aucun ordre et ne donne pas de conseil en investissement personnalisé. Investir en bourse comporte un risque de perte en capital.</p></div>`}

/* ================= actions ================= */
document.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,d=b.dataset;
  if(!['deltx','delpf','sbout','wipe'].includes(a))armed=null;
  switch(a){
  case'close':closeModal();return;
  case'undo':if(undoFn){undoFn();undoFn=null}$('toast').hidden=true;return;
  case'newsim':createSim();return;
  case'newpf':openModal(pfDialog());const f=()=>{const w=$('pf-cw');if(w)w.hidden=$('pf-e').value!=='Simulation'};f();$('pf-e').onchange=f;return;
  case'editpf':openModal(pfDialog(pfOf(d.id)));return;
  case'savepf':{const n=$('pf-n').value.trim()||'Mon portefeuille',env=$('pf-e').value;if(d.id){const p=pfOf(d.id);p.name=n;p.env=env}
    else{const id=uid();S.pfs.push({id,name:n,env,created:today()});S.active=id;if(env==='Simulation'){const c=num($('pf-c').value);if(c>0)S.tx.push({id:uid(),pf:id,type:'dep',amount:c,date:today(),at:Date.now()})}}
    save();closeModal();location.hash='#portefeuille';render();return}
  case'delpf':{if(armed!=='pf'+d.id){armed='pf'+d.id;b.textContent='Confirmer la suppression';return}armed=null;S.pfs=S.pfs.filter(p=>p.id!==d.id);S.tx=S.tx.filter(t=>t.pf!==d.id);S.active=S.pfs[0]?S.pfs[0].id:null;save();closeModal();render();toast('Portefeuille supprimé');return}
  case'pf':S.active=d.id;showAllTx=false;save();render();return;
  case'alloc':alloc=d.k;render();return;
  case'alltx':showAllTx=true;render();return;
  case'tx':if(!S.pfs.length){createSim();return}txDialog();return;
  case'buy':case'sell':if(!pfOf(S.active))return;txDialog({type:a,sym:d.sym,name:d.name,cur:(Q[d.sym]&&Q[d.sym].cur)||'EUR',kind:(Q[d.sym]&&Q[d.sym].type)||''});return;
  case'ttype':txRead();TXD.type=d.k;$('dlg').innerHTML=txHTML();txSum();if(TXD.sym&&(d.k==='buy'||d.k==='sell')&&!TXD.price)prefetch(TXD.sym);return;
  case'pick':txRead();Object.assign(TXD,{sym:d.sym,name:d.name,kind:d.kind||'',price:'',fx:''});$('dlg').innerHTML=txHTML();prefetch(d.sym);return;
  case'unpick':txRead();Object.assign(TXD,{sym:'',name:'',cur:'EUR',price:'',fx:''});$('dlg').innerHTML=txHTML();return;
  case'savetx':saveTx();return;
  case'deltx':{if(armed!=='t'+d.id){armed='t'+d.id;render();return}armed=null;const t=S.tx.find(x=>x.id===d.id);S.tx=S.tx.filter(x=>x.id!==d.id);save();render();toast('Opération supprimée',()=>{S.tx.push(t);save();render()});return}
  case'open':location.hash='#valeur/'+encodeURIComponent(d.sym);return;
  case'watch':{const i=S.watch.findIndex(x=>x.sym===d.sym);if(i>=0)S.watch.splice(i,1);else S.watch.push({sym:d.sym,name:d.name});save();render();return}
  case'unwatch':S.watch=S.watch.filter(x=>x.sym!==d.sym);save();render();return;
  case'range':vRange=d.k;render();return;
  case'crange':cRange=d.k;render();return;
  case'cmpdel':cmp=cmp.filter(x=>x!==d.sym);if(location.hash.startsWith('#comparer/'))history.replaceState(null,'','#comparer');render();return;
  case'manual':{const p=prompt('Cours actuel de '+d.sym+' (dans sa devise) :',S.manual[d.sym]?String(S.manual[d.sym].p).replace('.',','):'');if(p==null)return;const v=num(p);if(v>0)S.manual[d.sym]={p:v,cur:(Q[d.sym]&&Q[d.sym].cur)||'EUR',d:Date.now()};else delete S.manual[d.sym];save();render();return}
  case'addtg':{const pf=pfOf(S.active);const opts=[...new Map([...(pf?book(pf.id).open.map(l=>[l.sym,l.name]):[]),...S.watch.map(w=>[w.sym,w.name]),...IDEAS.map(x=>[x[0],x[1]])]).entries()].filter(([s])=>!S.plan.targets.some(t=>t.sym===s));
    openModal(`<h3>Ajouter une ligne cible</h3><p class="note">Parmi tes lignes, tes suivis et les exemples d’ETF.</p>${opts.map(([s,n])=>`<button class="xrow" data-a="tgpick" data-sym="${esc(s)}" data-name="${esc(n)}"><span><b>${esc(n)}</b><small>${esc(s)}</small></span><span>＋</span></button>`).join('')}<div class="acts"><button data-a="close">Fermer</button></div>`);return}
  case'tgpick':{const left=100-S.plan.targets.reduce((s,x)=>s+num(x.pct),0);S.plan.targets.push({sym:d.sym,name:d.name,pct:Math.max(0,Math.round(left))});save();closeModal();render();return}
  case'deltg':S.plan.targets.splice(+d.i,1);save();render();return;
  case'learned':{const i=S.learn.done.indexOf(d.id);if(i<0){S.learn.done.push(d.id);const k=LESSONS.findIndex(x=>x[0]===d.id);openLesson=(LESSONS[k+1]||[])[0]||null}else S.learn.done.splice(i,1);save();render();
    if(openLesson){const el=document.querySelector('details[open]');el&&el.scrollIntoView({block:'start',behavior:'smooth'})}return}
  case'qstart':qz={i:0,score:0,pick:null};$('quiz').innerHTML=quizHTML();return;
  case'qpick':qz.pick=+d.k;if(qz.pick===QUIZ[qz.i][2])qz.score++;$('quiz').innerHTML=quizHTML();return;
  case'qnext':qz.i++;qz.pick=null;if(qz.i>=QUIZ.length&&qz.score>S.learn.best){S.learn.best=qz.score;save()}$('quiz').innerHTML=quizHTML();return;
  case'theme':S.theme=d.k;save();render();return;
  case'export':{const blob=new Blob([JSON.stringify(S,null,1)],{type:'application/json'});const u=URL.createObjectURL(blob),l=document.createElement('a');l.href=u;l.download='fincap-bourse-'+today()+'.json';document.body.appendChild(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);return}
  case'import':$('jsonIn').click();return;
  case'wipe':{if(armed!=='wipe'){armed='wipe';b.textContent='Confirmer : tout effacer';return}armed=null;const old=S;S=blank();save();render();toast('Données effacées',()=>{S=old;save();render()});return}
  case'testapi':{const r=$('apires');r.textContent='Test…';try{const q=await quote('CW8.PA');r.style.color='var(--ok)';r.textContent='✓ Ça marche : '+q.name+' à '+money(q.price,q.cur)}catch(err){r.style.color='var(--bad)';r.textContent='✗ '+err.message+'. Vérifie que la fonction « cours » est déployée avec « Verify JWT » désactivé.'}return}
  case'login':authLock=false;openModal(authHTML('in'));return;
  case'sbout':{if(armed!=='sbout'){armed='sbout';b.textContent='Confirmer la déconnexion';return}armed=null;await flush();await SBC.auth.signOut();SBU=null;try{localStorage.removeItem(LS)}catch(err){}location.reload();return}
  }});
document.addEventListener('toggle',e=>{const d=e.target;if(d.matches&&d.matches('details.sec')&&d.open){const t=d.querySelector('[data-a=learned]');openLesson=t?t.dataset.id:null}},true);
$('jsonIn').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;try{const x=norm(JSON.parse(await f.text()));const old=S;S=x;save();render();toast('Données importées',()=>{S=old;save();render()})}catch(err){toast('Fichier illisible')}e.target.value=''});

/* ================= compte en ligne (Supabase, même projet que Fincap) ================= */
let SBC=null,SBU=null,authLock=false,authMode='in';
function loadLib(src,g){return new Promise((res,rej)=>{if(window[g])return res(window[g]);const s=document.createElement('script');s.src=src;s.onload=()=>window[g]?res(window[g]):rej();s.onerror=rej;document.head.appendChild(s)})}
async function initCloud(){try{await loadLib('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js','supabase')}catch(e){status('Enregistré sur cet appareil');return}
  try{SBC=window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}})}catch(e){SBC=null;status('Enregistré sur cet appareil');return}
  SBC.auth.onAuthStateChange((ev,ses)=>{if(ev==='PASSWORD_RECOVERY'){SBU=ses&&ses.user;authLock=true;openModal(authHTML('newpw'))}});
  status('Connexion…');let ses=null;try{ses=(await SBC.auth.getSession()).data.session}catch(e){}
  if(ses&&ses.user){await startCloud(ses.user);return}
  if(lsGet('fb-local')){status('Enregistré sur cet appareil');return}
  authLock=true;openModal(authHTML('in'))}
async function startCloud(u){SBU=u;authLock=false;closeModal();status('Synchronisation…');
  try{const r=await SBC.from('bourse').select('state,updated_at').eq('user_id',u.id).maybeSingle();if(r.error)throw r.error;
    const remote=r.data&&r.data.state&&Object.keys(r.data.state).length?norm(r.data.state):null;
    if(remote&&(!S.updated||remote.updated>=S.updated||!S.pfs.length)){S=remote;lsSet(LS,JSON.stringify(S))}
    else{await flush();if(S.pfs.length)toast('Tes portefeuilles sont maintenant sauvegardés en ligne')}
    status('✓ Synchronisé')}catch(e){status('Hors connexion : données de cet appareil')}
  render()}
function authHTML(m){authMode=m;const L={in:['Connexion','Se connecter'],up:['Créer ton compte','Créer mon compte'],forgot:['Mot de passe oublié','Recevoir le lien'],newpw:['Nouveau mot de passe','Enregistrer']}[m];
  return`<div style="display:flex;align-items:center;gap:12px;margin-bottom:6px">${document.querySelector('.brand svg').outerHTML.replace('class="logo"','width="44" height="44"')}<h3 style="margin:0">${L[0]}</h3></div>
  <p class="note">${m==='up'?'Ton compte garde tes portefeuilles en sécurité et les synchronise sur ton téléphone et ton ordi.':m==='forgot'?'Indique ton e-mail : tu recevras un lien pour choisir un nouveau mot de passe.':m==='newpw'?'Choisis ton nouveau mot de passe (8 caractères minimum).':'Tu as déjà un compte Fincap ? Utilise les mêmes identifiants.'}</p>
  <form id="authf" onsubmit="return false" style="display:grid;gap:10px;margin-top:8px">
  ${m!=='newpw'?`<label class="l">E-mail<input type="email" id="au-e" autocomplete="email" inputmode="email" autocapitalize="none"></label>`:''}
  ${m!=='forgot'?`<label class="l">Mot de passe<input type="password" id="au-p" autocomplete="${m==='in'?'current-password':'new-password'}"></label>`:''}
  <p class="note" id="au-msg" style="margin:0"></p><button class="pri" style="width:100%" data-a="auth">${L[1]}</button></form>
  <div style="display:grid;gap:6px;margin-top:12px;text-align:center">
  ${m==='in'?'<button class="linkb" data-a="authm" data-m="up">Pas encore de compte ? Créer un compte</button><button class="linkb" data-a="authm" data-m="forgot">Mot de passe oublié ?</button>':m!=='newpw'?'<button class="linkb" data-a="authm" data-m="in">J\'ai déjà un compte : me connecter</button>':''}
  ${m!=='newpw'?'<button class="linkb" style="color:var(--mute)" data-a="authlocal">Continuer sans compte (données seulement sur cet appareil)</button>':''}</div>`}
const authErr=e=>{const t=String(e&&e.message||e||'');return/Invalid login/i.test(t)?'E-mail ou mot de passe incorrect.':/not confirmed/i.test(t)?'Confirme d\'abord ton e-mail avec le lien reçu (regarde aussi les spams).':/already registered|already exists/i.test(t)?'Un compte existe déjà avec cet e-mail : connecte-toi.':/Password should be|at least/i.test(t)?'Le mot de passe doit faire au moins 8 caractères.':/rate limit/i.test(t)?'Trop d\'essais : réessaie dans quelques minutes.':'Erreur : '+t};
document.addEventListener('click',async e=>{const b=e.target.closest('[data-a]');if(!b||!SBC)return;const a=b.dataset.a;
  if(a==='authm'){$('dlg').innerHTML=authHTML(b.dataset.m);return}
  if(a==='authlocal'){authLock=false;lsSet('fb-local','1');closeModal();status('Enregistré sur cet appareil');render();return}
  if(a!=='auth')return;const msg=$('au-msg'),em=($('au-e')||{}).value?.trim(),pw=($('au-p')||{}).value||'';msg.style.color='var(--bad)';
  if(authMode!=='newpw'&&!/^\S+@\S+\.\S+$/.test(em||'')){msg.textContent='Indique un e-mail valide.';return}
  if(authMode!=='forgot'&&pw.length<(authMode==='in'?1:8)){msg.textContent=authMode==='in'?'Indique ton mot de passe.':'Le mot de passe doit faire au moins 8 caractères.';return}
  b.disabled=true;msg.style.color='var(--mute)';msg.textContent='Un instant…';
  try{if(authMode==='in'){const r=await SBC.auth.signInWithPassword({email:em,password:pw});if(r.error)throw r.error;await startCloud(r.data.user);toast('Connecté. Bienvenue !');return}
    if(authMode==='up'){const r=await SBC.auth.signUp({email:em,password:pw,options:{emailRedirectTo:SITE}});if(r.error)throw r.error;
      if(r.data.session){await startCloud(r.data.user);toast('Compte créé. Bienvenue !');return}
      $('dlg').innerHTML=authHTML('in');$('au-e').value=em;const m2=$('au-msg');m2.style.color='var(--ok)';m2.textContent='Compte créé ! Ouvre l\'e-mail de confirmation (regarde les spams), clique le lien, puis reviens te connecter.';return}
    if(authMode==='forgot'){const r=await SBC.auth.resetPasswordForEmail(em,{redirectTo:SITE});if(r.error)throw r.error;msg.style.color='var(--ok)';msg.textContent='E-mail envoyé. Clique le lien reçu pour choisir un nouveau mot de passe.';b.disabled=false;return}
    if(authMode==='newpw'){const r=await SBC.auth.updateUser({password:pw});if(r.error)throw r.error;await startCloud(r.data.user);toast('Mot de passe changé');return}}
  catch(err){msg.style.color='var(--bad)';msg.textContent=authErr(err);b.disabled=false}});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.closest&&e.target.closest('#authf')){e.preventDefault();const b=document.querySelector('#authf [data-a=auth]');b&&b.click()}});

/* ================= démarrage ================= */
setInterval(()=>{if(document.visibilityState==='visible'&&/portefeuille|suivis|explorer|valeur/.test(route().p))later()},300e3);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')later()});
try{if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js')}catch(e){}
render();initCloud();
window.__FB={get S(){return S},book,Q,FX,stats,fv};
})();

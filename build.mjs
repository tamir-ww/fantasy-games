// Builds _site/data.json from the public FPL API, only when something changed.
// Lock time of a gameweek = kickoff of its first match. Snapshots of available players at the lock
// are kept in state/snap.json (committed by the workflow) so automatic picks never change later.
import fs from 'node:fs';
const API='https://fantasy.premierleague.com/api/';
const SITE='https://tamir-ww.github.io/fantasy-games/';
const START=13;                       // first gameweek of the game
const FORCE=process.env.FORCE==='true';
const now=Date.now();
const out=(k,v)=>{if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,`${k}=${v}\n`);console.log(k,'=',v)};
async function get(path,tries=3){for(let i=0;i<tries;i++){try{const r=await fetch(API+path,{headers:{'User-Agent':'Mozilla/5.0 fantasy-games'}});if(r.ok)return await r.json();console.log('HTTP',r.status,path)}catch(e){console.log('fetch failed',path,e.message)}await new Promise(r=>setTimeout(r,3000*(i+1)))}throw new Error('FPL API unavailable: '+path)}

const fixtures=(await get('fixtures/')).filter(f=>f.event);
const locks={};for(const f of fixtures){if(!f.kickoff_time)continue;const t=Date.parse(f.kickoff_time);if(!locks[f.event]||t<Date.parse(locks[f.event]))locks[f.event]=new Date(t).toISOString()}
const fixState=fixtures.map(f=>[f.id,f.event,f.kickoff_time,f.started?1:0,f.finished_provisional?1:0,f.finished?1:0].join(':')).join('|');

let prev=null;try{const r=await fetch(SITE+'data.json?'+now);if(r.ok)prev=await r.json()}catch(e){}
let snap={};try{snap=JSON.parse(fs.readFileSync('state/snap.json','utf8'))}catch(e){}
const lockedGws=Object.keys(locks).map(Number).filter(g=>g>=START&&Date.parse(locks[g])<=now);
const needSnap=lockedGws.some(g=>!snap[g]);
const age=prev?now-Date.parse(prev.built):Infinity;
const nearLock=Object.values(locks).some(t=>{const d=Date.parse(t)-now;return d>0&&d<90*60e3});
let why=FORCE?'manual':!prev?'first build':prev.fixState!==fixState?'match state changed':needSnap?'gameweek locked':(nearLock&&age>25*60e3)?'before lock':age>12*3600e3?'daily refresh':'';
if(!why){out('build','false');process.exit(0)}
console.log('building:',why);

const b=await get('bootstrap-static/');
const finished=b.events.filter(e=>e.finished).map(e=>e.id).slice(-5);
const live={};
for(const g of new Set([...finished,...lockedGws])){const l=await get(`event/${g}/live/`);live[g]=new Map(l.elements.map(x=>[x.id,[x.stats.total_points,x.stats.minutes]]))}
const players=b.elements.filter(e=>e.element_type<=4&&e.status!=='u').map(e=>[e.id,e.web_name,e.team,e.element_type,e.status,e.total_points,e.form,e.now_cost/10,e.points_per_game,e.goals_scored,e.assists,e.clean_sheets,e.minutes,+e.selected_by_percent,e.chance_of_playing_next_round,e.status!=='a'?(e.news||''):'',finished.map(g=>live[g].get(e.id)?.[0]??0)]);
for(const g of lockedGws)if(!snap[g])snap[g]=players.filter(p=>p[4]==='a').map(p=>p[0]);
const points={};for(const g of lockedGws){const m={};for(const [id,[p,mi]] of live[g])if(p||mi)m[id]=[p,mi];points[g]=m}
const data={built:new Date(now).toISOString(),why,start:START,fixState,
  teams:b.teams.map(t=>[t.id,t.name,t.short_name]),
  events:b.events.map(e=>[e.id,e.deadline_time,!!e.finished,!!e.data_checked]),
  locks,
  fix:fixtures.map(f=>[f.id,f.event,f.team_h,f.team_a,f.team_h_difficulty,f.team_a_difficulty,f.kickoff_time,f.started?1:0,f.finished_provisional?1:0,f.finished?1:0,f.team_h_score,f.team_a_score]),
  players,l5g:finished,points,snap};
fs.mkdirSync('_site',{recursive:true});
fs.writeFileSync('_site/data.json',JSON.stringify(data));
fs.writeFileSync('state/snap.json',JSON.stringify(snap));
out('build','true');

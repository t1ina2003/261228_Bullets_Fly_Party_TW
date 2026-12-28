import {quiz,scenarios,cards,act,titles,bots} from './data.js'

const pick=a=>a[Math.floor(Math.random()*a.length)]
function shuffle(list){
 const a=[...list]
 for(let i=a.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1))
  ;[a[i],a[j]]=[a[j],a[i]]
 }
 return a
}
const fail=(error,status=400)=>{throw Response.json({error},{status})}
const token=()=>crypto.randomUUID()
const code=()=>Array.from({length:4},()=>pick('ABCDEFGHJKMNPQRSTUVWXYZ23456789')).join('')
const names=bots.map(b=>b.name)
function add(r,name,bot=false){
 if(r.phase!=='lobby'||r.players.length>=12)fail('已開局或房間已滿')
 const p={id:token(),key:token(),bot,name:bot?names[r.players.filter(x=>x.bot).length%names.length]:String(name||'').trim().slice(0,12)||'鄉親'+(r.players.length+1),score:0,stats:{}}
 r.players.push(p)
 return p
}
function phase(r,type,at,seconds=0){
 r.phase=type
 r.phaseId=token()
 r.start=at
 r.endsAt=seconds?at+seconds*1000:null
 r.moves={}
 r.due={}
 for(const p of r.players)if(p.bot&&seconds)r.due[p.id]=at+Math.floor(seconds*1000*(.17+.6*Math.random()))
}
function start(r,t){
 for(const p of r.players)p.stats={}
 const dealt=quiz.map(q=>{const order=shuffle(q.options.map((_,i)=>i));return {...q,options:order.map(i=>q.options[i]),correctIndex:order.indexOf(q.correctIndex)}})
 const lines=dealt.filter(q=>q.kind==='line')
 const traps=dealt.filter(q=>q.kind!=='line')
 const a=shuffle(lines).slice(0,3), b=shuffle(traps).slice(0,3)
 const final=pick(dealt.filter(q=>!a.includes(q)&&!b.includes(q)))
 const half=Math.ceil(scenarios.length/2)
 r.queue=[...a.map((q,i)=>({round:1,q,num:i+1})),{round:2,s:pick(scenarios.slice(0,half))},{round:3},
 ...r.quick?[]:[...b.map((q,i)=>({round:4,q,num:i+1})),{round:5,s:pick(scenarios.slice(half))}],{round:6,q:final}]
 next(r,t)
}
function next(r,t){
 r.task=r.queue.shift()||null
 r.result=null
 const d=r.task
 if(!d)return phase(r,'awards',t)
 if(d.s){
  const deck=shuffle(cards.map(c=>c.text??c))
  d.hands=Object.fromEntries(r.players.map((p,i)=>[p.id,Array.from({length:4},(_,j)=>deck[(4*i+j)%deck.length])]))
  return phase(r,'card',t,45)
 }
 if(d.round===3){
  d.actor=pick(r.players).id
  d.act=pick(act)
  d.options=shuffle([d.act.quote,...shuffle(act.filter(x=>x!==d.act)).slice(0,3).map(x=>x.quote)])
  return phase(r,'guess',t,25)
 }
 if(d.round===6)return phase(r,'bet',t,20)
 phase(r,'answer',t,12)
}
function settle(r,t){
 if(r.settled===r.phaseId)return phase(r,'reveal',t,15)
 r.settled=r.phaseId
 const d=r.task, delta={}, m=r.moves
 let quote,entries
 for(const p of r.players)delta[p.id]=0
 if(d.s){
  entries=d.entries.map((e,i)=>({...e,votes:Object.values(m).filter(x=>x.i===i).length}))
  const top=Math.max(0,...entries.map(e=>e.votes))
  for(const e of entries)delta[e.owner]=150*e.votes+(top&&e.votes===top?100:0)
  quote=top?entries.filter(e=>e.votes===top).map(e=>e.text).join(' ／ '):'這桌沒人投票！'
 }else if(d.act){
  quote=d.act.quote
  for(const [id,x] of Object.entries(m))if(d.options[x.i]===quote){
   delta[id]=150
   delta[d.actor]+=50
  }
 }else{
  quote=d.q.explain
  for(const p of r.players){
   const x=(d.answers||m)[p.id], hit=x?.i===d.q.correctIndex
   delta[p.id]=d.stakes?(hit?1:-1)*d.stakes[p.id]:hit?100+Math.floor(100*(1-x.elapsed/12000)):0
  }
 }
 for(const p of r.players){p.score+=delta[p.id];p.stats??={}}
 if(entries)for(const e of entries){const o=r.players.find(p=>p.id===e.owner);o.stats.votes=(o.stats.votes||0)+e.votes}
 if(d.act){const actor=r.players.find(p=>p.id===d.actor);actor.stats.actHits=(actor.stats.actHits||0)+Object.values(m).filter(x=>d.options[x.i]===quote).length
  for(const [id,x] of Object.entries(m))if(d.options[x.i]===quote){const g=r.players.find(p=>p.id===id);g.stats.guessHits=(g.stats.guessHits||0)+1}}
 if(d.q)for(const p of r.players){const x=(d.answers||m)[p.id];if(x?.i===d.q.correctIndex){p.stats.correct=(p.stats.correct||0)+1;p.stats.answerMs=(p.stats.answerMs||0)+x.elapsed}}
 if(d.stakes)for(const p of r.players)p.stats.bet=d.stakes[p.id]&&p.score-delta[p.id]===d.stakes[p.id]?'all':d.stakes[p.id]?'half':'none'
 const botPlayers=r.players.filter(p=>p.bot)
 const banter=botPlayers.length?(()=>{const bp=pick(botPlayers);const src=bots.find(b=>b.name===bp.name);return src?{name:bp.name,text:pick(src.lines)}:null})():null
 r.result={quote,entries,delta,answer:d.q?.options[d.q.correctIndex],banter}
 phase(r,'reveal',t,15)
}
function tick(r,now){
 while(r.endsAt){
  const d=r.task
  const eligible=r.players.filter(p=>!(r.phase==='guess'&&p.id===d.actor))
  const humansDone=eligible.filter(p=>!p.bot).every(p=>r.moves[p.id])
  if(humansDone)for(const p of eligible)if(p.bot&&!r.moves[p.id])r.due[p.id]=Math.min(r.due[p.id]??now,now)
  for(const {id,bot} of r.players){
   if(!bot||r.moves[id]||r.due[id]>now)continue
   let i
   switch(r.phase){
    case 'answer': i=Math.random()<.7?d.q.correctIndex:pick([0,1,2,3].filter(x=>x!==d.q.correctIndex));break
    case 'card': i=pick([0,1,2,3]);break
    case 'guess': if(id!==d.actor)i=pick([0,1,2,3]);break
    case 'bet': i=pick([0,1,2]);break
    case 'vote': i=pick(d.entries.map((e,j)=>j).filter(j=>d.entries[j].owner!==id))
   }
   if(i!==undefined)r.moves[id]={i,elapsed:r.due[id]-r.start}
  }
  const allDone=['answer','card','vote','guess','bet'].includes(r.phase)&&eligible.every(p=>r.moves[p.id])
  const t=allDone?now:r.endsAt
  if(now<t)return
  switch(r.phase){
   case 'card':
    d.entries=shuffle(Object.entries(r.moves).map(([owner,x])=>({owner,text:d.hands[owner][x.i]})))
    phase(r,'vote',t,30)
    break
   case 'bet':
    d.stakes=Object.fromEntries(r.players.map(p=>[p.id,[0,Math.floor(p.score/2),p.score][r.moves[p.id]?.i??0]]))
    phase(r,'answer',t,12)
    break
   case 'answer':
    if(d.round===6){d.answers=r.moves;phase(r,'flight',t,5);break}
    settle(r,t);break
   case 'reveal':next(r,t);break
   default:settle(r,t)
  }
 }
}
function action(r,p,b,t){
 const {type,index:i}=b
 if(type==='leave'){
  if(!['lobby','awards'].includes(r.phase))fail('請等本局結束再離席')
  r.players=r.players.filter(x=>x!==p)
  if(r.host===p.id)r.host=r.players.find(x=>!x.bot)?.id||null
  return
 }
 if(b.phaseId!==r.phaseId)fail('階段已更新，請再試一次')
 if(p.id===r.host){
  if(r.phase==='reveal'&&type==='next')return next(r,t)
  if(r.phase==='awards'&&type==='restart'){
   for(const x of r.players)x.score=0
   return phase(r,'lobby',t)
  }
  if(r.phase==='lobby'){
   if(type==='bot')return add(r,null,true)
   if(type==='mode'){r.quick=b.quick===true;return}
   if(type==='start'&&r.players.length>=2)return start(r,t)
  }
 }
 if(type!==r.phase||!['card','answer','vote','guess','bet'].includes(type)||r.moves[p.id])fail('目前無法執行')
 const d=r.task
 if(!Number.isInteger(i)||i<0||i>=(type==='vote'?d.entries.length:type==='bet'?3:4))fail('選項無效')
 if(type==='vote'&&d.entries[i].owner===p.id)fail('不能投自己')
 if(type==='guess'&&d.actor===p.id)fail('演員不能猜')
 r.moves[p.id]={i,elapsed:t-r.start}
}
function view(r,p,now){
 const d=r.task,id=p.id
 const players=r.players.map(({id,name,score,bot})=>({id,name,score,bot})).sort((a,b)=>b.score-a.score)
 if(r.phase==='awards'){
  const byId=Object.fromEntries(r.players.map(p=>[p.id,p]))
  const topStat=key=>players.reduce((best,x)=>(byId[x.id].stats?.[key]||0)>(byId[best.id].stats?.[key]||0)?x:best,players[0])
  players.forEach((x,i)=>{
   const st=byId[x.id].stats||{}
   x.title=i<3?titles[i]:i===players.length-1&&players.length>3?titles[11]
    :x===topStat('votes')&&st.votes?titles[3]
    :x===topStat('actHits')&&st.actHits?titles[5]
    :x===topStat('guessHits')&&st.guessHits?titles[6]
    :st.bet==='all'?titles[7]:st.bet==='none'?titles[8]:titles[9]
  })
 }
 const v={roomCode:r.code,version:r.version,me:id,host:r.host,players,quick:r.quick,phase:r.phase,phaseId:r.phaseId,now,start:r.start,endsAt:r.endsAt,round:d?.round,num:d?.num,choice:r.moves[id]?.i,moved:Object.keys(r.moves).length,eligible:r.players.filter(p=>!(r.phase==='guess'&&p.id===d?.actor)).length}
 switch(r.phase){
  case 'answer':v.prompt=d.q.prompt;v.options=d.q.options;v.stake=d.stakes?.[id];break
  case 'card':v.prompt=d.s.text??d.s;v.options=d.hands[id];break
  case 'vote':v.prompt=d.s.text??d.s;v.options=d.entries.map(e=>e.text);v.own=d.entries.findIndex(e=>e.owner===id);break
  case 'guess':
   v.actor=d.actor
   if(id===d.actor)v.script={quote:d.act.quote,emotion:d.act.emotion,forbidden:d.act.forbidden}
   else{
    v.options=d.options
    if(players.find(x=>x.id===d.actor).bot)v.clue=d.act.emojiClue
   }
   break
  case 'bet':v.options=['不押','押一半 · '+Math.floor(p.score/2),'全押 · '+p.score];break
  case 'reveal':v.result=r.result
 }
 return v
}

// KV-only fallback for local tests. Bound the per-isolate high water cache.
const stores=new WeakMap()
async function handle(req,env){
 const u=new URL(req.url)
 const match=u.pathname.match(/^\/api\/room(?:\/([A-Z2-9]{4})(?:\/(join|action))?)?$/)
 if(!match) return new Response('找不到頁面',{status:404})
 const create=!match[1], op=match[2]
 if(req.method!==(create||op?'POST':'GET'))fail('方法錯誤',405)
 const key=match[1]||env.createCode||code()
 if(env.ROOMS){
  const stub=env.ROOMS.get(env.ROOMS.idFromName(key))
  const headers=new Headers(req.headers)
  headers.set('x-room',key)
  return stub.fetch(new Request(req,{headers}))
 }
 const b=req.method==='POST'?await req.json().catch(()=>null):{}
 if(!b||typeof b!=='object')fail('格式錯誤')
 const kv=env.GAME_KV
 if(!stores.has(kv))stores.set(kv,{cache:new Map(),locks:new Map()})
 const {cache,locks}=stores.get(kv)
 const run=async()=>{
  const raw=await kv.get(key)
  const old=raw?JSON.parse(raw):null, local=cache.get(key)
  let r=local&&(!old||local.version>old.version)?structuredClone(local):old
  const t=Date.now()
  if(r?.expires<=t)r=null
  if(create){
   if(r)fail('房碼重複，請重試',409)
   r={code:key,version:0,players:[],quick:false}
   phase(r,'lobby',t)
  }
  if(!r)fail('找不到房間',404)
  const before=create?'':JSON.stringify(r)
  tick(r,t)
  let p,error
  try{
   if(create||op==='join'){
    p=add(r,b.name)
    r.host??=p.id
    if(create&&b.solo===true)for(let i=0;i<3;i++)add(r,null,true)
   }else{
    p=r.players.find(x=>!x.bot&&x.key===(op?b.playerId:u.searchParams.get('playerId')))
    if(!p)fail('請重新加入',403)
   }
   // Keep seats through network drops. Transfer unattended lobby controls.
   if(['lobby','awards'].includes(r.phase)){
    if(!p.seen||t-p.seen>=20000)p.seen=t
    const host=r.players.find(x=>x.id===r.host)
    if(t-Math.max(host?.seen||0,r.start)>=60000){
     r.host=r.players.find(x=>!x.bot&&t-x.seen<60000)?.id||p.id
    }
   }
   if(op==='action')action(r,p,b,t)
  }catch(e){error=e}
  if(JSON.stringify(r)!==before){
   r.version++
   r.expires=t+86400000
   await kv.put(key,JSON.stringify(r),{expirationTtl:86400})
  }
  cache.set(key,r)
  if(cache.size>256)cache.delete(cache.keys().next().value)
  if(error)throw error
  if(op==='action'&&b.type==='leave')return Response.json({left:true})
  const v=view(r,p,t)
  if(create||op==='join')v.playerId=p.key
  return Response.json(v,{headers:{'Cache-Control':'no-store'}})
 }
 const job=(locks.get(key)||Promise.resolve()).then(run,run)
 locks.set(key,job)
 try{return await job}finally{if(locks.get(key)===job)locks.delete(key)}
}
export default {async fetch(req,env){
 const path=new URL(req.url).pathname
 const asset=env.assets?.[path==='/'?'/index.html':path]
 if(Array.isArray(asset))return new Response(asset[0],{headers:{'Content-Type':asset[1]+'; charset=utf-8','Referrer-Policy':'no-referrer'}})
 try{return await handle(req,env)}catch(e){
  if(e instanceof Response)return e
  console.error(e)
  return Response.json({error:'房間忙碌，請重試'},{status:503})
 }
}}

// Production adapter. Persist each accepted version and coalesce snapshots to KV.
export class Room {
 constructor(ctx,env){this.ctx=ctx;this.kv=env.GAME_KV}
 fetch(req){
  return this.ctx.blockConcurrencyWhile(async()=>{
   const s=this.ctx.storage,key=req.headers.get('x-room')
   const store={
    get:async()=>await s.get('room')??await this.kv.get(key),
    put:async(_,raw)=>{
     await s.put('room',raw)
     if((await s.getAlarm()??Infinity)>Date.now()+2000)await s.setAlarm(Date.now()+1500)
    }
   }
   return (await handle(req,{GAME_KV:store,createCode:key}).catch(e=>{
    if(e instanceof Response)return e
    throw e
   }))
  })
 }
 alarm(){
  return this.ctx.blockConcurrencyWhile(async()=>{
   const s=this.ctx.storage,raw=await s.get('room')
   if(!raw)return
   const r=JSON.parse(raw),ttl=Math.ceil((r.expires-Date.now())/1000)
   if(ttl<=0)return s.deleteAll()
   await s.setAlarm(r.expires)
   if(ttl>=60)await this.kv.put(r.code,raw,{expirationTtl:ttl})
  })
 }
}

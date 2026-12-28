import assert from 'node:assert/strict'
import worker from './worker.js'
import {quiz,scenarios,cards,act} from './data.js'
assert(quiz.length>=30&&scenarios.length>=20&&cards.length>=50&&act.length>=20)
const db=new Map()
let stale,now=Date.now()
Date.now=()=>now
const GAME_KV={
 get:k=>stale??db.get(k),
 put(k,value,opts){
  assert.equal(opts.expirationTtl,86400)
  assert.equal(JSON.parse(value).version,(JSON.parse(db.get(k)||'{}').version||0)+1)
  db.set(k,value)
 }
}
async function call(path,body,status=200){
 const res=await worker.fetch(new Request('https://local/api/room'+path,body?{method:'POST',body:JSON.stringify(body)}:{}),{GAME_KV})
 const v=await res.json()
 assert.equal(res.status,status,JSON.stringify(v))
 return v
}
const a=await call('',{name:'甲'}),path='/'+a.roomCode
const raw=()=>JSON.parse(db.get(a.roomCode))
const get=(p=a)=>call(path+'?playerId='+p.playerId)
let v=a
const move=(type,index,p=a,status=200,extra={})=>call(path+'/action',{playerId:p.playerId,type,index,phaseId:v.phaseId,...extra},status)
await move('start',0,a,400)
const b=await call(path+'/join',{name:'乙'})
await call(path+'?playerId='+a.me,null,403)
await move('bot',0,b,400)
await Promise.all([move('bot'),move('bot')])
v=await move('start')
assert.equal(v.players.length,4)
const advance=async()=>{const cur=await get();if(cur.phase!==v.phase){v=cur;return}now=cur.endsAt;v=await get()}
for(const quick of [false,true]){
 const rounds=new Set()
 while(v.phase!=='awards'){
  const d=raw().task
  rounds.add(v.round)
  const other=await get(b)
  assert(!JSON.stringify(v).includes(b.playerId))
  assert(!JSON.stringify(v).includes('correctIndex'))
  assert(!('moves' in v||'due' in v||'hands' in v||'answers' in v))
  const expected={}
  switch(v.phase){
   case 'answer':
    assert(!JSON.stringify(v).includes(d.q.explain))
    now+=3000
    await move('answer',d.q.correctIndex)
    await move('answer',0,a,400)
    await move('answer',(d.q.correctIndex+1)%4,b)
    expected[a.me]=v.round===6?d.stakes[a.me]:175
    expected[b.me]=v.round===6?-d.stakes[b.me]:0
    await advance()
    if(d.round===6){
     assert.equal(v.phase,'flight')
     assert(!v.result&&!v.options)
     await advance()
    }
    assert.equal(v.result.quote,d.q.explain)
    break
   case 'card':{
    assert.deepEqual(v.options,d.hands[a.me])
    assert.deepEqual(other.options,d.hands[b.me])
    for(const s of other.options)assert(!JSON.stringify(v).includes(s))
    await move('card',0);await move('card',1,b)
    await advance()
    assert.equal(v.phase,'vote')
    const w=await get(b)
    assert(!('entries' in v))
    await move('vote',v.own,a,400)
    await move('vote',w.own)
    assert.equal((await get(b)).choice,undefined)
    await move('vote',v.own,b)
    now=v.endsAt-1
    await get()
    for(const [id,x] of Object.entries(raw().moves))assert.notEqual(raw().task.entries[x.i].owner,id)
    await advance()
    const top=Math.max(...v.result.entries.map(x=>x.votes))
    assert.equal(v.result.entries.reduce((s,x)=>s+x.votes,0),4)
    for(const e of v.result.entries)expected[e.owner]=150*e.votes+(e.votes===top?100:0)
    break
   }
   case 'guess':
    for(const [p,w] of [[a,v],[b,other]]){
     if(d.actor===p.me){
      assert.equal(w.script.quote,d.act.quote)
      await move('guess',0,p,400)
     }else{
      assert(!w.script&&!JSON.stringify(w).includes('forbidden'))
      await move('guess',w.options.indexOf(d.act.quote),p)
      expected[p.me]=150
     }
    }
    await advance()
    expected[d.actor]=Object.values(v.result.delta).filter(x=>x===150).length*50
    if(v.result.delta[d.actor]===150)expected[d.actor]-=50
    break
   case 'bet':
    assert(!v.prompt)
    await move('bet',1)
    await move('bet',2,b)
    await advance()
    assert.equal(v.stake,Math.floor(other.players.find(x=>x.id===a.me).score/2))
    assert.equal((await get(b)).stake,other.players.find(x=>x.id===b.me).score)
    continue
   default:assert.fail(v.phase)
  }
  assert.equal(v.phase,'reveal')
  for(const p of v.players){
   if(p.id in expected)assert.equal(v.result.delta[p.id],expected[p.id])
   assert.equal(p.score,other.players.find(x=>x.id===p.id).score+v.result.delta[p.id])
  }
  assert.deepEqual(await get(),v)
  await advance()
 }
 assert.deepEqual([...rounds],quick?[1,2,3,6]:[1,2,3,4,5,6])
 assert(v.players.every(x=>x.title))
 stale=db.get(a.roomCode)
 v=await move('restart')
 assert.equal(v.phase,'lobby')
 assert(v.players.every(x=>x.score===0))
 assert.deepEqual(await get(),v)
 stale=null
 if(!quick){
  await move('mode',0,a,200,{quick:true})
  v=await move('start')
 }
}
await move('leave')
assert.equal((await get(b)).host,b.me)
console.log('PASS · 2 真人 + 2 bots｜完整局、快速局、消毒、計分、押注、頒獎、重開、舊值、移交')

// Exercise the production routing and snapshot adapter without Cloudflare.
const {Room}=await import('./worker.js')
const objects=new Map()
const dbAdapter={get:key=>db.get(key),put:(key,raw)=>db.set(key,raw)}
const ROOMS={idFromName:x=>x,get(key){
 if(!objects.has(key)){
  const storage=new Map()
  storage.put=storage.set
  storage.getAlarm=()=>storage.time
  storage.setAlarm=t=>storage.time=t
  storage.deleteAll=()=>storage.clear()
  objects.set(key,new Room({storage,blockConcurrencyWhile:fn=>fn()},{GAME_KV:dbAdapter}))
 }
 return objects.get(key)
}}
async function request(url,body){
 const res=await worker.fetch(new Request('https://local/api/room'+url,body?{method:'POST',body:JSON.stringify(body)}:{}),{ROOMS,GAME_KV})
 assert.equal(res.status,200)
 return res.json()
}
const host=await request('',{solo:true})
const guest=await request('/'+host.roomCode+'/join',{})
now+=61000
const newHost=await request('/'+host.roomCode+'?playerId='+guest.playerId)
assert.equal(newHost.host,guest.me)
const room=objects.get(host.roomCode)
await room.alarm()
assert.equal(JSON.parse(db.get(host.roomCode)).version,newHost.version)
now+=86400000
await room.alarm()
assert.equal(room.ctx.storage.size,0)
console.log('PASS · Room 路由、房主逾時、快照與過期清理')

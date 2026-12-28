const $=s=>document.querySelector(s), main=$('main')
const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const button=(a,label,c='',off=false)=>`<button class="${c}" data-a="${a}" ${off?'disabled':''}>${label}</button>`
const row=(...items)=>'<div class="row">'+items.join('')+'</div>'
const save=(k,x)=>{try{localStorage.setItem(k,JSON.stringify(x))}catch{}}
const read=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{}}
const invite=new URLSearchParams(location.search).get('room')||''
let session=read('seat'),v,busy=false,polling=false,offset=0,timer,ctx,muted=read('mute'),voiceMode=read('voiceMode')||'host'
function toast(s){
 clearTimeout(timer)
 $('aside').textContent=s
 timer=setTimeout(()=>$('aside').textContent='',2800)
}
function sound(type){
 if(muted||!ctx)return
 navigator.vibrate?.(type==='pop'?15:45)
 const notes={gong:[164,246,367,487],coin:[880,1320],pop:[175],crack:[240,150,310,225,180,340,240,150]}[type]
 notes.forEach((f,i)=>{
  const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+(type==='gong'?0:i*.09)
  const dur=type==='gong'?1.6:type==='coin'?.28:.09
  o.frequency.value=f
  if(dur<.1){o.type='sawtooth';o.frequency.exponentialRampToValueAtTime(36,t+dur)}
  g.gain.setValueAtTime(.09,t);g.gain.exponentialRampToValueAtTime(.0001,t+dur)
  o.connect(g).connect(ctx.destination);o.start(t);o.stop(t+dur)
 })
}
function muteLabel(){$('#mute').textContent=muted?'音效 關':'音效 開'}
muteLabel()
if('speechSynthesis' in window)speechSynthesis.getVoices()
// 導演分鏡：每句台詞拆段唸，停頓、加速、升調照電影節奏走
function directorScript(clean){
 const seg=(text,rate,pitch,pause=0,vol=1)=>({text,rate,pitch,pause,vol})
 const rules=[
  [/讓子彈飛/,()=>[seg('讓子彈',.62,.55,650),seg('飛一會兒',.58,.5)]],
  [/公平/,()=>[seg('公平！',.95,.75,380,.85),seg('公平！',1,.82,380,.95),seg('還是他媽的公平！',1.05,.9)]],
  [/翻譯翻譯.*驚喜/,()=>[seg('翻譯翻譯，什麼叫驚喜？',.88,.72,550,.9),seg('翻譯翻譯！',1,.85,300),seg('什麼叫驚喜！',1.05,.92)]],
  [/哭也算時間/,()=>[seg('哭？',.8,.7,700),seg('哭也算時間。',.78,.62)]],
  [/胡萬就是麻匪/,()=>[seg('胡萬，就是麻匪！',.85,.68,500),seg('麻匪，就是胡萬！',.9,.75)]],
  [/站著.*錢掙了|站著把錢/,()=>[seg('我是想站著，',.8,.68,450),seg('還把錢掙了！',.92,.8)]],
  [/火鍋.*唱著歌/,()=>[seg('吃著火鍋還唱著歌，',.95,.8,350),seg('突然就被麻匪劫了！',1.12,.9)]],
  [/彼時彼刻/,()=>[seg('彼時彼刻……',.7,.6,800),seg('恰如此時此刻。',.72,.95)]],
  [/沒有你.*很重要/,()=>[seg('沒有你，',.72,.6,900),seg('對我很重要。',.7,.58)]],
  [/槍在手/,()=>[seg('槍在手！',1,.85,300),seg('跟我走！',1.05,.9)]],
  [/欺負老實人/,()=>[seg('你不是欺負老實人嗎？！',1.05,.88)]],
  [/裝糊塗的高手/,()=>[seg('你看看這位師爺，',.85,.75,400),seg('就是裝糊塗的高手！',.9,.82)]],
  [/三七分成|如數奉還/,()=>[seg('豪紳的錢，如數奉還；',.88,.75,400),seg('百姓的錢，三七分成！',.95,.85)]],
  [/九十年以後/,()=>[seg('鵝城的稅，',.85,.72,400),seg('收到九十年以後了！',.95,.85)]],
  [/殺人.*誅心/,()=>[seg('殺人，',.75,.6,600),seg('誅心。',.7,.55)]],
  [/一碗涼粉|一碗.*粉/,()=>[seg('我就吃了一碗涼粉！',1,.88)]],
  [/誰贏.*幫誰/,()=>[seg('明白了，',.8,.68,500),seg('誰贏，他們幫誰！',.95,.85)]],
 ]
 for(const [re,make] of rules)if(re.test(clean))return make()
 // 一般台詞：照標點拆段，尾段加重
 const parts=clean.split(/(?<=[，。！？；：、])/).map(x=>x.trim()).filter(Boolean)
 if(parts.length<2)return [seg(clean,.85,.72)]
 return parts.map((t,i)=>seg(t,i===parts.length-1?.92:.85,i===parts.length-1?.8:.72,i<parts.length-1?320:0))
}
let speakSeq=0,voiceAudio=null
function stopSpeak(){speakSeq++;if(voiceAudio){voiceAudio.pause();voiceAudio=null}if('speechSynthesis' in window)speechSynthesis.cancel()}
const AUDIO_BASE='https://raw.githubusercontent.com/t1ina2003/261228_Bullets_Fly_Party_TW/v1.0.4/audio/'
function djb2(text){let h=5381;for(const ch of text)h=((h<<5)+h+ch.codePointAt(0))>>>0;return h.toString(16).padStart(8,'0')}
function speakQuote(text){
 if(muted||voiceMode==='off')return
 if(voiceMode==='host'&&v&&v.host!==v.me)return
 const clean=text.replace(/[「『」』]/g,'').trim()
 if(!clean)return
 const seq=++speakSeq
 if(voiceAudio){voiceAudio.pause();voiceAudio=null}
 if('speechSynthesis' in window)speechSynthesis.cancel()
 const clip=new Audio(AUDIO_BASE+djb2(clean)+'.mp3')
 voiceAudio=clip
 let fellBack=false
 const fallback=()=>{if(!fellBack&&seq===speakSeq){fellBack=true;voiceAudio=null;speakFallback(clean,seq)}}
 clip.play().catch(fallback)
 clip.onerror=fallback
 return
}
function speakFallback(clean,seq){
 if(!('speechSynthesis' in window))return
 const voices=speechSynthesis.getVoices()
 const voice=voices.find(x=>/zh[-_]TW/i.test(x.lang)&&/male|男|yun|kangkang|zhiwei/i.test(x.name))
  ||voices.find(x=>/zh[-_]TW/i.test(x.lang))||voices.find(x=>/^zh/i.test(x.lang))||null
 const parts=directorScript(clean)
 const speakPart=i=>{
  if(seq!==speakSeq||i>=parts.length)return
  const part=parts[i],u=new SpeechSynthesisUtterance(part.text)
  u.voice=voice;u.lang=voice?.lang||'zh-TW'
  u.rate=part.rate;u.pitch=part.pitch;u.volume=part.vol
  u.onend=()=>setTimeout(()=>speakPart(i+1),part.pause)
  u.onerror=()=>setTimeout(()=>speakPart(i+1),part.pause)
  speechSynthesis.speak(u)
 }
 // 揭曉先留半拍安靜，再開口，像電影裡那一下停頓
 setTimeout(()=>speakPart(0),450)
}
function quoteText(result){
 const m=result.quote.match(/[「『]([^」』]+)[」』]/)
 return m?m[1]:result.quote.split('。')[0]
}
function home(){
 main.innerHTML=`<small>✦　２–１２ 人　・　手機同樂　✦</small><h1>站著把紅包掙了！</h1>
 ${$('#train').innerHTML}
 <section><h3>今晚，誰是鵝城首富？</h3>
 <input id="name" aria-label="暱稱" maxlength="12" placeholder="你的暱稱" value="${escape(read('name')||'')}">
 ${button('create','開一桌　建房')}
 ${row('<input id="code" aria-label="房間碼" placeholder="４碼房間碼" maxlength="4" autocapitalize="characters" value="'+escape(invite.slice(0,4))+'">',button('join','加入飯局','light'))}
 ${button('solo','單人試玩 ＋ ３ 位機器親戚','light')}
 <small>無密碼，知道房碼或連結的人都能加入。</small></section>
 <section class="how"><h3>怎麼玩</h3>
 <p>🧧 <b>接下一句</b>　經典台詞搶答，越快銀兩越多</p>
 <p>🗳️ <b>選台詞互投</b>　過年情境選神回覆，全場投票</p>
 <p>🎭 <b>鵝城影帝</b>　一人站起來演，其他人猜台詞</p>
 <p>🔫 <b>決戰押注</b>　全押還是站著？讓子彈飛一會兒</p>
 <small>一局約 8 分鐘，揭曉時全場一起大聲唸台詞！</small></section>
 <section class="how"><h3>🎙️ 揭曉唸台詞</h3>
 <p>猜題時不唸，揭曉才用男生嗓音唸出經典台詞。</p>
 ${row(button('voice-host','只房主手機唸',voiceMode==='host'?'':'light'),button('voice-all','每支手機都唸',voiceMode==='all'?'':'light'),button('voice-off','不唸',voiceMode==='off'?'':'light'))}
 ${button('voice-test','試聽三句：子彈飛／公平／驚喜','light')}</section>`
}
const titles=['','接下一句','過年情境選台詞','鵝城影帝','胡萬還是麻匪','毒舌拜年','讓子彈飛一會兒']
function render(){
 const {players,phase,round,me,result,choice}=v
 const host=v.host===me,self=players.find(p=>p.id===me)
 const name=id=>escape(players.find(x=>x.id===id)?.name)
 const list=players.map((p,i)=>{
  const diff=result?.delta[p.id]
  return `<li><span>${i+1}. ${p.bot?'🤖 ':''}${name(p.id)}${p.id===me?'（我）':''}</span><b>${phase==='lobby'?(p.id===v.host?'房主':'已入席'):(diff!=null?'<em class="'+(diff>0?'plus':diff<0?'minus':'')+'">'+(diff>=0?'+':'')+diff+'</em>　':'')+p.score+' 兩'}</b></li>`
 }).join('')
 const leave=button('leave','離席','bare')
 if(phase==='lobby'){
  main.innerHTML=`<section>房 間 碼<div class="code">${v.roomCode}</div>${button('share','分享飯局連結','light')}<small>無密碼，持房碼或連結即可加入</small>
  <ul>${list}</ul><small>把連結丟進家族群組，大家入席後敲鑼開席。人少就加機器親戚湊桌。</small>${host?button('bot','＋ 機器親戚　'+players.length+'/12','light',players.length>=12)+row(button('full','完整 6 回合',v.quick?'light':''),button('quick','快速 4 回合',v.quick?'':'light'))+button('start',players.length<2?'至少兩位才能開席':'敲鑼開席','',players.length<2):'等房主開席 · '+(v.quick?'快速局':'完整局')}</section>${leave}`
  return
 }
 if(phase==='awards'){
  main.innerHTML=`<h1>鵝城封神榜</h1><section><div class="podium">${players.slice(0,3).map((x,i)=>`<div>第 ${i+1} 名<br><b>${name(x.id)}</b><small>${x.title}</small>${x.score} 兩</div>`).join('')}</div>
  <h3>你是「${self.title}」</h3><ul>${list}</ul>${button('share','分享戰績','light')}${host?button('restart','再來一局'):'等房主再開一局'}</section>${leave}<div class="rain">${Array.from({length:18},(_,i)=>`<i style="left:${i*5.7}%;animation-delay:-${i*1.37}s">福</i>`).join('')}</div>`
  return
 }
 let content=''
 if(result){
  const myDelta=result.delta[me]
  const qm=result.quote.match(/^([「『][^」』]*[」』][^。]*。?)(.*)$/s)
  content='<div class="gong">鑼</div>一起大聲唸！<h2>'+escape(qm?qm[1]:result.quote)+'</h2>'+(qm&&qm[2]?'<p class="note">'+escape(qm[2])+'</p>':'')+(result.answer?'<small>答案　'+escape(result.answer)+'</small>':'')
  +'<div class="delta '+(myDelta>0?'win':myDelta<0?'lose':'')+'">'+(myDelta>0?'＋'+myDelta+' 兩 🧧':myDelta<0?myDelta+' 兩，哭也算時間':'這回合沒進帳，讓子彈再飛一會兒')+'</div>'
  +button('replay','🎙️ 再唸一次','light')+(result.banter?'<div class="banter">🤖 '+escape(result.banter.name)+'：「'+escape(result.banter.text)+'」</div>':'')
  if(result.entries)content+='<ul>'+result.entries.map(x=>`<li>${name(x.owner)} · ${escape(x.text)}<b>${x.votes} 票</b></li>`).join('')+'</ul>'
  content+='<h3>銀兩排行</h3><ul>'+list+'</ul>'+(host?button('next',([1,4].includes(round)&&v.num<3?'下一題 ▶':'下一回合 ▶')):'<small>等房主繼續…</small>')+'<small>房主不按也會自動繼續</small>'
 }else if(phase==='flight')content='<h2>讓子彈飛一會兒…</h2><div class="flight"><div></div></div>倒數揭曉'
 else if(v.script)content=`你是演員，別讓人偷看！<h2>${escape(v.script.quote)}</h2>情緒 · ${escape(v.script.emotion)}<p>禁說字　<em>${escape(v.script.forbidden)}</em></p>站起來演，猜中一人賺 50 兩`
 else{
  const tip={bet:'答對淨賺押金，答錯或逾時失去押金',answer:v.stake!=null?'已押 '+v.stake+' 兩':'越快答對，銀兩越多！',card:'選出你的神回覆',vote:'投給最妙的一句，不能投自己',guess:'看 '+name(v.actor)+' 演戲，猜台詞'}[phase]
  content=tip+'<h2>'+escape(v.prompt||v.clue||(phase==='bet'?'押多少兩？':''))+'</h2>'
  content+='<div class="choices">'+v.options.map((s,i)=>button(String(i),'<span class="letter">'+'ABCD'[i]+'</span>'+(v.own===i?'（我的）':choice===i?'✓ ':'')+escape(s),choice===i?'':'light',v.own===i||choice!=null&&choice!==i)).join('')+'</div>'
  content+='<small>'+(choice!=null?'已送出，':'')+'已作答 '+v.moved+'／'+v.eligible+' 人'+(choice!=null?'，全員到齊就揭曉':'')+'</small>'
  if(!v.options.length)content+='無人出牌'
 }
 main.innerHTML=row('<b>'+v.roomCode+' · '+self.score+' 兩</b>','<b id="sec"></b>')+'<div class="track"><div></div></div><small>第 '+round+' 回合 '+(v.num?'· '+v.num+'/3':'')+'</small><h2>'+titles[round]+'</h2><section>'+content+'</section>'
 const bullet=$('.flight div')
 if(bullet)bullet.style.animationDelay=-(Date.now()+offset-v.start)+'ms'
}
function frame(){
 if($('#sec')&&v){
  const left=Math.max(0,v.endsAt-Date.now()-offset)
  $('#sec').textContent=Math.ceil(left/1000)+' 秒'
  $('.track div').style.transform='scaleX('+Math.min(1,left/(v.endsAt-v.start))+')'
 }
 requestAnimationFrame(frame)
}
frame()
function reset(){
 session=v=null;save('seat',null);history.replaceState(null,'','/');home()
}
async function api(path,body){
 const previous=session,t=Date.now()
 const res=await fetch('/api/room'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)}:{signal:AbortSignal.timeout(8000)})
 const data=await res.json()
 if(previous!==session)return
 if(!res.ok){
  if(!body&&[403,404].includes(res.status))reset()
  throw Error(data.error)
 }
 if(data.left)return reset()
 if(data.playerId){
  session={roomCode:data.roomCode,playerId:data.playerId}
  save('seat',session)
 }
 if(v&&data.version<v.version)return
 offset=data.now-(t+Date.now())/2
 if(v?.version===data.version)return
 if(v?.phaseId!==data.phaseId){
  sound(data.phase==='awards'?'crack':data.phase==='reveal'?'coin':'gong')
  if(data.phase==='reveal'&&data.result){const prev=v;v=data;speakQuote(quoteText(data.result));v=prev}
  else stopSpeak()
 }
 const redraw=v?.phaseId!==data.phaseId||v?.choice!==data.choice||['lobby','awards'].includes(data.phase)
 v=data
 if(redraw)render()
}
async function poll(){
 if(!session||polling||busy)return
 polling=true
 try{await api('/'+session.roomCode+'?playerId='+session.playerId)}
 catch(e){toast(session?'連線中斷，正在重試…':e.message)}
 finally{polling=false}
}
async function copy(s){
 try{await navigator.clipboard.writeText(s);toast('已複製');$('dialog small').textContent='已複製'}
 catch{prompt('請複製連結',s)}
}
document.onclick=async e=>{
 const el=e.target.closest('button')
 if(!el)return
 try{
  ctx??=new AudioContext()
  ctx.resume()
 }catch{}
 if(el.id==='mute'){save('mute',muted=!muted);muteLabel();if(muted)stopSpeak();return}
 if(el.dataset.a?.startsWith('voice-')||el.dataset.a==='replay'){
  const a2=el.dataset.a
  if(a2==='replay'){const keep=voiceMode;voiceMode='all';speakQuote(quoteText(v.result));voiceMode=keep;return}
  if(a2==='voice-test'){const keep=voiceMode;voiceMode='all';speakQuote('讓子彈飛一會兒。');setTimeout(()=>speakQuote('公平！公平！還是他媽的公平！'),3200);setTimeout(()=>speakQuote('翻譯翻譯，什麼叫驚喜！'),7500);setTimeout(()=>voiceMode=keep,13000);return}
  voiceMode=a2.slice(6);save('voiceMode',voiceMode);if($('#name'))save('name',$('#name').value.trim());home();return
 }
 const a=el.dataset.a
 if(a==='close'){save('dismiss',true);$('dialog').close();return}
 if(a==='copy')return copy(location.href)
 if(a==='open'){
  $('dialog small').textContent='若未跳轉，請用右上角選單「在瀏覽器開啟」。'
  if(/Android/i.test(navigator.userAgent))location.href='intent://'+location.host+location.pathname+location.search+'#Intent;scheme='+location.protocol.slice(0,-1)+';action=android.intent.action.VIEW;end'
  else if(/Line\//i.test(navigator.userAgent)){const url=new URL(location.href);url.searchParams.set('openExternalBrowser','1');location.href=url.href}
  else window.open(location.href,'_blank','noopener')
  return
 }
 if(busy)return
 busy=true
 sound('pop')
 try{
  if(a==='share'){
   const me=v.players.find(p=>p.id===v.me)
   const text=v.phase==='awards'?`我在鵝城年夜飯賺了 ${me.score} 兩，獲封「${me.title}」！`:'來鵝城吃年夜飯！房碼 '+v.roomCode
   const url=location.origin+(v.phase==='awards'?'/':'/?room='+v.roomCode)
   if(navigator.share)await navigator.share({text,url}).catch(err=>{if(err.name!=='AbortError')return copy(text+' '+url)})
   else await copy(text+' '+url)
  }else if(!v){
   const name=$('#name').value.trim(),code=$('#code').value.trim().toUpperCase()
   if(a==='join'&&!/^[A-Z2-9]{4}$/.test(code))throw Error('請輸入四碼房號')
   save('name',name)
   await api(a==='join'?'/'+code+'/join':'',{name,solo:a==='solo'})
  }else{
   if(Number.isInteger(+a)&&v.choice!=null)return
   await api('/'+session.roomCode+'/action',{playerId:session.playerId,phaseId:v.phaseId,type:Number.isInteger(+a)?v.phase:['quick','full'].includes(a)?'mode':a,index:+a,quick:a==='quick'})
  }
 }catch(err){toast(err.message)}finally{busy=false}
}
if(session&&(!invite||invite===session.roomCode)){main.textContent='正在回到飯桌…';poll()}else{session=null;home()}
setInterval(poll,1000)
if(/Line\/|FBAN|FBAV|Instagram|MicroMessenger|; wv/i.test(navigator.userAgent)&&!read('dismiss'))$('dialog').showModal()

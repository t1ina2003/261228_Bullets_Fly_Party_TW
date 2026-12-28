import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const read=name=>readFileSync(new URL(name,import.meta.url),'utf8')
const assets=Object.fromEntries(['index.html','style.css','app.js'].map((file,i)=>['/'+file,[read(file),['text/html','text/css','text/javascript'][i]]]))
const source=read('worker.js').replace('const asset=env.assets?.[',()=> 'const asset='+JSON.stringify(assets)+'[')
const files={'worker.js':source,'data.js':read('data.js')}
async function upload(){
 const name='bullets-fly-party'
 const root='/accounts/'+accountId
 const ns=root+'/storage/kv/namespaces'
 const api=(method,path,body,query)=>cloudflare.request({method,path,body,query})
 let namespace
 for(let page=1;;page++){
  const {result}=await api('GET',ns,undefined,{page,per_page:100})
  namespace=result.find(x=>x.title===name)
  if(namespace||result.length<100)break
 }
 if(!namespace)namespace=(await api('POST',ns,{title:name})).result
 const scripts=root+'/workers/scripts'
 const current=(await api('GET',scripts)).result.find(x=>x.id===name)
 const metadata={
  main_module:'worker.js',compatibility_date:'2025-06-01',
  bindings:[{type:'kv_namespace',name:'GAME_KV',namespace_id:namespace.id},
   {type:'durable_object_namespace',name:'ROOMS',class_name:'Room'}]
 }
 if(!current?.migration_tag)metadata.migrations={new_tag:'v1',steps:[{new_sqlite_classes:['Room']}]}
 else if(current.migration_tag!=='v1')throw Error('請先核對既有 Durable Object migration')
 const form=new FormData()
 form.append('metadata',new Blob([JSON.stringify(metadata)],{type:'application/json'}))
 for(const [file,text] of Object.entries(files))form.append(file,new Blob([text],{type:'application/javascript+module'}),file)
 const path=scripts+'/'+name
 await api('PUT',path,form)
 await api('POST',path+'/subdomain',{enabled:true})
 return {name,namespace:namespace.id}
}
const code='async () => {const files='+JSON.stringify(files)+';return ('+upload.toString()+')()}'
if(process.argv.includes('--check')){
 new Function('return '+code)
 const moduleURL=text=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64')
 const bundle=await import(moduleURL(source.replace('./data.js',moduleURL(files['data.js']))))
 for(const [path,[content]] of Object.entries(assets)){
  const res=await bundle.default.fetch(new Request('https://offline'+path),{})
  if(await res.text()!==content)throw Error(path)
 }
 if(!source.includes(JSON.stringify(assets)))throw Error('靜態資源未嵌入')
 console.log('PASS · 離線封裝',Object.keys(files),Object.keys(assets))
}else{
 execFileSync('/opt/hatch/bin/cloudflare',['execute','--arguments-json',JSON.stringify({code,...process.env.CLOUDFLARE_ACCOUNT_ID?{account_id:process.env.CLOUDFLARE_ACCOUNT_ID}:{}})],{stdio:'inherit'})
}

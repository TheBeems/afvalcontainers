import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {Ledger} from '../../worker/ledger.js'
import {handle} from '../../worker/request.js'
function fixture(limit=25000000){
 const db=new DatabaseSync(':memory:')
 const storage={transactionSync:fn=>fn(),sql:{exec:(s,...p)=>({toArray:()=>db.prepare(s).all(...p)})}}
 return {storage,db:new Ledger(storage,limit)}
}
const job=(n,v='visitor',ip='ip')=>({token:String(n),visitor:v,ip,held:10000})
const time=Date.parse('2027-01-31T22:59:58Z')
test('Budget blijft bij herstart, maandwisseling en onbekend verbruik intact',()=>{
 const {db,storage}=fixture(15000)
 assert.equal(db.reserve(job(1),time),200)
 const copy=new Ledger(storage,15000)
 assert.equal(copy.reserve(job(2,'b'),time+4000),503)
 copy.settle('1',1000,true,time+5000)
 copy.settle('1',0,true,time+5001)
 assert.equal(copy.reserve(job(2,'b'),time+6000),200)
 copy.settle('2',null,false,time+7000)
 copy.purge(time+90000000)
 assert.equal(copy.stats(time).spent,11000)
 assert.equal(copy.stats(time).attempts24h,0)
})
test('Herhaling, gelijktijdigheid, IP en bezoeker',()=>{
 const {db}=fixture()
 for(let i=0;i<5;i++)assert.equal(db.reserve(job(i,String(i)),time),200)
 assert.equal(db.reserve(job(6,'6'),time),429)
 assert.equal(db.reserve(job(7,'0'),time),429)
 for(let i=0;i<5;i++)db.settle(String(i),100,true,time)
 assert.equal(db.reserve(job(1,'other'),time),429)
 for(let i=5;i<30;i++){
 assert.equal(db.reserve(job(i,String(i%6)),time),200)
 db.settle(String(i),100,true,time)
 }
 assert.equal(db.reserve(job(31,'b'),time),429)
 assert.equal(db.reserve(job(32,'1','other'),time),429)
 assert.equal(db.reserve(job(33,'1'),time+3600001),200)
})
test('500 aanvragen, hele site en daggrens',()=>{
 const {db}=fixture()
 for(let i=0;i<500;i++){
 const t=time+Math.floor(i/150)*3600001
 assert.equal(db.reserve(job(i,String(i),String(i)),t),200)
 db.settle(String(i),4500,true,t)
 if(i===149)assert.equal(db.reserve(job(901,'a'),t),429)
 }
 assert.equal(db.reserve(job(502,'a'),time+20000000),429)
 assert.equal(db.reserve(job(502,'a'),time+86400000),200)
})
test('Worker valideert Turnstile en stuurt uitsluitend verhaal en codes',async t=>{
 t.mock.timers.enable({apis:['Date'],now:time})
 const origin='https://example.org'
 const data={ids:['WH34'],story:'Stoep',token:'test',visitor:crypto.randomUUID()}
 const {db}=fixture()
 const env={ORIGIN:origin,ENABLED:'yes',MODE:'production',OPENAI_API_KEY:'fake',HASH_SECRET:'fake',TURNSTILE_SECRET:'fake',CAMPAIGN:{getByName:()=>({reserve:j=>db.reserve(j,time),settle:(...p)=>db.settle(...p,time)})}}
 const request=(extra={},site=origin)=>handle(new Request('https://example.workers.dev/api/bezwaar',{method:'POST',headers:{origin:site,'content-type':'application/json','CF-Connecting-IP':'127.0.0.1'},body:JSON.stringify({...data,...extra})}),env)
 let valid=false,calls=0,api
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
 if(url.includes('siteverify'))return Response.json({hostname:valid?'example.org':'wrong',success:true,action:'bezwaar'})
 calls++
 api=JSON.parse(opts.body)
 return Response.json({status:'completed',usage:{input_tokens:1500,output_tokens:750},output:[{type:'message',content:[{type:'output_text',text:'Stoep'}]}]})
 })
 for(const extra of [{ids:['WH03']},{ids:['WH34','WH34']},{token:''},{story:'a'.repeat(6001)},{address:'x'}])assert.equal((await request(extra)).status,400)
 assert.equal((await request({story:'a'.repeat(34000)})).status,413)
 assert.equal((await request({},'https://other.org')).status,403)
 assert.equal((await request()).status,403)
 valid=true
 const responses=await Promise.all([request(),request()])
 assert.deepEqual(responses.map(r=>r.status).sort(),[200,429])
 assert.equal(calls,1)
 assert.equal(api.store,false)
 assert.deepEqual(JSON.parse(api.input),{locaties:['WH34'],toelichting:'Stoep'})
 assert.equal(db.stats(time).spent,4500)
 env.ENABLED='no'
 assert.equal((await request()).status,503)
 env.ENABLED='yes'
 env.CAMPAIGN=null
 assert.equal((await request()).status,503)
 t.mock.timers.setTime(Date.parse('2027-02-02T23:00:00Z'))
 assert.equal((await request()).status,410)
 assert.equal(calls,1)
})

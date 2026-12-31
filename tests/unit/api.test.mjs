import { test } from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHandler} from '../../scripts/objection-api.mjs';

test('only selected codes and resident text reach Responses, fail closed on bad input',async t=>{
  const requests=[];
  let token;
  const handler=createHandler({getKey:()=>token,now:()=>Date.parse('2027-01-12'),request:async(url,options)=>{
    requests.push(JSON.parse(options.body));
    return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:requests.length===3?'De stoep is smal.':'Ik maak bezwaar tegen WH34.'}]}]})
  }});
  const server=createServer(handler);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const origin='http://127.0.0.1:'+server.address().port;
  const payload={ids:['WH34'],story:'De stoep is smal.'};
  const send=(body,site=origin)=>fetch(origin+'/api/bezwaar',{method:'POST',headers:{origin:site,'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await send(payload)).status,503);
  token='test-only';
  assert.equal((await send(payload,'https://example.org')).status,403);
  assert.equal((await send({...payload,address:'Privé'})).status,400);
  assert.equal((await send({...payload,ids:['WH03']})).status,400);
  assert.equal((await send({...payload,story:'a'.repeat(6100)})).status,400);
  assert.equal((await (await send(payload)).json()).text,'Ik maak bezwaar tegen WH34.');
  assert.equal(requests.length,1);
  assert.equal(requests[0].store,false);
  assert.deepEqual(JSON.parse(requests[0].input),{locaties:['WH34'],toelichting:payload.story});
  assert.equal((await send({...payload,ids:['WH18']})).status,502);
  assert.equal((await (await send(payload)).json()).text,'Locatie WH34\n\nDe stoep is smal.');await send(payload);
  assert.equal((await send(payload)).status,429);
});


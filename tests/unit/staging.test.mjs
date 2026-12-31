import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SignJWT, generateKeyPair } from 'jose';
import { staging } from '../../worker/staging.js';

test('Cloudflare Access protects static files and API before any data is served', async () => {
  const {privateKey, publicKey} = await generateKeyPair('RS256');
  const origin = 'https://wh-bezwaar-staging.test.workers.dev';
  const env = {MODE:'staging', ORIGIN:origin, ACCESS_AUD:'test',
    ACCESS_ISSUER:'https://example.cloudflareaccess.com',TEST_EMAIL:'tester@example.org',
    ASSETS:{fetch(req){
      assert.equal(req.headers.has('cookie'),false);
      assert.equal(req.headers.has('cf-access-jwt-assertion'),false);
      return new Response('ok');
    }}};
  const sign=(email=env.TEST_EMAIL,aud='test',exp='5m')=>new SignJWT({email})
    .setSubject('tester').setIssuer(env.ACCESS_ISSUER).setAudience(aud)
    .setProtectedHeader({alg:'RS256'}).setExpirationTime(exp).sign(privateKey);
  const get=(jwt,path='/bezwaar/wh34/')=>staging(new Request(origin+path,{
    headers:{'Cf-Access-Jwt-Assertion':jwt,cookie:'CF_Authorization=test'}}),env,()=>publicKey);
  for(const jwt of ['', 'invalid', await sign('other@example.org'),await sign(undefined,'other'),await sign(undefined,'-1s')]){
    for(const path of ['/','/beheer','/api/bezwaar','/bezwaar/tekeningen.pdf'])
      assert.equal((await get(jwt,path)).status,403);
  }
  const token=await sign();
  const ok=await get(token);
  assert.equal(ok.status,200);
  assert.match(ok.headers.get('cache-control'),/no-store/);
  delete env.TEST_EMAIL;
  assert.equal((await get(token)).status,403);
});

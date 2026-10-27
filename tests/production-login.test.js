const assert = require('assert');
const {createHandler, identityFor} = require('../deployment/production/functions/zdyp_login');
(async()=>{
 assert.match(identityFor('a'), /^zdyp_[A-Za-z0-9_-]{27}$/);
 assert.equal(identityFor('a').length,32);
 assert.notEqual(identityFor('a'),identityFor('b'));
 assert.equal(identityFor('a'),identityFor('a'));
 let verified=false;
 const handler=createHandler({getSecret:()=> 'server-secret', verify:async code=>{assert.equal(code,'fresh-code');verified=true;return 'verified-openid';},sign:async id=>{assert(verified);assert.equal(id,'verified-openid');return 'test-ticket';}});
 assert.equal((await handler({httpMethod:'GET'})).statusCode,405);
 assert.equal((await handler({httpMethod:'POST',body:'{"openid":"forged"}'})).statusCode,400);
 const result=await handler({httpMethod:'POST',body:'{"code":"fresh-code","openid":"forged"}'});
 assert.deepEqual(JSON.parse(result.body),{ticket:'test-ticket'});
 const failed=createHandler({getSecret:()=> 'secret',verify:async()=>{throw Error('sensitive-session-key');}});
 assert(!(await failed({httpMethod:'POST',body:'{"code":"fresh-code"}'})).body.includes('sensitive'));
 const missing=createHandler({getSecret:()=> ''});
 assert.equal((await missing({httpMethod:'POST',body:'{"code":"fresh-code"}'})).statusCode,503);
 console.log('登录接口验证通过：微信身份优先、拒绝伪造身份、限制请求、错误不泄露凭证');
})().catch(e=>{console.error(e);process.exitCode=1;});

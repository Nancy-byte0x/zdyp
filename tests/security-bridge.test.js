const assert=require('assert'),crypto=require('crypto');
const bridge=require('../cloudfunctions/security_callback/bridge');
const key='test-only-'.repeat(8),now=Date.now();
function event(data,secret=key){const body=JSON.stringify(data);return {body,headers:{'X-Zdyp-Review-Signature':crypto.createHmac('sha256',secret).update(body).digest('hex')}};}
const data={appId:'test-app',timestamp:now,traceId:'known-trace',status:'approved'};
assert.deepStrictEqual(bridge.verify(event(data),key,'test-app',now),{traceId:'known-trace',status:'approved'});
for(const [input,secret,app] of [[event(data,'wrong'),key,'test-app'],[event({...data,timestamp:now-300001}),key,'test-app'],[event(data),key,'other-app'],[event({...data,status:'bypass'}),key,'test-app'],[event(data),'','test-app'],[{body:'x',headers:{}},key,'test-app']])assert.throws(()=>bridge.verify(input,secret,app,now));
assert.deepStrictEqual(bridge.verify({...event(data),isBase64Encoded:true,body:Buffer.from(JSON.stringify(data)).toString('base64')},key,'test-app',now),{traceId:'known-trace',status:'approved'});
console.log('security bridge signature, timestamp, app isolation and malformed payload checks passed');

const assert=require('assert'),fs=require('fs'),vm=require('vm');
const source=fs.readFileSync(require.resolve('../deployment/production/runtime/cloud'),'utf8');
let user={};
const sdk={init:()=>({auth:()=>({getUserInfo:()=>user})})};
const sandbox={module:{exports:{}},require:n=>n==='@cloudbase/node-sdk'?sdk:n==='./settings'?{cloudEnv:'fixture-prod-env',appId:'wx0000000000000000'}:n==='./database'?{}:n==='./files'?{}:require(n),process:{env:{}}};
vm.runInNewContext(source,sandbox);
(async()=>{
 const cloud=sandbox.module.exports;let calls=0;
 const handler=async event=>{calls++;await Promise.resolve();return cloud.getWXContext().OPENID};
 for(const identity of [{},{uid:'one',isAnonymous:true,customUserId:'zdyp_'+'a'.repeat(27)},{uid:'one',customUserId:'other_'+'a'.repeat(26)}]){
  user=identity;const r=await cloud.invoke(handler,{OPENID:'forged',uid:'one',owner:'forged'},'kitchen');assert(r.error);
 }
 assert.equal(calls,0);
 user={uid:'one',customUserId:'zdyp_'+'a'.repeat(27)};
 const first=cloud.invoke(handler,{},'kitchen');
 user={uid:'two',customUserId:'zdyp_'+'b'.repeat(27)};
 const second=cloud.invoke(handler,{},'kitchen');
 assert.deepEqual(await Promise.all([first,second]),['zdyp_'+'a'.repeat(27),'zdyp_'+'b'.repeat(27)]);
 assert.equal(cloud.getWXContext().OPENID,undefined);
 console.log('✓ 匿名/其他应用/伪造身份拒绝，并发调用身份隔离');
})().catch(e=>{console.error(e);process.exitCode=1});

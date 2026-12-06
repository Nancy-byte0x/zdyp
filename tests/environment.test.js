const assert = require('assert'), vm = require('vm'), fs = require('fs');
const source = fs.readFileSync(require.resolve('../miniprogram/config'), 'utf8');
for (const version of ['develop','trial','release','unknown']) {
 const ctx = {module:{exports:{}}, require:()=>({development:{cloudEnv:'example-dev-env',provider:'wechat',ready:true},production:{cloudEnv:'example-prod-env',provider:'cloudbase',ready:true}}), wx:{getAccountInfoSync:()=>({miniProgram:{envVersion:version}})}};
 vm.runInNewContext(source,ctx);
 const config=ctx.module.exports;
 assert.equal(config.cloudEnv, ['develop','trial'].includes(version)?'example-dev-env':'example-prod-env');
 assert.equal(config.ready, version!=='unknown');
 assert.equal(config.storageKey('kitchen')==='kitchen',['develop','trial'].includes(version));
 if (version==='unknown') {
  const guard={module:{exports:{}},require:()=>config,wx:{cloud:{callFunction:()=>assert.fail('must not call testing environment')}}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/utils/cloud'),'utf8'),guard);
  assert.throws(()=>guard.module.exports.callFunction({}),/环境配置未完成/);
 }
}
const releaseConfig={ready:true,provider:'cloudbase'};
let productionCalls=0;
const route={module:{exports:{}},require:p=>p==='../config'?releaseConfig:{callFunction:()=>{productionCalls++;}},wx:{cloud:{callFunction:()=>assert.fail('release must not call native test environment')}}};
vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/utils/cloud'),'utf8'),route);
route.module.exports.callFunction({name:'kitchen'});assert.equal(productionCalls,1);
console.log('✓ 开发/体验/正式环境选择、缓存命名及未就绪阻断检查通过');

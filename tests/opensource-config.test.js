const assert=require('assert'),fs=require('fs'),vm=require('vm'),os=require('os'),path=require('path'),cp=require('child_process');
const root=path.resolve(__dirname,'..');
const box={module:{exports:{}},require(){throw Error('Cannot find module settings.local.json')}};
vm.runInNewContext(fs.readFileSync(path.join(root,'miniprogram/settings.js'),'utf8'),box);
assert.equal(box.module.exports.development.ready,false);assert.equal(box.module.exports.production.ready,false);assert.equal(box.module.exports.production.cloudEnv,'');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'zdyp-config-test-'));
try{
 for(const dir of ['scripts','miniprogram','cloudfunctions/kitchen','cloudfunctions/community','cloudfunctions/maintenance','deployment/production/runtime','deployment/production/functions/zdyp_login','deployment/production/functions/zdyp_kitchen','deployment/production/functions/zdyp_community'])fs.mkdirSync(path.join(tmp,dir),{recursive:true});
 for(const file of ['scripts/setup.js','config.example.json','project.config.example.json','deployment/production/cloudbaserc.example.json'])fs.copyFileSync(path.join(root,file),path.join(tmp,file));
 cp.execFileSync(process.execPath,[path.join(tmp,'scripts/setup.js')]);
 const read=f=>JSON.parse(fs.readFileSync(path.join(tmp,f)));
 assert.equal(read('project.config.json').appid,'touristappid');assert.equal(read('miniprogram/settings.local.json').development.ready,false);
 const config=read('config.example.json');config.appId='wx1111111111111111';config.development={cloudEnv:'fixture-dev-env',provider:'wechat',ready:true};
 fs.writeFileSync(path.join(tmp,'config.local.json'),JSON.stringify(config));
 cp.execFileSync(process.execPath,[path.join(tmp,'scripts/setup.js')]);assert.equal(read('project.config.json').appid,'touristappid','setup must not overwrite existing project');
 cp.execFileSync(process.execPath,[path.join(tmp,'scripts/setup.js'),'--refresh']);assert.equal(read('project.config.json').appid,config.appId);assert.equal(read('miniprogram/settings.local.json').development.cloudEnv,'fixture-dev-env');
 console.log('✓ 公开默认配置不连云、初始化幂等、本地覆盖和显式刷新通过');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}

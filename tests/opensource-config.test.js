const assert=require('assert'),fs=require('fs'),vm=require('vm'),os=require('os'),path=require('path'),cp=require('child_process');
const root=path.resolve(__dirname,'..');
const box={module:{exports:{}},require(){throw Error('Cannot find module settings.local.js')}};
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
 const generated=path.join(tmp,'miniprogram/settings.local.js');
 assert.equal(require(generated).development.cloudEnv,'fixture-dev-env');
 const settingsSource=fs.readFileSync(path.join(root,'miniprogram/settings.js'),'utf8');
 const native={module:{exports:{}},require(name){assert(name.endsWith('.js'),'WeChat requires JS modules');return require(generated);}};
 vm.runInNewContext(settingsSource,native);assert.equal(native.module.exports.development.cloudEnv,'fixture-dev-env');
 const missing={module:{exports:{}},require(){throw Error("module 'settings.local.js' is not defined, require args is './settings.local.js'");}};
 vm.runInNewContext(settingsSource,missing);assert.equal(missing.module.exports.development.ready,false);
 assert(cp.execFileSync('git',['check-ignore','miniprogram/settings.local.js'],{cwd:root,encoding:'utf8'}).includes('settings.local.js'));
 console.log('✓ 微信端使用生成的 JS 配置，缺少配置安全降级，本地配置不进入 Git');
 console.log('✓ 公开默认配置不连云、初始化幂等、本地覆盖和显式刷新通过');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}

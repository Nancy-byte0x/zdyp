const fs=require('fs'),os=require('os'),path=require('path'),cp=require('child_process'),assert=require('assert');
const root=path.resolve(__dirname,'..'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'zdyp-build-test-'));
try{
 const target=path.join(tmp,'deployment/production');fs.mkdirSync(path.join(target,'runtime'),{recursive:true});fs.copyFileSync(path.join(root,'deployment/production/build.js'),path.join(target,'build.js'));
 for(const file of ['cloud.js','database.js','files.js','settings.js'])fs.writeFileSync(path.join(target,'runtime',file),'module.exports={};');
 for(const name of ['kitchen','community']){
  const src=path.join(tmp,'cloudfunctions',name),out=path.join(target,'functions','zdyp_'+name);fs.mkdirSync(src,{recursive:true});fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(src,'index.js'),'const cloud=require("wx-server-sdk"); exports.main=async()=>({});');
  fs.writeFileSync(path.join(src,'admins.local.json'),'["development-only-admin"]');fs.writeFileSync(path.join(src,'tcb_custom_login.json'),'{}');
  fs.writeFileSync(path.join(out,'admins.local.json'),'["production-only-admin"]');
 }
 cp.execFileSync(process.execPath,[path.join(target,'build.js')]);
 for(const name of ['kitchen','community']){const out=path.join(target,'functions','zdyp_'+name);assert.equal(fs.readFileSync(path.join(out,'admins.local.json'),'utf8'),'["production-only-admin"]');assert(!fs.existsSync(path.join(out,'tcb_custom_login.json')));assert(fs.readFileSync(path.join(out,'index.js'),'utf8').includes('cloud.invoke'));}
 console.log('✓ 正式构建保留正式管理员，不复制开发本地配置或签名凭证');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}

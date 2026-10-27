const assert=require('assert'),fs=require('fs'),vm=require('vm');
let logins=0,signouts=0,calls=[];
const auth={async signInWithCustomTicket(callback){assert.equal(await callback(),'server-ticket');return {error:null}},async getLoginState(){return {user:{}}},async signOut(){signouts++}};
const app={database:()=>({collection:()=>({doc:()=>({get:async()=>({code:'DATABASE_PERMISSION_DENIED'})})})}),auth:()=>auth,async callFunction(options){calls.push(options);return {result:{fileList:[]}}}};
const sdk={useAdapters(){},init(options){assert.equal(options.env,'production');return app}};
const box={module:{exports:{}},require:n=>n==='../config'?{cloudEnv:'production',loginUrl:'https://login.example'}:n.endsWith('/index')?sdk:{},wx:{login({success}){logins++;success({code:'fresh-code'})},request({url,data,success}){assert.equal(url,'https://login.example');assert.equal(data.code,'fresh-code');success({statusCode:200,data:{ticket:'server-ticket'}})}}};
vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/utils/cloudbase'),'utf8'),box);
(async()=>{
 const cloud=box.module.exports;
 await Promise.all([cloud.callFunction({name:'kitchen',data:{action:'read'}}),cloud.callFunction({name:'community',data:{action:'list'}})]);
 assert.equal(logins,1);assert.equal(calls[0].name,'zdyp_kitchen');assert.equal(calls[1].name,'zdyp_community');
 await assert.rejects(()=>cloud.callFunction({name:'other_app',data:{}}),/未知/);
 await cloud.getTempFileURL({fileList:['cloud://one']});assert.equal(calls[2].data.action,'fileURLs');
 await assert.rejects(()=>cloud.database().collection('kitchens').doc('_privacy_probe').get(),/DATABASE_PERMISSION_DENIED/);
 await cloud.logout();assert.equal(signouts,1);await cloud.login();assert.equal(logins,2);
 console.log('✓ 正式接口路由、单次登录复用、退出重新校验身份、图片服务端授权');
})().catch(e=>{console.error(e);process.exitCode=1});

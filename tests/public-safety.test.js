const assert=require('assert');
(async()=>{
 for(const name of ['kitchen','community']) {
  const check=require('../cloudfunctions/'+name+'/moderation').assertSafePublic;
  let calls=0, images=0, suggest='pass', broken=false;
  const cloud={downloadFile:async()=>({fileContent:Buffer.from('test')}),openapi:{security:{
   msgSecCheck:async()=>{calls++;if(broken)throw Error('network');return {result:{suggest}};},
   imgSecCheck:async()=>{images++;return {errcode:0};}
  }}};
  await assert.rejects(check(cloud,'u',{text:'杀 了 你'}),/敏感词/);
  assert.equal(calls,0);
  await check(cloud,'u',{text:'谢谢分享'});assert.equal(calls,1);
  suggest='review';await assert.rejects(check(cloud,'u',{text:'待复核'}),/未通过/);
  suggest='pass';broken=true;await assert.rejects(check(cloud,'u',{text:'服务故障'}),/尚未保存/);
  broken=false;await check(cloud,'u',{text:'饭友',avatarFile:'cloud://own.png',scene:1});assert.equal(images,1);
  cloud.openapi.security.imgSecCheck=async()=>({errcode:87014});
  await assert.rejects(check(cloud,'u',{text:'饭友',avatarFile:'cloud://own.png'}),/未通过/);
  console.log('✓ '+name+' 敏感词、文字复核、服务故障与违规头像均拦截');
 }
})().catch(e=>{console.error(e);process.exitCode=1});
// Prove both business handlers stop before persistence when moderation rejects.
const fs=require('fs'),vm=require('vm');
let source=fs.readFileSync(require.resolve('./identity.test'),'utf8').split('(async () => {')[0];
source=source.replace('assertSafePublic: async () => {},','assertSafePublic: async () => { throw Error("内容包含敏感词"); },');
vm.runInNewContext(source+`
records.set('zdyp_public_recipes/a',{_id:'a',status:'approved'});
records.set('zdyp_kitchens/'+hash('alice'),{_id:hash('alice'),profile:{nickname:'原昵称',avatarFile:''}});
(async()=>{
 const c=await community({action:'comment',recipeId:'a',text:'拒绝样本',requestId:'blocked'});
 assert(c.error.includes('个人版'));assert(![...records.keys()].some(k=>k.startsWith('zdyp_recipe_comments/')));
 const p=await kitchen({action:'profile',owner:hash('alice'),nickname:'拒绝样本',avatarFile:''});
 assert(p.error.includes('敏感词'));assert.equal(records.get('zdyp_kitchens/'+hash('alice')).profile.nickname,'原昵称');
 console.log('✓ 个人版评论关闭且不入库，资料拦截不覆盖旧资料');
})().catch(e=>{console.error(e);process.exitCode=1});
`,{require:require('module').createRequire(require.resolve('./identity.test')),console,Buffer,process});

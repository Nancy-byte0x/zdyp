const assert=require('assert'),fs=require('fs'),vm=require('vm');
const api=require('../cloudfunctions/community/books');
(async()=>{
 for(const action of ['bookCreate','bookProcess','bookGet','bookList','bookClose','bookDelete','bookFiles']){
  const result=await api.handle(null,null,'alice',{action,id:'legacy'});assert(result.error.includes('个人版'));
 }
 const app=require('../miniprogram/app.json');assert(!app.pages.includes('pages/book/book'));assert(!app.pages.includes('pages/plaza/plaza'));
 let p;vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/pages/home/home'),'utf8'),{Page:v=>p=v,require:()=>({})});
 const share=p.onShareAppMessage();assert.equal(share.path,'/pages/home/home');assert(!share.path.includes('?'));assert.equal(share.imageUrl,'/assets/kitchen.png');
 console.log('✓ 历史在线食谱本全部拒绝，移除公开路由，首页仅分享固定应用卡片');
})().catch(e=>{console.error(e);process.exitCode=1});

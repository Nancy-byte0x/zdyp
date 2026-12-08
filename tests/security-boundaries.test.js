// Real kitchen routes + real moderation + fake provider responses: enforcement, not semantic accuracy.
const assert=require('assert'),fs=require('fs'),vm=require('vm'),crypto=require('crypto'),{create}=require('./helpers/security-db');
const db=create(),hash=s=>crypto.createHash('sha256').update(s).digest('hex');let openid='alice';
const cloud={init(){},database:()=>db,getWXContext:()=>({OPENID:openid}),openapi:{security:{msgSecCheck:async({content})=>({result:{suggest:content.includes('[RISK]')?'risky':content.includes('[REVIEW]')?'review':'pass'}})}}};
const box={exports:{},Buffer,console:{error(){}},require:n=>n==='wx-server-sdk'?cloud:n==='crypto'?crypto:require('../cloudfunctions/kitchen/'+n.slice(2))};
vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/kitchen/index'),'utf8'),box);const api=box.exports.main;
const base={id:'r',title:'鸡蛋饭',servings:1,minutes:10,calories:200,difficulty:'简单',tags:[],ingredients:[{name:'鸡蛋',quantity:1,unit:'个'}],steps:['煎熟'],coverFile:''};
const state=recipes=>({version:2,demo:false,recipes,inventory:[],shopping:[],plans:[],logs:[]});
let revision=0;async function save(recipes){const r=await api({action:'write',owner:hash(openid),revision,state:state(recipes)});assert(!r.error,JSON.stringify(r));assert(!r.conflict);revision=r.revision;}
(async()=>{
 await save([{...base,reviewStatus:'approved',authorId:'victim',originAuthor:{nickname:'伪造来源'}}]);
 let read=await api({action:'read'});assert.equal(read.state.recipes.length,1);assert.equal(read.state.recipes[0].originAuthor,null);
 assert.equal(read.state.recipes[0].reviewStatus,'approved');
 await save([{...base,title:'待审修改[REVIEW]',reviewStatus:'approved'}]);
 read=await api({action:'read'});assert.equal(read.state.recipes[0].title,base.title,'pending edit preserves approved version');
 await save([base,{...base,id:'pending-new',title:'[REVIEW]',reviewStatus:'approved'},{...base,id:'rejected-new',title:'[RISK]',reviewStatus:'approved',mine:false,author:'其他人'}]);
 read=await api({action:'read'});assert.equal(read.state.recipes.length,1,'forged review flags cannot save rejected/pending recipes');
 const exported=await api({action:'authorizeExport',ids:['r']});assert.equal(exported.securityPolicy,'strict-v1');assert.equal(exported.recipes[0].reviewStatus,'approved');
 assert((await api({action:'authorizeExport',ids:['pending-new']})).error);
 openid='bob';assert((await api({action:'authorizeExport',ids:['r']})).error);openid='alice';
 const drafts=require('../cloudfunctions/community/review-drafts');
 const listed=await drafts.handle(cloud,db,openid,{action:'myReviews'});assert(listed.items.some(x=>x.status==='pending'));assert(listed.items.some(x=>x.status==='rejected'));
 const pending=listed.items.find(x=>x.status==='pending');
 await assert.rejects(drafts.handle(cloud,db,'bob',{action:'myReview',id:pending.id}),/无权/);
 await drafts.handle(cloud,db,openid,{action:'withdrawReview',id:pending.id});
 await assert.rejects(drafts.handle(cloud,db,openid,{action:'myReview',id:pending.id}),/撤回/);
 // Export rechecks persisted content, even if an old client or historical record claims approval.
 const kitchen=db.rows.get('zdyp_kitchens/'+hash(openid));kitchen.state.recipes[0].title='[RISK]';kitchen.state.recipes[0].reviewStatus='approved';
 assert((await api({action:'authorizeExport',ids:['r']})).error);
 const validate=require('../cloudfunctions/kitchen/recipe-input').validate;
 assert.throws(()=>validate({...base,difficulty:'任意未审核文本'}));assert.throws(()=>validate({...base,minutes:'文字'}));
 console.log('✓ 真实保存/导出路由拒绝伪造通过标记、拒绝违规新菜、隔离待审修改并保留旧版、禁止跨用户导出/审核记录访问、撤回后不可编辑');
})().catch(e=>{console.error(e);process.exitCode=1});

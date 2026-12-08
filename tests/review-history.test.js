const assert=require('assert'),crypto=require('crypto'),fs=require('fs'),vm=require('vm'),{create}=require('./helpers/security-db');
const db=create(),hash=s=>crypto.createHash('sha256').update(s).digest('hex'),owner=hash('alice');
function seed(id,status,extra={}){db.rows.set('zdyp_kitchens/'+id,{recordType:'recipe_review',ownerHash:owner,sourceId:id,status,createdAt:100,recipe:{title:id},...extra});}
for(let i=0;i<1000;i++)seed('auto-'+i,'approved',{createdAt:10000+i});
for(let i=0;i<52;i++)seed('manual-'+i,'pending',{createdAt:1000+i,automaticPending:false});
seed('rejected','rejected');seed('human-approved','approved',{reviewedAt:10});seed('withdrawn','withdrawn');seed('other-owner','pending',{ownerHash:hash('bob')});
seed('waiting','pending',{automaticPending:true});let transition='processing';
const box={module:{exports:{}},require:n=>n==='crypto'?crypto:n==='./review-files'?{authorized:async()=>new Set()}:n==='./moderation'?{assess:async(_cloud,_db,_openid,r)=>{const row=db.rows.get('zdyp_kitchens/'+r.id);if(transition==='manual'){row.automaticPending=false;}if(transition==='passed'){row.automaticPending=false;row.status='approved';}return {status:row.status,automaticPending:row.automaticPending};}}:require(n)};
vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/community/review-drafts'),'utf8'),box);
(async()=>{
 const api=box.module.exports;
 let r=await api.handle({},db,'alice',{action:'myReviews'});assert.equal(r.items.length,50);assert(r.hasMore);assert(r.automaticProcessing);assert(r.items.every(x=>x.id.startsWith('manual-')),'filter on server before pagination');
 const second=await api.handle({},db,'alice',{action:'myReviews',offset:r.nextOffset});assert.equal(second.items.length,4);assert(!second.hasMore);assert(second.items.some(x=>x.id==='rejected'));assert(second.items.some(x=>x.id==='human-approved'&&x.reviewedByAdmin));assert(!second.items.some(x=>x.id==='waiting'));
 transition='manual';r=await api.handle({},db,'alice',{action:'myReviews',offset:50});assert(r.items.some(x=>x.id==='waiting'));assert(!r.automaticProcessing);
 db.rows.get('zdyp_kitchens/waiting').automaticPending=true;transition='passed';r=await api.handle({},db,'alice',{action:'myReviews',offset:50});assert(!r.items.some(x=>x.id==='waiting'));assert(!r.automaticProcessing);
 console.log('✓ 1000条自动通过记录不影响异常记录分页，仅展示人工待审/拒绝/人工结论，自动图片完成隐藏、疑似转人工及账号隔离通过');
 const wait=require('../miniprogram/utils/recipe-review').waitForResult;let calls=0,pauses=0,active=true;
 const result=await wait({id:'r'},{check:async r=>{calls++;if(calls===1)return {status:'pending',automaticPending:true,recipe:{id:'r',coverFile:'canonical'}};assert.equal(r.coverFile,'canonical');return {status:'approved'};},pause:async()=>pauses++});assert.equal(result.status,'approved');assert.equal(calls,2);assert.equal(pauses,1);
 calls=0;const pending=await wait({id:'r'},{check:async()=>{calls++;return {status:'pending',automaticPending:true};},pause:async()=>{},attempts:2});assert(pending.automaticPending);assert.equal(calls,3);
 calls=0;await wait({},{check:async()=>{calls++;return {status:'pending',automaticPending:false};},pause:async()=>assert.fail('manual review must not poll')});assert.equal(calls,1);
 assert.equal(await wait({},{check:async()=>{active=false;return {status:'approved'};},active:()=>active}),null);
 active=true;assert.equal(await wait({},{check:async()=>{active=false;throw Error('late error');},active:()=>active}),null);
 console.log('✓ 编辑页自动图片检测有界重试、规范图片路径复用、人工待审不轮询、退出/换号后不延迟保存通过');
})().catch(e=>{console.error(e);process.exitCode=1});

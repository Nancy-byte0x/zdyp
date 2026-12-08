// Synthetic provider verdicts validate our enforcement, not WeChat's semantic accuracy.
const assert=require('assert'),crypto=require('crypto'),fs=require('fs'),vm=require('vm'),{create}=require('./helpers/security-db');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),db=create(),files=new Map(),jobs=[];let texts=0;
const cloud={
 uploadFile:async({cloudPath,fileContent})=>{const fileID='cloud://fixture.bucket/'+cloudPath;files.set(fileID,fileContent);return {fileID};},
 downloadFile:async({fileID})=>{if(!files.has(fileID))throw Error('not found');return {fileContent:files.get(fileID)};},
 deleteFile:async({fileList})=>{fileList.forEach(f=>files.delete(f));return {fileList:fileList.map(fileID=>({fileID,status:0}))};},
 getTempFileURL:async({fileList})=>({fileList:fileList.map(fileID=>({fileID,status:files.has(fileID)?0:1,tempFileURL:'https://fixture.invalid/'+encodeURIComponent(fileID)}))}),
 openapi:{security:{
 msgSecCheck:async({content})=>{texts++;if(content.includes('[FAIL]'))throw Error('fixture outage');return {result:{suggest:content.includes('[RISK:')?'risky':content.includes('[REVIEW]')?'review':'pass'}};},
 mediaCheckAsync:async payload=>{assert.equal(payload.version,2);assert.equal(payload.media_type,2);const trace_id='trace-'+(jobs.length+1);jobs.push({trace_id,...payload});return jobs.length===1?{traceId:trace_id}:{trace_id};},imgSecCheck:async()=>({errcode:0})
 }}
};
let m;const box={module:{exports:{}},Buffer,require:n=>n==='crypto'?crypto:n.startsWith('./admins')?[hash('admin')]:require('../cloudfunctions/kitchen/'+n.slice(2))};vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/kitchen/moderation'),'utf8'),box);m=box.module.exports;
const base={id:'recipe',title:'测试家常菜',minutes:10,servings:1,calories:100,difficulty:'简单',tags:[],ingredients:[{name:'鸡蛋',quantity:1,unit:'个'}],steps:['煎熟鸡蛋'],stepImages:[],coverFile:''};
(async()=>{
 const categories=['色情','赌博','毒品','暴恐违法','辱骂威胁','烟草交易','平台政治风险标签'];
 for(const category of categories){const r=await m.assess(cloud,db,'alice',{...base,id:category,note:'[RISK:'+category+']'});assert.equal(r.status,'rejected',category);}
 for(const [field,patch] of Object.entries({title:{title:'[RISK:菜名]'},subtitle:{subtitle:'[RISK:副标题]'},tags:{tags:['[RISK:标签]']},ingredient:{ingredients:[{name:'鸡蛋',quantity:1,unit:'[RISK:单位]'}]},step:{steps:['[RISK:步骤]']},origin:{originAuthor:{nickname:'[RISK:来源]'}}})){
  assert.equal((await m.assess(cloud,db,'alice',{...base,id:'field-'+field,...patch})).status,'rejected',field);
 }
 for(const phrase of ['杀鱼去鳞，剁肉切块','烟熏腊肉配米饭','花雕醉鸡'])assert.equal((await m.assess(cloud,db,'alice',{...base,id:phrase,note:phrase})).status,'approved');
 assert.equal((await m.assess(cloud,db,'alice',{...base,id:'keyword',note:'出售电子烟'})).status,'pending','local keyword hits require context review, not unconditional rejection');
 assert.equal((await m.assess(cloud,db,'alice',{...base,id:'long-risk',note:'正常说明'.repeat(1200)+'[RISK:末尾]'})).status,'rejected','inspect beyond 2000 characters');
 assert.equal((await m.assess(cloud,db,'alice',{...base,id:'failed',note:'[FAIL]'})).status,'pending');
 const owner=hash('alice'),images=Array.from({length:7},(_,i)=>{const file='cloud://fixture.bucket/covers/'+owner+'/old-'+i+'.jpg';files.set(file,Buffer.from('synthetic image '+i));return {coverFile:file};});
 const r={...base,id:'seven-images',steps:Array.from({length:7},(_,i)=>'步骤'+i),stepImages:images};
 const pending=await m.assess(cloud,db,'alice',r);assert.equal(pending.status,'pending');assert.equal(jobs.length,7,'all seven images must be checked');assert(db.rows.get('zdyp_kitchens/'+pending.id).automaticPending);
 const before=texts;
 for(const job of jobs)await require('../cloudfunctions/security_callback/handler').handle(db,{traceId:job.trace_id,status:'approved'},cloud);
 assert.equal((await m.assess(cloud,db,'alice',r)).status,'approved');assert.equal(texts,before,'reuse passed text while reconciling image callbacks');
 const bad='cloud://fixture.bucket/covers/'+owner+'/bad.jpg';files.set(bad,Buffer.from('synthetic unsafe verdict fixture'));
 const badRecipe={...base,id:'bad-photo',coverFile:bad};const staged=await m.assess(cloud,db,'alice',badRecipe);assert.equal(staged.status,'pending');
 const last=jobs[jobs.length-1];await require('../cloudfunctions/security_callback/handler').handle(db,{traceId:last.trace_id,status:'rejected'},cloud);
 assert(!files.has(badRecipe.coverFile));assert.equal((await m.assess(cloud,db,'alice',badRecipe)).status,'rejected');
 await assert.rejects(m.assess(cloud,db,'bob',{...base,id:'foreign',coverFile:r.stepImages[0].coverFile}),/来源/);
 assert((await m.admin(cloud,db,'alice',{action:'reviewList'})).error);
 console.log('✓ 7类模拟风险均拒绝、正常烹饪措辞通过、词库疑似/服务故障隔离、全文末尾检测、7张图片V2回调、违规图片清理、外人图片及普通用户审核拒绝');
})().catch(e=>{console.error(e);process.exitCode=1});

const hash=s=>require('crypto').createHash('sha256').update(s).digest('hex');
async function handle(cloud,db,openid,event){
 const ownerHash=hash(openid);
 if(event.action==='myReviews'){
  const offset=Number(event.offset||0);if(!Number.isInteger(offset)||offset<0||offset>100000)throw Error('审核分页格式不正确');
  // Reconcile hidden image checks so a platform review/failure can become visible.
  const processing=await db.collection('zdyp_kitchens').where({ownerHash,recordType:'recipe_review',status:'pending',automaticPending:true}).limit(50).get();
  let automaticProcessing=processing.data.length===50;
  for(const r of processing.data){
   const checked=await require('./moderation').assess(cloud,db,openid,{...r.recipe,id:r.sourceId},{authorizedFiles:await require('./review-files').authorized(db,openid,r.recipe)});
   if(checked.automaticPending)automaticProcessing=true;
  }
  const _=db.command;
  const filter=_.and([{ownerHash,recordType:'recipe_review'},_.or([
   {status:'rejected'},
   {status:'pending',automaticPending:_.neq(true)},
   {status:'approved',reviewedAt:_.gt(0)},
  ])]);
  const latest=await db.collection('zdyp_kitchens').where(filter).orderBy('createdAt','desc').skip(offset).limit(50).get();
  return {hasMore:latest.data.length===50,nextOffset:offset+latest.data.length,automaticProcessing,items:latest.data.map(r=>({id:r._id,title:r.recipe.title,status:r.status,createdAt:r.createdAt,sourceId:r.sourceId,automaticPending:!!r.automaticPending,reviewedByAdmin:!!r.reviewedAt}))};
 }
 if(typeof event.id!=='string'||!/^review_[a-f0-9]{64}$/.test(event.id))throw Error('审核记录格式不正确');
 const ref=db.collection('zdyp_kitchens').doc(event.id),r=(await ref.get()).data;
 if(!r||r.recordType!=='recipe_review'||r.ownerHash!==ownerHash)throw Error('无权访问该审核记录');
 if(event.action==='withdrawReview'){
  await ref.update({data:{status:'withdrawn',updatedAt:Date.now()}});return {withdrawn:true};
 }
 if(r.status==='withdrawn')throw Error('该审核记录已撤回');
 let previous;
 try{const kitchen=(await db.collection('zdyp_kitchens').doc(ownerHash).get()).data;previous=kitchen&&kitchen.state&&(kitchen.state.recipes||[]).find(x=>x.reviewId===event.id);}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
 return {id:event.id,status:r.status,recipe:{...previous,...r.recipe,id:r.sourceId||(previous&&previous.id)||'',reviewId:event.id,reviewStatus:r.status}};
}
module.exports={handle};

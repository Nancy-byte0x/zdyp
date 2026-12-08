const crypto=require('crypto');const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
async function cleanup(cloud,db,openid,recipe){
 if(!cloud.deleteFile)return;
 const owner=hash(openid);let kitchen;
 try{kitchen=(await db.collection('zdyp_kitchens').doc(owner).get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
 const used=new Set([kitchen&&kitchen.profile&&kitchen.profile.avatarFile,...((kitchen&&kitchen.state&&kitchen.state.recipes)||[]).flatMap(r=>[r.coverFile,...(r.stepImages||[]).map(i=>i.coverFile)])].filter(Boolean));
 const related=await db.collection('zdyp_kitchens').where({ownerHash:owner}).limit(100).get();
 for(const r of related.data||[])if(r.recordType==='recipe_review'&&r.status==='pending')for(const f of [r.recipe.coverFile,...(r.recipe.stepImages||[]).map(i=>i.coverFile)])if(f)used.add(f);
 const remove=[];
 for(const file of [...new Set([recipe.coverFile,...(recipe.stepImages||[]).map(i=>i.coverFile)].filter(Boolean))]){
  if(used.has(file))continue;
  let p;try{p=(await db.collection('zdyp_kitchens').doc('photo_'+hash(file)).get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
  if(p&&p.recordType==='review_photo'&&p.ownerHash===owner&&p.fileID===file&&p.status==='rejected')remove.push(file);
 }
 if(remove.length){await cloud.deleteFile({fileList:remove});for(const file of remove){const ref=db.collection('zdyp_kitchens').doc('photo_'+hash(file));const p=(await ref.get()).data;const {_id,...data}=p;await ref.set({data:{...data,status:'deleted'}});}}
}
module.exports={cleanup};

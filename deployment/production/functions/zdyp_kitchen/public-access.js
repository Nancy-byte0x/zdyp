const crypto=require('crypto');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
async function read(ref){try{return (await ref.get()).data;}catch(e){if(/not.?exist|not.?found|不存在/i.test(e.message||e.errMsg||''))return null;throw e;}}
async function imageApproved(db,file){
 if(!file)return true;
 if(typeof file!=='string'||!file.startsWith('cloud://'))return false;
 const p=await read(db.collection('zdyp_kitchens').doc('photo_'+hash(file)));
 return !!(p&&p.fileID===file&&p.recordType==='review_photo'&&p.status==='approved'&&p.mediaV2Complete&&p.fingerprint&&file.includes('/sealed-'+p.fingerprint+'-'));
}
async function reviewed(db,ownerHash,recipe,reviewId,contentHash){
 if(!reviewId||!contentHash)return false;
 const proof=await read(db.collection('zdyp_kitchens').doc(reviewId));
 if(!proof||proof.recordType!=='recipe_review'||proof.ownerHash!==ownerHash||proof.status!=='approved'||proof.ruleVersion!==require('./sensitive-words.json').version||proof.contentHash!==contentHash)return false;
 const digest=require('./moderation').digest;
 if(digest(proof.recipe)!==contentHash||recipe&&Array.isArray(recipe.steps)&&digest(recipe)!==contentHash)return false;
 return (await Promise.all([proof.recipe.coverFile,...(proof.recipe.stepImages||[]).map(i=>i.coverFile)].filter(Boolean).map(f=>imageApproved(db,f)))).every(Boolean);
}
async function visible(db,record){
 return !!(record&&record.status==='approved'&&record.securityPolicy==='strict-v1'&&record.owner&&await reviewed(db,hash(record.owner),record.recipe,record.reviewId,record.contentHash)&&await imageApproved(db,record.author&&record.author.avatarFile));
}
async function profile(cloud,db,openid,value){
 if(!value||!value.nickname)throw Error('请先完善头像和昵称');
 await require('./moderation').assertSafePublic(cloud,openid,{text:value.nickname,scene:3});
 const photo={coverFile:value.avatarFile||'',stepImages:[]};
 if(photo.coverFile){
  await require('./freeze-photos').freeze(cloud,db,openid,photo,new Set(),'avatars');
  const status=await require('./media-review').queue(cloud,db,openid,photo.coverFile);
  if(!await imageApproved(db,photo.coverFile))throw Error(status==='rejected'||status==='deleted'?'头像安全检测未通过，请更换头像':'头像正在检测或需复核，请稍后重试');
 }
 return {nickname:value.nickname,avatarFile:photo.coverFile};
}
async function reconcile(tx,review,id,status){
 const updates=[];
 const kitchen=await read(tx.collection('zdyp_kitchens').doc(review.ownerHash));
 for(const publicId of (review.publicIds||[]).slice(0,50)){
  const ref=tx.collection('zdyp_public_recipes').doc(publicId),record=await read(ref);
  if(!record||record.status==='withdrawn'||record.reviewId!==id||record.contentHash!==review.contentHash||hash(record.owner)!==review.ownerHash)continue;
  const source=kitchen&&kitchen.state&&kitchen.state.recipes.find(r=>r.id===record.sourceId);
  if(!source||record.sourceDigest&&require('./moderation').digest(source)!==record.sourceDigest)continue;
  updates.push({ref,data:{status,updatedAt:Date.now()}});
 }
 return updates;
}
module.exports={hash,read,imageApproved,reviewed,visible,profile,reconcile};

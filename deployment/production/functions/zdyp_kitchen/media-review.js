const crypto=require('crypto');const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
async function queue(cloud,db,openid,fileID){
 const ref=db.collection('zdyp_kitchens').doc('photo_'+hash(fileID));
 const proof=(await ref.get()).data;
 if(proof.status==='deleted'||proof.status==='rejected')return proof.status;
 if(proof.traceId||proof.mediaV2Complete)return proof.status;
 try{
  if(!cloud.openapi.security.mediaCheckAsync)throw Error('MEDIA_V2_NOT_CONFIGURED');
  const result=await cloud.getTempFileURL({fileList:[fileID]});const url=(result.fileList||[]).find(x=>x.status===0&&x.tempFileURL);
  if(!url)throw Error('MEDIA_URL_NOT_AVAILABLE');
  const job=await cloud.openapi.security.mediaCheckAsync({openid,version:2,scene:3,media_type:2,media_url:url.tempFileURL});
  const traceId=job.trace_id||job.traceId;if(!traceId)throw Error('MEDIA_TRACE_MISSING');
  await db.collection('zdyp_kitchens').doc('media_'+hash(traceId)).set({data:{recordType:'media_review',traceId,fileID,ownerHash:proof.ownerHash,status:'processing',createdAt:Date.now()}});
  return await db.runTransaction(async tx=>{const r=tx.collection('zdyp_kitchens').doc('photo_'+hash(fileID)),current=(await r.get()).data;if(current.mediaV2Complete)return current.status;const {_id,...data}=current;await r.set({data:{...data,traceId,status:'processing'}});return 'processing';});
 }catch(e){const current=(await ref.get()).data;if(current.mediaV2Complete)return current.status;const {_id,...data}=current;await ref.set({data:{...data,status:'pending',mediaError:'异步图片检测尚未完成，需人工复核',mediaErrorCode:String(e.errCode||e.errcode||e.code||(/^[A-Z_]+$/.test(e.message||'')?e.message:'PROVIDER_ERROR')).slice(0,80)}});return 'pending';}
}
module.exports={queue};

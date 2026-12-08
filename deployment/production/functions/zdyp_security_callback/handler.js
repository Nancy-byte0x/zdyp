const crypto=require('crypto');const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
async function handle(db,message,cloud){
 const action=await db.runTransaction(async tx=>{
  const trace=tx.collection('zdyp_kitchens').doc('media_'+hash(message.traceId));let job;try{job=(await trace.get()).data;}catch(e){if(!/not.?exist|not.?found|不存在/i.test(e.message||e.errMsg||''))throw e;}
  if(!job||job.recordType!=='media_review'||job.traceId!==message.traceId)throw Error('UNKNOWN_TRACE');
  const rank={processing:0,approved:1,pending:2,rejected:3};if(job.complete&&rank[message.status]<=rank[job.status])return job.status==='rejected'?{fileID:job.fileID,remove:true}:null;
  const photo=tx.collection('zdyp_kitchens').doc('photo_'+hash(job.fileID)),proof=(await photo.get()).data;
  if(proof&&proof.status==='deleted')return null;
  if(!proof||proof.fileID!==job.fileID||proof.ownerHash!==job.ownerHash)throw Error('INVALID_PHOTO');
  const kitchenRef=tx.collection('zdyp_kitchens').doc(job.ownerHash);let kitchen;
  if(message.status!=='approved')try{kitchen=(await kitchenRef.get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
  if(kitchen&&kitchen.state){const {_id,...rest}=kitchen;let changed=false;const recipes=(kitchen.state.recipes||[]).map(r=>{
    if(r.coverFile===job.fileID||(r.stepImages||[]).some(i=>i.coverFile===job.fileID)){changed=true;return {...r,reviewStatus:message.status};}return r;
  });if(changed)await kitchenRef.set({data:{...rest,state:{...kitchen.state,recipes},revision:(kitchen.revision||0)+1}});}
  const {_id,...data}=proof;await photo.set({data:{...data,status:message.status,mediaV2Complete:true,checkedAt:Date.now()}});
  const {_id:ignored,...rest}=job;await trace.set({data:{...rest,status:message.status,complete:true,completedAt:Date.now()}});
  return {fileID:job.fileID,remove:message.status==='rejected'};
 });
 if(action&&action.remove&&cloud&&cloud.deleteFile){
  const result=await cloud.deleteFile({fileList:[action.fileID]});
  if(result&&result.fileList&&result.fileList.some(f=>f.status!=null&&f.status!==0||f.code&&f.code!=='SUCCESS'))throw Error('DELETE_RETRY');
  const ref=db.collection('zdyp_kitchens').doc('photo_'+hash(action.fileID)),proof=(await ref.get()).data;
  const {_id,...data}=proof;await ref.set({data:{...data,status:'deleted',deletedAt:Date.now()}});
 }
}
module.exports={handle};

const crypto=require('crypto');const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
async function freeze(cloud,db,openid,recipe,authorized=new Set(),folder="covers"){
 const owner=hash(openid),files=[...new Set([recipe.coverFile,...(recipe.stepImages||[]).map(i=>i.coverFile)].filter(Boolean))],mapping=new Map();
 for(const file of files){
  if(!file.startsWith('cloud://')||(!file.includes('/'+folder+'/'+owner+'/')&&!authorized.has(file)))throw Error('图片来源无法验证，请重新上传自己的照片');
  let proof;try{proof=(await db.collection('zdyp_kitchens').doc('photo_'+hash(file)).get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
  if(proof&&proof.recordType==='review_photo'&&proof.fileID===file&&proof.fingerprint&&file.includes('/sealed-'+proof.fingerprint+'-'))continue;
  const bytes=(await cloud.downloadFile({fileID:file})).fileContent;
  if(!bytes||bytes.length>1024*1024)throw Error('图片格式或尺寸不符合审核要求，请重新上传');
  const fingerprint=hash(bytes),aliasId='photo_copy_'+hash(owner+'|'+file+'|'+hash(bytes));
  let alias;try{alias=(await db.collection('zdyp_kitchens').doc(aliasId).get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
  if(alias&&alias.sealedFile){let p;try{p=(await db.collection('zdyp_kitchens').doc('photo_'+hash(alias.sealedFile)).get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}if(p&&p.status!=='deleted'){mapping.set(file,alias.sealedFile);continue;}}
  const ext=bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'png':'jpg';
  const saved=await cloud.uploadFile({cloudPath:folder+'/'+owner+'/sealed-'+fingerprint+'-'+crypto.randomBytes(12).toString('hex')+'.'+ext,fileContent:bytes});
  await db.collection('zdyp_kitchens').doc('photo_'+hash(saved.fileID)).set({data:{recordType:'review_photo',ownerHash:owner,fileID:saved.fileID,fingerprint,status:'pending',ruleVersion:2,createdAt:Date.now()}});
  await db.collection('zdyp_kitchens').doc(aliasId).set({data:{recordType:'photo_copy',ownerHash:owner,sealedFile:saved.fileID,fingerprint,createdAt:Date.now()}});
  mapping.set(file,saved.fileID);
 }
 if(mapping.has(recipe.coverFile))recipe.coverFile=mapping.get(recipe.coverFile);
 if(recipe.stepImages)recipe.stepImages=recipe.stepImages.map(i=>({...i,coverFile:mapping.get(i.coverFile)||i.coverFile||''}));
}
module.exports={freeze};

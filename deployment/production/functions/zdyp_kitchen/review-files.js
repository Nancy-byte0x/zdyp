const crypto=require('crypto');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
async function authorized(db,openid,recipe){
 const files=new Set();const id=recipe.originAuthor&&recipe.originAuthor.publicId;
 if(!id)return files;
 let proof;try{proof=(await db.collection('zdyp_kitchens').doc('collect_'+hash(openid+'|'+id)).get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
 if(proof&&proof.ownerHash===hash(openid)){
  for(const f of proof.files||[])files.add(f);
  try{const source=(await db.collection('zdyp_public_recipes').doc(id).get()).data;if(source&&source.recipe)for(const f of [source.recipe.coverFile,...(source.recipe.stepImages||[]).map(i=>i.coverFile)])if(f)files.add(f);}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
 }
 return files;
}
async function sourceAuthor(db,openid,recipe){
 const id=recipe.originAuthor&&recipe.originAuthor.publicId;
 if(!id)return null;
 const proof=await require('./public-access').read(db.collection('zdyp_kitchens').doc('collect_'+hash(openid+'|'+id)));
 if(!proof||proof.ownerHash!==hash(openid))throw Error('收藏来源无法验证');
 const source=proof.originAuthor || ((await require('./public-access').read(db.collection('zdyp_public_recipes').doc(id)))||{}).author;
 if(!source||!source.nickname)throw Error('原作者信息无法验证');
 return {publicId:id,nickname:source.nickname,avatarFile:source.avatarFile||''};
}
module.exports={authorized,sourceAuthor};

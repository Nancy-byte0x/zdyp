const crypto=require('crypto');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex');
async function get(db,table,id){try{return (await db.collection(table).doc(id).get()).data;}catch(e){if(/not exist|not found|不存在/i.test(e.message||e.errMsg||''))return null;throw e;}}
async function resolve(cloud,db,openid,ids){
 if(!Array.isArray(ids)||ids.length>50||ids.some(f=>typeof f!=='string'||!f.startsWith('cloud://')))throw Error('图片请求格式不正确');
 const environment=cloud.getWXContext&&cloud.getWXContext().ENV;
 if(environment&&ids.some(f=>!f.startsWith('cloud://'+environment+'.')))throw Error('图片请求环境不正确');
 const owner=hash(openid),allowed=new Set(ids.filter(f=>['covers','avatars'].some(folder=>f.includes('/'+folder+'/'+owner+'/'))));
 const kitchen=await get(db,'zdyp_kitchens',owner);
 const recipes=((kitchen&&kitchen.state&&kitchen.state.recipes)||[]).filter(r=>r.mine && r.originAuthor && r.originAuthor.publicId);
 // A stored private copy alone is not an authorization: require server-side collection proof.
 const origins=[...new Set(recipes.filter(r=>[r.coverFile,...(r.stepImages||[]).map(i=>i.coverFile),r.originAuthor.avatarFile].some(f=>ids.includes(f))).map(r=>r.originAuthor.publicId))];
 await Promise.all(origins.map(async id=>{
  const proof=await get(db,'zdyp_kitchens','collect_'+hash(openid+'|'+id));
  if(!proof||proof.ownerHash!==owner)return;
  const source=await get(db,'zdyp_public_recipes',id);
  const files=[...(proof.files||[]),...(source&&source.recipe?[source.recipe.coverFile,...(source.recipe.stepImages||[]).map(i=>i.coverFile),source.author&&source.author.avatarFile]:[])];
  for(const file of files)if(ids.includes(file))allowed.add(file);
 }));
 if(ids.some(f=>!allowed.has(f))){const foods=await db.collection('zdyp_foods').where({imageFile:db.command.in(ids)}).limit(50).get();for(const f of foods.data)if(ids.includes(f.imageFile))allowed.add(f.imageFile);}
 for(const file of [...allowed]){const proof=await get(db,'zdyp_kitchens','photo_'+hash(file));if(proof&&['rejected','deleted'].includes(proof.status))allowed.delete(file);}
 if(!allowed.size)return {files:[]};
 const result=await cloud.getTempFileURL({fileList:[...allowed]});return {files:(result.fileList||[]).filter(f=>f.status===0).map(f=>({fileID:f.fileID,tempFileURL:f.tempFileURL}))};
}
module.exports={resolve};

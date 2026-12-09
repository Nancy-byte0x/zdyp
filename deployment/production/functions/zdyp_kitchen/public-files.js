async function resolve(cloud,db,ids){
 if(!Array.isArray(ids)||ids.length>50||ids.some(f=>typeof f!=='string'||!f.startsWith('cloud://')))throw Error('图片请求格式不正确');
 const environment=cloud.getWXContext&&cloud.getWXContext().ENV;
 if(environment&&ids.some(f=>!f.startsWith('cloud://'+environment+'.')))throw Error('图片请求环境不正确');
 if(!ids.length)return {files:[]};
 const allowed=new Set(),command=db.command;
 const {data}=await db.collection('zdyp_public_recipes').where(command.and([{status:'approved'},command.or([
  {'recipe.coverFile':command.in(ids)},{'recipe.stepImages.coverFile':command.in(ids)},{'author.avatarFile':command.in(ids)},{thumbnailFile:command.in(ids)}
 ])])).limit(50).get();
 for(const record of data){
  if(!await require('./public-access').visible(db,record))continue;
  const files=[record.recipe.coverFile,...(record.recipe.stepImages||[]).map(i=>i.coverFile),record.author&&record.author.avatarFile,record.thumbnailSource===record.recipe.coverFile?record.thumbnailFile:null];
  for(const f of files)if(ids.includes(f))allowed.add(f);
 }
 if(!allowed.size)return {files:[]};
 const result=await cloud.getTempFileURL({fileList:[...allowed].map(fileID=>({fileID,maxAge:300}))});
 return {files:(result.fileList||[]).filter(f=>f.status===0).map(f=>({fileID:f.fileID,tempFileURL:f.tempFileURL}))};
}
module.exports={resolve};

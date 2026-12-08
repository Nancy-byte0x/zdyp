const config=require('../config'),sync=require('./sync');
async function authorize(recipes,progress,cancelled){
 // Offline preview/test projects cannot reach any cloud environment.
 if(!config.cloudEnv)return recipes;
 await sync.sync();
 if(sync.info().kind!=='synced')throw Error('请先完成云端同步，再导出食谱');
 const safe=[];
 for(let i=0;i<recipes.length;i+=5){
  if(cancelled())throw Error('导出已取消');
  progress('核对内容审核 '+Math.min(i+5,recipes.length)+' / '+recipes.length);
  const ids=recipes.slice(i,i+5).map(r=>r.id);
  let result;try{result=await sync.call('authorizeExport',{ids});}catch(e){if(/不支持的操作|未知操作/.test(e.message||''))throw Error('内容审核服务尚未更新，暂不可导出');throw e;}
  if(result.securityPolicy!=='strict-v1')throw Error('内容审核服务版本不匹配，暂不可导出');
  if(!Array.isArray(result.recipes)||result.recipes.length!==ids.length||result.recipes.some((r,j)=>r.id!==ids[j]||r.reviewStatus!=='approved'))throw Error('食谱审核结果不完整，暂不可导出');
  safe.push(...result.recipes);
 }
 return safe;
}
module.exports={authorize};

const cloud = require("./cloud");
async function call(action,data={}) {
  const response=await cloud.callFunction({name:"community",data:{action,...data}});
  if (!response.result || response.result.error) throw Error(response.result && response.result.error || "食谱本暂时无法加载");
  if(response.result.securityPolicy!=="strict-v1")throw Error("企业版食谱本审核服务尚未更新");
  return response.result;
}
module.exports={call};

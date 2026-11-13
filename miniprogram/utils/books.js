const cloud = require("./cloud");
async function call(action,data={}) {
  const response=await cloud.callFunction({name:"community",data:{action,...data}});
  if (!response.result || response.result.error) throw Error(response.result && response.result.error || "食谱本暂时无法加载");
  return response.result;
}
module.exports={call};

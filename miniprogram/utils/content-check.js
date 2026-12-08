async function text(value){
 const result=await require('./sync').call('checkText',{text:value});
 if(!result.safe||result.securityPolicy!=='strict-v1')throw Error('内容审核服务尚未更新，请联系管理员');
}
module.exports={text};

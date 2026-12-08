const crypto=require('crypto');
let app,environment;
async function create(cloud,openid,folder){
 if(!['covers','avatars'].includes(folder))throw Error('图片目录格式不正确');
 const env=cloud.getWXContext().ENV;
 if(!env)throw Error('图片上传环境未确定');
 if(!app||environment!==env){app=require('@cloudbase/node-sdk').init({env});environment=env;}
 const owner=crypto.createHash('sha256').update(openid).digest('hex');
 const cloudPath=folder+'/'+owner+'/photo-'+Date.now()+'-'+crypto.randomBytes(12).toString('hex')+'.jpg';
 const result=await app.getUploadMetadata({cloudPath}),data=result&&result.data;
 if(result.code||!data||!data.url||!data.fileId)throw Error('图片上传授权失败');
 const url=new URL(data.url);
 if(!/^[a-z0-9-]+\.cos\.[a-z0-9-]+\.myqcloud\.com$/i.test(url.hostname)||url.username||url.password||url.port)throw Error('图片上传授权地址无法验证');
 url.protocol='https:';
 return {data:{...data,url:url.href,cloudPath}};
}
module.exports={create};

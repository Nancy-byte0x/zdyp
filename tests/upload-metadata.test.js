const assert=require('assert'),fs=require('fs'),vm=require('vm'),crypto=require('crypto');let path,env;
const sdk={init:o=>{env=o.env;return {getUploadMetadata:async o=>{path=o.cloudPath;return {data:{url:'http://fixture-123.cos.ap-shanghai.myqcloud.com/'+path,fileId:'cloud://fixture/'+path,authorization:'fixture'}}}}}};
const box={module:{exports:{}},URL,require:n=>n==='crypto'?crypto:sdk};vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/kitchen/upload-metadata'),'utf8'),box);
(async()=>{const api=box.module.exports,cloud={getWXContext:()=>({ENV:'fixture'})};
 const r=await api.create(cloud,'alice','covers');assert.equal(env,'fixture');assert(path.startsWith('covers/'+crypto.createHash('sha256').update('alice').digest('hex')+'/photo-'));assert(!path.includes('sealed-'));assert(r.data.url.startsWith('https://'));
 await assert.rejects(api.create(cloud,'alice','../sealed'),/目录/);await assert.rejects(api.create({getWXContext:()=>({})},'alice','covers'),/环境/);
 console.log('✓ 上传授权仅使用可信环境/身份、固定目录及随机临时对象，客户端不能选择密封路径，全程HTTPS通过');
})().catch(e=>{console.error(e);process.exitCode=1});

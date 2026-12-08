const assert=require('assert'),fs=require('fs'),vm=require('vm');
let transport,readError,requestError,serverError='',httpStatus=200,calls=[],size=282986;
const metadata={url:'https://fixture-123.cos.ap-shanghai.myqcloud.com/raw.jpg',fileId:'cloud://fixture/covers/owner/raw.jpg',authorization:'fixture-signature',token:'fixture-token',cosFileId:'fixture-id'};
const wx={cloud:{callFunction:async o=>{calls.push(o);assert(!o.data.data&&!o.data.photoUrl,'photo bytes must never be in function args');if(transport)throw transport;if(serverError)return {result:{error:serverError}};return {result:o.data.action==='uploadMetadata'?{data:metadata}:{fileID:'cloud://fixture/covers/owner/sealed.jpg'}};}},request:o=>{assert(o.url.startsWith('https://'));assert.equal(o.method,'PUT');assert.equal(o.data.byteLength,size);assert.equal(o.header.authorization,'fixture-signature');requestError?o.fail(requestError):o.success({statusCode:httpStatus});},getFileSystemManager:()=>({getFileInfo:o=>o.success({size}),readFile:o=>{assert(!o.encoding,'upload binary rather than base64');readError?o.fail(readError):o.success({data:new ArrayBuffer(size)});}})};
function load(file,dependencies){const box={module:{exports:{}},wx,Map,Set,Uint8Array,require:n=>dependencies[n]||{}};vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/utils/'+file),'utf8'),box);return box.module.exports;}
const cloud=load('cloud',{'../config':{ready:true,provider:'wechat'}}),media=load('media',{'../config':{cloudEnv:'fixture'},'./cloud':cloud});
const upload=()=>cloud.uploadFile({cloudPath:'covers/',filePath:'wxfile://saved.jpg'});
(async()=>{
 const r=await upload();assert(r.fileID.includes('sealed'));assert.deepEqual(calls.map(x=>x.data.action),['uploadMetadata','verifyPhoto']);
 serverError='图片内容安全检测未通过，请更换图片';await assert.rejects(upload(),e=>media.photoError(e)===serverError);
 serverError='';transport={errMsg:'cloud.callFunction:fail errCode: -1'};await assert.rejects(upload(),e=>media.photoError(e).includes('（-1）'));transport=null;
 readError={errMsg:'readFile:fail operation failed'};await assert.rejects(upload(),e=>media.photoError(e)==='本机照片读取失败');readError=null;
 requestError={errMsg:'request:fail url not in domain list'};await assert.rejects(upload(),e=>media.photoError(e).includes('上传域名尚未配置'));requestError=null;
 httpStatus=403;await assert.rejects(upload(),e=>media.photoError(e).includes('HTTP 403'));httpStatus=200;
 size=512001;const before=calls.length;await assert.rejects(upload(),/500KiB/);assert.equal(calls.length,before);
 assert.equal(media.photoError({errMsg:'request:fail timeout',errCode:-2}),'网络连接失败（-2）');
 console.log('✓ HTTPS签名直传、云函数不带照片字节、上传后校验、业务拒绝/错误码/读取/域名/HTTP状态分类及500KiB上限通过');
})().catch(e=>{console.error(e);process.exitCode=1});

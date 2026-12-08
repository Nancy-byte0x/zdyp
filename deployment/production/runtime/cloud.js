const sdk = require('@cloudbase/node-sdk');
const {AsyncLocalStorage} = require('async_hooks');
const {database} = require('./database');
const {ownFile,uploadPath} = require('./files');
const {cloudEnv: ENV, appId: APPID} = require('./settings');
const app = sdk.init({env: ENV});
const context = new AsyncLocalStorage();
const safe = result => {if(result && result.code)throw Error('Cloud request failed');return result;};
let token;
async function wechat(path, payload, multipart) {
  if (!token || token.expires < Date.now()) {
    if (!process.env.WX_APP_SECRET) throw Error('CONTENT_CHECK_NOT_CONFIGURED');
    const response = await fetch('https://api.weixin.qq.com/cgi-bin/stable_token', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant_type:'client_credential',appid:APPID,secret:process.env.WX_APP_SECRET})});
    const result = await response.json();
    if (!result.access_token) throw Error('CONTENT_CHECK_TOKEN_FAILED');
    token = {value:result.access_token,expires:Date.now()+(result.expires_in-120)*1000};
  }
  const response = await fetch('https://api.weixin.qq.com/wxa/'+path+'?access_token='+encodeURIComponent(token.value), {method:'POST',headers:multipart ? undefined : {'Content-Type':'application/json'},body:multipart || JSON.stringify(payload)});
  const result = await response.json();
  if (!response.ok || result.errcode) throw Object.assign(Error('Content check failed'), {errcode:result.errcode});
  return result;
}
async function signedURLs(options) {
  const result = safe(await app.getTempFileURL(options));
  return {...result, fileList: result.fileList.map(f => ({...f,
    status: f.code === "SUCCESS" && f.tempFileURL ? 0 : -1
  }))};
}
module.exports = {
  init() {}, DYNAMIC_CURRENT_ENV: ENV,
  database: () => database(app.database()),
  getWXContext: () => ({OPENID: context.getStore(),ENV}),
  getTempFileURL: signedURLs,
  uploadFile: async ({cloudPath,fileContent}) => safe(await app.uploadFile({cloudPath:"zdyp/"+cloudPath,fileContent})),
  downloadFile: async options => safe(await app.downloadFile(options)),
  deleteFile: async options => safe(await app.deleteFile(options)),
  async invoke(handler, event, kind) {
    if(!ENV || !APPID)return {error:"服务端环境未配置"};
    const user = app.auth().getUserInfo();
    if (!user.uid || user.isAnonymous || !/^zdyp_[A-Za-z0-9_-]{27}$/.test(user.customUserId)) return {error:'请先登录总算有谱'};
    // Caller-supplied OPENID, uid, appId and owner never establish identity.
    return context.run(user.customUserId, async () => {
      if(kind === 'kitchen' && event.action === 'uploadMetadata') {
        try {return safe(await app.getUploadMetadata({cloudPath:uploadPath(event.cloudPath,user.customUserId)}));}
        catch (_) {return {error:'上传授权失败'};}
      }
      if(kind === 'kitchen' && event.action === 'fileURLs') {
        const files=event.fileList;
        if(!Array.isArray(files)||files.length>50||files.some(f=>typeof f!=='string'))return {error:'图片请求不正确'};
        const result=await handler({action:'privateFiles',fileIds:event.fileList});
        return {fileList:(result.files||[]).map(f=>({...f,status:0}))};
      }
      return handler(event);
    });
  },
  openapi: {security: {
    async mediaCheckAsync(payload){
      const result=safe(await app.database().collection('zdyp_identities').doc(context.getStore()).get());
      const record=Array.isArray(result.data)?result.data[0]:result.data;
      if(!record||record.appId!==APPID)throw Error('WECHAT_IDENTITY_NOT_FOUND');
      return wechat('media_check_async',{...payload,openid:record.openid});
    },
    async msgSecCheck(payload) {
      const result = safe(await app.database().collection('zdyp_identities').doc(context.getStore()).get());
      const record = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!record || record.appId !== APPID) throw Error('WECHAT_IDENTITY_NOT_FOUND');
      return wechat('msg_sec_check', {...payload,openid:record.openid});
    },
    async imgSecCheck({media}) {
      const form = new FormData();
      form.append('media', new Blob([media.value],{type:media.contentType}), 'image.jpg');
      return wechat('img_sec_check', null, form);
    }
  }}
};

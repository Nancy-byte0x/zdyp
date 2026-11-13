const config = require('../config');
let app, flight;
function client() {
  if (!app) {
    const sdkModule = require('../vendor/cloudbase/index');
    const adapterModule = require('../vendor/cloudbase/adapter');
    const sdk = sdkModule.default || sdkModule;
    sdk.useAdapters(adapterModule.default || adapterModule);
    app = sdk.init({env:config.cloudEnv});
  }
  return app;
}
async function login() {
  if (flight) return flight;
  flight = (async () => {
    const auth = client().auth({persistence:'local'});
    // Revalidate wx identity at each app session, rather than trusting a previous account's cache.
    const result = await auth.signInWithCustomTicket(async () => {
      const {code} = await new Promise((resolve,reject)=>wx.login({success:resolve,fail:reject}));
      const response = await new Promise((resolve,reject)=>wx.request({url:config.loginUrl,method:'POST',data:{code},success:resolve,fail:reject}));
      if(response.statusCode !== 200 || !response.data || !response.data.ticket) throw Error('登录暂时不可用，请稍后重试');
      return response.data.ticket;
    });
    if(result && result.error) throw Error('云端登录未完成，请重新登录');
    if(!await auth.getLoginState())throw Error('云端登录状态无效');
    return client();
  })();
  try{return await flight;}catch(e){flight=null;throw e;}
}
module.exports = {
  login,
  async logout() {try {if(app)await app.auth().signOut();}finally {flight=null;}},
  async callFunction({name,data}) {
    if(!['kitchen','community'].includes(name))throw Error('未知业务接口');
    return (await login()).callFunction({name:'zdyp_'+name,data});
  },
  async uploadFile(options) {
    const app = await login();
    const response = await app.callFunction({name:'zdyp_kitchen',data:{action:'uploadMetadata',cloudPath:options.cloudPath}});
    const metadata = response.result && response.result.data;
    if(!metadata || !metadata.url || !metadata.fileId)throw Error('图片上传授权失败');
    const buffer = await new Promise((resolve,reject)=>wx.getFileSystemManager().readFile({filePath:options.filePath,success:r=>resolve(r.data),fail:reject}));
    if(buffer.byteLength>1024*1024)throw Error('图片过大，请压缩后上传');
    const uploaded = await new Promise((resolve,reject)=>wx.request({url:metadata.url,method:'PUT',data:buffer,header:{authorization:metadata.authorization,'x-cos-security-token':metadata.token,'x-cos-meta-fileid':metadata.cosFileId,'Content-Type':'application/octet-stream'},success:resolve,fail:reject}));
    if(uploaded.statusCode<200||uploaded.statusCode>=300)throw Error('图片上传失败');
    return {fileID:metadata.fileId};
  },
  async getTempFileURL({fileList}) {
    const response=await (await login()).callFunction({name:'zdyp_kitchen',data:{action:'fileURLs',fileList}});
    if(!response.result || response.result.error)throw Error('图片读取失败');
    return response.result;
  },
  database() {return {collection(name) {
    if(!['kitchens','zdyp_kitchens'].includes(name))throw Error('不允许直接访问业务数据');
    return {doc(id) {return {async get() {const result=await (await login()).database().collection('zdyp_kitchens').doc(id).get(); if(result && result.code)throw Object.assign(Error(result.code),{code:result.code}); return result;}};}};
  }};}
};

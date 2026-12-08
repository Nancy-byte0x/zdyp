const config = require("../config");
function client() {
  if (!config.ready) throw Error(config.setupMessage);
  if (config.provider === "cloudbase") return require("./cloudbase");
  if (!wx.cloud) throw Error("当前微信版本不支持云开发");
  return wx.cloud;
}
module.exports = {
  async logout() { if (config.provider === "cloudbase") await require("./cloudbase").logout(); },
  callFunction(options) { return client().callFunction(options); },
  async uploadFile({cloudPath, filePath}) {
    const folder = cloudPath.split("/")[0];
    if (!["covers","avatars"].includes(folder)) throw Error("未知图片目录");
    const api = client();
    const call = async data => {
      let response;
      try {response=await api.callFunction({name:"kitchen",data});}
      catch(error){if(error&&typeof error==='object')error.uploadStage='cloud';throw error;}
      if (!response.result || response.result.error)
        throw Object.assign(Error(response.result && response.result.error || "上传接口没有返回结果"), {business:true});
      return response.result;
    };
    if(config.provider==='wechat'){
      const fs=wx.getFileSystemManager();
      const size=await new Promise((resolve,reject)=>fs.getFileInfo({filePath,success:r=>resolve(r.size),fail:error=>{if(error&&typeof error==='object')error.uploadStage='read';reject(error);}}));
      if(size>500*1024)throw Object.assign(Error('图片不能超过500KiB'),{business:true});
      const grant=await call({action:'uploadMetadata',folder}),metadata=grant.data;
      if(!metadata||!metadata.url||!metadata.fileId)throw Object.assign(Error('图片上传授权失败'),{business:true});
      const buffer=await new Promise((resolve,reject)=>fs.readFile({filePath,success:r=>resolve(r.data),fail:error=>{if(error&&typeof error==='object')error.uploadStage='read';reject(error);}}));
      if(!buffer||buffer.byteLength>500*1024)throw Object.assign(Error('图片不能超过500KiB'),{business:true});
      let uploaded;
      try{uploaded=await new Promise((resolve,reject)=>wx.request({url:metadata.url,method:'PUT',data:buffer,header:{Signature:metadata.authorization,key:encodeURIComponent(metadata.cloudPath||''),authorization:metadata.authorization,'x-cos-security-token':metadata.token,'x-cos-meta-fileid':metadata.cosFileId,'Content-Type':'application/octet-stream'},success:resolve,fail:reject}));}
      catch(error){if(error&&typeof error==='object')error.uploadStage='upload';throw error;}
      if(uploaded.statusCode<200||uploaded.statusCode>=300)throw Object.assign(Error('图片上传未完成（HTTP '+uploaded.statusCode+'）'),{business:true});
      const result=await call({action:'verifyPhoto',folder,fileID:metadata.fileId});
      if(!result.fileID)throw Error('图片校验没有返回文件编号');
      return {fileID:result.fileID};
    }
    // Upload binary directly; the cloud function verifies the stored bytes.
    const account = require("./auth").info();
    const {owner} = account.loggedIn && /^[a-f0-9]{64}$/.test(account.owner || "")
      ? account : await call({action:"identity"});
    if (!/^[a-f0-9]{64}$/.test(owner)) throw Error("登录身份无效");
    const suffix = (/\.(png|webp|jpeg|jpg)$/i.exec(filePath)||[])[1] || "jpg";
    const path = folder+"/"+owner+"/photo-"+Date.now()+"-"+Math.random().toString(36).slice(2)+"."+suffix.toLowerCase();
    const uploaded = await api.uploadFile({cloudPath:path,filePath});
    const checked = await call({action:"verifyPhoto",fileID:uploaded.fileID,folder});
    if (!checked.fileID) throw Error("图片校验没有返回文件编号");
    return {fileID:checked.fileID};
  },
  getTempFileURL(options) { return client().getTempFileURL(options); },
  database() { return client().database(); },
};

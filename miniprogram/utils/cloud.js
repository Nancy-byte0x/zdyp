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
      const response = await api.callFunction({name:"kitchen",data});
      if (!response.result || response.result.error)
        throw Object.assign(Error(response.result && response.result.error || "上传接口没有返回结果"), {business:true});
      return response.result;
    };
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

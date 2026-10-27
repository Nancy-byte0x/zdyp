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
  uploadFile(options) { return client().uploadFile(options); },
  getTempFileURL(options) { return client().getTempFileURL(options); },
  database() { return client().database(); },
};

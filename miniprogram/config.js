const environments = {
  development: { cloudEnv: "zdyp-d3going40edb34a58", provider: "wechat", ready: true },
  production: { cloudEnv: "zdyp-prod-d0gzusqfpcaf7777a", provider: "cloudbase", ready: true, loginUrl: "https://zdyp-prod-d0gzusqfpcaf7777a-1511411405.ap-shanghai.app.tcloudbase.com/zdyp/login" },
};
let version = "unknown";
if (typeof wx !== "undefined" && typeof wx.getAccountInfoSync === "function") {
  try { version = wx.getAccountInfoSync().miniProgram.envVersion; } catch (e) {}
} else if (typeof process !== "undefined" && process.versions && process.versions.node) {
  version = "develop"; // Local Node tests only; device failures never default to testing.
}
const environment = ["develop", "trial"].includes(version) ? "development" : "production";
const selected = environments[environment];
module.exports = {
  ...selected,
  environment,
  version,
  voiceEnabled: true,
  ready: selected.ready && ["develop", "trial", "release"].includes(version),
  setupMessage: "正式环境尚未配置完成，请完成 CloudBase 登录接入后再使用正式版。",
  storageKey(key) { return environment === "development" ? key : key + "." + selected.cloudEnv; },
};

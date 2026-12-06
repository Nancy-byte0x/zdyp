const environments = require("./settings");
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
  setupMessage: "环境配置未完成，请填写 config.local.json 并运行 npm run config:refresh。",
  storageKey(key) { return environment === "development" ? key : key + "." + selected.cloudEnv; },
};

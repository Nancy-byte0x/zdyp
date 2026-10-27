// 使用前须在此 AppID 的管理后台申请插件。版本号从获准使用的插件详情中确认。
const fs = require("fs"),
  path = require("path");
const version = process.argv[2];
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) {
  console.error("用法：node scripts/enable-voice.js <后台显示的插件版本>");
  process.exit(1);
}
const root = path.join(__dirname, "../miniprogram");
const app = JSON.parse(fs.readFileSync(path.join(root, "app.json")));
app.plugins = {
  ...(app.plugins || {}),
  WechatSI: { version, provider: "wx069ba97219f66d99" },
};
app.permission = {
  ...(app.permission || {}),
  "scope.record": { desc: "将您口述的食材和做法转为文字，便于保存个人食谱" },
};
fs.writeFileSync(
  path.join(root, "app.json"),
  JSON.stringify(app, null, 2) + "\n",
);
const p = path.join(root, "config.js");
fs.writeFileSync(
  p,
  fs
    .readFileSync(p, "utf8")
    .replace("voiceEnabled: false", "voiceEnabled: true"),
);
console.log(
  "语音插件已配置；请在真机验证授权、录音和识别，并配置小程序用户隐私保护指引。",
);

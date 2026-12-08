const fs = require("fs"),
  path = require("path"),
  cp = require("child_process");
const root = path.resolve(__dirname, "../miniprogram");
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    entry.isDirectory() ? walk(p) : files.push(p);
  }
}
walk(root);
for (const f of files) {
  if (f.endsWith(".json")) JSON.parse(fs.readFileSync(f));
  if (f.endsWith(".js")) {
    cp.execFileSync(process.execPath, ["--check", f]);
    const source = fs.readFileSync(f, "utf8");
    for (const match of source.matchAll(/require\(["'](\.[^"']+)["']\)/g)) {
      if (match[1].endsWith(".json")) throw Error("小程序启动模块不能直接 require JSON，请生成 JS 模块：" + f);
      const target = path.resolve(path.dirname(f), match[1]);
      if (!fs.existsSync(target) && !fs.existsSync(target + ".js"))
        throw Error("Missing local module " + match[1] + " from " + f);
    }
  }
}
const app = JSON.parse(fs.readFileSync(path.join(root, "app.json")));
for (const page of app.pages)
  for (const ext of ["js", "json", "wxml", "wxss"])
    if (!fs.existsSync(path.join(root, page + "." + ext)))
      throw Error("Missing " + page + "." + ext);
const bin = [
  process.env.WECHAT_COMPILER_DIR,
  "/Applications/wechatwebdevtools.app/Contents/Resources/app.asar.unpacked/node_modules/wcc-exec",
  "/Applications/wechatwebdevtools.app/Contents/Resources/package.nw/node_modules/wcc-exec",
].find((p) => p && fs.existsSync(p));
if (bin) {
  for (const [compiler, ext] of [
    ["wcc", ".wxml"],
    ["wcsc", ".wxss"],
  ]) {
    const list = files
      .filter((f) => f.endsWith(ext))
      .map((f) => path.relative(root, f));
    cp.execFileSync(path.join(bin, compiler), list, {
      cwd: root,
      stdio: ["ignore", "ignore", "pipe"],
    });
    console.log(compiler + ": " + list.length + " files compiled successfully");
  }
} else console.log("官方编译器未找到：仅完成 JS / JSON / 路由静态检查");
console.log("JS / JSON / page routes OK");

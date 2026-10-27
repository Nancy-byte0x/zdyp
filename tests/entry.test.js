const assert = require("assert"),
  fs = require("fs"),
  vm = require("vm");
let account = { loggedIn: false, checking: true, complete: false, owner: "" },
  reads = 0,
  saves = 0;
const auth = {
  info: () => account,
  avatar: async () => "/avatar",
  login: async () => {},
  save: async (nickname) => {
    saves++;
    account = {
      ...account,
      complete: true,
      profile: { nickname, avatarFile: "cloud://avatar" },
    };
  },
};
let page;
const store = {
  read() {
    reads++;
    return { inventory: [], recipes: [], logs: [], shopping: [] };
  },
};
const context = {
  Page: (o) => (page = o),
  require: (p) =>
    p.endsWith("/merge") ? {empty:()=>({inventory:[],recipes:[],logs:[],shopping:[]})} : p.endsWith("/examples")
      ? { recipes: (state) => state.recipes }
      : p.endsWith("/auth")
        ? auth
        : p.endsWith("/store")
          ? store
          : p.endsWith("/domain")
            ? { eatingDays: () => 0, mealTime: () => ({}) }
            : p.endsWith("/sync")
              ? { info: () => ({ kind: "synced" }) }
              : {},
  setInterval: () => 0,
  clearInterval() {},
};
vm.runInNewContext(
  fs.readFileSync(require.resolve("../miniprogram/pages/home/home"), "utf8"),
  context,
);
const ctx = {
  ...page,
  data: JSON.parse(JSON.stringify(page.data)),
  setData(v) {
    Object.assign(this.data, v);
  },
};
(async () => {
  ctx.refresh();
  assert.equal(reads, 0);
  assert.equal(ctx.data.entryReady, true);
  console.log("✓ 身份未就绪时首页可浏览，不读取私人缓存");
  account = {loggedIn:true,checking:false,complete:false,owner:"alice",profile:null};
  ctx.refresh();
  assert.equal(ctx.data.entryReady,true);
  assert.equal(reads,1);
  const wxml=fs.readFileSync(require.resolve("../miniprogram/pages/home/home.wxml"),"utf8");
  assert(!wxml.includes('class="entry-screen"'));
  assert(wxml.includes('profileGate'));
  console.log("✓ 缺少头像昵称不再遮挡首页，按需授权组件就绪");
  account={loggedIn:false,checking:false,complete:false,owner:"",profile:null};
  ctx.refresh();
  assert.equal(reads,1);
  assert.equal(ctx.data.recipes.length,0);
  console.log("✓ 退出后仍可浏览，私人记录不泄露");
})().catch(e=>{console.error(e);process.exitCode=1});

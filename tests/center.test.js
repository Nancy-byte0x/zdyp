global.wx={};
const assert = require("assert"),
  fs = require("fs"),
  vm = require("vm");
const app = require("../miniprogram/app.json");
assert.equal(app.tabBar.list.length, 5);
assert.equal(app.tabBar.list[4].pagePath, "pages/account/account");
let component,
  ready = true,
  route = "";
vm.runInNewContext(
  fs.readFileSync(
    require.resolve("../miniprogram/custom-tab-bar/index"),
    "utf8",
  ),
  {
    Component: (c) => (component = c),
    require: () => ({ complete: () => ready }),
    wx: { switchTab: (o) => (route = o.url) },
  },
);
const tab = { ...component, data: component.data };
component.methods.switch.call(tab, {
  currentTarget: { dataset: { index: 4 } },
});
assert.equal(route, "/pages/account/account");
ready = false;
component.methods.switch.call(tab, {
  currentTarget: { dataset: { index: 4 } },
});
assert.equal(route, "/pages/account/account");
console.log("✓ 第五个标签进入个人中心，未完成资料也可进入个人中心按需填写");
let legacyNavigate = false;
const context = {
  module: { exports: {} },
  require() {},
  wx: {
    switchTab: (o) => (route = o.url),
    navigateTo: () => (legacyNavigate = true),
  },
};
vm.runInNewContext(
  fs.readFileSync(require.resolve("../miniprogram/utils/ui"), "utf8"),
  context,
);
context.module.exports.go("account");
assert.equal(route, "/pages/account/account");
assert.equal(legacyNavigate, false);
console.log("✓ 旧资料入口使用 switchTab，不再以普通页面打开");
let page, selected;
const state = {
  recipes: [{ mine: true }, { mine: false }],
  inventory: [{}, {}],
  logs: [{}],
};
const account = {
  owner: "a",
  loggedIn: true,
  complete: true,
  profile: { nickname: "饭友" },
};
vm.runInNewContext(
  fs.readFileSync(
    require.resolve("../miniprogram/pages/account/account"),
    "utf8",
  ),
  {
    Page: (p) => (page = p),
    require: (p) => p.endsWith("/personal-page") ? require("../miniprogram/utils/personal-page") :
      p.endsWith("/community")
        ? { adminStatus: async () => ({ isAdmin: false }) }
        : p.endsWith("/auth")
          ? {
              complete: () => true,
              info: () => account,
              avatar: async () => "/avatar",
            }
          : p.endsWith("/store")
            ? { read: () => state, subscribe: () => () => {} }
            : p.endsWith("/sync")
              ? { info: () => ({ text: "已同步" }) }
              : { selectTab: (c, n) => (selected = n) },
    wx: {},
  },
);
const ctx = {
  ...page,
  data: { ...page.data },
  setData(v) {
    Object.assign(this.data, v);
  },
};
ctx.onShow();
assert.equal(selected, 4);
assert.equal(ctx.data.counts.recipes, 1);
assert.equal(ctx.data.counts.inventory, 2);
assert.equal(ctx.data.counts.cooked, 1);
console.log("✓ 个人中心选中状态及当前账号厨房统计正确");

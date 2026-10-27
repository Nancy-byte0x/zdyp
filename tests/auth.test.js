const assert = require("assert"),
  vm = require("vm"),
  fs = require("fs");
const empty = () => ({
  version: 2,
  inventory: [],
  recipes: [],
  shopping: [],
  plans: [],
  logs: [],
});
const storage = {
  "zhongdeng.kitchen.v2": { ...empty(), inventory: [{ id: "secret" }] },
};
const c = {
  module: { exports: {} },
  require: (p) =>
    p === "../config" ? require("../miniprogram/config") : p === "./merge" ? { empty } : p === "./sync" ? { schedule() {} } : {},
  wx: {
    getStorageSync: (k) => storage[k],
    setStorageSync: (k, v) => (storage[k] = v),
  },
};
vm.runInNewContext(
  fs.readFileSync(require.resolve("../miniprogram/utils/store"), "utf8"),
  c,
);
const s = c.module.exports;
s.lock();
assert.equal(s.read().inventory.length, 0);
assert.throws(() => s.write(() => {}), /登录/);
assert.equal(s.readUnsafe().inventory[0].id, "secret");
s.unlock();
assert.equal(s.read().inventory.length, 1);
console.log("✓ 身份验证前隐藏缓存，拒绝写入，验证后恢复");
let released;
const flight = new Promise((r) => (released = r));
let locked = false;
const a = {
  module: { exports: {} },
  require: (p) =>
    p === "./store"
      ? {
          lock() {
            locked = true;
          },
          notify() {},
        }
      : p === "./cloud" ? { async logout() {} } : { settle: () => flight },
  wx: {},
};
vm.runInNewContext(
  fs.readFileSync(require.resolve("../miniprogram/utils/auth"), "utf8"),
  a,
);
(async () => {
  const auth = a.module.exports;
  auth.accept({ owner: "alice", profile: { nickname: "A" } });
  assert.ok(auth.info().loggedIn);
  const exit = auth.logout();
  auth.accept({ owner: "alice", profile: { nickname: "A" } });
  assert.equal(auth.allowed(), false);
  released();
  await exit;
  assert.ok(locked);
  assert.equal(auth.info().loggedIn, false);
  assert.equal(auth.info().profile, null);
  console.log("✓ 退出等待同步完成，迟到响应不恢复登录");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

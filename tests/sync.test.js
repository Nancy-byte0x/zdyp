const assert = require("assert");
const vm = require("vm");
const fs = require("fs");
const merge = require("../miniprogram/utils/merge");
const copy = (x) => JSON.parse(JSON.stringify(x));
const state = () => ({
  ...merge.empty(),
  edited: true,
  inventory: [{ id: "a", name: "番茄", quantity: 2 }],
});
function fixture(options = {}) {
  let local = state(),
    remote = options.remote === undefined ? null : copy(options.remote),
    revision = 1,
    writes = 0;
  const loading = [];
  const storage = {},
    timers = [];
  if (options.base)
    storage["zhongdeng.sync.test"] = {
      owner: options.oldOwner || "owner",
      base: copy(options.base),
    };
  const store = {
    read: () => copy(local),
    replace: (v) => {
      local = copy(v);
    },
    notify: () => {},
  };
  const cloud = {
    database: () => ({
      collection: () => ({
        doc: () => ({
          get: async () => {
            if (options.public) return { data: { probe: true } };
            throw Error("database permission denied");
          },
        }),
      }),
    }),
    callFunction: async ({ data }) => {
      if (data.action === "read")
        return { result: { owner: "owner", state: remote, revision } };
      if (data.action === "write") {
        writes++;
        if (options.reject) throw Error("网络断开");
        if (options.duringWrite) options.duringWrite(local);
        if (options.cas) return { result: { conflict: true } };
        remote = copy(data.state);
        return { result: { revision: ++revision } };
      }
    },
  };
  const context = {
    module: { exports: {} },
    require: (p) =>
      p === "../config"
        ? { cloudEnv: "test", storageKey: (k) => k }
        : p === "./cloud" ? cloud : p === "./merge"
          ? merge
          : p === "./store"
            ? store
            : { promote: async () => {} },
    wx: {
      showLoading: (o) => loading.push(o.title),
      hideLoading: () => loading.push("hidden"),
      cloud,
      getStorageSync: (k) => storage[k],
      setStorageSync: (k, v) => (storage[k] = copy(v)),
    },
    setTimeout: (f) => {
      timers.push(f);
      return timers.length;
    },
    clearTimeout: () => {},
  };
  vm.runInNewContext(
    fs.readFileSync(require.resolve("../miniprogram/utils/sync"), "utf8"),
    context,
  );
  return {
    loading,
    api: context.module.exports,
    storage,
    timers,
    get local() {
      return local;
    },
    get remote() {
      return remote;
    },
    get writes() {
      return writes;
    },
    setLocal: (v) => (local = copy(v)),
  };
}
(async () => {
  let n = 0;
  async function test(name, fn) {
    await fn();
    n++;
    console.log("✓ " + name);
  }
  await test("首次连接将本机厨房迁移到云端并保存同步基线", async () => {
    const f = fixture();
    assert.equal(await f.api.sync(), true);
    assert.equal(f.writes, 1);
    assert.deepEqual(f.remote.inventory, f.local.inventory);
    assert.equal(f.api.info().kind, "synced");
    assert.deepEqual(f.loading, ["加载中", "hidden"]);
  });
  await test("数据库可被客户端读取时阻止上传个人数据", async () => {
    const f = fixture({ public: true });
    await f.api.sync();
    assert.equal(f.writes, 0);
    assert.equal(f.api.info().kind, "error");
  });
  await test("断网写入失败保留本机数据，不误报已同步", async () => {
    const f = fixture({ reject: true });
    const before = copy(f.local);
    await f.api.sync();
    assert.deepEqual(f.local, before);
    assert.equal(f.api.info().kind, "error");
    assert.equal(f.storage["zhongdeng.sync.test"], undefined);
    assert.deepEqual(f.loading, ["加载中", "hidden"]);
  });
  await test("请求期间的新改动保留，并排队再次同步", async () => {
    const f = fixture({
      duringWrite: (s) =>
        s.inventory.push({ id: "b", name: "鸡蛋", quantity: 3 }),
    });
    await f.api.sync();
    assert.equal(f.local.inventory.length, 2);
    assert.equal(f.remote.inventory.length, 1);
    assert.equal(f.api.info().kind, "waiting");
    assert.ok(f.timers.length);
  });
  await test("版本竞争不更新基线，保留本机并重新读取云端", async () => {
    const f = fixture({ cas: true });
    await f.api.sync();
    assert.equal(f.api.info().kind, "waiting");
    assert.equal(f.storage["zhongdeng.sync.test"], undefined);
    assert.equal(f.local.inventory[0].quantity, 2);
  });
  await test("同一食材并发修改需明确选择，选择云端后同步", async () => {
    const base = state(),
      remote = state();
    remote.inventory[0].quantity = 4;
    const f = fixture({ base, remote });
    const local = state();
    local.inventory[0].quantity = 1;
    f.setLocal(local);
    await f.api.sync();
    assert.equal(f.api.info().kind, "conflict");
    assert.equal(f.writes, 0);
    await f.api.sync("remote");
    assert.equal(f.local.inventory[0].quantity, 4);
    assert.equal(f.api.info().kind, "synced");
  });
  await test("切换微信账号隔离旧账号厨房并保留本机备份", async () => {
    const f = fixture({ base: state(), oldOwner: "other" });
    await f.api.sync();
    assert.equal(f.local.inventory.length, 0);
    assert.equal(f.remote.inventory.length, 0);
    assert.ok(
      Object.keys(f.storage).some((k) => k.startsWith("zhongdeng.backup.")),
    );
  });
  console.log(n + " sync tests passed");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

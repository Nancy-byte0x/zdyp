const config = require("../config"),
  combine = require("./merge");
const META = "zhongdeng.sync." + (config.cloudEnv || "local");
let flight = null,
  timer = null,
  again = false,
  conflict = null,
  ready = false;
let status = {
  kind: config.cloudEnv ? "waiting" : "setup",
  text: config.cloudEnv ? "正在连接云厨房" : "云厨房待连接",
};
function store() {
  return require("./store");
}
function setStatus(kind, text) {
  status = { kind, text };
  store().notify();
}
function info() {
  return { ...status, conflicts: conflict ? conflict.conflicts : [] };
}
async function call(action, data = {}) {
  if (!config.cloudEnv || !wx.cloud) throw Error("还没有配置云开发环境");
  const res = await require("./cloud").callFunction({
    name: "kitchen",
    data: { action, ...data },
  });
  if (!res.result || res.result.error)
    throw Error((res.result && res.result.error) || "云厨房没有响应");
  return res.result;
}
function schedule() {
  if (!config.cloudEnv) return;
  again = true;
  clearTimeout(timer);
  timer = setTimeout(() => sync(), 400);
}
function meta() {
  return wx.getStorageSync(META) || {};
}
function backup(state, label) {
  const key = config.storageKey("zhongdeng.backup") + "." + Date.now();
  wx.setStorageSync(key, { label, state });
  return key;
}
async function privateAccess() {
  if (ready) return;
  // The server creates only a non-sensitive probe before any personal state is uploaded.
  try {
    const r = await require("./cloud").database()
      .collection("zdyp_kitchens")
      .doc("_privacy_probe")
      .get();
    if (r && r.data)
      throw Object.assign(
        Error("请把 zdyp_kitchens 数据库权限设为“所有用户不可读写”，再点击同步。"),
        { unsafe: true },
      );
  } catch (e) {
    if (e.unsafe) throw e;
    const message = e.errMsg || e.message || "";
    if (!/permission|permissions|权限|denied|-502003/i.test(message))
      throw Error("暂时无法验证数据库权限，请联网后重试。");
  }
  ready = true;
}
async function run(choice) {
  again = false;
  setStatus("syncing", "正在同步");
  const [remote] = await Promise.all([call("read"), privateAccess()]);
  let m = meta();
  const binding = wx.getStorageSync(META + ".owner");
  if (!m.owner && binding) m.owner = binding;
  let local = store().readUnsafe ? store().readUnsafe() : store().read();
  if (m.owner && m.owner !== remote.owner) {
    backup(local, "切换微信账号前的厨房");
    local = remote.state || combine.empty();
    store().replace(local);
    m = { owner: remote.owner, base: remote.state || combine.empty() };
  }
  if (store().unlock) {
    wx.setStorageSync(META + ".owner", remote.owner);
    store().unlock();
  }
  const auth = require("./auth");
  if (auth.accept) auth.accept(remote);
  // Promote durable local photos before synchronising; never put a temporary local path in the database.
  if (local.recipes.some((r) => r.coverLocal && !r.coverFile)) {
    await require("./media").promote();
    local = store().read();
  }
  const merged = remote.state
    ? combine.merge(m.base || combine.empty(), local, remote.state, choice)
    : { state: local, conflicts: [] };
  if (merged.conflicts.length && !choice) {
    conflict = { ...merged, remote, local };
    setStatus("conflict", "多设备修改待核对");
    return false;
  }
  conflict = null;
  const sent = JSON.parse(JSON.stringify(merged.state));
  let revision = remote.revision;
  if (!remote.state || !combine.same(sent, remote.state)) {
    const result = await call("write", {
      revision,
      state: sent,
      owner: remote.owner,
    });
    if (result.conflict) {
      again = true;
      setStatus("waiting", "云端已更新，正在重新合并");
      return false;
    }
    revision = result.revision;
  }
  // Changes made while a request was in flight remain in the local queue.
  const latest = store().read();
  const reconciled = combine.merge(local, latest, sent);
  wx.setStorageSync(META, {
    owner: remote.owner,
    base: sent,
    revision,
    syncedAt: Date.now(),
  });
  if (reconciled.conflicts.length) {
    conflict = {
      ...reconciled,
      remote: { ...remote, state: sent, revision },
      local: latest,
    };
    setStatus("conflict", "修改待核对");
    return false;
  }
  store().replace(reconciled.state);
  if (!combine.same(reconciled.state, sent)) {
    again = true;
    setStatus("waiting", "还有改动待同步");
  } else setStatus("synced", "已同步到云厨房");
  return true;
}
function sync(choice) {
  const auth = require("./auth");
  if (auth.allowed && !auth.allowed()) return Promise.resolve(false);
  if (!config.cloudEnv) {
    setStatus("setup", "云厨房待连接");
    return Promise.resolve(false);
  }
  if (flight) {
    again = true;
    return flight;
  }
  if (wx.showLoading) wx.showLoading({ title: "加载中", mask: false });
  flight = run(choice)
    .catch((e) => {
      setStatus("error", e.message || "同步未完成，改动已保存在本机");
      return false;
    })
    .finally(() => {
      flight = null;
      if (wx.hideLoading) wx.hideLoading();
      if (status.kind === "conflict" && wx.showActionSheet) showStatus();
      else if (status.kind === "error" && wx.showToast)
        wx.showToast({ title: "加载失败，请检查网络后重试", icon: "none" });
      if (again && !conflict) schedule();
    });
  return flight;
}
function showStatus() {
  if (status.kind === "conflict") {
    wx.showActionSheet({
      itemList: [
        "冲突项保留本机，合并其他改动",
        "冲突项使用云端，合并其他改动",
      ],
      success: (r) => {
        wx.showModal({
          title: "核对多设备修改",
          content:
            info()
              .conflicts.map((c) => c.title)
              .slice(0, 6)
              .join("、") + " 存在不同版本。处理前会在本机保存备份。",
          confirmText: "确认合并",
          success: (m) => {
            if (m.confirm) {
              backup(store().read(), "同步冲突处理前");
              sync(r.tapIndex === 0 ? "local" : "remote");
            }
          },
        });
      },
    });
    return;
  }
  if (status.kind === "setup") {
    wx.showModal({
      title: "云厨房尚未连接",
      content:
        "需要填写云环境 ID 并部署 kitchen 云函数。当前改动保存在本机，连接后会迁移。",
      showCancel: false,
    });
    return;
  }
  if (status.kind === "error") {
    wx.showModal({
      title: "同步还没完成",
      content: status.text,
      confirmText: "重试同步",
      success: (r) => {
        if (r.confirm) sync();
      },
    });
    return;
  }
  sync();
}
async function catalog() {
  if (!config.cloudEnv) return;
  try {
    const res = await call("foods");
    if(Array.isArray(res.countUnits)) {
      require("./domain").setCountRules(res.countUnits);
      wx.setStorageSync(config.storageKey("food.countUnits.v1"),res.countUnits);
    }
    require("./nutrition").set(res.items);
    if(res.meatVisuals)require("./nutrition").setMeatVisuals(res.meatVisuals);
    if(res.produceVisuals)require("./nutrition").setVisuals(res.produceVisuals);
    store().notify();
  } catch (e) {
    /* Keep the sourced, bundled catalogue available offline. */
  }
}
function settle() {
  clearTimeout(timer);
  again = false;
  return flight || Promise.resolve();
}
module.exports = {
  settle,
  sync,
  schedule,
  info,
  showStatus,
  call,
  catalog,
  backup,
};

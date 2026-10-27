function toast(title) {
  wx.showToast({ title, icon: "none" });
}
function go(page, query = "") {
  if (page === "account") return tab("account");
  const navigate = () => wx.navigateTo({ url: "/pages/" + page + "/" + page + query });
  if (page === "editor") {
    const pages = typeof getCurrentPages === "function" ? getCurrentPages() : [];
    return requireProfile(pages[pages.length - 1], navigate);
  }
  navigate();
}
function tab(page) {
  wx.switchTab({ url: "/pages/" + page + "/" + page });
}
function selectTab(ctx, n) {
  if (ctx.getTabBar && ctx.getTabBar())
    ctx.getTabBar().setData({ selected: n });
}
function confirm(title, content, fn) {
  wx.showModal({
    title,
    content,
    confirmColor: "#C96F3B",
    success: (r) => {
      if (r.confirm) {
        try {
          fn();
        } catch (e) {
          toast(e.message);
        }
      }
    },
  });
}
function watch(ctx) {
  if (ctx._unwatch) ctx._unwatch();
  ctx._unwatch = require("./store").subscribe(() => {
    if (ctx.refresh) ctx.refresh();
  });
}
function unwatch(ctx) {
  if (ctx._unwatch) ctx._unwatch();
  ctx._unwatch = null;
}
function requireProfile(ctx, next) {
  if (require("./auth").complete()) { if (next) next(); return true; }
  const gate = ctx && ctx.selectComponent && ctx.selectComponent("#profileGate");
  if (gate) gate.open(next);
  else toast("请进入我的页面完善资料");
  return false;
}
module.exports = { requireProfile, watch, unwatch, toast, go, tab, selectTab, confirm };

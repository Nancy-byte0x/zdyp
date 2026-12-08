const config = require("./config"),
  sync = require("./utils/sync");
App({
  onLaunch() {
    require("./utils/pdf-files").cleanup();
    require("./utils/auth").begin();
    if (!config.ready) {
      wx.showModal({ title: "环境配置未完成", content: config.setupMessage, showCancel: false });
      return;
    }
    if (config.cloudEnv && (config.provider === "cloudbase" || wx.cloud)) {
      if (config.provider === "wechat") wx.cloud.init({ env: config.cloudEnv, traceUser: false });
      this.skipLaunchShow = true;
      require("./utils/auth").login().then(() => sync.catalog());
    }
    if (wx.onNetworkStatusChange)
      wx.onNetworkStatusChange((r) => {
        if (r.isConnected) sync.sync();
      });
  },
  onShow() {
    if (this.skipLaunchShow) { this.skipLaunchShow = false; return; }
    if (config.ready) sync.sync();
  },
});

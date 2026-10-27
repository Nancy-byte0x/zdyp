const config = require("../config");
let current = null;
function create(onText, onState, onError) {
  if (!config.voiceEnabled) return null;
  let manager,
    active = false,
    pending = false,
    stopping = false,
    disposed = false,
    partial = "",
    timer = null;
  const token = { busy: false };
  let releaseTimer = null;
  function release() {
    token.busy = false;
    if (releaseTimer) clearTimeout(releaseTimer);
    releaseTimer = null;
  }
  try {
    manager = requirePlugin("WechatSI").getRecordRecognitionManager();
  } catch (e) {
    onError("语音插件未就绪，请检查插件授权与版本。");
    return null;
  }
  const owns = () => current === token && !disposed;
  function reset() {
    if (timer) clearTimeout(timer);
    timer = null;
    active = false;
    token.busy = false;
    pending = false;
    stopping = false;
    onState(false, "idle");
  }
  function fail(e, terminal = false) {
    if (!owns()) return;
    const shouldStop = active && !stopping && !terminal;
    reset();
    if (shouldStop) {
      try {
        manager.stop();
      } catch (e) {}
    }
    const code = e && (e.retcode || e.errCode || e.errcode || e.code);
    const detail = (e && (e.msg || e.errMsg || e.message)) || "";
    console.warn("WechatSI recording error", code, detail);
    const message = /auth|permission|authorize|权限|拒绝/i.test(detail)
      ? "请允许小程序使用麦克风，再重试。"
      : /network|timeout|网络/i.test(detail)
        ? "语音连接超时，请检查网络后重试。"
        : "语音未能完成，请重试。";
    onError(message + (code !== undefined ? "（错误码 " + code + "）" : ""));
  }
  function bind() {
    current = token;
    manager.onStart = () => {
      if (owns() && active && !stopping) {
        if (timer) clearTimeout(timer);
        timer = null;
        onState(true, "listening");
      }
    };
    manager.onRecognize = (res) => {
      if (owns() && active) partial = res.result || partial;
    };
    manager.onStop = (res) => {
      if (current === token) release();
      if (!owns() || !active) return;
      const result = (res.result || partial || "").trim();
      reset();
      if (result) onText(result);
      else onError("没有听清，请靠近麦克风再说一次。");
    };
    manager.onError = (e) => {
      if (current === token) release();
      if (owns() && (active || pending)) fail(e, true);
    };
  }
  return {
    start() {
      if (disposed || pending || active) return;
      // The plugin shares one recorder across editor pages. Wait for its terminal callback.
      if (current && current !== token && current.busy) {
        onError("上一段录音正在结束，请稍后再试。");
        return;
      }
      bind();
      pending = true;
      partial = "";
      onState(false, "preparing");
      const authorize = () => {
        if (!owns() || !pending) return;
        wx.authorize({
          scope: "scope.record",
          success: () => {
            if (!owns() || !pending) return;
            pending = false;
            active = true;
            token.busy = true;
            stopping = false;
            try {
              if (typeof setTimeout === "function")
                timer = setTimeout(() => {
                  if (owns() && active && !stopping) {
                    fail({
                      message: "启动超时，请重试",
                      code: "START_TIMEOUT",
                    });
                  }
                }, 15000);
              manager.start({ duration: 60000, lang: "zh_CN" });
            } catch (e) {
              fail(e);
            }
          },
          fail: (e) => {
            if (!owns() || !pending) return;
            reset();
            onError("请在小程序设置中允许麦克风权限后重试。");
            if (wx.showModal)
              wx.showModal({
                title: "需要麦克风权限",
                content: "允许录音后，才能把做法转成文字。",
                confirmText: "去设置",
                success: (r) => {
                  if (r.confirm) wx.openSetting({});
                },
              });
          },
        });
      };
      if (wx.requirePrivacyAuthorize)
        wx.requirePrivacyAuthorize({
          success: authorize,
          fail: (e) => {
            if (owns()) {
              reset();
              onError("请先同意隐私授权，再开始录音。");
            }
          },
        });
      else authorize();
    },
    stop() {
      if (!owns()) return;
      if (pending) {
        reset();
        return;
      }
      if (active && !stopping) {
        if (timer) clearTimeout(timer);
        stopping = true;
        onState(true, "processing");
        try {
          manager.stop();
          if (active && typeof setTimeout === "function")
            timer = setTimeout(() => {
              if (owns() && active)
                fail({ message: "识别超时", code: "RESULT_TIMEOUT" });
            }, 20000);
        } catch (e) {
          fail(e);
        }
      }
    },
    destroy() {
      const wasOwner = owns(),
        shouldStop = active && !stopping;
      disposed = true;
      pending = false;
      active = false;
      if (timer) clearTimeout(timer);
      if (wasOwner) {
        // A plugin callback is not guaranteed after page teardown. Bound the drain period.
        if (token.busy && typeof setTimeout === "function")
          releaseTimer = setTimeout(release, 20000);
        // Keep the owner until onStop/onError releases the shared recorder.
        try {
          if (shouldStop) manager.stop();
        } catch (e) { release(); }
      }
    },
  };
}
module.exports = { create };

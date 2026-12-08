const api = require("../../utils/community"),
  ui = require("../../utils/ui");
const personalPage = require("../../utils/personal-page");
Page(personalPage({
  data: { items: [], loading: true, allowed: false, error: "", busy: false },
  async onShow() {
    this.load();
  },
  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const admin = await api.adminStatus();
      if (!admin.isAdmin) {
        this.setData({ allowed: false });
        return;
      }
      const r = await api.reviewList();
      this.setData({ allowed: true, items: r.items });
    } catch (e) {
      this.setData({ error: e.message });
    } finally {
      this.setData({ loading: false });
    }
  },
  preview(e) {
    wx.previewImage({
      current: e.currentTarget.dataset.src,
      urls: e.currentTarget.dataset.urls,
    });
  },
  decide(e) {
    if (this.data.busy) return;
    const item = this.data.items.find(
      (x) => x.id === e.currentTarget.dataset.id,
    );
    if (!item) return;
    const status = e.currentTarget.dataset.status;
    ui.confirm(
      status === "approved" ? "通过这版内容？" : "拒绝这版内容？",
      "审核结论仅适用于当前文字和图片，不对外发布内容。",
      async () => {
        this.setData({ busy: true });
        try {
          await api.reviewDecision(item.id, item.contentHash, status);
          await this.load();
        } catch (e) {
          ui.toast(e.message);
        } finally {
          this.setData({ busy: false });
        }
      },
    );
  },
}));

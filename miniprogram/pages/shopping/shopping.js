const s = require("../../utils/store"),
  ui = require("../../utils/ui");
Page({
  data: { items: [], name: "", quantity: "", unit: "g" },
  onShow() {
    this.refresh();
    ui.watch(this);
  },
  onHide() {
    ui.unwatch(this);
  },
  onUnload() {
    ui.unwatch(this);
  },
  refresh() {
    this.setData({ items: s.read().shopping });
  },
  purchase(e) {
    const item = this.data.items.find(
      (i) => i.id === e.currentTarget.dataset.id,
    );
    ui.confirm(
      "买到了，放入冰箱",
      "将 " +
        item.name +
        " " +
        item.quantity +
        " " +
        item.unit +
        " 入库；存放日期记为今天，默认冷藏，可到冰箱调整。",
      () => {
        s.purchase(item.id);
        this.refresh();
        ui.toast("已放进冰箱");
      },
    );
  },
  remove(e) {
    s.write(
      (state) =>
        (state.shopping = state.shopping.filter(
          (i) => i.id !== e.currentTarget.dataset.id,
        )),
    );
    this.refresh();
  },
  field(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  add() {
    const i = {
      name: this.data.name.trim(),
      quantity: Number(this.data.quantity),
      unit: this.data.unit.trim(),
    };
    if (!i.name || !Number.isFinite(i.quantity) || i.quantity <= 0 || !i.unit)
      return ui.toast("填好食材、数量和单位再添加");
    s.addShopping([i]);
    this.setData({ name: "", quantity: "" });
    this.refresh();
  },
  fridge() {
    ui.tab("fridge");
  },
  copy() {
    if (!this.data.items.length) return;
    wx.setClipboardData({
      data:
        "中登有谱 · 买菜清单\n" +
        this.data.items
          .map((i) => i.name + " " + i.quantity + " " + i.unit)
          .join("\n"),
    });
  },
});

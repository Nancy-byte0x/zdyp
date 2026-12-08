const s = require("../../utils/store"),
  ui = require("../../utils/ui");
const personalPage = require("../../utils/personal-page");
Page(personalPage({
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
    const shopping=s.read().shopping;
    this.setData({seasoningReminder:[...new Set(shopping.flatMap(i=>i.seasoningHints||[]))].join("、"), items: shopping.map(i=>({...i,unit:require("../../utils/domain").foodUnit(i.name,i.unit)})) });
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
        (item.unit==="适量"?"":item.quantity) +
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
  async add() {
    if(this.data.adding)return;
    const i = {
      name: this.data.name.trim(),
      quantity: Number(this.data.quantity),
      unit: this.data.unit.trim(),
    };
    if (!i.name || !Number.isFinite(i.quantity) || i.quantity <= 0 || !i.unit)
      return ui.toast("填好食材、数量和单位再添加");
    this.setData({adding:true});
    try{if(require('../../config').cloudEnv)await require('../../utils/content-check').text(i.name+' '+i.unit);s.addShopping([i]);this.setData({name:'',quantity:''});this.refresh();}catch(e){ui.toast(e.message);}finally{this.setData({adding:false});}
  },
  fridge() {
    ui.tab("fridge");
  },
  copy() {
    if (!this.data.items.length) return;
    wx.setClipboardData({
      data:
        "总算有谱 · 买菜清单\n" +
        this.data.items
          .map((i) => i.name + " " + (i.unit==="适量"?"":i.quantity+" ") + i.unit)
          .join("\n"),
    });
  },
}));

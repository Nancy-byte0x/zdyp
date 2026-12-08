const s = require("../../utils/store"),
  d = require("../../utils/domain"),
  ui = require("../../utils/ui"),
  nutrition = require("../../utils/nutrition");
const personalPage = require("../../utils/personal-page");
Page(personalPage({
  data: {
    shoppingCount: 0,
    categories: ["全部", "蔬果", "肉鲜", "蛋奶", "其他"],
    filter: "全部",
    query: "",
    showForm: false,
    units: [
      "g",
      "kg",
      "个",
      "ml",
      "L",
      "瓣",
      "根",
      "盒",
      "袋",
      "块",
      "把",
      "颗","棵","条","头","朵","只","枚","穗","株",
    ],
    form: {},
    urgent: false,
    today: d.today(),
    zones: ["冷藏", "冷冻"],
  },
  onShow() {
    ui.selectTab(this, 1);
    this.hideTab(!!this.data.showForm);
    this.refresh();
    ui.watch(this);
  },
  onHide() {
    this.hideTab(false);
    ui.unwatch(this);
  },
  onUnload() {
    this.hideTab(false);
    ui.unwatch(this);
  },
  refresh() {
    const state = s.read();
    const all = require("../../utils/examples")
      .inventory(state)
      .map((i) => {
        const days = d.storedDays(i.storedOn),
          food = nutrition.match(i.name);
        return {
          ...i, category:nutrition.category(i.name,i.category), unit:d.foodUnit(i.name,i.unit),
          days,
          art: nutrition.art(i.name, i.category),
          status: i.storedOn
            ? i.storedOn.slice(5).replace("-", "/") + " 放入"
            : "补充存放日期",
          urgent: days !== null && days > 7,
          kcal: food ? food.kcal100g : null,
        };
      });
    const items = all
      .filter(
        (i) =>
          (this.data.filter === "全部" || i.category === this.data.filter) &&
          (!this.data.urgent || i.urgent) &&
          i.name.includes(this.data.query),
      )
      .sort((a, b) =>
        (a.storedOn || "9999").localeCompare(b.storedOn || "9999"),
      );
    this.setData({
      shoppingCount: state.shopping.length,
      hasExamples: all.some((i) => i.example),
      count: all.filter((i) => !i.example).length,
      urgentCount: all.filter((i) => i.urgent).length,
      items,
      chilled: items.filter((i) => i.zone !== "frozen"),
      frozen: items.filter((i) => i.zone === "frozen"),
      foods: nutrition.all(),
      foodNames: nutrition.all().map((f) => f.name),
      catalogCount: nutrition.all().length,
    });
  },
  filter(e) {
    this.setData({ filter: e.currentTarget.dataset.value });
    this.refresh();
  },
  search(e) {
    this.setData({ query: e.detail.value });
    this.refresh();
  },
  urgent() {
    this.setData({ urgent: !this.data.urgent });
    this.refresh();
  },
  hideTab(hidden) {
    const tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setData({ hidden });
  },
  add(e) {
    if (!require("../../utils/auth").complete())
      return ui.requireProfile(this, () => this.add(e));
    this.manualFormUnit=false;
    this.hideTab(true);
    this.setData({
      showForm: true,
      form: {
        name: "",
        quantity: "",
        unit: "g",
        category: "蔬果",
        storedOn: d.today(),
        zone: (e && e.currentTarget.dataset.zone) || "chilled",
      },
      foodInfo: null,
    });
  },
  edit(e) {
    this.manualFormUnit=true;
    if (!require("../../utils/auth").complete())
      return ui.requireProfile(this, () => this.edit(e));
    this.hideTab(true);
    const i = require("../../utils/examples")
      .inventory(s.read())
      .find((i) => i.id === e.currentTarget.dataset.id);
    this.setData({
      showForm: true,
      form: i.example ? { ...i, id: "", example: false } : { ...i },
      "form.category":nutrition.category(i.name,i.category),
      foodInfo: nutrition.match(i.name) || null,
    });
  },
  close() {
    this.hideTab(false);
    this.setData({ showForm: false });
  },
  field(e) {
    this.setData({ ["form." + e.currentTarget.dataset.field]: e.detail.value });
    if (e.currentTarget.dataset.field === "name")
      this.setData({ "form.category":nutrition.category(e.detail.value,this.data.form.category),foodInfo: nutrition.match(e.detail.value) || null, ...(!this.manualFormUnit ? {"form.unit":d.foodUnit(e.detail.value,"")||"g"} : {}) });
  },
  unit(e) {
    this.manualFormUnit=true;
    this.setData({ "form.unit": this.data.units[Number(e.detail.value)] });
  },
  category(e) {
    this.setData({
      "form.category": this.data.categories.slice(1)[Number(e.detail.value)],
    });
  },
  zone(e) {
    this.setData({
      "form.zone": Number(e.detail.value) === 1 ? "frozen" : "chilled",
    });
  },
  pickFood(e) {
    const food = this.data.foods[Number(e.detail.value)];
    this.setData({
      "form.name": food.name,
      ...(!this.manualFormUnit ? {"form.unit":d.foodUnit(food.name,"")||"g"} : {}),
      "form.category": food.category,
      foodInfo: food,
    });
  },
  async save() {
    if(this.data.saving)return;
    const f = {...this.data.form,category:nutrition.category(this.data.form.name,this.data.form.category)};
    const unitWarning = nutrition.unitHint(f);
    if (unitWarning) return ui.toast(unitWarning);
    if (
      !f.name.trim() ||
      !Number.isFinite(Number(f.quantity)) ||
      Number(f.quantity) <= 0
    )
      return ui.toast("请填写食材名和大于 0 的数量");
    if (
      !f.storedOn ||
      !/^\d{4}-\d{2}-\d{2}$/.test(f.storedOn) ||
      f.storedOn > d.today()
    )
      return ui.toast("请选择今天或之前的存放日期");
    this.setData({saving:true});
    try {
      if(require('../../config').cloudEnv)await require('../../utils/content-check').text(f.name+' '+f.unit+' '+f.category);
      if (f.id)
        s.write((state) => {
          const index = state.inventory.findIndex((i) => i.id === f.id);
          if (index >= 0)
            state.inventory[index] = {
              ...f,
              name: d.name(f.name), unit:d.foodUnit(f.name,f.unit),
              quantity: Number(f.quantity),
            };
        });
      else s.addInventory([f]);
      this.close();
      this.refresh();
      ui.toast("食材已放好");
    } catch (e) {
      ui.toast(e.message);
    }finally{this.setData({saving:false});}
  },
  remove() {
    ui.confirm(
      "移出冰箱",
      "移除 " + this.data.form.name + " 这批食材？",
      () => {
        s.write(
          (state) =>
            (state.inventory = state.inventory.filter(
              (i) => i.id !== this.data.form.id,
            )),
        );
        this.close();
        this.refresh();
      },
    );
  },
  voice() {
    ui.go("editor", "?mode=fridge");
  },
  shopping() {
    ui.go("shopping");
  },
  stop() {},
}));

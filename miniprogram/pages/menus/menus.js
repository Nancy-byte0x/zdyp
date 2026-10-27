const s = require("../../utils/store"),
  d = require("../../utils/domain"),
  ui = require("../../utils/ui");
Page({
  data: {
    plans: [],
    recipes: [],
    selected: [],
    name: "",
    date: d.today(),
    showForm: false,
  },
  onLoad(q) {
    this.addId = q.add;
  },
  onShow() {
    this.refresh();
    ui.watch(this);
    if (this.addId) {
      this.setData({ showForm: true, selected: [this.addId] });
      this.addId = null;
      this.updateSelection();
    }
  },
  onHide() {
    ui.unwatch(this);
  },
  onUnload() {
    ui.unwatch(this);
  },
  refresh() {
    const state = s.read();
    this.setData({
      plans: state.plans.map((p) => ({
        ...p,
        titles: p.recipeIds
          .map((id) => state.recipes.find((r) => r.id === id))
          .filter(Boolean)
          .map((r) => r.title)
          .join(" / "),
      })),
      recipes: state.recipes.filter((r) => r.mine || r.id === this.addId),
    });
    this.updateSelection();
  },
  updateSelection() {
    this.setData({
      recipes: this.data.recipes.map((r) => ({
        ...r,
        selected: this.data.selected.includes(r.id),
      })),
    });
  },
  toggle(e) {
    const id = e.currentTarget.dataset.id;
    this.setData({
      selected: this.data.selected.includes(id)
        ? this.data.selected.filter((x) => x !== id)
        : [...this.data.selected, id],
    });
    this.updateSelection();
  },
  field(e) {
    this.setData({ [e.currentTarget.dataset.field]: e.detail.value });
  },
  add() {
    this.setData({ showForm: true, selected: [], name: "", date: d.today() });
    this.updateSelection();
  },
  cancel() {
    this.setData({ showForm: false });
  },
  save() {
    if (!this.data.selected.length) return ui.toast("至少选一道菜吧");
    s.write((state) =>
      state.plans.unshift({
        id: s.id("p"),
        name: this.data.name.trim() || "好好吃饭的一餐",
        date: this.data.date,
        recipeIds: this.data.selected,
      }),
    );
    this.setData({ showForm: false });
    this.refresh();
  },
  buy(e) {
    const p = s.read().plans.find((p) => p.id === e.currentTarget.dataset.id);
    const items = p.recipeIds
      .map((id) => s.recipe(id))
      .filter(Boolean)
      .reduce((acc, r) => acc.concat(d.requirements(r, r.servings)), []);
    const needs = d
      .check(items, s.read().inventory)
      .filter((i) => !i.enough)
      .map((i) => ({ ...i, quantity: i.missing }));
    if (!needs.length) return ui.toast("菜单所需的食材，冰箱里都有");
    s.addShopping(needs);
    ui.go("shopping");
  },
  remove(e) {
    ui.confirm("删除这份菜单", "菜谱本身仍会保留。", () => {
      s.write(
        (state) =>
          (state.plans = state.plans.filter(
            (p) => p.id !== e.currentTarget.dataset.id,
          )),
      );
      this.refresh();
    });
  },
  recipes() {
    ui.tab("recipes");
  },
});

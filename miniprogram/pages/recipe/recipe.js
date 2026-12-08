const s = require("../../utils/store"),
  d = require("../../utils/domain"),
  ui = require("../../utils/ui"),
  media = require("../../utils/media");
const personalPage = require("../../utils/personal-page");
Page(personalPage({
  data: {
    recipe: null,
    servings: 1,
    showCook: false,
    cooking: false,
    completed: false,
    publishing: false,
  },
  async onLoad(query) {
    if(query.publicId){ui.toast('个人版不提供公开食谱访问');return;}
    this.id = query.id;
    const r = this.publicRecipe || s.recipe(this.id);
    if (r) this.setData({ recipe: r, servings: require("../../utils/menus").servings(query.servings,r.servings) });
    else ui.toast("这道食谱暂时找不到了");
    this.sessionId = s.id("cook");
  },
  onShow() {
    if (this.id) this.refresh();
    ui.watch(this);
  },
  onHide() {
    ui.unwatch(this);
  },
  onUnload() {
    ui.unwatch(this);
  },
  previewImage(e) {
    const urls = this.data.recipe.stepViews
      .filter((s) => s.imageSrc)
      .map((s) => s.imageSrc);
    wx.previewImage({ current: e.currentTarget.dataset.src, urls });
  },
  async imageError(e) {
    const fileID = e.currentTarget.dataset.file;
    if (!fileID) return;
    this.imageRetries = this.imageRetries || new Set();
    if (this.imageRetries.has(fileID)) {
      this.setData({ imageLoadFailed: true });
      return;
    }
    this.imageRetries.add(fileID);
    await media.retry(fileID, !!(this.data.recipe.publicId || this.data.recipe.originAuthor));
    this.refresh();
  },
  async retryImages() {
    if (this.retryingImages) return;
    this.retryingImages = true;
    try {
      const r = this.data.recipe;
      const ids = [r.coverFile, ...(r.stepImages || []).map((p) => p.coverFile)].filter(Boolean);
      await Promise.all(ids.map((id) => media.retry(id)));
      this.setData({ imageLoadFailed: false });
      this.refresh();
    } finally { this.retryingImages = false; }
  },
  refresh() {
    const r = this.publicRecipe || s.recipe(this.id);
    if (!r) {
      this.setData({ recipe: null, showCook: false });
      return;
    }
    const {needs,spices} = d.shoppingNeeds([{recipe:r,servings:this.data.servings}],s.read().inventory);
    const viewed = media.view(r);
    const otherAuthor = !r.isOwner && !!(viewed.originAuthor || (!r.mine && r.author && r.author !== "我的家常"));
    this.setData({
      recipe: viewed, mainCount:d.mainCount(r), seasoningReminder:spices.join("、"),
      collected: s.isCollected(r),
      otherAuthor,
      displayAuthor: this.originalAuthor || {
        nickname: (viewed.originAuthor && viewed.originAuthor.nickname) || r.author,
        avatar: viewed.authorAvatar || "/assets/home.png",
      },
      mediaFailed: viewed.coverError || viewed.stepViews.some((p) => p.imageError),
      needs,
      foodNeeds: needs.filter((i) => !require("../../utils/seasonings").isSeasoning(r.ingredients.find((x) => d.name(x.name) === i.name) || i)),
      extraNeeds: r.ingredients.filter((i) => require("../../utils/seasonings").role(i)==="extra").map((i) => ({
        ...i, quantity: i.quantity > 0 ? d.round(i.quantity * this.data.servings / r.servings) : "",
        unit: i.quantity > 0 ? i.unit : "适量",
        enough: i.quantity > 0 ? (needs.find((n) => n.name === d.name(i.name)) || {}).enough : true,
        missing: (needs.find((n) => n.name === d.name(i.name)) || {}).missing,
      })),
      seasoningNeeds: r.ingredients.filter((i) => require("../../utils/seasonings").role(i)==="seasoning").map((i) => ({
        ...i, quantity: i.quantity > 0 ? d.round(i.quantity * this.data.servings / r.servings) : "",
        unit: i.quantity > 0 ? i.unit : "适量",
        enough: i.quantity > 0 ? (needs.find((n) => n.name === d.name(i.name)) || {}).enough : true,
        missing: (needs.find((n) => n.name === d.name(i.name)) || {}).missing,
      })),
      missing: needs.filter((i) => !i.enough).length,
    });
  },
  servings(e) {
    const n = this.data.servings + Number(e.currentTarget.dataset.delta);
    if (n < 1 || n > 20) return;
    this.setData({ servings: n });
    this.refresh();
  },
  start() {
    if (this.data.recipe.example) {
      ui.toast("先保存为自己的食谱，再开始制作");
      this.edit();
      return;
    }
    this.refresh();
    this.setData({ showCook: true });
  },
  close() {
    this.setData({ showCook: false });
  },
  stop() {},
  buy() {
    s.addShopping(
      this.data.needs
        .filter((i) => i.missing > 0)
        .map((i) => ({ ...i, quantity: i.missing })),
      this.data.seasoningNeeds.map(i=>i.name),
    );
    this.setData({ showCook: false });
    ui.go("shopping");
  },
  finish() {
    if (this.data.cooking || this.data.completed) return;
    this.refresh();
    const shortages = this.data.needs.filter((i) => !i.enough)
      .map((i) => i.unit==="适量" ? i.name+"（适量）" : i.name + "还差 " + i.missing + " " + i.unit).join("、");
    ui.confirm(
      "这一餐，做好了吗？",
      (shortages ? "缺少：" + shortages + "。仍确认完成吗？仅扣除冰箱中现有的对应食材，不足部分不扣减。" :
        "确认后会按 " + this.data.servings + " 份食谱扣除食材。") +
        "可在首页撤销最近一次。",
      () => {
        this.setData({ cooking: true });
        try {
          s.cook(this.data.recipe, this.data.servings, this.sessionId);
          this.setData({ completed: true, showCook: false });
          this.refresh();
          ui.toast("好好吃饭，今天也做到了");
        } catch (e) {
          ui.toast(e.message);
        } finally {
          this.setData({ cooking: false });
        }
      },
    );
  },
  again() {
    this.sessionId = s.id("cook");
    this.setData({ completed: false });
    this.start();
  },
  edit() {
    ui.go("editor", "?id=" + this.id);
  },
  async menu() {
    if (this.data.recipe.example) {
      this.edit();
      return;
    }
    const menuId = this.id;
    ui.go("menus", "?add=" + encodeURIComponent(menuId) + "&servings=" + this.data.servings);
  },
  remove() {
    ui.confirm(
      "移出我的食谱",
      this.data.recipe.adapted
        ? "将删除你的改编版本及菜单中的记录，原作者的食谱不受影响。已有制作记录保留。"
        : "会移除个人食谱及菜单中的这道菜；已有制作记录保留。",
      () => {
        s.write((state) => {
          const r = state.recipes.find((r) => r.id === this.id);
          if (!r) return;
          state.recipes = state.recipes.filter((r) => r.id !== this.id);
          state.plans.forEach(p => {
            p.recipeIds = p.recipeIds.filter(id => id !== this.id);
            if(p.servingsByRecipe)delete p.servingsByRecipe[this.id];
          });
        });
        wx.navigateBack();
      },
    );
  },
}));

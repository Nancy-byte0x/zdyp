const s = require("../../utils/store"),
  d = require("../../utils/domain"),
  ui = require("../../utils/ui"),
  api = require("../../utils/community"),
  media = require("../../utils/media");
Page({
  data: {
    recipe: null,
    servings: 1,
    showCook: false,
    cooking: false,
    completed: false,
    publishing: false,
  },
  async onLoad(query) {
    if (query.publicId) {
      this.publicId = query.publicId;
      try {
        this.publicRecipe = await api.get(query.publicId);
        this.id = this.publicRecipe.id;
        this.setData({
          recipe: media.view(this.publicRecipe),
          servings: this.publicRecipe.servings,
        });
        this.sessionId = s.id("cook");
        this.refresh();
      } catch (e) {
        ui.toast(e.message);
      }
      return;
    }
    this.id = query.id;
    const local = s.recipe(this.id);
    if (local && local.originAuthor && local.originAuthor.publicId) {
      api.sourceStatus(local.originAuthor.publicId).then(({ status }) => {
        this.setData({ sourceStatus: status });
      }).catch(() => {});
      api
        .get(local.originAuthor.publicId)
        .then((original) => {
          this.originalAuthor = {
            nickname: original.author,
            avatar: original.authorAvatar || "/assets/home.png",
          };
          this.refresh();
        })
        .catch(() => {});
    }
    const r = this.publicRecipe || s.recipe(this.id);
    if (r) this.setData({ recipe: r, servings: require("../../utils/menus").servings(query.servings,r.servings) });
    else ui.toast("这道食谱暂时找不到了");
    this.sessionId = s.id("cook");
  },
  onShow() {
    if (this.id) this.refresh();
    this.closed=false;
    ui.watch(this);
    this.resolveShare();
  },
  onHide() {
    this.closed=true;
    ui.unwatch(this);
  },
  onUnload() {
    this.closed=true;
    ui.unwatch(this);
  },
  async resolveShare() {
    const r = s.recipe(this.id);
    if (!r || !r.sharedId) return;
    try {
      const published = await api.get(r.sharedId);
      this.shareRecipe = published;
      this.setData({ shareReady: true,canRepublish:false });
    } catch (e) {
      this.shareRecipe = null;
      this.setData({ shareReady: false,canRepublish:/未公开|下架|审核|不存在/.test(e.message||"") });
    }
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
  async collect() {
    if (!require("../../utils/auth").complete()) return ui.requireProfile(this, () => this.collect());
    if (this.data.collected || this.collecting) return;
    if (!require("../../utils/auth").info().loggedIn) {
      ui.go("account");
      return;
    }
    let savedId;
    this.collecting = true;
    try {
      if (this.data.recipe.publicId) await api.collect(this.data.recipe);
      else savedId = s.collect(this.data.recipe);
    } catch (e) {
      ui.toast(e.message);
      return;
    } finally { this.collecting = false; }
    if (savedId) this.id = savedId;
    this.refresh();
    ui.toast("已收进我的食谱");
  },
  async menu() {
    if (this.data.recipe.example) {
      this.edit();
      return;
    }
    if (this.publicRecipe && !this.publicRecipe.isOwner) {
      try {
        await api.collect(this.publicRecipe);
      } catch (e) {
        ui.toast(e.message);
        return;
      }
    }
    const menuId =
      this.publicRecipe && this.publicRecipe.isOwner
        ? this.publicRecipe.sourceId
        : this.id;
    ui.go("menus", "?add=" + encodeURIComponent(menuId) + "&servings=" + this.data.servings);
  },
  remove() {
    ui.confirm(
      "移出我的食谱",
      this.data.recipe.adapted
        ? "将删除你的改编版本及菜单中的记录，原作者的食谱不受影响。已有制作记录保留。"
        : "会移除个人食谱及菜单中的这道菜；自己发布的菜谱会在同步后从广场撤下。他人已收藏的副本和已有制作记录保留。",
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
  onShareAppMessage() {
    if (this.data.recipe && this.data.recipe.originAuthor && this.data.sourceStatus !== "available")
      return { title: "总算有谱，一起好好吃饭", path: "/pages/home/home" };
    const r = this.shareRecipe || this.data.recipe;
    if (r && r.publicId)
      return {
        title: r.author + "的" + r.title,
        path: "/pages/recipe/recipe?publicId=" + encodeURIComponent(r.publicId),
      };
    return { title: "总算有谱，一起好好吃饭", path: "/pages/home/home" };
  },
  publish() {
    if (this.data.recipe.example) {
      ui.toast("请先保存自己的食谱");
      this.edit();
      return;
    }
    if (this.data.publishing || this.data.recipe.sharedId&&!this.data.canRepublish) return;
    ui.confirm(
      "分享到食谱广场",
      "菜名、封面照片、食材、做法和你的头像昵称会对其他用户公开。",
      async () => {
        if (this.data.publishing || this.data.recipe.sharedId&&!this.data.canRepublish) return;
        this.setData({ publishing: true });
        try {
          const recipe = s.recipe(this.id);
          if (!recipe) throw Error("食谱已被删除");
          if (recipe.sharedId&&!this.data.canRepublish) return;
          const result = await require("../../utils/recipe-review").waitForResult(recipe,{check:r=>api.publish(r),active:()=>!this.closed});
          if(!result)return;
          s.write((state) => {
            const r = state.recipes.find((x) => x.id === this.id);
            if (r) { r.sharedId = result.id; r.publicationStatus = result.reviewStatus; }
          });
          this.shareRecipe = result.pending ? null : {publicId:result.id, title:recipe.title, author:require("../../utils/auth").info().profile.nickname};
          this.setData({ shareReady: !result.pending,canRepublish:!!result.pending });
          if (!result.pending) {
            ui.tab("plaza");
          }
          ui.toast(
            result.reviewStatus === "rejected"
              ? "审核未通过，请修改内容后再分享"
              : result.pending
                ? "已提交，审核后会出现在广场"
                : "已分享到食谱广场",
          );
        } catch (e) {
          ui.toast(e.message);
        } finally {
          this.setData({ publishing: false });
        }
      },
    );
  },
});

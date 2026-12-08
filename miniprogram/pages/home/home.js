const s = require("../../utils/store"),
  d = require("../../utils/domain"),
  ui = require("../../utils/ui"),
  media = require("../../utils/media");
Page({
  data: {
    entryReady: false,
    account: { checking: true },
    entryNickname: "",
    entryAvatar: "/assets/home.png",
    entrySaving: false,
    entryError: "",
  },
  onShareAppMessage() { return {title:"总算有谱 · 私人食谱与冰箱管理",path:"/pages/home/home",imageUrl:"/assets/kitchen.png"}; },
  onShow() {
    if(wx.showShareMenu)wx.showShareMenu({menus:["shareAppMessage"]});
    if(wx.hideShareMenu)wx.hideShareMenu({menus:["shareTimeline"]});
    ui.selectTab(this, 0);
    this.refresh();
    ui.watch(this);
    this.clock = setInterval(() => this.refresh(), 60000);
  },
  onHide() {
    const tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setData({ hidden: false });
    clearInterval(this.clock);
    ui.unwatch(this);
  },
  onUnload() {
    const tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setData({ hidden: false });
    clearInterval(this.clock);
    ui.unwatch(this);
  },
  account() {
    ui.go("account");
  },
  async retryLogin() {
    if (this.data.account.checking) return;
    this.setData({ entryError: "" });
    await require("../../utils/auth").login();
    this.refresh();
  },
  entryChooseAvatar(e) {
    if (!e.detail.avatarUrl) return;
    this.entryAvatarPath = e.detail.avatarUrl;
    this.setData({ entryAvatar: this.entryAvatarPath, entryError: "" });
  },
  entryNickname(e) {
    this.entryDirty = true;
    this.setData({ entryNickname: e.detail.value });
  },
  async enterKitchen(e) {
    if (this.data.entrySaving) return;
    const auth = require("../../utils/auth");
    const nickname = (e.detail.value.nickname || "").trim();
    const account = auth.info();
    if (!nickname || nickname.length > 24) {
      this.setData({ entryError: "请填写 1 到 24 个字的昵称" });
      return;
    }
    if (
      !this.entryAvatarPath &&
      !(account.profile && account.profile.avatarFile)
    ) {
      this.setData({ entryError: "请先选择头像" });
      return;
    }
    this.setData({ entrySaving: true, entryError: "" });
    try {
      await auth.save(nickname, this.entryAvatarPath);
      this.entryAvatarPath = "";
      this.entryDirty = false;
      this.refresh();
    } catch (err) {
      this.setData({ entryError: err.message || "保存未完成，请重试" });
    } finally {
      this.setData({ entrySaving: false });
    }
  },
  refresh() {
    const account = require("../../utils/auth").info();
    if (this.entryOwner !== account.owner) {
      this.entryOwner = account.owner;
      this.entryDirty = false;
      this.entryAvatarPath = "";
      this.setData({
        entryNickname: (account.profile && account.profile.nickname) || "",
        entryAvatar: "/assets/home.png",
        entryError: "",
      });
    }
    const state = account.loggedIn && !account.checking ? s.read() : require("../../utils/merge").empty();
    const inventory = state.inventory;
    const expiring = inventory.filter((i) => d.storedDays(i.storedOn) > 7);
    const ranked = require("../../utils/examples")
      .recipes(state)
      .map((r) => ({ r, missing: d.missingMainCount(r, inventory) }))
      .sort((a, b) => a.missing - b.missing)
      .slice(0, 6);
    if (ranked.length) media.preloadCovers(ranked.map(({r}) => r.coverFile));
    const recommended = ranked.map(({r, missing}) => ({
        id: r.id, title: r.title, minutes: r.minutes, calories: r.calories,
        example: !!r.example, missing, coverSrc: media.src(r),
        hasCover: !!(r.coverFile || r.coverLocal),
      }));
    const date = new Date();
    this.setData({
      account, entryReady: true,
      demo: state.demo,
      meal: d.mealTime(date.getHours()),
      count: inventory.length,
      expiring: expiring.length,
      recipes: recommended,
      hasExamples: recommended.some(item => item.example),
      mine: state.recipes.filter((r) => r.mine).length,
      cooked: state.logs.length,
      eatingDays: d.eatingDays(state.firstRecipeAt),
      shopping: state.shopping.length,
      last: state.logs[0] || null,
      date: date.getMonth() + 1 + " 月 " + date.getDate() + " 日",
      weekday: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"][
        date.getDay()
      ],
    });
  },
  fridge() {
    ui.tab("fridge");
  },
  recipes() {
    ui.tab("recipes");
  },
  shopping() {
    ui.go("shopping");
  },
  menus() {
    ui.go("menus");
  },
  voice() {
    ui.go("editor", "?voice=1");
  },
  detail(e) {
    ui.go("recipe", "?id=" + e.currentTarget.dataset.id);
  },
  clearDemo() {
    ui.confirm(
      "开始记录自己的厨房",
      "将清空你的食材、私人食谱、菜单和制作记录，并同步到当前账号。此操作不可撤销。",
      () => {
        s.clear();
        this.refresh();
      },
    );
  },
  undo() {
    ui.confirm("撤销最近一次制作", "会把这次消耗的食材恢复到冰箱。", () => {
      s.undo();
      this.refresh();
      ui.toast("食材已恢复");
    });
  },
});

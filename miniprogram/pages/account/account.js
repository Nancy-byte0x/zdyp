const auth = require("../../utils/auth"),
  store = require("../../utils/store"),
  ui = require("../../utils/ui");
const personalPage = require("../../utils/personal-page");
Page(personalPage({
  data: {
    account: {},
    nickname: "",
    avatar: "/assets/home.png",
    saving: false,
    busy: false,
    editing: false,
    counts: { recipes: 0, inventory: 0, cooked: 0 },
  },
  onReady() {
    if (!auth.complete()) ui.requireProfile(this, () => this.refresh());
  },
  onShow() {
    ui.selectTab(this, 4);
    if (!auth.complete() && this.selectComponent && this.selectComponent("#profileGate")) ui.requireProfile(this, () => this.refresh());
    if (this.unwatch) this.unwatch();
    this.refresh();
    require("../../utils/community")
      .adminStatus()
      .then((r) => this.setData({ isAdmin: r.isAdmin }))
      .catch(() => this.setData({ isAdmin: false }));
    this.unwatch = store.subscribe(() => this.refresh());
  },
  onHide() {
    if (this.unwatch) this.unwatch();
  },
  onUnload() {
    if (this.unwatch) this.unwatch();
  },
  async refresh() {
    const account = auth.info();
    if (this.owner !== account.owner) {
      this.owner = account.owner;
      this.dirty = false;
      this.avatarPath = "";
      this.setData({ editing: false });
    }
    const state = account.complete
      ? store.read()
      : { recipes: [], inventory: [], logs: [] };
    this.setData({
      account,
      counts: {
        recipes: state.recipes.filter((r) => r.mine).length,
        inventory: state.inventory.length,
        cooked: state.logs.length,
      },
    });
    if (!account.complete) this.setData({ isAdmin: false });
    if (!this.dirty)
      this.setData({
        nickname: (account.profile && account.profile.nickname) || "",
      });
    if (!this.avatarPath) {
      const avatar = await auth.avatar();
      if (auth.info().owner === account.owner) this.setData({ avatar });
    }
  },
  books() {
    ui.requireProfile(this, () => ui.go("books"));
  },
  foods() {
    if (this.data.isAdmin) ui.go("foods");
  },
  review() {
    ui.go("review");
  },
  editProfile() {
    this.setData({ editing: true });
  },
  cancelEdit() {
    this.dirty = false;
    this.avatarPath = "";
    this.setData({ editing: false });
    this.refresh();
  },
  recipes() {
    ui.tab("recipes");
  },
  fridge() {
    ui.tab("fridge");
  },
  menus() {
    ui.go("menus");
  },
  shopping() {
    ui.go("shopping");
  },
  async login() {
    if (this.data.busy) return;
    this.setData({ busy: true });
    try {
      if (!(await auth.login())) ui.toast("登录未完成，请稍后重试");
    } finally {
      this.setData({ busy: false });
      this.refresh();
    }
  },
  nickname(e) {
    this.dirty = true;
    this.setData({ nickname: e.detail.value });
  },
  chooseAvatar(e) {
    if (!e.detail.avatarUrl) return;
    this.avatarPath = e.detail.avatarUrl;
    this.setData({ avatar: this.avatarPath });
  },
  async save(e) {
    if (this.data.saving) return;
    const nickname = (e.detail.value.nickname || "").trim();
    if (!nickname || nickname.length > 24)
      return ui.toast("请填写 1 到 24 个字的昵称");
    this.setData({ saving: true });
    try {
      await auth.save(nickname, this.avatarPath);
      this.dirty = false;
      this.avatarPath = "";
      await this.refresh();
      this.setData({ editing: false });
      ui.toast("个人资料已保存");
    } catch (err) {
      ui.toast(err.message);
    } finally {
      this.setData({ saving: false });
    }
  },
  shareBooks(){ui.go('sharebooks');},
  drafts(){ui.go('drafts');},
  logout() {
    ui.confirm(
      "退出当前厨房",
      "本机将隐藏私人数据，云端菜谱和冰箱仍保留。再次登录会进入当前微信账号的厨房。",
      async () => {
        await auth.logout();
        this.avatarPath = "";
        this.dirty = false;
        wx.reLaunch({ url: "/pages/home/home" });
      },
    );
  },
}));

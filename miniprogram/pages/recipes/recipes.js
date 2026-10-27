const s = require("../../utils/store"),
  d = require("../../utils/domain"),
  ui = require("../../utils/ui"),
  media = require("../../utils/media"),
  filters = require("../../utils/recipe-filters");
Page({
  data: {
    opening: false,
    turningId: "",
    query: "",
    selectedFilters: {},
    filterGroups: filters.defaults,
    filtersActive: false,
    moreFiltersOpen: false,
    primaryGroups: filters.defaults.slice(0, 3),
    extraGroups: filters.defaults.slice(3),
    extraFilterCount: 0,
  },
  onShow() {
    ui.selectTab(this, 2);
    this.authorAvatars = {};
    this.refresh();
    this.loadAuthorAvatars();
    this.loadFilters();
    this.setData({ opening: true });
    ui.watch(this);
  },
  onHide() {
    this.closeFilters();
    this.setData({ opening: false, turningId: "" });
    clearTimeout(this.turnTimer);
    ui.unwatch(this);
  },
  onUnload() {
    this.closeFilters();
    clearTimeout(this.turnTimer);
    ui.unwatch(this);
  },
  async loadAuthorAvatars() {
    const version = (this.authorLoadVersion || 0) + 1;
    this.authorLoadVersion = version;
    const ids = [...new Set(s.read().recipes.filter((r) => r.mine).map(
      (r) => (r.originAuthor && r.originAuthor.publicId) || r.publicId,
    ).filter(Boolean))];
    await Promise.all(ids.map(async (id) => {
      try {
        const original = await require("../../utils/community").get(id);
        if (this.authorLoadVersion === version)
          this.authorAvatars[id] = original.authorAvatar || "/assets/home.png";
      } catch (e) {
        // Unavailable originals keep the local default avatar.
      }
    }));
    if (this.authorLoadVersion === version) this.refresh();
  },
  authorAvatarError(e) {
    const id = e.currentTarget.dataset.id;
    this.authorAvatars = this.authorAvatars || {};
    this.authorAvatars[id] = "/assets/home.png";
    this.refresh();
  },
  async loadFilters() {
    try {
      const filterGroups = await filters.load();
      const selectedFilters = {};
      filterGroups.forEach((g) => {
        const id = this.data.selectedFilters[g.id];
        if (g.options.some((o) => o.id === id)) selectedFilters[g.id] = id;
      });
      this.setData({ filterGroups, selectedFilters });
      this.refresh();
    } catch (e) {
      // Keep the bundled rules when the cloud is unavailable.
    }
  },
  refresh() {
    const state = s.read();
    const all = require("../../utils/examples")
      .recipes(state)
      .filter((r) => r.mine)
      .map((r) => ({
        ...media.view(r),
        originAvatar: (this.authorAvatars || {})[
          (r.originAuthor && r.originAuthor.publicId) || r.publicId
        ] || "/assets/home.png",
        originId: (r.originAuthor && r.originAuthor.publicId) || r.publicId,
        usesExpiring: filters.usesExpiring(r, state.inventory),
        missing: d.check(d.requirements(r, r.servings), state.inventory)
          .filter((i) => !i.enough).length,
      }));
    all.forEach((r) => { r.ready = r.missing === 0; });
    this.setData({
      hasExamples: all.some((r) => r.example),
      count: all.filter((r) => !r.example).length,
      primaryGroups: this.data.filterGroups.slice(0, 3),
      extraGroups: this.data.filterGroups.slice(3),
      extraFilterCount: this.data.filterGroups.slice(3).filter((g) => this.data.selectedFilters[g.id]).length,
      filtersActive: Object.values(this.data.selectedFilters).some(Boolean),
      items: all.filter((r) => r.title.includes(this.data.query) &&
        filters.matches(r, this.data.filterGroups, this.data.selectedFilters)),
    });
  },
  search(e) {
    this.setData({ query: e.detail.value });
    this.refresh();
  },
  toggleMoreFilters() {
    const moreFiltersOpen = !this.data.moreFiltersOpen;
    this.setData({ moreFiltersOpen });
    const tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setData({ hidden: moreFiltersOpen });
  },
  closeFilters() {
    this.setData({ moreFiltersOpen: false });
    const tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setData({ hidden: false });
  },
  stopFilterTap() {},
  filter(e) {
    const { group, value } = e.currentTarget.dataset;
    this.setData({ selectedFilters: { ...this.data.selectedFilters, [group]: value } });
    this.refresh();
  },
  detail(e) {
    if (this.data.turningId) return;
    const id = e.currentTarget.dataset.id;
    this.setData({ turningId: id });
    this.turnTimer = setTimeout(() => ui.go("recipe", "?id=" + id), 260);
  },
  add() {
    ui.go("editor");
  },
  voice() {
    ui.go("editor", "?voice=1");
  },
  menus() {
    ui.go("menus");
  },
});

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
    ui.selectTab(this, 1);
    this.visible = true;
    this.authorAvatars = {};
    this.refresh();
    this.loadFilters();
    this.setData({ opening: true });
    ui.watch(this);
  },
  onHide() {
    this.visible = false;
    this.closeFilters();
    this.setData({ opening: false, turningId: "" });
    clearTimeout(this.turnTimer);
    ui.unwatch(this);
  },
  onUnload() {
    this.visible = false;
    this.closeFilters();
    clearTimeout(this.turnTimer);
    ui.unwatch(this);
  },
  async loadAuthorAvatars() {
    if (this.loadingAuthors) return;
    this.loadingAuthors = true;
    try {
      while (this.visible) {
        const ids = [...new Set((this.data.items || []).filter(r => r.originAuthor)
          .map(r => r.originId).filter(id => id && !this.authorAvatars[id]))].slice(0, 4);
        if (!ids.length) break;
        await Promise.all(ids.map(async id => {
          try {
            const original = await require("../../utils/community").get(id);
            this.authorAvatars[id] = original.authorAvatar || "/assets/home.png";
          } catch (_) { this.authorAvatars[id] = "/assets/home.png"; }
        }));
        if (this.visible) {
          const updates = {};
          this.data.items.forEach((r, i) => {
            if (ids.includes(r.originId)) updates["items[" + i + "].originAvatar"] = this.authorAvatars[r.originId];
          });
          this.setData(updates);
        }
      }
    } finally { this.loadingAuthors = false; }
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
      if (this.data.selectedFilters.mainIngredient) selectedFilters.mainIngredient=this.data.selectedFilters.mainIngredient;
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
    const classify = filters.inventoryIndex(state.inventory);
    const all = require("../../utils/examples")
      .recipes(state)
      .filter((r) => r.mine)
      .map((r) => ({
        id: r.id, title: r.title, minutes: r.minutes, difficulty: r.difficulty,
        calories: r.calories, tags: r.tags, example: r.example, originAuthor: r.originAuthor,
        coverSrc: media.src(r), hasCover: !!(r.coverFile || r.coverLocal),
        mainCount: d.mainCount(r), ...classify(r),
        originAvatar: (this.authorAvatars || {})[
          (r.originAuthor && r.originAuthor.publicId) || r.publicId
        ] || "/assets/home.png",
        originId: (r.originAuthor && r.originAuthor.publicId) || r.publicId,
      }));
    all.forEach((r) => { r.ready = r.missing === 0; });
    this.all = all;
    this.setData({
      hasExamples: all.some((r) => r.example),
      count: all.filter((r) => !r.example).length,
    });
    this.applyFilters();
  },
  applyFilters(more = false) {
    const limit = more ? this.limit + 24 : 24;
    this.limit = limit;
    const rows = this.all.filter(r => require("../../utils/recipe-search").matches(r,this.data.query) && filters.matches(r, this.data.filterGroups, this.data.selectedFilters));
    this.setData({
      primaryGroups: this.data.filterGroups.slice(0, 3),
      extraGroups: this.data.filterGroups.slice(3),
      extraFilterCount: this.data.filterGroups.slice(3).filter((g) => this.data.selectedFilters[g.id]).length,
      filtersActive: Object.values(this.data.selectedFilters).some(Boolean),
      items: rows.slice(0, limit).map(r => ({...r, originAvatar: (this.authorAvatars || {})[r.originId] || r.originAvatar})), moreItems: rows.length > limit,
    });
    this.loadAuthorAvatars();
  },
  loadMore() { this.applyFilters(true); },
  search(e) {
    this.setData({ query: e.detail.value });
    this.applyFilters();
  },
  ...filters.controls,
  detail(e) {
    if (this.data.turningId) return;
    const id = e.currentTarget.dataset.id;
    this.setData({ turningId: id });
    this.turnTimer = setTimeout(() => ui.go("recipe", "?id=" + id), 260);
  },
  shareBook() {
    ui.requireProfile(this, () => ui.go("books"));
  },
  add() {
    ui.go("editor");
  },
  voice() {
    ui.go("editor");
  },
  menus() {
    ui.go("menus");
  },
});

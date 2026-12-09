const api = require("../../utils/community"),
  s = require("../../utils/store"),
  ui = require("../../utils/ui"),
  media = require("../../utils/media");
const filters = require("../../utils/recipe-filters");
Page({
  data: {
    items: [],
    query: "",
    selectedFilters: {}, filterGroups: filters.defaults, primaryGroups: filters.defaults.slice(0, 3),
    sort: "latest",

    hasMore: false,
    loading: false,
    error: "",
    local: true,
    commentRecipe: null,
    comments: [],
    commentText: "",
    commentsLoading: false,
    commentSending: false,
    commentError: "",
  },
  onShow() {
    ui.selectTab(this, 3);
    this.load();
    filters.load().then(filterGroups => {
      this.setData({ filterGroups, primaryGroups: filterGroups.slice(0, 3) });
      this.applyFilters();
    }).catch(() => {});
    if (this._unwatch) this._unwatch();
    this._unwatch = s.subscribe(() => { this.indexRows(); this.applyFilters(); });
  },
  onHide() {
    this.loadEpoch = (this.loadEpoch || 0) + 1;
    this.closeFilters();
    clearTimeout(this.searchTimer);
    this.closeComments(true);
    if (this._unwatch) this._unwatch();
  },
  onUnload() {
    this.loadEpoch = (this.loadEpoch || 0) + 1;
    this.closeFilters();
    clearTimeout(this.searchTimer);
    this.closeComments(true);
    if (this._unwatch) this._unwatch();
  },
  async load(more = false) {
    more = more === true;
    const epoch = (this.loadEpoch || 0) + 1;
    this.loadEpoch = epoch;
    this.filterKey = JSON.stringify([this.data.selectedFilters, s.read().inventory]);
    this.setData({ loading: true, error: "" });
    try {
      if (!more) { this.all = []; this.nextOffset = 0; this.limit = 12; this.indexRows(); }
      const data = await api.list({ sort: this.data.sort, query: this.data.query, offset: this.nextOffset, filters: filters.serverFilters(this.data.filterGroups,this.data.selectedFilters), inventory: s.read().inventory.map(i => ({name:i.name,quantity:i.quantity,unit:i.unit,storedOn:i.storedOn})) });
        if (epoch !== this.loadEpoch) return;
        this.all.push(...data.recipes);
        this.nextOffset = Number.isInteger(data.nextOffset) ? data.nextOffset : this.nextOffset + data.recipes.length;
        this.indexRows(data.recipes);
        this.remoteMore = !!data.hasMore && data.recipes.length > 0 && this.nextOffset <= 10000;
      this.setData({ local: data.local });
      this.renderRows();
    } catch (e) {
      if (epoch === this.loadEpoch)
        this.setData({ error: "广场暂时没连上，请稍后重试。" });
    } finally {
      if (epoch === this.loadEpoch) this.setData({ loading: false });
    }
  },
  ...filters.controls,
  indexRows(batch) {
    if (!batch) {
      const state = s.read();
      this.classify = filters.inventoryIndex(state.inventory);
      this.savedIds = new Set(state.recipes.filter(r => r.mine).flatMap(r => [r.id, r.publicId, r.originAuthor && r.originAuthor.publicId]).filter(Boolean));
      this.cards = [];
      batch = this.all || [];
    }
    for (const r of batch) {
      const v = media.view(r, true);
      this.cards.push({ id:r.id, publicId:r.publicId, title:r.title, author:r.author, authorAvatar:v.authorAvatar,
        calories:r.calories, difficulty:r.difficulty, minutes:r.minutes, tags:v.tags, coverSrc:v.coverSrc,
        hasCover:v.hasCover, isOwner:r.isOwner, collectionCount:r.collectionCount,
        saved:this.savedIds.has(r.publicId || r.id), ...this.classify(r) });
    }
  },
  matching() {
    const query = this.data.query.trim().toLowerCase();
    return (this.cards || []).filter(r => require("../../utils/recipe-search").matches(r,query,r.author) &&
      filters.matches(r, this.data.filterGroups, this.data.selectedFilters));
  },
  renderRows() {
    const rows = this.matching();
    this.setData({items:rows.slice(0, this.limit), hasMore:rows.length > this.limit || !!this.remoteMore,
      filtersActive:Object.values(this.data.selectedFilters).some(Boolean),
      extraFilterCount:this.data.filterGroups.slice(3).filter(g => this.data.selectedFilters[g.id]).length});
    return rows.length;
  },
  applyFilters() {
    const key = JSON.stringify([this.data.selectedFilters, s.read().inventory]);
    if (this.filterKey !== key) { this.load(); return; }
    this.limit = 12;
    if (!this.renderRows() && this.remoteMore && !this.data.loading) this.load(true);
  },
  selectSort(e) {
    const sort = e.currentTarget.dataset.value;
    if (!["latest", "popular"].includes(sort) || sort === this.data.sort) return;
    this.setData({ sort, hasMore: false });
    this.load();
  },
  loadMore() {
    if (this.data.loading) return;
    this.limit += 12;
    if (this.matching().length <= this.limit - 12 && this.remoteMore) this.load(true);
    else this.renderRows();
  },
  search(e) {
    this.loadEpoch = (this.loadEpoch || 0) + 1;
    this.setData({ query: e.detail.value, hasMore: false });
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.load(), 300);
  },
  detail(e) {
    const r = (this.all || []).find((r) => r.id === e.currentTarget.dataset.id);
    if (r.publicId) {
      ui.go("recipe", "?publicId=" + encodeURIComponent(r.publicId));
      return;
    }
    s.write((state) => {
      if (!state.recipes.some((x) => x.id === r.id))
        state.recipes.push({ ...r, mine: false });
    });
    ui.go("recipe", "?id=" + r.id);
  },
  async collect(e) {
    if (!require("../../utils/auth").complete()) return ui.requireProfile(this, () => this.collect(e));
    if (!require("../../utils/auth").info().loggedIn) {
      ui.go("account");
      return;
    }
    const r = (this.all || []).find((r) => r.id === e.currentTarget.dataset.id);
    if (!r || r.isOwner || this.collecting || s.isCollected(r)) return;
    this.collecting = true;
    try {
      const result = r.publicId ? await api.collect(r) : (s.collect(r), {});
      r.collectionCount = result.collectionCount || r.collectionCount;
      this.indexRows();
      this.renderRows();
      ui.toast("已收进我的食谱");
    } catch (e) {
      ui.toast(e.message);
    } finally {
      this.collecting = false;
    }
  },
  async openComments(e) {
    const recipe = (this.all || []).find(
      (r) => r.id === e.currentTarget.dataset.id,
    );
    if (!recipe || !recipe.publicId) return;
    this.commentRequest = null;
    this.setData({
      commentRecipe: recipe,
      commentText: "",
      comments: [],
      commentError: "",
    });
    const tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setData({ hidden: true });
    await this.loadComments();
  },
  async loadComments() {
    const r = this.data.commentRecipe;
    if (!r) return;
    this.setData({ commentsLoading: true, commentError: "" });
    try {
      const result = await api.comments(r.publicId);
      if (
        this.data.commentRecipe &&
        this.data.commentRecipe.publicId === r.publicId
      )
        this.setData({ comments: result.comments });
    } catch (e) {
      if (
        this.data.commentRecipe &&
        this.data.commentRecipe.publicId === r.publicId
      )
        this.setData({ commentError: e.message });
    } finally {
      if (
        this.data.commentRecipe &&
        this.data.commentRecipe.publicId === r.publicId
      )
        this.setData({ commentsLoading: false });
    }
  },
  commentInput(e) {
    this.setData({ commentText: e.detail.value });
    this.commentRequest = null;
  },
  async sendComment() {
    if (!require("../../utils/auth").complete()) return ui.requireProfile(this, () => this.sendComment());
    if (this.data.commentSending || !this.data.commentRecipe) return;
    const text = this.data.commentText.trim();
    if (!text || text.length > 500) return ui.toast("请填写 1 到 500 字的评论");
    const recipeId = this.data.commentRecipe.publicId;
    this.commentRequest = this.commentRequest || s.id("comment");
    this.setData({ commentSending: true, commentError: "" });
    try {
      await api.comment(recipeId, text, this.commentRequest);
      if (
        this.data.commentRecipe &&
        this.data.commentRecipe.publicId === recipeId
      ) {
        this.commentRequest = null;
        this.setData({ commentText: "" });
        await this.loadComments();
      }
    } catch (e) {
      if (
        this.data.commentRecipe &&
        this.data.commentRecipe.publicId === recipeId
      )
        this.setData({ commentError: e.message });
    } finally {
      this.setData({ commentSending: false });
    }
  },
  closeComments(force) {
    if (this.data.commentSending && force !== true) return;
    this.setData({ commentRecipe: null });
    const tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setData({ hidden: false });
  },
  stop() {},
  add() {
    ui.go("editor", "?from=plaza");
  },
});

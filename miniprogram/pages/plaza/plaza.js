const api = require("../../utils/community"),
  s = require("../../utils/store"),
  ui = require("../../utils/ui"),
  media = require("../../utils/media");
Page({
  data: {
    items: [],
    query: "",
    selectedTag: "全部",
    sort: "latest",
    tags: ["全部"],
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
    require("../../utils/tags")
      .load()
      .then((tags) =>
        this.setData({
          tags: [
            "全部",
            ...new Set([
              ...this.data.tags.filter((t) => t !== "全部"),
              ...tags.filter((t) => t.enabled !== false).map((t) => t.name),
            ]),
          ],
        }),
      );
    if (this._unwatch) this._unwatch();
    this._unwatch = s.subscribe(() => this.filter());
  },
  onHide() {
    clearTimeout(this.searchTimer);
    this.closeComments(true);
    if (this._unwatch) this._unwatch();
  },
  onUnload() {
    clearTimeout(this.searchTimer);
    this.closeComments(true);
    if (this._unwatch) this._unwatch();
  },
  async load(more = false) {
    more = more === true;
    const epoch = (this.loadEpoch || 0) + 1;
    this.loadEpoch = epoch;
    this.setData({ loading: true, error: "" });
    try {
      const data = await api.list({
        sort: this.data.sort,
        query: this.data.query,
        tag: this.data.selectedTag,
        offset: more ? (this.all || []).length : 0,
      });
      if (epoch !== this.loadEpoch) return;
      this.all = more ? [...this.all, ...data.recipes] : data.recipes;
      this.setData({
        local: data.local,
        hasMore: !!data.hasMore,
        tags: [
          "全部",
          ...new Set([
            ...this.data.tags.filter((t) => t !== "全部"),
            ...data.recipes.flatMap((r) => r.tags || []),
          ]),
        ],
      });
      this.filter();
    } catch (e) {
      if (epoch === this.loadEpoch)
        this.setData({ error: "广场暂时没连上，请稍后重试。" });
    } finally {
      if (epoch === this.loadEpoch) this.setData({ loading: false });
    }
  },
  filter() {
    this.setData({
      items: (this.all || [])
        .filter((r) =>
          (r.title + " " + r.author)
            .toLowerCase()
            .includes(this.data.query.trim().toLowerCase()),
        )
        .filter(
          (r) =>
            this.data.selectedTag === "全部" ||
            (r.tags || []).includes(this.data.selectedTag),
        )
        .map((r) => ({
          ...media.view(r),
          saved: s.isCollected(r),
        })),
    });
  },
  selectSort(e) {
    const sort = e.currentTarget.dataset.value;
    if (!["latest", "popular"].includes(sort) || sort === this.data.sort) return;
    this.setData({ sort, hasMore: false });
    this.load();
  },
  selectTag(e) {
    this.setData({ selectedTag: e.currentTarget.dataset.value });
    this.load();
  },
  loadMore() {
    if (!this.data.loading) this.load(true);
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
      this.filter();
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

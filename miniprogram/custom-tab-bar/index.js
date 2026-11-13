Component({
  data: {
    selected: 2,
    hidden: false,
    tabs: [
      { page: "fridge", text: "冰箱", icon: "fridge" },
      { page: "recipes", text: "食谱", icon: "book" },
      { page: "home", text: "今天", icon: "home" },
      { page: "plaza", text: "广场", icon: "sun" },
      { page: "account", text: "我的", icon: "person" },
    ],
  },
  methods: {
    switch(e) {
      const item = this.data.tabs[e.currentTarget.dataset.index];
      wx.switchTab({ url: "/pages/" + item.page + "/" + item.page });
    },
  },
});

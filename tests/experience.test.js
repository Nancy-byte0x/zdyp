const assert = require("assert"),
  fs = require("fs"),
  path = require("path"),
  vm = require("vm");
const tags = require("../miniprogram/utils/tags");
let recommended = tags.recommend({
  title: "蒸蛋",
  minutes: 12,
  servings: 1,
  difficulty: "简单",
  ingredients: [{ name: "鸡蛋" }],
  calories: 0,
  calorieComplete: false,
});
assert.deepStrictEqual(recommended, ["快手菜","新手友好","少食材"]);
assert(tags.recommend({minutes:20}).includes("快手菜"));
assert(!tags.recommend({minutes:21}).includes("快手菜"));
assert(!recommended.includes("一人食"));
assert(!recommended.includes("轻食"));
console.log("✓ 标签依食材与做法推荐，热量不完整不误标轻食");
const mains = Array.from({ length: 3 }, (_, i) => ({ name: "主料" + i }));
assert(tags.recommend({ ingredients: [...mains, mains[0], { name:"蒜",role:"extra" }, { name: "盐" }, { name: "自制调料", isSeasoning: true }, { name: " " }] }).includes("少食材"));
assert(!tags.recommend({ ingredients: [...mains, { name: "第四种主料" }] }).includes("少食材"));
assert(!tags.recommend({ ingredients: [{ name: "盐" }, { name: "白糖" }] }).includes("少食材"));
console.log("✓ 一人食停用；少食材仅计主料，验证3/4种边界和纯调料场景");
let total = 0;
for (const file of fs.readdirSync(
  path.join(__dirname, "../miniprogram/assets"),
)) {
  const size = fs.statSync(
    path.join(__dirname, "../miniprogram/assets", file),
  ).size;
  assert(size < 200000);
  total += size;
}
assert(total < 200000);
console.log("✓ 静态资源单文件及总量均低于200KB");
let editor;
const stepModule = require("../miniprogram/utils/steps");
vm.runInNewContext(
  fs.readFileSync(
    require.resolve("../miniprogram/pages/editor/editor"),
    "utf8",
  ),
  {
    Page: (p) => (editor = p),
    require: (p) =>
      p.endsWith("/media") ? { src: () => "/assets/rice.png" } : p.endsWith("/steps")
        ? stepModule
        : p.endsWith("/domain")
          ? { today: () => "" }
          : {},
    wx: {
      previewImage: (opts) => {
        assert.equal(opts.current, "/photo");
        assert.equal(opts.urls[0], "/photo");
      },
    },
  },
);
const rows = stepModule.rows(["切菜", "煮熟"]);
const ctx = {
  ...editor,
  data: { ...editor.data, stepRows: rows, activeStep: rows[0].key },
  setData(update) {
    Object.assign(this.data, update);
  },
};
ctx.nextStep({ currentTarget: { dataset: { key: rows[0].key } } });
assert.equal(ctx.data.activeStep, rows[1].key);
assert.equal(ctx.data.expandAll, false);
ctx.toggleSteps();
assert.equal(ctx.data.expandAll, true);
ctx.selectStep({ currentTarget: { dataset: { key: rows[0].key } } });
assert.equal(ctx.data.expandAll, false);
console.log("✓ 下一步自动折叠上一步，支持全部展开和指定步骤");
ctx.data.stepRows[0].coverSrc = "/photo";
ctx.previewStep({ currentTarget: { dataset: { src: "/photo" } } });
ctx.removeStep({ currentTarget: { dataset: { key: rows[0].key } } });
ctx.removeStep({ currentTarget: { dataset: { key: rows[1].key } } });
assert.equal(ctx.data.stepRows.length, 1);
assert.equal(ctx.data.activeStep, ctx.data.stepRows[0].key);
console.log("✓ 缩略图预览保持原图，删除最后一步保留可编辑空步骤");
let plaza;
vm.runInNewContext(
  fs.readFileSync(require.resolve("../miniprogram/pages/plaza/plaza"), "utf8"),
  {
    Page: (p) => (plaza = p),
    require: (p) =>
      p.endsWith("/store")
        ? { read: () => ({ recipes: [], inventory: [] }), isCollected: () => false }
        : p.endsWith("/recipe-search")
          ? require("../miniprogram/utils/recipe-search")
          : p.endsWith("/recipe-filters")
          ? require("../miniprogram/utils/recipe-filters")
          : p.endsWith("/media")
          ? { view: (r) => r }
          : {},
    wx: {},
  },
);
const page = {
  ...plaza,
  data: { ...plaza.data, query: "小陶", selectedFilters: {taste:"hot"} },
  all: [
    { id: "1", title: "蒸蛋", author: "小陶", ingredients:[{name:"辣椒",quantity:1,unit:"g"}], tags: ["快手菜"] },
    { id: "2", title: "炖汤", author: "小陶", tags: ["汤羹"] },
    { id: "3", title: "煎蛋", author: "小乙", ingredients:[{name:"辣椒",quantity:1,unit:"g"}], tags: ["快手菜"] },
  ],
  setData(u) {
    Object.assign(this.data, u);
  },
};
page.limit=12;
page.indexRows();
page.renderRows();
assert.deepEqual(
  page.data.items.map((r) => r.id),
  ["1"],
);
console.log("✓ 广场昵称与系统辣味组合筛选准确");

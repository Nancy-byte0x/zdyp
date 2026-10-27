const assert = require("assert"),
  d = require("../miniprogram/utils/domain"),
  merge = require("../miniprogram/utils/merge");
const first = Date.parse("2026-10-16T23:59:00+08:00");
assert.equal(d.eatingDays(undefined, first), 0);
assert.equal(d.eatingDays(first, first), 1);
assert.equal(d.eatingDays(first, first + 60000), 2);
assert.equal(d.eatingDays(first, Date.parse("2026-10-18T00:00:00+08:00")), 3);
console.log("✓ 首次当天第1天，按北京时间跨日计数，未开始不显示天数");
let data = {};
global.wx = {
  getStorageSync: (k) => data[k] && JSON.parse(JSON.stringify(data[k])),
  setStorageSync: (k, v) => (data[k] = JSON.parse(JSON.stringify(v))),
};
const s = require("../miniprogram/utils/store");
require("../miniprogram/utils/sync").schedule = () => {};
const seed = require("../miniprogram/utils/seed");
s.addInventory([{ name: "苹果", quantity: 1, unit: "个" }]);
s.collect({ ...seed.recipes[0], id: "public" });
assert.ok(!s.read().firstRecipeAt);
const id = s.saveRecipe({ ...seed.recipes[0], id: undefined });
const start = s.read().firstRecipeAt;
assert.ok(start > 0);
s.saveRecipe({ ...s.recipe(id), title: "新菜名" });
assert.equal(s.read().firstRecipeAt, start);
s.clear();
assert.equal(s.read().firstRecipeAt, start);
console.log("✓ 添加食材或收藏不计时；保存食谱启动，编辑和清空不重置");
const base = { ...merge.empty(), firstRecipeAt: first };
const result = merge.merge(base, merge.empty(), {
  ...merge.empty(),
  firstRecipeAt: first + 86400000,
}).state;
assert.equal(result.firstRecipeAt, first);
console.log("✓ 多设备合并保留最早开始日期");

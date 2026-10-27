const assert = require("assert");
let data = {};
global.wx = {
  getStorageSync: (k) => data[k] && JSON.parse(JSON.stringify(data[k])),
  setStorageSync: (k, v) => (data[k] = JSON.parse(JSON.stringify(v))),
};
const store = require("../miniprogram/utils/store"),
  examples = require("../miniprogram/utils/examples"),
  merge = require("../miniprogram/utils/merge");
require("../miniprogram/utils/sync").schedule = () => {};
let state = store.read();
assert.equal(state.inventory.length, 0);
assert.equal(state.recipes.length, 0);
assert.equal(examples.inventory(state).length, 3);
assert.equal(examples.recipes(state).length, 2);
assert.ok(examples.inventory(state).every((i) => i.example));
console.log("✓ 新用户仅显示 3 种示例食材与 2 道示例食谱，真实数据为空");
assert.throws(
  () => store.cook(examples.recipes(state)[0], 1, "test"),
  /先保存/,
);
assert.equal(store.read().logs.length, 0);
console.log("✓ 示例不能直接制作扣库存或生成制作记录");
store.addInventory([{ name: "苹果", quantity: 1, unit: "个" }]);
state = store.read();
assert.equal(examples.inventory(state).length, 1);
assert.equal(examples.inventory(state)[0].name, "苹果");
assert.equal(examples.recipes(state).length, 0);
store.write((s) => (s.inventory = []));
assert.equal(examples.inventory(store.read()).length, 3);
assert.equal(examples.recipes(store.read()).length, 2);
console.log("✓ 任一页面有真实记录即隐藏示例，两者清空后恢复");
const sample = examples.recipes(store.read())[0];
const id = store.saveRecipe(sample);
state = store.read();
assert.ok(!store.recipe(id).example);
assert.ok(!id.startsWith("example-"));
assert.equal(examples.recipes(state).length, 1);
assert.equal(examples.inventory(state).length, 0);
store.write((s) => (s.recipes = []));
assert.equal(examples.recipes(store.read()).length, 2);
console.log("✓ 保存示例为个人食谱后隐藏全部示例，删除后恢复");
state = {
  ...merge.empty(),
  inventoryStarted: true,
  recipesStarted: true,
  recipes: [{ id: "public", mine: false }],
};
assert.equal(examples.inventory(state).length, 3);
assert.equal(examples.recipes(state).filter((r) => r.example).length, 2);
state.recipes[0].mine = true;
assert.equal(examples.inventory(state).length, 0);
assert.equal(examples.recipes(state).filter((r) => r.example).length, 0);
console.log("✓ 浏览缓存不算个人记录，收藏算；旧隐藏标记不影响空状态");
const remote = {
  ...merge.empty(),
  inventoryStarted: true,
  recipesStarted: true,
};
const result = merge.merge(merge.empty(), merge.empty(), remote).state;
assert.equal(examples.inventory(result).length, 3);
assert.equal(examples.recipes(result).length, 2);
console.log("✓ 云端空数据即显示示例，不受历史标记影响");

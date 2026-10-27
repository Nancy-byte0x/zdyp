const assert = require("assert");
const d = require("../miniprogram/utils/domain"),
  p = require("../miniprogram/utils/parser"),
  seed = require("../miniprogram/utils/seed");
let saved = seed.create();
global.wx = {
  getStorageSync: () => saved && JSON.parse(JSON.stringify(saved)),
  setStorageSync: (_, data) => {
    saved = JSON.parse(JSON.stringify(data));
  },
};
const s = require("../miniprogram/utils/store");
let tests = 0;
function test(name, fn) {
  fn();
  tests++;
  console.log("✓ " + name);
}
const i = (name, quantity, unit, storedOn = "", id = "x") => ({
  name,
  quantity,
  unit,
  storedOn,
  id,
});
test("重量换算、别名和重复需求合并", () => {
  assert.deepStrictEqual(
    d.aggregate([i("西红柿", 0.5, "kg"), i("番茄", 200, "克")]),
    [{ name: "番茄", quantity: 700, unit: "g" }],
  );
});
test("不擅自换算个数和重量", () => {
  assert.equal(
    d.check([i("番茄", 2, "个")], [i("番茄", 500, "g")])[0].missing,
    2,
  );
});
test("存放超过一周仍可用，不臆测过期", () => {
  assert.equal(
    d.check([i("鸡蛋", 2, "个")], [i("鸡蛋", 8, "个", seed.day(-8))])[0]
      .missing,
    0,
  );
});
test("需求按份数缩放", () => {
  assert.equal(d.requirements(seed.recipes[1], 1)[0].quantity, 100);
});
test("不足时只扣现有数量，不修改传入库存", () => {
  const stock = [i("面条", 10, "g")];
  const result = d.consume([i("面条", 100, "g"), i("鸡蛋", 2, "个")], stock);
  assert.equal(result.inventory.length, 0);
  assert.equal(result.deductions.length, 1);
  assert.equal(result.deductions[0].quantity, 10);
  assert.equal(d.consume([i("面条", 100, "g")], []).deductions.length, 0);
  assert.equal(stock[0].quantity, 10);
});
test("优先消耗较早存放批次，支持跨批次与 kg", () => {
  const result = d.consume(
    [i("面条", 300, "g")],
    [
      i("面条", 1, "kg", seed.day(-1), "later"),
      i("面条", 100, "g", seed.day(-10), "first"),
    ],
  );
  assert.equal(result.inventory.length, 1);
  assert.equal(result.inventory[0].quantity, 0.8);
  assert.equal(result.deductions[0].id, "first");
});
test("解析中文数量与材料名称", () => {
  assert.deepStrictEqual(p.ingredients("两个鸡蛋，一百克面条"), [
    { name: "鸡蛋", quantity: 2, unit: "个" },
    { name: "面条", quantity: 100, unit: "g" },
  ]);
  assert.deepStrictEqual(p.ingredients("番茄两个，鸡胸肉二百克，牛奶半升"), [
    { name: "番茄", quantity: 2, unit: "个" },
    { name: "鸡胸肉", quantity: 200, unit: "g" },
    { name: "牛奶", quantity: 500, unit: "ml" },
  ]);
});
test("从明确格式提取菜名、食材和步骤", () => {
  const r = p.recipe(
    "菜名：蛋汤。食材：鸡蛋 2 个。做法：打散鸡蛋。水开后加入。",
  );
  assert.equal(r.title, "蛋汤");
  assert.equal(r.ingredients.length, 1);
  assert.equal(r.steps.length, 2);
});
test("采购幂等、单位合并、入库后不可重复入库", () => {
  s.read();
  s.addShopping([i("豆腐", 0.2, "kg")]);
  s.addShopping([i("豆腐", 200, "g")]);
  assert.equal(s.read().shopping.length, 1);
  const id = s.read().shopping[0].id;
  s.purchase(id);
  assert.throws(() => s.purchase(id));
  assert.equal(s.read().inventory.find((x) => x.name === "豆腐").quantity, 200);
});
test("完成制作扣库存，重复请求不重复扣，撤销准确恢复", () => {
  const before = s.read().inventory;
  s.cook(seed.recipes[0], 1, "once");
  assert.equal(s.read().inventory.find((x) => x.name === "番茄").quantity, 1);
  assert.throws(() => s.cook(seed.recipes[0], 1, "once"));
  s.undo();
  assert.deepStrictEqual(
    s.read().inventory.sort((a, b) => a.id.localeCompare(b.id)),
    before.sort((a, b) => a.id.localeCompare(b.id)),
  );
});
test("食材不足仍记录制作，撤销只恢复实际扣减量", () => {
  const before = s.read().inventory;
  const tofu = before.find((x) => x.name === "豆腐");
  const recipe = { title: "缺料测试", servings: 1, ingredients: [i("豆腐", 9999, "g"), i("不存在的食材", 1, "个")] };
  const log = s.cook(recipe, 1, "partial");
  assert.equal(log.deductions.reduce((n, x) => n + x.quantity, 0), tofu.quantity);
  assert(!s.read().inventory.some((x) => x.name === "豆腐"));
  assert.throws(() => s.cook(recipe, 1, "partial"));
  s.undo();
  assert.equal(s.read().inventory.find((x) => x.name === "豆腐").quantity, tofu.quantity);
  assert(!s.read().inventory.some((x) => x.name === "不存在的食材"));
});
test("多道菜合并需求后再减库存，避免少买", () => {
  assert.equal(
    d
      .check(
        [
          ...d.requirements(seed.recipes[0], 1),
          ...d.requirements(seed.recipes[0], 1),
        ],
        s.read().inventory,
      )
      .find((i) => i.name === "番茄").missing,
    1,
  );
});
test("公斤批次扣除半克仍准确扣减", () => {
  assert.equal(
    d.consume([i("盐", 0.5, "g")], [i("盐", 1, "kg")]).inventory[0].quantity,
    0.9995,
  );
});
test("小数扣减不产生浮点余量", () => {
  assert.equal(
    d.consume([i("盐", 0.1, "g")], [i("盐", 0.3, "g")]).inventory[0].quantity,
    0.2,
  );
});
test("保存、收藏去重、清空示例数据", () => {
  const id = s.saveRecipe({
    ...seed.recipes[0],
    id: undefined,
    title: "自制面",
  });
  assert(s.recipe(id).mine);
  s.collect(seed.recipes[2]);
  s.collect(seed.recipes[2]);
  assert.equal(s.read().recipes.filter((r) => r.id === "r3").length, 1);
  s.clear();
  assert.equal(s.read().inventory.length, 0);
  assert.equal(s.read().demo, false);
});
console.log(`${tests} domain tests passed`);

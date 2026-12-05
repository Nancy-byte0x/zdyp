const assert = require("assert"),
  d = require("../miniprogram/utils/domain"),
  seed = require("../miniprogram/utils/seed"),
  merge = require("../miniprogram/utils/merge"),
  migration = require("../miniprogram/utils/migrate");
global.wx = { getStorageSync: () => null, setStorageSync: () => {} };
const n = require("../miniprogram/utils/nutrition");
let total = 0;
function test(title, fn) {
  fn();
  total++;
  console.log("✓ " + title);
}
const clone = (x) => JSON.parse(JSON.stringify(x));
test("旧保鲜期不伪造为入库日期，迁移保留食谱与库存", () => {
  const old = seed.create();
  old.version = 1;
  old.inventory[0] = {
    id: "old",
    name: "番茄",
    quantity: 2,
    unit: "个",
    expiry: "2026-10-23",
  };
  const result = migration.migrate(old);
  assert.equal(result.version, 2);
  assert.equal(result.inventory[0].storedOn, "");
  assert.equal(result.inventory[0].zone, "chilled");
  assert(!("expiry" in result.inventory[0]));
  assert(old.inventory[0].expiry);
  assert.equal(result.recipes.length, old.recipes.length);
});
test("一周提醒在第8天触发，第7天不触发", () => {
  assert.equal(d.storedDays(seed.day(-7)), 7);
  assert.equal(d.storedDays(seed.day(-8)), 8);
  assert.equal(d.storedDays(""), null);
});
test("早中晚时间边界", () => {
  assert(d.mealTime(5).title.startsWith("早上"));
  assert(d.mealTime(10).title.startsWith("早上"));
  assert(d.mealTime(11).title.startsWith("中午"));
  assert(d.mealTime(15).title.startsWith("中午"));
  assert(d.mealTime(16).title.startsWith("今晚"));
  assert(d.mealTime(23).title.startsWith("今晚"));
  assert(d.mealTime(0).title.startsWith("今晚"));
});
test("食材及主食参考条目保留来源、生熟口径和默认图", () => {
  assert(n.all().length >= 45);
  assert(n.match("面条"));
  for (const f of n.all()) {
    assert(f.kcal100g >= 0 && f.fdcId && f.state);
    assert(f.sourceUrl.startsWith("https://fdc.nal.usda.gov"));
    assert(
      require("fs").existsSync(
        require("path").join(
          __dirname,
          "../miniprogram/assets/" + f.art + ".png",
        ),
      ),
    );
  }
});
test("热量按克数、千克与总份数估算", () => {
  const res = n.estimate(
    [
      { name: "鸡胸肉", quantity: 0.2, unit: "kg" },
      { name: "西兰花", quantity: 100, unit: "g" },
    ],
    2,
  );
  assert.equal(res.calories, 137);
  assert(res.complete);
});
test("常见计数单位按默认重量自动估算，忽略旧可食重量", () => {
  assert(n.estimate([{ name: "鸡蛋", quantity: 2, unit: "个" }], 1).complete);
  assert.equal(
    n.estimate([{ name: "鸡蛋", quantity: 2, unit: "个", grams: 100 }], 1)
      .calories,
    143,
  );
});
test("生米与熟米不同，未匹配食材不当零热量", () => {
  assert.equal(n.match("大米").kcal100g, 365);
  assert.equal(n.match("米饭").kcal100g, 130);
  const res = n.estimate(
    [
      { name: "鸡胸肉", quantity: 100, unit: "g" },
      { name: "未知食材", quantity: 100, unit: "g" },
    ],
    1,
  );
  assert.equal(res.calories, 0);
  assert.equal(res.partial, 120);
  assert(!res.complete);
});
test("双设备改不同记录可以合并，不丢制作库存或食谱", () => {
  const base = merge.empty();
  base.inventory = [{ id: "a", quantity: 3 }];
  const local = clone(base),
    remote = clone(base);
  local.inventory[0].quantity = 1;
  remote.recipes = [{ id: "r", title: "新菜" }];
  const result = merge.merge(base, local, remote);
  assert.equal(result.conflicts.length, 0);
  assert.equal(result.state.inventory[0].quantity, 1);
  assert.equal(result.state.recipes[0].title, "新菜");
});
test("相同库存并发修改阻止静默覆盖，允许明确选择版本", () => {
  const base = merge.empty();
  base.inventory = [{ id: "a", quantity: 3 }];
  const local = clone(base),
    remote = clone(base);
  local.inventory[0].quantity = 1;
  remote.inventory[0].quantity = 2;
  assert.equal(merge.merge(base, local, remote).conflicts.length, 1);
  assert.equal(
    merge.merge(base, local, remote, "remote").state.inventory[0].quantity,
    2,
  );
});
test("删除与编辑的冲突也保留核对机会", () => {
  const base = merge.empty();
  base.recipes = [{ id: "a", title: "汤" }];
  const local = clone(base),
    remote = clone(base);
  local.recipes = [];
  remote.recipes[0].title = "蛋汤";
  assert.equal(merge.merge(base, local, remote).conflicts.length, 1);
});
test("云数据库字段顺序不同不制造假冲突", () =>
  assert(merge.same({ id: "a", v: 1 }, { v: 1, id: "a" })));
console.log(total + " v2 feature tests passed");

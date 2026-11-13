const aliases = {
  西红柿: "番茄",
  西兰花菜: "西兰花",
  大蒜: "蒜",
  克: "g",
  千克: "kg",
  公斤: "kg",
  毫升: "ml",
  升: "L",
};
function name(n) {
  return aliases[String(n || "").trim()] || String(n || "").trim();
}
function unit(u) {
  return aliases[String(u || "").trim()] || String(u || "").trim();
}
let ruleMap;
function setCountRules(rows) {
  if (!Array.isArray(rows)) return;
  ruleMap = new Map(rows.filter(r=>r && r.name && r.unit && Array.isArray(r.aliases)).map(r=>[name(r.name),r]));
}
function foodUnit(food, raw) {
  if (!ruleMap) {
    let saved;
    try { saved=wx.getStorageSync(require("../config").storageKey("food.countUnits.v1")); } catch (_) {}
    setCountRules(Array.isArray(saved)?saved:require("../data/count-units"));
  }
  const r=ruleMap.get(name(food)), u=unit(raw);
  return r && (!u || r.aliases.includes(u)) ? r.unit : u;
}
function base(i, stockUnits = true) {
  const u = stockUnits ? foodUnit(i.name,i.unit) : unit(i.unit);
  return {
    name: name(i.name),
    unit: u === "kg" ? "g" : u === "L" ? "ml" : u,
    quantity: Number(i.quantity) * (u === "kg" || u === "L" ? 1000 : 1),
  };
}
function key(i) {
  const b = base(i);
  return b.name + "|" + b.unit;
}
function round(n) {
  return Math.round(n * 1000000) / 1000000;
}
function today() {
  const d = new Date();
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
function days(expiry) {
  if (!expiry) return null;
  return Math.round(
    (new Date(expiry + "T00:00:00").getTime() -
      new Date(today() + "T00:00:00").getTime()) /
      86400000,
  );
}
function aggregate(items) {
  const map = {};
  items.forEach((i) => {
    const b = base(i);
    if (!b.name || !Number.isFinite(b.quantity) || b.quantity <= 0 || !b.unit)
      return;
    const k = key(b);
    if (!map[k]) map[k] = { ...b, quantity: 0 };
    map[k].quantity = round(map[k].quantity + b.quantity);
  });
  return Object.values(map);
}
function requirements(recipe, servings) {
  return aggregate(
    recipe.ingredients.map((i) => ({
      ...i,
      quantity: (Number(i.quantity) * servings) / recipe.servings,
    })),
  );
}
function mainIngredients(recipe) {
  const { role } = require("./seasonings");
  return (recipe.ingredients || []).filter((item) => role(item) === "main");
}
function mainCount(recipe) {
  return new Set(mainIngredients(recipe).map((item) => name(item.name)).filter(Boolean)).size;
}
function missingMainCount(recipe, inventory) {
  const missing = check(mainIngredients(recipe), inventory).filter((item) => !item.enough);
  return new Set(missing.map((item) => item.name)).size;
}
// Quantitative needs use normal unit/serving arithmetic. “适量” only tests presence;
// its shopping quantity is one checklist entry, never a recipe weight or deduction.
function shoppingNeeds(meals, inventory) {
  const role=require("./seasonings").role, measured=[], optional=new Set(), spices=new Set();
  for(const {recipe,servings} of meals) {
    for(const i of recipe.ingredients) {
      const n=name(i.name);
      if(!n)continue;
      if(role(i)==="seasoning"){spices.add(n);continue;}
      if(role(i)==="extra" && (i.unit==="适量" || !(Number(i.quantity)>0))){optional.add(n);continue;}
      measured.push({...i,quantity:Number(i.quantity)*servings/(recipe.servings||1)});
    }
  }
  const needs=check(measured,inventory);
  for(const n of optional) {
    if(needs.some(i=>i.name===n))continue;
    const enough=inventory.some(i=>name(i.name)===n && Number(i.quantity)>0);
    needs.push({name:n,unit:"适量",quantity:1,enough,missing:enough?0:1});
  }
  return {needs,spices:[...spices]};
}
function check(items, inventory) {
  const stock = aggregate(inventory);
  return aggregate(items).map((i) => {
    const have = stock.find((s) => key(s) === key(i));
    const available = have ? have.quantity : 0;
    return {
      ...i,
      available,
      missing: round(Math.max(0, i.quantity - available)),
      enough: available >= i.quantity,
    };
  });
}
function consume(items, inventory) {

  const stock = inventory.map((i) => ({ ...i }));
  const deductions = [];
  aggregate(items).forEach((req) => {
    let left = req.quantity;
    stock
      .filter((i) => i.quantity > 0 && key(i) === key(req))
      .sort((a, b) =>
        (a.storedOn || "9999").localeCompare(b.storedOn || "9999"),
      )
      .forEach((i) => {
        if (left <= 0) return;
        const b = base(i),
          take = Math.min(b.quantity, left),
          factor = b.quantity / i.quantity;
        const quantity = round(take / factor);
        deductions.push({ ...i, quantity });
        i.quantity = round(i.quantity - quantity);
        left = round(left - take);
      });
  });
  return { inventory: stock.filter((i) => i.quantity > 0), deductions };
}
function storedDays(date) {
  const n = days(date);
  return n === null || !Number.isFinite(n) ? null : Math.max(0, -n);
}
function mealTime(hour) {
  return hour >= 5 && hour < 11
    ? { title: "早上，吃点什么？", greeting: "先把早餐吃好，再去忙生活。" }
    : hour >= 11 && hour < 16
      ? { title: "中午，吃点什么？", greeting: "忙到中场，也要认真吃一顿。" }
      : { title: "今晚，吃点什么？", greeting: "收工回家，做点自己喜欢的。" };
}
// Count calendar days in China time, including the first recipe's date as day one.
function eatingDays(firstRecipeAt, now = Date.now()) {
  if (
    !Number.isFinite(firstRecipeAt) ||
    firstRecipeAt <= 0 ||
    firstRecipeAt > now
  )
    return 0;
  const day = (timestamp) => Math.floor((timestamp + 8 * 3600000) / 86400000);
  return day(now) - day(firstRecipeAt) + 1;
}
module.exports = {
  foodUnit, setCountRules, eatingDays,
  storedDays,
  mealTime,
  name,
  unit,
  base,
  key,
  round,
  today,
  days,
  aggregate,
  requirements, mainIngredients, mainCount, missingMainCount, shoppingNeeds,
  check,
  consume,
};

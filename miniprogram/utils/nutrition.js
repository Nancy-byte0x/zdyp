const FOOD_KEY = require("../config").storageKey("zhongdeng.foods.v1");
const bundled = require("../data/foods");
const d = require("./domain");
let cache = null;
function all() {
  if (cache) return cache;
  try {
    const saved = wx.getStorageSync(FOOD_KEY);
    if (Array.isArray(saved) && saved.length) return (cache = saved);
  } catch (e) {}
  return bundled;
}
function set(items) {
  if (!Array.isArray(items) || !items.length) return;
  cache = items;
  wx.setStorageSync(FOOD_KEY, items);
}
function match(name, id) {
  return all().find((f) =>
    id
      ? f.id === id
      : f.name === d.name(name) || (f.aliases || []).includes(d.name(name)),
  );
}
function art(name, category) {
  const f = match(name);
  if (f) return f.imageUrl || "/assets/" + f.art + ".png";
  return (
    "/assets/" +
    ({ 蔬果: "greens", 肉鲜: "chicken", 蛋奶: "egg", 主食: "rice-food" }[
      category
    ] || "jar") +
    ".png"
  );
}
function cookingEstimate(steps = "") {
  const text = (Array.isArray(steps) ? steps.join("。") : steps).replace(/(?:不|无需|不用)(?:油炸|煎|炒)/g, "");
  // Product heuristics per recipe, not measured oil absorption.
  if (/空气炸/.test(text) && !/油炸|炸至|炸熟/.test(text)) return { method: "空气炸", oilGrams: 0 };
  if (/油炸|炸至|炸熟/.test(text)) return { method: "油炸", oilGrams: 15 };
  if (/煎/.test(text)) return { method: "煎", oilGrams: 8 };
  if (/炒/.test(text)) return { method: "炒", oilGrams: 5 };
  return { method: /蒸|煮|炖|焖|烤|拌/.test(text) ? "蒸煮炖烤等" : "未识别", oilGrams: 0 };
}
function estimate(items, servings, steps = "") {
  items = items.filter((i) => !require("./seasonings").isSeasoning(i));
  const cooking = cookingEstimate(steps);
  let total = 0;
  const missing = [];
  items.forEach((i) => {
    const f = match(i.name, i.nutritionId);
    const base = d.base(i);
    const grams =
      Number(i.grams) > 0
        ? Number(i.grams)
        : base.unit === "g"
          ? base.quantity
          : 0;
    const unitGrams = f && f.gramsPerUnit && Number(f.gramsPerUnit[base.unit]);
    const weight = grams || (unitGrams > 0 ? unitGrams * base.quantity : 0);
    const volumeCalories = f && base.unit === "ml" && Number.isFinite(f.kcal100ml) && f.kcal100ml >= 0 && base.quantity > 0;
    if (!f || (!volumeCalories && (!Number.isFinite(weight) || weight <= 0)) || !Number.isFinite(f.kcal100g) || f.kcal100g < 0) {
      missing.push({
        name: i.name,
        reason: !f ? "未匹配食材库" : "需补可食重量",
      });
      return;
    }
    total += volumeCalories && !grams ? f.kcal100ml * base.quantity / 100 : f.kcal100g * weight / 100;
  });
  const baseTotal = total;
  if (items.length) total += cooking.oilGrams * 9;
  const partial = Math.round(total / (Number(servings) || 1));
  return {
    calories: missing.length ? 0 : partial,
    partial,
    complete: items.length > 0 && !missing.length,
    missing,
    total: Math.round(total),
    method: cooking.method,
    assumedOilGrams: cooking.oilGrams,
    baseTotal: Math.round(baseTotal),
    model: "food-method-v1",
  };
}
function unitHint(i) {
  if (/奶/.test(i.name || "") && ["瓶", "盒", "袋", "罐", "包"].includes(i.unit))
    return i.name + "：请按包装容量换算为总毫升数（ml），例如2瓶×250ml=500ml；不要只把单位改成ml。";
  return "";
}
module.exports = { all, set, match, art, estimate, unitHint };

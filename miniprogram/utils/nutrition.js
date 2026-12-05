const FOOD_KEY = require("../config").storageKey("zhongdeng.foods.v1");
const bundled = require("../data/foods");
const d = require("./domain");
let cache = null;
function all() {
  if (cache) return cache;
  try {
    const saved = wx.getStorageSync(FOOD_KEY);
    if (Array.isArray(saved) && saved.length) return (cache = mergeCatalogue(saved));
  } catch (e) {}
  return bundled;
}
function set(items) {
  if (!Array.isArray(items) || !items.length) return;
  cache = mergeCatalogue(items);
  wx.setStorageSync(FOOD_KEY, items);
}
function mergeCatalogue(items) {
  return [...items, ...bundled.filter(f => !items.some(item => item.id === f.id))];
}
function match(name, id) {
  const value=d.name(name);
  const items=all();
  const found=items.find(f=>id ? f.id===id : f.name===value || (f.aliases || []).includes(value));
  if(found)return found;
  const fallback=bundled.find(f=>f.name===value || (f.aliases || []).includes(value));
  const current=fallback && items.find(f=>f.id===fallback.id);
  return current && current.managed ? undefined : current || fallback;
}
const VISUAL_KEY=require("../config").storageKey("food.produceVisuals.v1");
let visuals;
function produceVisual(name) {
  if (!visuals) {
    try { visuals=wx.getStorageSync(VISUAL_KEY); } catch (_) {}
    if(!Array.isArray(visuals) || !visuals.length) visuals=require("../data/produce-visuals");
  }
  const canonical=d.name(name);
  return visuals.find(f=>f.name===canonical || (f.aliases || []).includes(canonical));
}
function setVisuals(items) {
  if(!Array.isArray(items) || !items.length)return;
  visuals=items;
  wx.setStorageSync(VISUAL_KEY,items);
}
const MEAT_KEY=require("../config").storageKey("food.meatVisuals.v1");
let meatVisuals;
function meatVisual(name) {
  if(!meatVisuals) {
    try{meatVisuals=wx.getStorageSync(MEAT_KEY);}catch(_){}
    if(!Array.isArray(meatVisuals) || !meatVisuals.length)meatVisuals=require("../data/meat-visuals");
  }
  const canonical=d.name(name).replace(/^(?:(?:新鲜|冷鲜|冷冻|冰鲜|去皮|去骨|厚切|薄切|鲜))+/,"");
  return meatVisuals.find(item=>item.name===canonical || (item.aliases || []).includes(canonical));
}
function setMeatVisuals(items) {
  if(!Array.isArray(items) || !items.length)return;
  meatVisuals=items;wx.setStorageSync(MEAT_KEY,items);
}
function category(name,fallback) {
  const visual=produceVisual(name) || meatVisual(name), food=match(name);
  if(food && food.managed)return food.category === "主食" ? "其他" : food.category;
  if(visual)return visual.category;
  if(food && food.category)return food.category === "主食" ? "其他" : food.category;
  const value=d.name(name);
  if(/鸡精|鸡粉|蚝油|鱼露|虾酱|蟹味菇|鸡腿菇|鸡枞|鱼腥草|鱼香|肉桂|肉豆蔻|素肉|素鸡|素鸭|植物肉|人造肉/.test(value))return fallback || "其他";
  if(/鸡蛋|鸭蛋|鹅蛋|鹌鹑蛋|牛奶|羊奶|酸奶|奶酪|黄油|奶油/.test(value))return "蛋奶";
  if(/猪肉|牛肉|羊肉|鸡肉|鸭肉|鹅肉|兔肉|排骨|五花肉|瘦肉|肉馅|肉末|里脊|鸡胸|鸡腿|鸡翅|鸭腿|鸭胸|鸭翅|肥牛|肥羊|牛腩|牛腱|牛排|牛肚|牛筋|牛尾|羊排|猪肝|猪蹄|猪肚|猪血|鸭血|鸡爪|火腿|培根|香肠|腊肠|鱼|虾|蟹|蛤蜊|花蛤|扇贝|青口|生蚝|牡蛎|鱿鱼|墨鱼|章鱼|海参|鲍鱼/.test(value))return "肉鲜";
  return fallback || "其他";
}
function art(name, storedCategory) {
  const f = match(name);
  const visual=produceVisual(name) || meatVisual(name);
  if (f && f.managed) return f.imageUrl || "/assets/"+f.art+".png";
  if (visual) return f && f.imageUrl || "/assets/"+visual.art+".png";
  if (f) return f.imageUrl || "/assets/" + f.art + ".png";
  return (
    "/assets/" +
    ({ 蔬果: "greens", 肉鲜: "chicken", 蛋奶: "egg", 主食: "rice-food" }[
      category(name,storedCategory)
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
    const f = match(i.name);
    const base = d.base(i, false);
    const grams = base.unit === "g" ? base.quantity : 0;
    // Count weights are product heuristics, not measured edible weights.
    const defaults = {鸡蛋:{个:50},番茄:{个:150},土豆:{个:200},洋葱:{个:200},胡萝卜:{根:100},黄瓜:{根:200},茄子:{根:200},青椒:{个:80},香菜:{把:30,根:30,个:30},面条:{把:100,碗:200},米饭:{碗:150}};
    const unitGrams = f && Number((f.gramsPerUnit || {})[base.unit] || (defaults[f.name] || {})[base.unit]);
    const weight = grams || (unitGrams > 0 ? unitGrams * base.quantity : 0);
    const volumeCalories = f && base.unit === "ml" && Number.isFinite(f.kcal100ml) && f.kcal100ml >= 0 && base.quantity > 0;
    if (!f || (!volumeCalories && (!Number.isFinite(weight) || weight <= 0)) || !Number.isFinite(f.kcal100g) || f.kcal100g < 0) {
      missing.push({
        name: i.name,
        reason: !f ? "暂无参考数据" : "暂无法换算该用量",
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
module.exports = { category, setVisuals, setMeatVisuals, all, set, match, art, estimate, unitHint };

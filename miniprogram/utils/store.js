const seed = require("./seed"),
  d = require("./domain");
const config = require("../config");
const KEY = config.storageKey("zhongdeng.kitchen.v2");
const listeners = new Set();
let locked = false;
function lock() {
  locked = true;
  notify();
}
function unlock() {
  locked = false;
}
function readUnsafe() {
  return read(true);
}
function id(prefix) {
  return (
    prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
  );
}
function read(internal = false) {
  if (locked && !internal) return require("./merge").empty();
  const data = wx.getStorageSync(KEY);
  if (data && data.version === 2) return data;
  const old = (config.environment === "development" ? wx.getStorageSync("fanyouzhuoluo.v1") : null);
  const fresh =
    old && old.version === 1
      ? require("./migrate").migrate(old)
      : require("./merge").empty();
  wx.setStorageSync(KEY, fresh);
  return fresh;
}
function notify() {
  listeners.forEach((fn) => fn());
}
function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function replace(state) {
  wx.setStorageSync(KEY, state);
  notify();
}
function write(fn) {
  if (locked) throw Error("请先登录，确认自己的厨房");
  const state = read();
  const result = fn(state);
  require("./examples").mark(state);
  state.edited = true;
  wx.setStorageSync(KEY, state);
  notify();
  require("./sync").schedule();
  return result;
}
function recipe(id) {
  return require("./examples")
    .recipes(read())
    .find((r) => r.id === id);
}
function addInventory(items) {
  write((s) => {
    items.forEach((i) => {
      if (
        !i.name.trim() ||
        !Number.isFinite(Number(i.quantity)) ||
        Number(i.quantity) <= 0
      )
        throw Error("请填写有效的名称和数量");
      s.inventory.push({
        ...i,
        name: d.name(i.name),
        unit: d.foodUnit(i.name,i.unit),
        quantity: Number(i.quantity),
        storedOn: i.storedOn || d.today(),
        zone: i.zone === "frozen" ? "frozen" : "chilled",
        id: id("i"),
      });
    });
  });
}
function saveRecipe(r) {
  if(r.reviewStatus&&r.reviewStatus!=='approved')throw Error('该版本尚未通过内容审核，请在我的审核记录中处理');
  r = require("./recipe-classification").decorate(r);
  if (!r.originAuthor && r.publicId && !r.isOwner && r.author !== "我的家常")
    r = {
      ...r,
      originAuthor: {
        nickname: r.author,
        avatarFile: r.authorAvatarFile || "",
        authorId: r.authorId || "",
        publicId: r.publicId,
      },
    };
  return write((s) => {
    if (!s.firstRecipeAt) s.firstRecipeAt = Date.now();
    const previous = s.recipes.find((x) => x.id === r.id);
    const content = (x) => JSON.stringify([x.title, x.ingredients, x.steps, x.stepImages, x.coverFile, x.servings, x.minutes, x.note]);
    const saved = {
      ...r,
      adapted: !!r.adapted || !!(r.originAuthor && previous && content(previous) !== content(r)),
      id: r.example ? id("r") : r.id || id("r"),
      example: false,
      mine: true,
      author: r.originAuthor ? r.originAuthor.nickname : "我的家常",
    };
    const index = s.recipes.findIndex((x) => x.id === saved.id);
    if (index >= 0) s.recipes[index] = saved;
    else s.recipes.unshift(saved);
    return saved.id;
  });
}
function collect(r) {
  return write((s) => {
    if (r.example) {
      const saved = {
        ...r,
        id: id("r"),
        example: false,
        mine: true,
        author: "我的家常",
      };
      s.recipes.unshift(saved);
      return saved.id;
    }
    const originAuthor = r.originAuthor || {
      nickname: r.author,
      avatarFile: r.authorAvatarFile || "",
      authorId: r.authorId || "",
      publicId: r.publicId || r.id,
    };
    r = { ...r, originAuthor };
    const old = s.recipes.find((x) => x.id === r.id);
    if (old) {
      old.mine = true;
      old.originAuthor = originAuthor;
      old.author = r.author;
      old.authorAvatarFile = r.authorAvatarFile || "";
      old.authorAvatar = r.authorAvatar || "";
    } else s.recipes.unshift(JSON.parse(JSON.stringify({ ...r, mine: true })));
  });
}
function addShopping(items, spices = []) {
  return write((s) => {
    d.aggregate(items).forEach((i) => {
      const old = s.shopping.find((x) => d.key(x) === d.key(i));
      const target=old || {...i,id:id("s")};
      target.quantity=Math.max(target.quantity,i.quantity);
      if(spices.length)target.seasoningHints=[...new Set([...(target.seasoningHints||[]),...spices])];
      if(!old)s.shopping.push(target);
    });
  });
}
function purchase(itemId) {
  write((s) => {
    const item = s.shopping.find((i) => i.id === itemId);
    if (!item) throw Error("该条目已入库");
    const {seasoningHints, ...food}=item;
    s.inventory.push({
      ...food,
      id: id("i"),
      category: "其他",
      storedOn: d.today(),
      zone: "chilled",
    });
    s.shopping = s.shopping.filter((i) => i.id !== itemId);
  });
}
function cook(r, servings, sessionId) {
  if (r.example) throw Error("请先保存为自己的食谱，再开始制作");
  return write((s) => {
    if (s.logs.some((l) => l.sessionId === sessionId))
      throw Error("这次制作已经记录了");
    const result = d.consume(d.requirements(r, servings), s.inventory);
    s.inventory = result.inventory;
    s.logs.unshift({
      id: id("l"),
      sessionId,
      title: r.title,
      servings,
      createdAt: Date.now(),
      deductions: result.deductions,
    });
    return s.logs[0];
  });
}
function menuMeals(state, planId) {
  const plan = state.plans.find(item => item.id === planId);
  if (!plan) throw Error("菜单已不存在，请刷新后重试");
  const items = require("./menus").items(plan,state.recipes);
  if (!items.length || items.some(item => item.missing || item.recipe.example))
    throw Error("菜单中有食谱已移除或尚未保存，请重新搭配菜单");
  return {plan, meals:items.map(item => ({recipe:item.recipe, servings:item.servings}))};
}
function menuNeeds(planId) {
  const state = read();
  const {plan, meals} = menuMeals(state, planId);
  return {plan, count:meals.length, ...d.shoppingNeeds(meals, state.inventory)};
}
function cookMenu(planId) {
  return write(state => {
    const {plan, meals} = menuMeals(state, planId);
    const sessionId = "menu:" + plan.id;
    if (plan.completedAt || state.logs.some(log => log.sessionId === sessionId))
      throw Error("这份菜单已完成，请勿重复确认");
    const needs = meals.flatMap(({recipe, servings}) => d.requirements(recipe, servings));
    const result = d.consume(needs, state.inventory);
    const createdAt = Date.now();
    const log = {id:id("l"), sessionId, planId:plan.id, title:plan.name,
      meals:meals.map(({recipe, servings}) => ({recipeId:recipe.id,title:recipe.title,servings})),
      createdAt, deductions:result.deductions};
    state.inventory = result.inventory;
    state.logs.unshift(log);
    plan.completedAt = createdAt;
    plan.completionSessionId = sessionId;
    return log;
  });
}
function undo() {
  write((s) => {
    const log = s.logs[0];
    if (!log) throw Error("没有可以撤销的记录");
    log.deductions.forEach((i) => {
      const old = s.inventory.find(
        (x) =>
          x.id === i.id &&
          x.name === i.name &&
          x.unit === i.unit &&
          x.storedOn === i.storedOn &&
          x.zone === i.zone,
      );
      if (old) old.quantity = d.round(old.quantity + i.quantity);
      else s.inventory.push({ ...i, id: id("i") });
    });
    if (log.planId) {
      const plan = s.plans.find(item => item.id === log.planId && item.completionSessionId === log.sessionId);
      if (plan) {
        delete plan.completedAt;
        delete plan.completionSessionId;
      }
    }
    s.logs.shift();
  });
}
function clear() {
  if (locked) throw Error("请先登录");
  const firstRecipeAt = read().firstRecipeAt;
  const s = require("./merge").empty();
  if (firstRecipeAt) s.firstRecipeAt = firstRecipeAt;
  s.demo = false;
  s.inventoryStarted = true;
  s.recipesStarted = true;
  replace(s);
  require("./sync").schedule();
}
function hideExamples(table) {
  write((state) => {
    state[table === "inventory" ? "inventoryStarted" : "recipesStarted"] = true;
  });
}
function isCollected(recipe) {
  const publicId = recipe.publicId || recipe.id;
  return read().recipes.some((r) => r.mine && (r.id === recipe.id || r.publicId === publicId || (r.originAuthor && r.originAuthor.publicId === publicId)));
}
module.exports = {
  isCollected,
  hideExamples,
  lock,
  unlock,
  readUnsafe,
  replace,
  subscribe,
  notify,
  read,
  write,
  id,
  recipe,
  addInventory,
  saveRecipe,
  collect,
  addShopping,
  purchase,
  cook,
  menuNeeds,
  cookMenu,
  undo,
  clear,
};

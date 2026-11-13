const defaults = require("../data/recipe-filters");
function groups(items) {
  return items.filter((g) => g.enabled !== false && Array.isArray(g.options))
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((g) => ({ ...g, options: (g.id === "taste" && g.options.some(o => o.id === "mild" || o.kind === "tags") ? defaults.find(d => d.id === "taste").options : g.options).filter((o) => o.enabled !== false && !(g.id === "foodType" && o.id === "mixed")) }));
}
function usesExpiring(recipe, inventory) {
  const d = require("./domain");
  const names = new Set(inventory.filter((i) => Number(i.quantity) > 0 && d.storedDays(i.storedOn) > 7).map((i) => d.name(i.name)));
  return d.mainIngredients(recipe).some((i) => Number(i.quantity) > 0 && names.has(d.name(i.name)));
}
function matches(recipe, groups, selected) {
  const ingredient = require("./domain").name(selected.mainIngredient);
  if (ingredient && !(recipe.mainNames || require("./domain").mainIngredients(recipe).map(i=>require("./domain").name(i.name))).some(name=>name.includes(ingredient))) return false;
  return groups.every((g) => {
    const option = g.options.find((o) => o.id === selected[g.id]);
    if (!option) return true;
    if (g.id === "taste") return recipe.taste === option.id;
    if (g.id === "foodType") return recipe.foodType === option.name;
    if (option.kind === "expiring") return recipe.usesExpiring === true;
    if (option.kind === "missing") return recipe.missing === Number(option.value);
    if (option.kind === "calories") return Number(recipe.calories) > 0 && Number(recipe.calories) <= Number(option.value);
    if (option.kind === "tags") return (option.values || [option.name]).some((t) => (recipe.tags || []).includes(t));
    return false;
  });
}
async function load() {
  const result = await require("./sync").call("recipeFilters");
  if (!Array.isArray(result.items)) throw Error("筛选配置读取失败");
  return groups(result.items);
}
const cache = new Map();
function inventoryIndex(inventory) {
  const inventoryKey = JSON.stringify(inventory.map(i => [i.name,i.quantity,i.unit,i.storedOn]));
  const d = require("./domain");
  const stock = new Map(d.aggregate(inventory).map(i => [d.key(i), i.quantity]));
  const expiring = new Set(inventory.filter(i => i.quantity > 0 && d.storedDays(i.storedOn) > 7).map(i => d.name(i.name)));
  return recipe => {
    const key = JSON.stringify([recipe.ingredients,recipe.steps,recipe.stepsText,recipe.classification,inventoryKey,d.today()]);
    if (cache.has(key)) return cache.get(key);
    const main = d.mainIngredients(recipe);
    const missing = d.aggregate(main).filter(i => (stock.get(d.key(i)) || 0) < i.quantity);
    const saved = recipe.classification;
    const staticInfo = saved && saved.version === require("./recipe-classification").version ? saved : require("./recipe-classification").derive(recipe);
    const result = {
      ...staticInfo,
      mainNames: main.map(i=>d.name(i.name)),
      missing: new Set(missing.map(i => i.name)).size,
      usesExpiring: main.some(i => i.quantity > 0 && expiring.has(d.name(i.name))),
    };
    if (cache.size >= 2000) cache.delete(cache.keys().next().value);
    cache.set(key,result);
    return result;
  };
}
const controls = {
  mainIngredientInput(e) {
    const value = e.detail.value.slice(0,30);
    if (this.data.moreFiltersOpen) {
      this.setData({draftFilters:{...this.data.draftFilters,mainIngredient:value}});
      return;
    }
    this.setData({selectedFilters:{...this.data.selectedFilters,mainIngredient:value}});
    clearTimeout(this.mainIngredientTimer);
    this.mainIngredientTimer=setTimeout(()=>this.applyFilters(),300);
  },
  toggleMoreFilters() {
    const moreFiltersOpen = !this.data.moreFiltersOpen;
    this.setData({ moreFiltersOpen, draftFilters: {...this.data.selectedFilters} });
    const tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setData({ hidden: moreFiltersOpen });
  },
  closeFilters() {
    clearTimeout(this.mainIngredientTimer);
    this.setData({ moreFiltersOpen: false });
    const tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setData({ hidden: false });
  },
  resetDraft() { this.setData({ draftFilters: {} }); },
  applyDraft() {
    this.setData({selectedFilters: {...this.data.draftFilters}});
    this.applyFilters();
    this.closeFilters();
  },
  stopFilterTap() {},
  filter(e) {
    const { group, value } = e.currentTarget.dataset;
    if (this.data.moreFiltersOpen) {
      this.setData({draftFilters: {...this.data.draftFilters, [group]: value}});
      return;
    }
    this.setData({ selectedFilters: { ...this.data.selectedFilters, [group]: value } });
    this.applyFilters();
  },
};
function serverFilters(groups, selected) {
  const result = {};
  const ingredient = require("./domain").name(selected.mainIngredient);
  if (ingredient) result.mainIngredient = ingredient.slice(0,30);
  for (const group of groups) {
    const option = group.options.find(o => o.id === selected[group.id]);
    if (!option) continue;
    if (group.id === "foodType") result.foodType = option.name;
    if (group.id === "taste" || group.id === "stock") result[group.id] = option.id;
    if (group.id === "energy") result.energy = Number(option.value);
    if (option.kind === "tags" && group.id !== "foodType") result.tags = option.values || [option.name];
  }
  return result;
}
module.exports = {serverFilters, inventoryIndex, controls, defaults: groups(defaults), groups, matches, usesExpiring, load };

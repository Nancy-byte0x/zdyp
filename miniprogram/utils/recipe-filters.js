const defaults = require("../data/recipe-filters");
function groups(items) {
  return items.filter((g) => g.enabled !== false && Array.isArray(g.options))
    .sort((a, b) => (a.order || 0) - (b.order || 0))
    .map((g) => ({ ...g, options: g.options.filter((o) => o.enabled !== false && !(g.id === "foodType" && o.id === "mixed")) }));
}
function usesExpiring(recipe, inventory) {
  const d = require("./domain");
  const names = new Set(inventory.filter((i) => Number(i.quantity) > 0 && d.storedDays(i.storedOn) > 7).map((i) => d.name(i.name)));
  return (recipe.ingredients || []).some((i) => Number(i.quantity) > 0 && names.has(d.name(i.name)));
}
function matches(recipe, groups, selected) {
  return groups.every((g) => {
    const option = g.options.find((o) => o.id === selected[g.id]);
    if (!option) return true;
    if (g.id === "foodType") return require("./food-type").classify(recipe) === option.name;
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
module.exports = { defaults: groups(defaults), groups, matches, usesExpiring, load };

const defaults = require("../data/tags");
let rules = defaults;
function recommend(r) {
  const content = [
    r.title,
    r.stepsText,
    ...(r.ingredients || []).map((i) => i.name),
  ].join(" ");
  const values = {
    ...r,
    ingredientCount: (r.ingredients || []).filter((i) =>
      String(i.name || "").trim() && !require("./seasonings").isSeasoning(i)
    ).length,
  };
  return rules
    .filter((t) => {
      if (t.enabled === false || require("./food-type").labels.includes(t.name)) return false;
      if (t.keywords) return t.keywords.some((k) => content.includes(k));
      let value = values[t.field];
      if (t.field === "calories" && (!r.calorieComplete || !Number(value)))
        return false;
      if (t.field === "ingredientCount" && !value) return false;
      return t.op === "eq"
        ? String(value) === String(t.value)
        : Number(value) > 0 && Number(value) <= Number(t.value);
    })
    .map((t) => t.name)
    .slice(0, 8);
}
async function load() {
  try {
    const r = await require("./sync").call("tags");
    if (r.items && r.items.length) rules = r.items;
  } catch (e) {}
  return rules;
}
function available() {
  return [...new Set(rules.filter((t) => t.enabled !== false && !require("./food-type").labels.includes(t.name)).map((t) => t.name))];
}
module.exports = { recommend, load, available };

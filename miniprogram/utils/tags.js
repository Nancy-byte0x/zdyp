const defaults = require("../data/tags");
let rules = defaults;
const autoNames = ["快手菜", "新手友好", "少食材"];
function recommend(r) {
  const names = new Set((r.ingredients || []).filter(i=>!require("./seasonings").isSeasoning(i))
    .map(i=>require("./domain").name(i.name)).filter(Boolean));
  const minutes = Number(r.minutes);
  const matches = [minutes > 0 && minutes <= 20, r.difficulty === "简单", names.size > 0 && names.size <= 3];
  const enabled = available();
  return autoNames.filter((tag,index)=>matches[index] && enabled.includes(tag));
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
module.exports = { autoNames, recommend, load, available };

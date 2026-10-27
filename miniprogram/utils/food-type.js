const nutrition = require("./nutrition");
const labels = ["荤菜", "素菜", "荤素搭配"];
function classify(recipe) {
  const items = (recipe.ingredients || []).filter((i) => String(i.name || "").trim());
  if (!items.length) return "";
  return items.some((i) => {
    const food = nutrition.match(i.name, i.nutritionId);
    return (food ? food.category : i.category) === "肉鲜";
  }) ? "荤菜" : "素菜";
}
function tags(recipe) {
  const label = classify(recipe);
  return [...(label ? [label] : []), ...(recipe.tags || []).filter((t) => !labels.includes(t))];
}
module.exports = { classify, tags, labels };

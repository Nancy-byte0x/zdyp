const seed = require("./seed");
function isExample(item, state, type) {
  if (item.example || String(item.id || "").startsWith("example-")) return true;
  if (!state.demo || item.example === false) return false;
  const source = type === "inventory" ? seed.create().inventory : seed.recipes;
  const original = source.find((x) => x.id === item.id);
  if (!original) return false;
  const fields = type === "inventory" ? ["name", "quantity", "unit"] : ["title", "ingredients", "steps", "author"];
  return fields.every((key) => JSON.stringify(original[key]) === JSON.stringify(item[key]));
}
// Browsed public recipes are cached with mine=false; they are not personal records.
function isEmpty(state) {
  return (
    !state.inventory.some((i) => !isExample(i, state, "inventory")) &&
    !state.recipes.some((r) => r.mine && !isExample(r, state, "recipes"))
  );
}
function inventory(state) {
  if (!isEmpty(state)) return state.inventory.filter((i) => !isExample(i, state, "inventory"));
  return seed
    .create()
    .inventory.filter((i) => ["i1", "i2", "i4"].includes(i.id))
    .map((i) => ({ ...i, id: "example-" + i.id, example: true }));
}
function recipes(state) {
  if (!isEmpty(state)) return state.recipes.filter((r) => !isExample(r, state, "recipes"));
  return [
    ...state.recipes.filter((r) => !isExample(r, state, "recipes")),
    ...seed.recipes.slice(0, 2).map((r) => ({
      ...JSON.parse(JSON.stringify(r)),
      id: "example-" + r.id,
      example: true,
      author: "总算有谱 · 示例",
    })),
  ];
}
function mark(state) {
  if (state.inventory.length) state.inventoryStarted = true;
  if (state.recipes.some((r) => r.mine)) state.recipesStarted = true;
}
module.exports = { inventory, recipes, mark, isEmpty };

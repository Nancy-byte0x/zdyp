const d = require("./domain");
function index(inventory) {
  const valid = inventory.filter(i => i && typeof i.name === "string" && typeof i.unit === "string" && Number.isFinite(i.quantity) && i.quantity > 0);
  const amounts = new Map(d.aggregate(valid).map(i => [d.key(i), i.quantity]));
  const expired = new Set(valid.filter(i => d.storedDays(i.storedOn) > 7).map(i => d.name(i.name)));
  return recipe => {
    const main = d.mainIngredients(recipe);
    return {mainNames:main.map(i=>d.name(i.name)),missing:new Set(d.aggregate(main).filter(i => (amounts.get(d.key(i)) || 0) < i.quantity).map(i => i.name)).size,
      usesExpiring:main.some(i => i.quantity > 0 && expired.has(d.name(i.name)))};
  };
}
module.exports = {index};

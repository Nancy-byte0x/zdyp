const tables = ["inventory", "recipes", "shopping", "plans", "logs"];
function stable(value) {
  if (value === undefined) return "undefined";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  return (
    "{" +
    Object.keys(value)
      .sort()
      .map((k) => JSON.stringify(k) + ":" + stable(value[k]))
      .join(",") +
    "}"
  );
}
function same(a, b) {
  return stable(a) === stable(b);
}
function empty() {
  return {
    version: 2,
    demo: false,
    inventory: [],
    recipes: [],
    shopping: [],
    plans: [],
    logs: [],
  };
}
// Merge different records automatically, but never silently overwrite a concurrently edited record.
function merge(base, local, remote, choice) {
  const result = {
    ...remote,
    version: 2,
    demo: local.demo,
    edited: !!(local.edited || remote.edited),
    ...(local.inventoryStarted || remote.inventoryStarted
      ? { inventoryStarted: true }
      : {}),
    ...(local.recipesStarted || remote.recipesStarted
      ? { recipesStarted: true }
      : {}),
  };
  const starts = [
    base.firstRecipeAt,
    local.firstRecipeAt,
    remote.firstRecipeAt,
  ].filter((x) => Number.isFinite(x) && x > 0);
  if (starts.length) result.firstRecipeAt = Math.min(...starts);
  const conflicts = [];
  for (const table of tables) {
    const map = (x) => new Map((x[table] || []).map((v) => [v.id, v]));
    const b = map(base),
      l = map(local),
      r = map(remote);
    result[table] = [];
    for (const id of new Set([...l.keys(), ...r.keys(), ...b.keys()])) {
      const before = b.get(id),
        left = l.get(id),
        right = r.get(id);
      let value;
      if (same(left, right)) value = left;
      else if (same(before, left)) value = right;
      else if (same(before, right)) value = left;
      else {
        conflicts.push({
          table,
          id,
          title: (left || right).title || (left || right).name || "记录",
        });
        value = choice === "remote" ? right : left;
      }
      if (value) result[table].push(value);
    }
  }
  return { state: result, conflicts };
}
module.exports = { empty, merge, same };

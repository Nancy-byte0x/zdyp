const d=require("./domain");
function terms(query) {
  const raw=String(query || "").trim();
  const canonical=d.name(raw);
  return [...new Set([raw,canonical,...["西红柿","西兰花菜","大蒜"].filter(name=>d.name(name)===canonical)])].filter(Boolean);
}
function matches(recipe, query, author="") {
  const raw=String(query || "").trim().toLowerCase();
  if(!raw)return true;
  if((String(recipe.title || "")+" "+author).toLowerCase().includes(raw))return true;
  const canonical=d.name(raw);
  const names=recipe.mainNames || d.mainIngredients(recipe).map(i=>d.name(i.name));
  return names.some(name=>name.toLowerCase().includes(canonical));
}
module.exports={matches,terms};

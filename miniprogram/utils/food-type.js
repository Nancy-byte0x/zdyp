const labels = ["荤菜", "素菜", "荤素搭配"];
// Household classification, not a vegetarian certification. Never use the dish title.
const exceptions = /牛肉番茄|鸡蛋果|鱼腥草|鱼香|肉桂|肉豆蔻|肉苁蓉|肉质|果肉|蛋白质|花生蛋白|植物蛋白|豆蛋白|蛋形|蛋型|素鸡|素鸭|素肉|人造肉|植物肉|鸡毛菜|鸡头米|鸡腿菇|鸡枞菌|鸡油菌|鸡精|鸡尾酒|鱼眼泡/g;
const animal = /肉|蛋|鱼|虾|蟹|鸡|鸭|鹅|牛腩|牛腱|牛排|牛肚|牛筋|牛尾|肥牛|肥羊|羊排|羊蝎子|排骨|五花|培根|火腿|香肠|腊肠|猪油|猪肝|猪蹄|猪血|猪肚|猪骨|牛骨|蛤蜊|花蛤|扇贝|青口贝|干贝|生蚝|牡蛎|鱿鱼|海参|蚝油/;
function containsAnimal(text) {
  return String(text || "").replace(exceptions, "").split(/[，,。；;！!、\n]|但是|然后|再(?=放|加|打入|倒入)/).some(part => {
    // Strip a negated/optional ingredient up to the next affirmative cooking action.
    const cleaned=part.replace(/(?:不需要|不必|不要|不用|无需|不放|不加|不含|去掉|省略|可不放|也可以|也可|可选|可放|可加)[^，。；]*?(?=而是|改用|换成|但|$)/g,"");
    return animal.test(cleaned) && !/(?:可选|选用|可省略|可不放)[）)]?\s*$/.test(part);
  });
}
function classify(recipe) {
  const inputs=(recipe.ingredients||[]).map(i=>String(i.name||"").trim()).filter(Boolean);
  const steps=Array.isArray(recipe.steps)?recipe.steps.join("。"):String(recipe.stepsText||"");
  if(!inputs.length && !steps.trim())return "";
  return inputs.some(containsAnimal)||containsAnimal(steps)?"荤菜":"素菜";
}
function tags(recipe) {
  const label = recipe.classification && recipe.classification.version === 1 ? recipe.classification.foodType : classify(recipe);
  return [...(label ? [label] : []), ...(recipe.tags || []).filter((t) => !labels.includes(t))];
}
module.exports = { classify, tags, labels };

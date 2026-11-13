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
  const label = classify(recipe);
  return [...(label ? [label] : []), ...(recipe.tags || []).filter((t) => !labels.includes(t))];
}


const names = ["生抽", "老抽", "酱油", "蚝油", "料酒", "白醋", "陈醋", "米醋", "香醋", "醋", "白砂糖", "白糖", "冰糖", "糖", "食盐", "盐", "黑胡椒粉", "白胡椒粉", "胡椒粉", "花椒粉", "辣椒粉", "孜然粉", "五香粉", "鸡精", "味精", "豆瓣酱", "辣椒酱", "番茄酱", "食用油", "花生油", "橄榄油", "菜籽油", "香油", "芝麻油", "葱", "姜", "蒜"];
const alias={葱花:"葱",葱段:"葱",香葱:"葱",小葱:"葱",大葱:"葱",姜丝:"姜",姜片:"姜",姜末:"姜",生姜:"姜",蒜蓉:"蒜",蒜末:"蒜",蒜瓣:"蒜",大蒜:"蒜",小米辣圈:"小米辣",小米椒:"小米辣"};
const compound=["葱油","蒜蓉酱","姜粉"];
const canonical=n=>alias[n]||n;
function role(i){
 if(["main","extra","seasoning"].includes(i.role))return i.role;
 if(["葱","姜","蒜","小米辣"].includes(canonical(i.name)))return "extra";
 return i.isSeasoning || names.includes(i.name) || compound.includes(i.name)?"seasoning":"main";
}
function isSeasoning(i){return role(i)!=="main";}

const version = 1;
function derive(recipe) {
  const names = new Set((recipe.ingredients || []).filter(i => role(i) === "main").map(i => String(i.name || "").trim()).filter(Boolean));
  return {version, foodType:classify(recipe), taste:(recipe.ingredients || []).some(i => String(i.name || "").includes("辣")) ? "hot" : "plain", mainCount:names.size};
}
function decorate(recipe) { return {...recipe, classification:derive(recipe)}; }
module.exports = {derive, decorate, version};

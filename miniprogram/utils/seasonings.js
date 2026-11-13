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
function detect(text, existing = []) {
  const found = [];
  // Match longer names first, so “白糖” does not also produce “糖”.
  const pattern = new RegExp([...names,...Object.keys(alias),"小米辣",...compound,"洋葱","蒜苗","蒜苔","蒜薹"].sort((a,b) => b.length-a.length).join("|"), "g");
  for (const match of text.matchAll(pattern)) {
    const name = canonical(match[0]);
    if (!isSeasoning({name})) continue;
    const prefix = text.slice(Math.max(0,match.index-3),match.index);
    if (/(?:不放|不加|无需|不用|不需要)$/.test(prefix)) continue;
    if (existing.some(i => canonical(i.name) === name) || found.some(i => canonical(i.name) === name)) continue;
    const amount = text.slice(match.index + match[0].length).match(/^\s*([0-9]+(?:\.[0-9]+)?)\s*(克|g|勺|毫升|ml)/);
    found.push({name, quantity: amount ? Number(amount[1]) : "", unit: amount && /毫升|ml/.test(amount[2]) ? "ml" : amount ? (amount[2]==="勺"?"勺":"g") : "适量", isSeasoning:true});
  }
  return found;
}
module.exports = { role, isSeasoning, detect };

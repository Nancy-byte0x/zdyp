const names = ["生抽", "老抽", "酱油", "蚝油", "料酒", "白醋", "陈醋", "米醋", "香醋", "醋", "白砂糖", "白糖", "冰糖", "糖", "食盐", "盐", "黑胡椒粉", "白胡椒粉", "胡椒粉", "花椒粉", "辣椒粉", "孜然粉", "五香粉", "鸡精", "味精", "豆瓣酱", "辣椒酱", "番茄酱", "食用油", "花生油", "橄榄油", "菜籽油", "香油", "芝麻油", "葱", "姜", "蒜"];
function isSeasoning(i) { return i.isSeasoning === true || names.includes(i.name); }
function detect(text, existing = []) {
  const found = [];
  // Match longer names first, so “白糖” does not also produce “糖”.
  const pattern = new RegExp([...names].sort((a,b) => b.length-a.length).join("|"), "g");
  for (const match of text.matchAll(pattern)) {
    const name = match[0];
    const prefix = text.slice(Math.max(0,match.index-3),match.index);
    if (/(?:不放|不加|无需|不用|不需要)$/.test(prefix)) continue;
    if (existing.some(i => i.name === name) || found.some(i => i.name === name)) continue;
    const amount = text.slice(match.index + name.length).match(/^\s*([0-9]+(?:\.[0-9]+)?)\s*(克|g|毫升|ml)/);
    found.push({name, quantity: amount ? Number(amount[1]) : "", unit: amount && /毫升|ml/.test(amount[2]) ? "ml" : "g", isSeasoning:true});
  }
  return found;
}
module.exports = { isSeasoning, detect };

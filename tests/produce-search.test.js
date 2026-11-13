const assert=require('assert'),fs=require('fs'),path=require('path');
global.wx={getStorageSync(){},setStorageSync(){}};
const nutrition=require('../miniprogram/utils/nutrition');
const search=require('../miniprogram/utils/recipe-search');
const serverSearch=require('../cloudfunctions/community/recipe-search');
const produce=require('../miniprogram/data/produce-visuals');
for(const item of produce) for(const name of [item.name,...item.aliases]) {
  assert.equal(nutrition.category(name,'其他'),'蔬果');
  const icon=nutrition.art(name,'其他');
  assert(fs.existsSync(path.join(__dirname,'../miniprogram',icon)));
}
assert.equal(nutrition.art('油麦菜'),'/assets/romaine.png');
assert.equal(nutrition.art('小香芹'),'/assets/celery.png');
assert.equal(nutrition.art('香菜'),'/assets/cilantro.png');
const recipe={title:'家常小炒',ingredients:[{name:'黄牛肉',role:'main'},{name:'西红柿',role:'main'},{name:'蒜',role:'extra'},{name:'盐',role:'seasoning'}]};
for(const match of [search.matches,serverSearch.matches]) {
  assert(match(recipe,'牛肉'));assert(match(recipe,'番茄'));assert(match(recipe,'家常'));
  assert(!match(recipe,'蒜'));assert(!match(recipe,'盐'));
  assert(match(recipe,'小陶','小陶'));assert(!match(recipe,'香菜'));
}
assert(search.matches({title:'蒜蓉虾',ingredients:[]},'蒜'));
console.log('✓ '+produce.length+' 类蔬菜及别名分类/图标文件、主料/菜名/昵称统一搜索和辅料排除通过');

for(const name of ["猪肉","黄牛肉","五花肉","牛腩","鸡腿","鲈鱼","虾仁"])assert.equal(nutrition.category(name,"其他"),"肉鲜");
assert.equal(nutrition.category("猪肉","蔬果"),"肉鲜");
assert.equal(nutrition.category("鸡蛋","肉鲜"),"蛋奶");
for(const name of ["蟹味菇","肉桂","鸡精","鱼露","素肉"])assert.notEqual(nutrition.category(name,"其他"),"肉鲜");
console.log("✓ 肉鲜名称识别、旧分类纠正及蛋奶/菇类/调料排除通过");

const meats=require("../miniprogram/data/meat-visuals");
for(const item of meats)for(const name of [item.name,...item.aliases]){
 assert.equal(nutrition.category(name,"其他"),"肉鲜");
 assert.equal(nutrition.art(name,"其他"),"/assets/"+item.art+".png");
 assert(fs.existsSync(path.join(__dirname,"../miniprogram",nutrition.art(name))));
}
assert.equal(nutrition.art("冷冻猪肉"),"/assets/pork.png");
console.log("✓ "+meats.length+" 类肉鲜及全部别名图标映射通过");

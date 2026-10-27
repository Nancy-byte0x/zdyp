const assert = require('assert');
let storage = {};
global.wx = {getStorageSync:k=>storage[k],setStorageSync:(k,v)=>storage[k]=v};
const parser=require('../miniprogram/utils/parser'),nutrition=require('../miniprogram/utils/nutrition'),seasonings=require('../miniprogram/utils/seasonings'),examples=require('../miniprogram/utils/examples'),seed=require('../miniprogram/utils/seed');
for(const input of ['两瓶牛奶','牛奶2瓶']) {
 const rows=parser.ingredients(input);assert.equal(rows[0].name,'牛奶');assert.equal(rows[0].quantity,500);assert.equal(rows[0].unit,'ml');assert(rows[0].conversionNote.includes('每瓶250ml'));
}
assert.equal(nutrition.unitHint({name:'牛奶',unit:'ml'}),'');
assert.equal(parser.ingredients('半瓶牛奶')[0].quantity,125);
assert.equal(parser.ingredients('牛奶500ml')[0].quantity,500);
assert(!parser.ingredients('牛奶500ml')[0].conversionNote);
const merged=parser.ingredients('两瓶牛奶，牛奶100ml');assert.equal(merged[0].quantity,600);assert(merged[0].conversionNote);
assert.equal(parser.ingredients('两瓶酱油')[0].unit,'瓶');
console.log('✓ 牛奶按250ml/瓶换算并提示，已是ml不重复换算，其他食品不套用');
const list=seasonings.detect('加生抽10ml和白糖5克，不放盐。最后加入生抽。');assert.deepStrictEqual(list.map(i=>i.name),['生抽','白糖']);assert.equal(list[0].quantity,10);assert.equal(list[0].unit,'ml');assert.equal(seasonings.detect('加盐和香油')[0].quantity,'');assert.equal(seasonings.detect('加生抽',[{name:'生抽'}]).length,0);
console.log('✓ 调料去重、否定词、明确用量与待补量');
nutrition.set([{id:'milk',name:'牛奶',aliases:[],kcal100g:60,kcal100ml:62},{id:'egg',name:'鸡蛋',aliases:[],kcal100g:140,gramsPerUnit:{个:50}}]);
assert.equal(nutrition.estimate([{name:'牛奶',quantity:200,unit:'ml'}],1).calories,124);assert.equal(nutrition.estimate([{name:'鸡蛋',quantity:2,unit:'个'}],2).calories,70);assert(!nutrition.estimate([{name:'牛奶',quantity:1,unit:'瓶'}],1).complete);
console.log('✓ 使用维护的每100ml热量和单位重量估算，未知包装不猜测');
const state=seed.create();state.inventory.push({id:'real',name:'苹果',quantity:1,unit:'个'});assert.equal(examples.inventory(state).length,1);assert.equal(examples.recipes(state).length,0);
state.recipes[0]={...state.recipes[0],example:false};assert.equal(examples.recipes(state).length,1);
const explicit={demo:false,inventory:[{id:'old',example:true},{id:'real',name:'苹果'}],recipes:[{id:'example-r',example:true,mine:true}]};assert.equal(examples.inventory(explicit).length,1);assert.equal(examples.recipes(explicit).length,0);
console.log('✓ 真实新增后隐藏历史示例，不隐藏明确保存的个人食谱');

const baseFood = [{name:'鸡蛋',quantity:100,unit:'g'}];
assert.equal(nutrition.estimate([...baseFood,{name:'盐',quantity:99,unit:'g',isSeasoning:true}],1,'蒸熟').calories,140);
assert.equal(nutrition.estimate(baseFood,1,'炒熟').calories,185);
assert.equal(nutrition.estimate(baseFood,1,'煎熟').calories,212);
assert.equal(nutrition.estimate(baseFood,1,'油炸至熟').calories,275);
assert.equal(nutrition.estimate(baseFood,1,'空气炸锅烤熟').calories,140);
assert.equal(nutrition.estimate(baseFood,1,'不炒，蒸熟').calories,140);
console.log('✓ 主料加做法模型按约定补偿，忽略调料量，空气炸/否定词不误算');

for (const intro of ['菜名是番茄炒蛋', '今天我们来做番茄炒蛋', '番茄炒蛋']) {
 const parsed = parser.recipe(intro + '，先把番茄切块，然后炒鸡蛋，再加入番茄，最后放盐、鸡精、白糖。');
 assert.equal(parsed.title, '番茄炒蛋');
 assert.equal(parsed.steps.length, 4);
 for (const name of ['盐','鸡精','白糖']) assert(parsed.ingredients.some(i=>i.name===name && i.isSeasoning));
}
assert.equal(parser.recipe('菜名番茄炒蛋').title, '番茄炒蛋');
assert.equal(parser.recipe('然后放盐，再加入鸡精').steps.length, 2);
assert.equal(parser.recipe('先炒鸡蛋，然后再次翻炒').steps.length, 2);
assert.equal(parser.recipe('加入盐和白糖').steps.length, 1);
console.log('✓ 口语菜名、无用量调料、连词分步及仅续录步骤');

const assert=require('assert');global.wx={getStorageSync(){},setStorageSync(){}};
const n=require('../miniprogram/utils/nutrition');
const egg=n.estimate([{name:'鸡蛋',quantity:2,unit:'个'}],2,'蒸熟');assert(egg.complete);assert.equal(egg.calories,Math.round(n.match('鸡蛋').kcal100g/2));
const rice=n.estimate([{name:'米饭',quantity:0.2,unit:'kg',grams:999,nutritionId:'wrong'}],1,'蒸熟');assert.equal(rice.calories,260);
assert(n.match('挂面'));assert(n.match('燕麦片'));assert(n.match('生米'));
const noodles=n.estimate([{name:'面条',quantity:100,unit:'g'}],1,'煮熟');assert(noodles.complete);
n.set([{id:'custom',name:'测试食材',aliases:[],kcal100g:10}]);assert(n.match('面条'),'旧云目录不能隐藏新增主食');
const unknown=n.estimate([{name:'未知食物',quantity:100,unit:'g'}],1);assert(!unknown.complete);assert.equal(unknown.calories,0);
console.log('✓ 自动单位估算、kg用量优先、忽略旧匹配与可食重量、主食别名和旧目录兼容通过');

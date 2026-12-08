const assert=require("assert");
let saved;
global.wx={getStorageSync:()=>JSON.parse(JSON.stringify(saved)),setStorageSync:(_,state)=>{saved=JSON.parse(JSON.stringify(state));}};
require("../miniprogram/utils/sync").schedule=()=>{};
const store=require("../miniprogram/utils/store");
const inventory=[
  {id:"early",name:"番茄",quantity:200,unit:"g",storedOn:"2026-11-01",zone:"chilled"},
  {id:"late",name:"番茄",quantity:400,unit:"g",storedOn:"2026-11-10",zone:"chilled"},
  {id:"eggs",name:"鸡蛋",quantity:2,unit:"个",storedOn:"2026-11-10",zone:"chilled"},
];
const recipes=[
  {id:"r1",mine:true,title:"番茄炒蛋",servings:2,ingredients:[{name:"西红柿",quantity:250,unit:"g"},{name:"鸡蛋",quantity:1,unit:"个"}]},
  {id:"r2",mine:true,title:"番茄蛋汤",servings:1,ingredients:[{name:"番茄",quantity:.3,unit:"kg"},{name:"鸡蛋",quantity:2,unit:"个"}]},
];
const initial=()=>({version:2,inventory:JSON.parse(JSON.stringify(inventory)),recipes:JSON.parse(JSON.stringify(recipes)),plans:[{id:"p1",name:"两道家常",recipeIds:["r1","r2"]}],logs:[],shopping:[]});
saved=initial();
const preview=store.menuNeeds("p1");
assert.equal(preview.count,2);
assert.equal(preview.needs.find(i=>i.name==="番茄").quantity,550);
assert.equal(preview.needs.find(i=>i.name==="鸡蛋").missing,1);
store.cookMenu("p1");
assert.equal(saved.inventory.find(i=>i.id==="late").quantity,50);
assert(!saved.inventory.some(i=>i.id==="early"));
assert(!saved.inventory.some(i=>i.id==="eggs"));
assert.equal(saved.logs.length,1);assert.equal(saved.logs[0].meals.length,2);
assert(saved.plans[0].completedAt);
const cooked=JSON.stringify(saved);
assert.throws(()=>store.cookMenu("p1"),/已完成/);assert.equal(JSON.stringify(saved),cooked);
store.undo();
assert.equal(saved.logs.length,0);assert(!saved.plans[0].completedAt);
assert.equal(saved.inventory.filter(i=>i.name==="番茄").reduce((sum,i)=>sum+i.quantity,0),600);
assert.equal(saved.inventory.find(i=>i.name==="鸡蛋").quantity,2);
store.cookMenu("p1");assert.equal(saved.logs.length,1);
saved=initial();saved.recipes.pop();
assert.throws(()=>store.menuNeeds("p1"),/移除/);
assert.throws(()=>store.cookMenu("p1"),/移除/);
assert.deepEqual(saved.inventory,inventory);assert.equal(saved.logs.length,0);
console.log("✓ 菜单主料合并、别名/单位换算、缺料只扣现有、多道菜记为一餐、防重复与撤销恢复通过");

let pageOptions,modal,modalCount=0;
const fs=require("fs"),vm=require("vm");
const ui={toast(){},selectTab(){},watch(){},unwatch(){}};
global.wx.showModal=options=>{modal=options;modalCount++;};
vm.runInNewContext(fs.readFileSync(require.resolve("../miniprogram/pages/menus/menus"),"utf8"),{
  Page:options=>pageOptions=options,
  require:name=>name.endsWith("/personal-page")?require("../miniprogram/utils/personal-page"):name.endsWith("/menus")?require("../miniprogram/utils/menus"):name.endsWith("/store")?store:name.endsWith("/domain")?require("../miniprogram/utils/domain"):name.endsWith("/auth")?{complete:()=>true}:ui,
  wx:global.wx
});
saved=initial();
const page={...pageOptions,data:JSON.parse(JSON.stringify(pageOptions.data)),setData(update){Object.assign(this.data,update);}};
page.refresh();
const event={currentTarget:{dataset:{id:"p1"}}};
page.finish(event);assert(modal.content.includes("鸡蛋还差 1 个"));
page.finish(event);assert.equal(modalCount,1);
modal.success({confirm:false});modal.complete();assert.equal(saved.logs.length,0);
page.finish(event);modal.success({confirm:true});modal.complete();
assert.equal(saved.logs.length,1);assert(page.data.plans[0].completedAt);
assert.equal(page.data.confirmingId,"");
console.log("✓ 菜单确认弹窗缺料提示、取消不扣库存、重复点击拦截与完成状态通过");
saved=initial();
saved.plans[0].servingsByRecipe={r1:4,r2:2};
const scaled=store.menuNeeds("p1");
assert.equal(scaled.needs.find(i=>i.name==="番茄").quantity,1100);
assert.equal(scaled.needs.find(i=>i.name==="鸡蛋").quantity,6);
store.cookMenu("p1");
assert.deepEqual(saved.logs[0].meals.map(item=>item.servings),[4,2]);
store.undo();
saved=initial();
page.data={...JSON.parse(JSON.stringify(pageOptions.data)),editingId:"",servingsByRecipe:{}};
page.refresh();page.view(event);
assert.equal(page.data.detail.items[0].servings,2);
page.edit(event);
page.servings({currentTarget:{dataset:{id:"r1",delta:1}}});
page.save();
assert.equal(saved.plans.length,1);assert.equal(saved.plans[0].id,"p1");
assert.equal(saved.plans[0].servingsByRecipe.r1,3);
assert.equal(page.data.detail.items[0].servings,3);
assert.equal(store.menuNeeds("p1").needs.find(i=>i.name==="番茄").quantity,675);
page.edit(event);page.toggle({currentTarget:{dataset:{id:"r2"}}});page.save();
assert.deepEqual(saved.plans[0].recipeIds,["r1"]);
assert.equal(saved.plans[0].servingsByRecipe.r2,undefined);
store.cookMenu("p1");
const deductions=JSON.stringify(saved.logs[0].deductions);
page.edit(event);page.servings({currentTarget:{dataset:{id:"r1",delta:1}}});page.save();
assert(saved.plans[0].completedAt);assert.equal(JSON.stringify(saved.logs[0].deductions),deductions);
assert.throws(()=>store.cookMenu("p1"),/已完成/);
page.onLoad({add:"r1",servings:"5"});page.onShow();
assert.equal(page.data.recipes.find(r=>r.id==="r1").menuServings,5);
console.log("✓ 逐道人份缩放、旧菜单兼容、详情编辑原地保存、增删菜品、已完成历史保留及详情页带入人份通过");

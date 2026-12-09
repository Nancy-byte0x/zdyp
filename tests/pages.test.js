const assert = require("assert"),
  path = require("path");
Object.assign(require("../miniprogram/config"), {cloudEnv:"fixture-dev-env",ready:true,provider:"wechat"});
require('../miniprogram/utils/content-check').text=async()=>{};
global.setInterval = () => 0;
let storage = {
    "zhongdeng.kitchen.v2": require("../miniprogram/utils/seed").create(),
  },
  lastRoute = "",
  lastToast = "";
require("../miniprogram/utils/community").checkRecipe = async () => ({
  status: "approved",
  id: "checked",
});
global.wx = {
  getStorageSync: (k) => storage[k] && JSON.parse(JSON.stringify(storage[k])),
  setStorageSync: (k, v) => {
    storage[k] = JSON.parse(JSON.stringify(v));
  },
  showToast: (o) => {
    lastToast = o.title;
  },
  navigateTo: (o) => {
    lastRoute = o.url;
  },
  redirectTo: (o) => {
    lastRoute = o.url;
  },
  switchTab: (o) => {
    lastRoute = o.url;
  },
  navigateBack: () => {},
  setNavigationBarTitle: () => {},
  showModal: (o) => {
    o.success && o.success({ confirm: true });
  },
  setClipboardData: () => {},
};
// These fixtures represent real saved records, not legacy demo records.
for (const key of ["inventory", "recipes"])
  storage["zhongdeng.kitchen.v2"][key].forEach((item) => { item.example = false; });
const store = require("../miniprogram/utils/store");
require("../miniprogram/utils/auth").accept({
  owner: "test-owner",
  profile: { nickname: "测试饭友", avatarFile: "cloud://test/avatar" },
});
function page(name, query = {}) {
  let options;
  global.Page = (o) => {
    options = o;
  };
  const p = path.resolve(
    __dirname,
    "../miniprogram/pages/" + name + "/" + name + ".js",
  );
  delete require.cache[p];
  require(p);
  const ctx = {
    ...options,
    data: JSON.parse(JSON.stringify(options.data)),
    getTabBar: () => ({ setData: () => {} }),
    setData(updates) {
      for (const [key, value] of Object.entries(updates)) {
        const parts = key.replace(/\[(\d+)\]/g, ".$1").split(".");
        let obj = this.data;
        for (const part of parts.slice(0, -1)) obj = obj[part];
        obj[parts[parts.length - 1]] = value;
      }
    },
  };
  if (ctx.onLoad) ctx.onLoad(query);
  if (ctx.onShow) ctx.onShow();
  return ctx;
}
let tests = 0;
const pendingTests = [];
function test(title, fn) {
  pendingTests.push([title, fn]);
}
async function runTest(title, fn) {
  await fn();
  tests++;
  console.log("✓ " + title);
}
const e = (dataset, value) => ({
  currentTarget: { dataset },
  detail: { value },
});
test("首页推荐按可制作排序，切换入口有效", async () => {
  const home = page("home");
  assert.equal(home.data.recipes[0].missing, 0);
  home.fridge();
  assert.equal(lastRoute, "/pages/fridge/fridge");
});
test("冰箱添加校验、保存、搜索和删除", async () => {
  const fridge = page("fridge");
  fridge.add();
  await fridge.save();
  assert(lastToast.includes("数量"));
  fridge.setData({
    form: {
      name: "南瓜",
      quantity: 500,
      unit: "g",
      category: "蔬果",
      storedOn: require("../miniprogram/utils/domain").today(),
      zone: "chilled",
    },
  });
  await fridge.save();
  fridge.search(e({}, "南瓜"));
  assert.equal(fridge.data.items.length, 1);
  fridge.edit(e({ id: fridge.data.items[0].id }));
  fridge.remove();
  assert.equal(fridge.data.items.length, 0);
});
test("语音结果同路径的文字整理、修改、保存食谱", async () => {
  const editor = page("editor");
  editor.sample();
  editor.parse();
  assert.equal(editor.data.title, "番茄鸡蛋面");
  assert.equal(editor.data.ingredients.length, 3);
  assert.equal(editor.data.stepsText.split("\n").length, 4);
  await editor.save();
  assert(editor.data.coverSrc.startsWith("/assets/"));
  assert(lastRoute.includes("/recipe?id="));
  assert(store.read().recipes[0].steps.length === 4);
  assert.equal(store.read().recipes[0].coverFile, "");
  editor.setData({ coverFile: "cloud://test/covers/test/photo.jpg" });
  editor.resetCover();
  assert.equal(editor.data.coverFile, "");
  assert.equal(editor.data.coverSrc, "/assets/rice.png");
});
test("语音独立填充菜名调料步骤，续录保留已有内容", () => {
  const editor = page("editor");
  editor.receiveTranscript("今天做番茄炒蛋，先炒鸡蛋，然后放盐，再放鸡精和白糖");
  assert.equal(editor.data.title, "番茄炒蛋");
  assert.equal(editor.data.stepRows.length, 3);
  for (const name of ["盐", "鸡精", "白糖"])
    assert(editor.data.ingredients.some((i) => i.name === name));
  editor.setData({ title: "我的番茄炒蛋" });
  editor.receiveTranscript("然后加入盐，再翻炒出锅");
  assert.equal(editor.data.title, "我的番茄炒蛋");
  assert.equal(editor.data.stepRows.length, 5);
  assert.equal(editor.data.ingredients.filter((i) => i.name === "盐").length, 1);
});
test("人数可编辑，标签仅从已有选项添加，步骤输入不刷新视图", () => {
  const editor = page("editor");
  editor.field(e({ field: "servings" }, "3"));
  assert.equal(editor.data.servings, "3");
  editor.useTag(e({ tag: "不存在的自定义标签" }));
  assert.deepEqual(editor.data.selectedTags,["快手菜","新手友好"]);
  editor.removeTag(e({tag:"快手菜"}));
  editor.recommendTags();
  assert.deepEqual(editor.data.selectedTags,["新手友好"]);
  editor.useTag(e({tag:"快手菜"}));
  editor.useTag(e({tag:"清蒸"}));
  editor.field(e({field:"minutes"}),"21");
  assert.deepEqual(editor.data.selectedTags,["新手友好","清蒸"]);
  const originalSet = editor.setData;
  let updates = 0;
  editor.setData = function (v) { updates++; originalSet.call(this, v); };
  editor.stepText(e({ key: editor.data.stepRows[0].key }, "切块后煮熟"));
  editor.field(e({ field: "raw" }, "我的做法"));
  assert.equal(updates, 0);
  editor.textBlur();
  assert.equal(editor.data.stepsText, "切块后煮熟");
  assert.equal(editor.data.raw, "我的做法");
});
test("收藏改编保留来源，重复收藏不覆盖修改", () => {
  const source = { id: "source-copy", publicId: "source-copy", title: "原作", author: "原作者", ingredients: [], steps: ["蒸熟"], tags: [], servings: 1 };
  assert.equal(store.isCollected(source), false);
  store.collect(source);
  assert.equal(store.isCollected(source), true);
  const detail = page("recipe");
  detail.publicRecipe = { ...source, servings: 1, stepImages: [] };
  detail.refresh();
  assert.equal(detail.data.collected, true);
  const copy = store.recipe(source.id);
  store.saveRecipe({ ...copy, title: "我的改编", steps: ["煮熟"] });
  store.collect({ ...source, title: "原作新版", steps: ["炒熟"] });
  assert.equal(store.recipe(source.id).title, "我的改编");
  assert.equal(store.recipe(source.id).adapted, true);
  assert.equal(store.recipe(source.id).originAuthor.nickname, "原作者");
});
test("批量入库只接受有效食材", async () => {
  const editor = page("editor", { mode: "fridge" });
  editor.setData({ raw: "豆腐二百克，蒜两瓣" });
  editor.parse();
  await editor.save();
  assert(
    store.read().inventory.some((i) => i.name === "豆腐" && i.quantity === 200),
  );
});
test("制作缺料→采购→入库→扣库存→防重复→首页撤销", async () => {
  const detail = page("recipe", { id: "r2" });
  assert.equal(detail.data.missing, 1);
  detail.start();
  detail.buy();
  assert.equal(lastRoute, "/pages/shopping/shopping");
  const shopping = page("shopping");
  const item = shopping.data.items.find((x) => x.name === "香菇");
  assert(item);
  shopping.purchase(e({ id: item.id }));
  detail.onShow();
  assert.equal(detail.data.missing, 0);
  detail.finish();
  assert.equal(detail.data.completed, true);
  const count = store.read().logs.length;
  detail.finish();
  assert.equal(store.read().logs.length, count);
  page("home").undo();
  assert.equal(store.read().logs.length, count - 1);
});
test("食谱按热量、冰箱食材、荤素和口味组合筛选", async () => {
  const read = store.read;
  const fixture = (id, calories, tags, name) => ({
    id, title: id, mine: true, servings: 1, calories, tags,
    ingredients: [{ name, quantity: 1, unit: "个" }], steps: [],
  });
  store.read = () => ({
    inventory: [{ name: "番茄", quantity: 1, unit: "个" }],
    recipes: [
      fixture("素菜300", 300, ["素菜", "不辣"], "番茄"),
      fixture("荤菜500", 500, ["荤菜", "微辣"], "鸡蛋"),
      fixture("超出热量", 501, ["素菜", "不辣"], "番茄"),
      fixture("热量未知", 0, [], "番茄"),
    ],
  });
  let recipes;
  try {
    recipes = page("recipes");
    const ids = () => recipes.data.items.map((r) => r.id);
    recipes.filter(e({ group: "energy", value: "500" }));
    assert.deepStrictEqual(ids(), ["素菜300", "荤菜500"]);
    recipes.filter(e({ group: "energy", value: "300" }));
    assert.deepStrictEqual(ids(), ["素菜300"]);
    recipes.filter(e({ group: "energy", value: "500" }));
    recipes.filter(e({ group: "stock", value: "one" }));
    assert.deepStrictEqual(ids(), ["荤菜500"]);
    recipes.filter(e({ group: "stock", value: "ready" }));
    assert.deepStrictEqual(ids(), ["素菜300"]);
    recipes.filter(e({ group: "stock", value: "" }));
    recipes.filter(e({ group: "foodType", value: "vegetable" }));
    recipes.filter(e({ group: "taste", value: "plain" }));
    assert.deepStrictEqual(ids(), ["素菜300"]);
    recipes.filter(e({ group: "taste", value: "hot" }));
    assert.deepStrictEqual(ids(), []);
    for (const group of ["energy", "stock", "foodType", "taste"])
      recipes.filter(e({ group, value: "" }));
    assert.equal(recipes.data.items.length, 4);
  } finally {
    if (recipes) recipes.onUnload();
    store.read = read;
  }
});
test("菜单选择、保存、合并采购和删除", async () => {
  const menus = page("menus");
  menus.add();
  menus.toggle(e({ id: "r1" }));
  menus.toggle(e({ id: "r2" }));
  await menus.save();
  assert.equal(menus.data.plans.length, 1);
  const id = menus.data.plans[0].id;
  menus.buy(e({ id }));
  assert.equal(lastRoute, "/pages/shopping/shopping");
  menus.remove(e({ id }));
  assert.equal(menus.data.plans.length, 0);
});
test("编辑食谱保留多行做法", async () => {
  const editor = page("editor", { id: "r1" });
  assert.equal(editor.data.stepsText.split("\n").length, 4);
  await editor.save();
  assert(editor.data.coverSrc.startsWith("/assets/"));
  assert.equal(store.recipe("r1").steps.length, 4);
});
test("新食谱默认一份，调料只填名称即可保存且不影响热量", async () => {
  const editor = page("editor");
  assert.equal(editor.data.servings, 1);
  editor.setData({ title: "参考炒饭", coverFile: "cloud://test/covers/test/new.jpg", calories: "", calorieMode: "auto",
    ingredients: [{name: "大米", quantity: 100, unit: "g"}, {name: "盐", quantity: "", unit: "g", isSeasoning: true}],
    stepsText: "将米饭炒熟", stepRows: [],
  });
  await editor.save();
  const saved = store.read().recipes.find((r) => r.title === "参考炒饭");
  assert(saved);
  assert.equal(saved.servings, 1);
  assert.equal(saved.ingredients[1].quantity, 0);
  assert.equal(saved.ingredients[1].unit, "适量");
  const nutrition = require("../miniprogram/utils/nutrition");
  assert.equal(saved.calories, nutrition.estimate(saved.ingredients.slice(0, 1), 1, saved.steps).calories);
  const detail = page("recipe", { id: saved.id });
  assert.equal(detail.data.seasoningNeeds[0].unit, "适量");
  assert(!detail.data.needs.some((i) => i.name === "盐"));
});
test("原作编辑不由客户端直接发布，待服务端审核后同步公开版", async () => {
 const api=require("../miniprogram/utils/community"), previous=api.publish;let calls=0;
 try {store.saveRecipe({...store.recipe("r1"),sharedId:"old-publication",mine:true,example:false});api.publish=async()=>{calls++;throw Error("不应发布");};
 const ed=page("editor",{id:"r1"});ed.setData({title:"私人新菜名"});await ed.save();assert.equal(store.recipe("r1").title,"私人新菜名");assert.equal(calls,0);assert.equal(typeof page("recipe",{id:"r1"}).publish,"function");
 }finally{api.publish=previous;}
});
test("主料去重计数，适量辅料按库存采购，有量调料只作备忘", () => {
  const r={...store.recipe("r1"),id:"role-shopping-test",title:"测试炒菜",example:false,mine:true,servings:1,ingredients:[
    {name:"测试主料",role:"main",quantity:2,unit:"g"},{name:"测试主料",role:"main",quantity:3,unit:"g"},
    {name:"测试辅料",role:"extra",quantity:0,unit:"适量"},{name:"测试调料",role:"seasoning",quantity:2,unit:"勺"}]};
  store.saveRecipe(r);
  const detail=page("recipe",{id:r.id});
  assert.equal(detail.data.mainCount,1);
  assert.equal(page("recipes").data.items.find(i=>i.id===r.id).mainCount,1);
  detail.start();detail.buy();
  const shopping=page("shopping");
  assert(shopping.data.items.some(i=>i.name==="测试辅料" && i.unit==="适量"));
  assert(!shopping.data.items.some(i=>i.name==="测试调料"));
  assert(shopping.data.seasoningReminder.includes("测试调料"));
  const d=require("../miniprogram/utils/domain");
  assert(d.shoppingNeeds([{recipe:r,servings:2}],[{name:"测试辅料",quantity:2,unit:"g"}]).needs.find(i=>i.name==="测试辅料").enough);
});
test("图片自动检测通过后正常保存，超时留在编辑页且不制造人工审核跳转", async () => {
 const api=require('../miniprogram/utils/community'),helper=require('../miniprogram/utils/recipe-review');
 const oldCheck=api.checkRecipe,oldWait=helper.waitForResult;
 helper.waitForResult=(r,opts)=>oldWait(r,{...opts,pause:async()=>{},attempts:1});
 try{
  let count=0;api.checkRecipe=async()=>++count===1?{status:'pending',automaticPending:true,id:'auto'}:{status:'approved',id:'auto'};
  const ed=page('editor',{id:'r1'});ed.setData({title:'自动图片检测通过'});lastRoute='';await ed.save();
  assert.equal(store.recipe('r1').title,'自动图片检测通过');assert(lastRoute.startsWith('/pages/recipe/'));assert.equal(ed.data.checkingImages,false);
  api.checkRecipe=async()=>({status:'pending',automaticPending:true,id:'still-processing'});
  const waiting=page('editor',{id:'r1'});waiting.setData({title:'尚未完成检测'});lastRoute='';await waiting.save();
  assert.equal(lastRoute,'');assert.equal(store.recipe('r1').title,'自动图片检测通过');assert.equal(waiting.data.saving,false);assert.equal(waiting.data.title,'尚未完成检测');assert(lastToast.includes('图片仍在检测中'));
 }finally{api.checkRecipe=oldCheck;helper.waitForResult=oldWait;}
});
test("封面上传失败完整提示具体原因并保留本机照片", async () => {
 const media=require('../miniprogram/utils/media'),oldUpload=media.upload,oldModal=wx.showModal;let modal;
 media.upload=async()=>{throw Object.assign(Error('图片内容安全检测未通过，请更换图片'),{business:true});};wx.showModal=o=>{modal=o;};
 try{const ed=page('editor',{id:'r1'});ed.setData({coverFile:'',coverLocal:'wxfile://saved-cover.jpg'});lastRoute='';await ed.save();assert.equal(modal.title,'封面上传未完成');assert(modal.content.includes('图片内容安全检测未通过'));assert(modal.content.includes('照片已保留'));assert.equal(ed.data.coverLocal,'wxfile://saved-cover.jpg');assert.equal(ed.data.saving,false);assert.equal(lastRoute,'');}
 finally{media.upload=oldUpload;wx.showModal=oldModal;}
});
(async () => {
  for (const [title, fn] of pendingTests) await runTest(title, fn);
  console.log(`${tests} page flow tests passed`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

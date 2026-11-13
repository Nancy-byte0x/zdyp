const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const {performance} = require('perf_hooks');
const root = path.resolve(__dirname, '../cloudfunctions/community');
const classification = require(root + '/recipe-classification');
const filters = require('../miniprogram/utils/recipe-filters');
const rows = Array.from({length:1000}, (_, i) => ({
  _id:String(i).padStart(4,'0'), status:'approved', owner:'author', author:{nickname:'饭友'},
  recipe:classification.decorate({title:'菜'+i, ingredients:[{name:i===999?'辣椒':'豆腐', quantity:100,unit:'g'}],
    tags:['快手菜'],steps:['完整做法'],stepImages:[{coverFile:'cloud://step'}],calories:200,minutes:10}),
}));
let reads = 0;
const value = (r,k) => k.split('.').reduce((v,p)=>v && v[p],r);
const accepts = (r,q) => Object.entries(q).every(([k,v]) => k === '$and' ? v.every(x=>accepts(r,x)) : value(r,k) === v);
const collection = {
  where(q) {
    let offset=0, limit=12;
    const request = {orderBy(){return request;}, field(){return request;},skip(n){offset=n;return request;},limit(n){limit=n;return request;},
      async get(){reads++;return {data:rows.filter(r=>accepts(r,q)).slice(offset,offset+limit)};}};
    return request;
  },
};
const cloud={init(){},getWXContext:()=>({OPENID:'viewer'}),database:()=>({collection:()=>collection,command:{and:qs=>({$and:qs})}})};
const box={exports:{},Buffer,console,require:n=>n==='wx-server-sdk'?cloud:n.startsWith('./')?require(path.join(root,n)):require(n)};
vm.runInNewContext(fs.readFileSync(root+'/index.js','utf8'),box);
(async()=>{
  let result=await box.exports.main({action:'list',filters:{taste:'hot'},thumbnails:true});
  assert.equal(reads,1);assert.equal(result.recipes.length,1);assert.equal(result.recipes[0].title,'菜999');
  assert.equal(result.recipes[0].steps,undefined);assert.equal(result.recipes[0].stepImages,undefined);
  reads=0;
  result=await box.exports.main({action:'list',filters:{stock:'ready'},inventory:[{name:'辣椒',quantity:100,unit:'g'}],thumbnails:true});
  assert.equal(result.recipes.length,1);assert.equal(reads,11);assert.equal(result.nextOffset,1000);
  reads=0;
  result=await box.exports.main({action:'list',filters:{mainIngredient:'辣椒'},thumbnails:true});
  assert.equal(result.recipes.length,1);assert.equal(result.recipes[0].title,'菜999');
  assert.equal(reads,11);
  result=await box.exports.main({action:'list',filters:{mainIngredient:'豆腐',stock:'ready'},inventory:[{name:'豆腐',quantity:200,unit:'g'}],thumbnails:true});
  assert.equal(result.recipes.length,12);assert.equal(result.hasMore,true);
  const local={ingredients:[{name:'西红柿',role:'main',quantity:1,unit:'个'},{name:'蒜',role:'extra',quantity:1,unit:'g'},{name:'盐',role:'seasoning',quantity:1,unit:'g'}]};
  assert(filters.matches(local,[],{mainIngredient:'番茄'}));
  assert(!filters.matches(local,[],{mainIngredient:'蒜'}));
  assert(!filters.matches(local,[],{mainIngredient:'盐'}));
  assert(filters.matches({ingredients:[{name:'黄牛肉'}]},[],{mainIngredient:'牛肉'}));
  assert.deepEqual(filters.serverFilters([],{mainIngredient:'西红柿'}),{mainIngredient:'番茄'});
  const start=performance.now();
  const index=filters.inventoryIndex([{name:'豆腐',quantity:200,unit:'g'}]);
  const results=rows.map(r=>index(r.recipe));
  assert.equal(results.filter(r=>r.missing===0).length,999);
  assert.equal(results.filter(r=>r.taste==='hot').length,1);
  const elapsed=performance.now()-start;
  const updated=filters.inventoryIndex([]);
  assert.equal(updated(rows[0].recipe).missing,1);
  const old={ingredients:[{name:'小米辣',role:'extra',quantity:1,unit:'g'}],steps:[]};
  assert.equal(index(old).taste,'hot');
  console.log('✓ 1000 道食谱服务端筛选、末页命中、摘要响应、冰箱缓存失效及旧数据兼容通过');
  console.log('本机 1000 道分类与库存计算耗时 '+elapsed.toFixed(1)+'ms（不含网络和真机渲染）');
})().catch(e=>{console.error(e);process.exitCode=1});

const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.resolve(__dirname,'../cloudfunctions/kitchen');
const records=new Map([['fdc-example',{_id:'fdc-example',id:'fdc-example',name:'测试番茄',aliases:['红番茄'],category:'蔬果',art:'tomato',kcal100g:18,sourceUrl:'https://example.test/reference'}],['meat_visuals_v1',{_id:'meat_visuals_v1',items:[{name:'测试猪肉',aliases:['测试瘦肉'],category:'肉鲜',art:'pork'}]}]]);let writes=0,reads=0;
const db={collection(){const q={skip(n){this.offset=n;return this},limit(){return this},async get(){reads++;return {data:[...records.values()].slice(this.offset||0,(this.offset||0)+100)}},doc(id){return {async get(){if(!records.has(id))throw Error('not found');return {data:records.get(id)}},async set({data}){writes++;records.set(id,{_id:id,...data})}}}};return q;},async runTransaction(fn){return fn(db)}};
const box={module:{exports:{}},require:n=>n==='./moderation'?{isAdmin:id=>id==='owner'}:n.startsWith('.')?require(path.resolve(root,n)):require(n)};vm.runInNewContext(fs.readFileSync(root+'/food-admin.js','utf8'),box);const api=box.module.exports;
(async()=>{
 const forbidden=await api.handle({},db,'visitor',{action:'foodAdminList'});assert(forbidden.error);assert.equal(reads,0);assert.equal(writes,0);
 const list=await api.handle({},db,'owner',{action:'foodAdminList'});assert(list.items.some(f=>f.name==='测试猪肉'));assert(!list.items.some(f=>f._id==='meat_visuals_v1'));
 const food={id:'fdc-example',name:'测试番茄',aliases:['红番茄','小番茄'],category:'蔬果',art:'tomato',kcal100g:'20',state:'生',source:'测试来源'};
 await api.handle({},db,'owner',{action:'foodAdminSave',food});assert.equal(records.get(food.id).kcal100g,20);assert.equal(records.get(food.id).sourceUrl,'https://example.test/reference');
 await assert.rejects(()=>api.handle({},db,'owner',{action:'foodAdminSave',food}),/已更新/);
 await assert.rejects(()=>api.handle({},db,'owner',{action:'foodAdminSave',food:{...food,id:'count_units_v1'}}),/编号/);
 await assert.rejects(()=>api.handle({},db,'owner',{action:'foodAdminSave',food:{...food,id:'',name:'新食材',aliases:['小番茄']}}),/已被/);
 await assert.rejects(()=>api.handle({},db,'owner',{action:'foodAdminSave',food:{...food,kcal100g:-1}}),/热量/);
 await api.handle({},db,'owner',{action:'foodAdminSave',food:{...food,id:'',name:'新主食',aliases:[],kcal100g:''}});assert([...records.values()].some(f=>f.name==='新主食'&&f.kcal100g===null));
 global.wx={getStorageSync(){},setStorageSync(){}};const n=require('../miniprogram/utils/nutrition');n.set([{id:'custom',name:'猪肉',aliases:['测试猪肉别名'],category:'蔬果',art:'tomato',managed:true,kcal100g:50}]);assert.equal(n.category('猪肉'),'蔬果');assert.equal(n.art('猪肉'),'/assets/tomato.png');assert.equal(n.match('测试猪肉别名').kcal100g,50);
 console.log('✓ 管理员专属读写、虚拟图标食材、字段校验、别名冲突、并发保护及修改后分类/图标/营养生效');
})().catch(e=>{console.error(e);process.exitCode=1});

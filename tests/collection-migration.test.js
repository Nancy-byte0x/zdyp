const assert = require('assert');
const fs=require('fs'),vm=require('vm'),path=require('path');
const admin='fixture-admin';
const box={module:{exports:{}},require:n=>n.includes('admins')?[admin]:require(path.resolve(__dirname,'../cloudfunctions/kitchen',n)),structuredClone};
vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/kitchen/migration'),'utf8'),box);
const {run}=box.module.exports;
const records = new Map();
function collection(table) {
  let after='';
  const ref={orderBy(){return ref;},where(q){after=q._id;return ref;},limit(){return ref;},
    async get(){return {data:[...records].filter(([k,v])=>k.startsWith(table+'/') && v._id > after).map(([,v])=>structuredClone(v))};},
    doc(id){return {async get(){const data=records.get(table+'/'+id);if(!data)throw Error('not found');return {data:structuredClone(data)};},
      async set({data}){records.set(table+'/'+id,{_id:id,...structuredClone(data)});}};}};
  return ref;
}
const db={collection,createCollection:async()=>{},command:{gt:x=>x},runTransaction:async callback=>callback({collection})};
(async()=>{
  const original={_id:'owner',revision:7,profile:{nickname:'原用户'},state:{recipes:[{id:'r1',ingredients:[{name:'牛肉',quantity:100,unit:'g'}],steps:[]}],inventory:[{id:'i1',name:'牛肉',quantity:200,unit:'g'}]}};
  records.set('kitchens/owner',original);
  await assert.rejects(run(db,'stranger',{table:'kitchens',legacy:true,apply:true}),/管理员/);
  await run(db,admin,{table:'kitchens',legacy:true,apply:false});
  assert(!records.has('zdyp_kitchens/owner'));
  await run(db,admin,{table:'kitchens',legacy:true,apply:true});
  const migrated=records.get('zdyp_kitchens/owner');
  assert.equal(migrated.revision,7);assert.equal(migrated.profile.nickname,'原用户');
  assert.deepEqual(migrated.state.inventory,original.state.inventory);
  assert.equal(migrated.state.recipes[0].classification.foodType,'荤菜');
  await run(db,admin,{table:'kitchens',legacy:true,apply:true});
  migrated.profile.nickname='目标端已编辑';
  await assert.rejects(run(db,admin,{table:'kitchens',legacy:true,apply:true}),/冲突/);
  assert.equal(records.get('zdyp_kitchens/owner').profile.nickname,'目标端已编辑');
  assert.equal(records.get('kitchens/owner').profile.nickname,'原用户');
  console.log('✓ 迁移权限、预检、原ID/资料/库存保留、重复执行及目标冲突保护通过');
})().catch(e=>{console.error(e);process.exitCode=1});

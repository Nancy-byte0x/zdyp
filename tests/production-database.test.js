const assert = require('assert');
const {database} = require('../deployment/production/runtime/database');
(async()=>{
 let table, stored;
 const doc={async get(){return {data:[{_id:'one',value:2}]}},async set(data){stored=data;return {updated:1}},async update(data){stored=data;return {updated:1}}};
 const raw={collection(n){table=n;return {doc(){return doc},where(){return {async get(){return {data:[{value:2}]}}}}}},async runTransaction(fn){return fn(raw)}};
 const db=database(raw);
 assert.deepEqual((await db.collection('kitchens').doc('one').get()).data,{_id:'one',value:2});
 assert.equal(table,'zdyp_kitchens');
 await db.collection('kitchens').doc('one').set({data:{value:3}});assert.deepEqual(stored,{value:3});
 await db.runTransaction(async tx=>{await tx.collection('public_recipes').doc('one').update({data:{status:'withdrawn'}})});
 assert.equal(table,'zdyp_public_recipes');assert.deepEqual(stored,{status:'withdrawn'});
 assert.throws(()=>db.collection('other_app_users'),/Unknown/);
 db.collection('zdyp_kitchens'); assert.equal(table,'zdyp_kitchens');
 assert.throws(()=>db.collection('zdyp_zdyp_kitchens'),/Unknown/);
 doc.get=async()=>({data:[]});await assert.rejects(()=>db.collection('kitchens').doc('missing').get(),/not found/);
 doc.get=async()=>({code:'PERMISSION_DENIED',message:'denied'});await assert.rejects(()=>db.collection('kitchens').doc('one').get(),/denied/);
 console.log('✓ 正式集合白名单、前缀隔离、事务映射、数据格式和失败处理');
})().catch(e=>{console.error(e);process.exitCode=1});

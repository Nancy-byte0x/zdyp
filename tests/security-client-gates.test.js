const assert=require('assert'),fs=require('fs'),vm=require('vm');
let config={cloudEnv:'fixture'},kind='synced',calls=[],reply=ids=>({securityPolicy:'strict-v1',recipes:ids.map(id=>({id,reviewStatus:'approved',title:'server canonical'}))});
const sync={sync:async()=>{},info:()=>({kind}),call:async(action,data)=>{calls.push([action,data]);return reply(data.ids)}};
function load(file){const box={module:{exports:{}},require:n=>n==='../config'?config:sync};vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/utils/'+file),'utf8'),box);return box.module.exports;}
(async()=>{
 const gate=load('review-export'),input=Array.from({length:11},(_,i)=>({id:'r'+i,reviewStatus:'approved',title:'forged local title'}));
 const result=await gate.authorize(input,()=>{},()=>false);assert.deepEqual(calls.map(x=>x[1].ids.length),[5,5,1]);assert(result.every(x=>x.title==='server canonical'));
 kind='offline';await assert.rejects(gate.authorize(input,()=>{},()=>false),/同步/);kind='synced';
 reply=()=>({recipes:[]});await assert.rejects(gate.authorize(input,()=>{},()=>false),/版本/);
 reply=ids=>({securityPolicy:'strict-v1',recipes:ids.map(id=>({id,reviewStatus:'pending'}))});await assert.rejects(gate.authorize(input,()=>{},()=>false),/不完整/);
 reply=ids=>({securityPolicy:'strict-v1',recipes:ids.map(id=>({id,reviewStatus:'approved'})).reverse()});await assert.rejects(gate.authorize(input,()=>{},()=>false),/不完整/);
 await assert.rejects(gate.authorize(input,()=>{},()=>true),/取消/);
 const text=load('content-check');reply=()=>({safe:true});await assert.rejects(text.text('普通文本'),/尚未更新/);reply=()=>({safe:true,securityPolicy:'strict-v1'});await text.text('普通文本');
 console.log('✓ PDF服务端重核分批与规范数据、离线/旧后端/待审/乱序/取消均阻止导出，普通文本旧后端失败关闭');
})().catch(e=>{console.error(e);process.exitCode=1});

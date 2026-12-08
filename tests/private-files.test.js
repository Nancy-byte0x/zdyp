const assert=require('assert'),crypto=require('crypto'),api=require('../cloudfunctions/kitchen/private-files');
const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),owner=hash('alice'),rows=new Map();let signed=[];
const db={command:{in:x=>x},collection(table){return {
 doc(id){return {async get(){const data=rows.get(table+'/'+id);if(!data)throw Error('not found');return {data};}};},
 where(){return {limit(){return {async get(){return {data:[{imageFile:'cloud://env/foods/carrot.jpg'}]};}};}};}
};}};
const cloud={getTempFileURL:async({fileList})=>{signed=fileList;return {fileList:fileList.map(fileID=>({fileID,status:0,tempFileURL:'https://fixture/'+fileID}))};}};
(async()=>{
 const own='cloud://env/covers/'+owner+'/own.jpg',foreign='cloud://env/covers/bob/original.jpg',avatar='cloud://env/avatars/bob/avatar.jpg';
 rows.set('zdyp_kitchens/'+owner,{state:{recipes:[{mine:true,coverFile:foreign,originAuthor:{publicId:'source',avatarFile:avatar}}]}});
 let result=await api.resolve(cloud,db,'alice',[own,foreign,avatar,'cloud://env/foods/carrot.jpg']);assert.equal(result.files.length,2);assert(!signed.includes(foreign));
 rows.set('zdyp_kitchens/collect_'+hash('alice|source'),{ownerHash:owner,files:[foreign]});
 rows.set('zdyp_public_recipes/source',{status:'withdrawn',recipe:{coverFile:foreign,stepImages:[]},author:{avatarFile:avatar}});
 result=await api.resolve(cloud,db,'alice',[foreign,avatar]);assert.equal(result.files.length,2);
 result=await api.resolve(cloud,db,'bob',[foreign]);assert.equal(result.files.length,0);
 rows.delete('zdyp_public_recipes/source');result=await api.resolve(cloud,db,'alice',[foreign,avatar]);assert.deepEqual(result.files.map(f=>f.fileID),[foreign]);
 await assert.rejects(api.resolve(cloud,db,'alice',['https://arbitrary']),/格式/);
 console.log('✓ 自有、历史收藏证明及公共食材图片授权；伪造来源/其他账号/任意地址拒绝');
})().catch(e=>{console.error(e);process.exitCode=1});

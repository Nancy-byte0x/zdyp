const assert=require('assert');
const {ownerOf,ownFile,uploadPath}=require('../deployment/production/runtime/files');
const a='zdyp_userA',b='zdyp_userB';
const p='covers/'+ownerOf(a)+'/123-test.jpg';
assert.equal(uploadPath(p,a),'zdyp/'+p);
assert.throws(()=>uploadPath(p,b));
assert.throws(()=>uploadPath('../'+p,a));
assert.throws(()=>uploadPath(p+'.js',a));
const file='cloud://zdyp-prod-d0gzusqfpcaf7777a.bucket/zdyp/'+p;
assert(ownFile(file,a));assert(!ownFile(file,b));
assert(!ownFile(file.replace('zdyp-prod-d0gzusqfpcaf7777a','zdyp-d3going40edb34a58'),a));
assert(!ownFile(file.replace('/zdyp/','/other-app/'),a));
console.log('✓ 上传目录所有权、跨账号/应用/环境文件拒绝');

// Validate decoded length as well as encoded length (512001 and 512000 can share a base64 length).
(async()=>{
  const vm=require('vm'),fs=require('fs'),crypto=require('crypto');
  const uploads=[];
  const cloud={init(){},database:()=>({}),getWXContext:()=>({OPENID:'test-user'}),
    uploadFile:async options=>{uploads.push(options);return {fileID:'verified'}}};
  const box={exports:{},Buffer,console,require:id=>id==='wx-server-sdk'?cloud:id==='crypto'?crypto:{}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/kitchen/index'),'utf8'),box);
  const send=n=>{const bytes=Buffer.alloc(n);bytes.write('89504e470d0a1a0a',0,'hex');return box.exports.main({action:'uploadPhoto',data:bytes.toString('base64')});};
  assert.equal((await send(512000)).fileID,'verified');
  assert((await send(512001)).error);
  assert((await box.exports.main({action:'uploadPhoto',data:Buffer.from('not an image').toString('base64')})).error);
  assert.equal(uploads.length,1);
  console.log('✓ 图片500KiB边界、实际字节和非图片拦截');
})().catch(e=>{console.error(e);process.exitCode=1;});

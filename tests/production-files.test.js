const assert=require('assert');
process.env.CLOUDBASE_ENV_ID='fixture-prod-env';
const {ownerOf,ownFile,uploadPath}=require('../deployment/production/runtime/files');
const a='zdyp_userA',b='zdyp_userB';
const p='covers/'+ownerOf(a)+'/123-test.jpg';
assert.equal(uploadPath(p,a),'zdyp/'+p);
assert.throws(()=>uploadPath(p,b));
assert.throws(()=>uploadPath('../'+p,a));
assert.throws(()=>uploadPath(p+'.js',a));
const env=require('../deployment/production/runtime/settings').cloudEnv;
const file='cloud://'+env+'.bucket/zdyp/'+p;
assert(ownFile(file,a));assert(!ownFile(file,b));
assert(!ownFile(file.replace(env,'other-environment'),a));
assert(!ownFile(file.replace('/zdyp/','/other-app/'),a));
console.log('✓ 上传目录所有权、跨账号/应用/环境文件拒绝');

// Validate decoded length as well as encoded length (512001 and 512000 can share a base64 length).
(async()=>{
  const vm=require('vm'),fs=require('fs'),crypto=require('crypto');
  const uploads=[];
  const cloud={init(){},database:()=>({collection:()=>({doc:()=>({set:async()=>{}})})}),getWXContext:()=>({OPENID:'test-user'}),
    uploadFile:async options=>{uploads.push(options);return {fileID:'verified'}}};
  const box={exports:{},Buffer,console,require:id=>id==='wx-server-sdk'?cloud:id==='crypto'?crypto:id==='./moderation'?{inspectUpload:async()=> 'approved'}:id==='./media-review'?{queue:async()=> 'approved'}:{}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/kitchen/index'),'utf8'),box);
  const send=n=>{const bytes=Buffer.alloc(n);bytes.write('89504e470d0a1a0a',0,'hex');return box.exports.main({action:'uploadPhoto',data:bytes.toString('base64')});};
  assert.equal((await send(512000)).fileID,'verified');
  assert((await send(512001)).error);
  assert((await box.exports.main({action:'uploadPhoto',data:Buffer.from('not an image').toString('base64')})).error);
  for(const [hex,ext] of [['ffd8ffe0','jpg'],['524946460000000057454250','webp']]){
    const result=await box.exports.main({action:'uploadPhoto',data:Buffer.from(hex,'hex').toString('base64')});assert.equal(result.fileID,'verified');assert(uploads.at(-1).cloudPath.endsWith('.'+ext));
  }
  for(const type of ['GIF89a','<svg></svg>','....ftypheic','%PDF-1.7'])assert((await box.exports.main({action:'uploadPhoto',data:Buffer.from(type).toString('base64')})).error,type);
  assert.equal(uploads.length,3);
  assert.throws(()=>uploadPath('covers/'+ownerOf(a)+'/sealed-'+('a'.repeat(64))+'-123.jpg',a));
  console.log('✓ JPEG/PNG/WEBP文件头、500KiB边界、GIF/HEIC/SVG/PDF拒绝、禁止客户端写密封路径');
})().catch(e=>{console.error(e);process.exitCode=1;});

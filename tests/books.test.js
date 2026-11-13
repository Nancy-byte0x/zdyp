const assert=require("assert");
const crypto=require("crypto");
const moderation=require("../cloudfunctions/community/moderation");
const api=require("../cloudfunctions/community/books");
const hash=s=>crypto.createHash("sha256").update(s).digest("hex");
const rows=new Map();
const copy=value=>JSON.parse(JSON.stringify(value));
function collection(table) {
  return {doc(id){return {
    async get(){const data=rows.get(table+"/"+id);if(!data)throw Error("not found");return {data:{_id:id,...copy(data)}};},
    async set({data}){rows.set(table+"/"+id,copy(data));},
    async update({data}){const record=rows.get(table+"/"+id);for(const [key,value] of Object.entries(data)){
      const parts=key.split(".");let target=record;for(const part of parts.slice(0,-1))target=target[part];target[parts[parts.length-1]]=copy(value);
    }}
  };}};
}
const db={collection,runTransaction:async callback=>callback({collection})};
let pending=false;
moderation.assess=async()=>({status:pending?"pending":"approved"});
moderation.assertSafePublic=async()=>{};
const cloud={getTempFileURL:async({fileList})=>({fileList:fileList.map(fileID=>({fileID,status:0,tempFileURL:"https://signed.test/"+encodeURIComponent(fileID)}))})};
const owner=hash("alice"),sourceId="a".repeat(64);
const original={id:"own",mine:true,title:"番茄炒蛋",coverFile:"cloud://env/covers/"+owner+"/original.jpg",ingredients:[{name:"鸡蛋",quantity:2,unit:"个"}],steps:["原步骤"],stepImages:[],tags:["快手菜"]};
const adapted={...original,id:"adapted",title:"改编炒蛋",coverFile:"cloud://env/covers/other/original.jpg",originAuthor:{publicId:sourceId,nickname:"伪造昵称"},adapted:true};
rows.set("zdyp_kitchens/"+owner,{profile:{nickname:"小陶",avatarFile:""},state:{recipes:[original,adapted]}});
rows.set("zdyp_public_recipes/"+sourceId,{owner:"original",status:"withdrawn",withdrawnFrom:"approved",author:{nickname:"阿圆"},recipe:{coverFile:adapted.coverFile,stepImages:[]}});
rows.set("zdyp_kitchens/collect_"+hash("alice|"+sourceId),{ownerHash:owner});
const call=(user,action,data={})=>api.handle(cloud,db,user,{action,...data});
(async()=>{
  const book=await call("alice","bookCreate",{ids:["own","adapted"],requestId:"test-book-0001",title:"一周下饭菜"});
  assert.equal(book.count,2);assert.equal(book.title,"一周下饭菜");
  assert.equal((await call("alice","bookCreate",{ids:["own"],requestId:"test-book-0001"})).id,book.id);
  await assert.rejects(call("bob","bookGet",{id:book.id}),/审核/);
  await assert.rejects(call("bob","bookProcess",{id:book.id,index:0}),/自己/);
  rows.get("zdyp_kitchens/"+owner).state.recipes=[];
  pending=true;await call("alice","bookProcess",{id:book.id,index:0});
  await call("alice","bookProcess",{id:book.id,index:1});
  await assert.rejects(call("bob","bookGet",{id:book.id}),/审核/);
  pending=false;await call("alice","bookProcess",{id:book.id,index:0});
  await call("alice","bookProcess",{id:book.id,index:1});
  const read=await call("bob","bookGet",{id:book.id});
  assert.equal(read.title,"一周下饭菜");
  assert.equal(read.isOwner,false);
  assert.equal((await call("alice","bookGet",{id:book.id})).isOwner,true);
  assert.equal(read.items.length,2);assert.equal(read.items[0].title,"番茄炒蛋");
  assert.equal(read.items[1].originAuthor.nickname,"阿圆");assert(read.items[1].adapted);
  assert(!read.items[0].steps);assert(!read.items[0].coverFile);
  const detail=await call("bob","bookGet",{id:book.id,recipeIndex:0});
  assert.equal(detail.items[0].steps[0].text,"原步骤");
  await assert.rejects(call("bob","bookClose",{id:book.id}),/自己/);
  await call("alice","bookClose",{id:book.id});
  await assert.rejects(call("bob","bookGet",{id:book.id}),/关闭/);
  await assert.rejects(call("alice","bookProcess",{id:book.id,index:0}),/关闭/);
  await assert.rejects(call("bob","bookDelete",{id:book.id}),/自己/);
  await call("alice","bookDelete",{id:book.id});
  const marker=rows.get("zdyp_kitchens/"+book.id);
  assert.equal(marker.recordType,"deleted_book");assert.equal(marker.recipes,undefined);assert.equal(marker.profile,undefined);
  await assert.rejects(call("bob","bookGet",{id:book.id}),/不存在/);
  await call("alice","bookDelete",{id:book.id});
  await assert.rejects(call("alice","bookCreate",{ids:["own"],requestId:"test-book-0001"}),/已删除/);
  rows.get("zdyp_kitchens/"+owner).state.recipes=Array.from({length:7},(_,i)=>({...original,id:"page-"+i,title:"菜"+i}));
  const paged=await call("alice","bookCreate",{ids:Array.from({length:7},(_,i)=>"page-"+i),requestId:"test-book-paging"});
  for(let i=0;i<7;i++)await call("alice","bookProcess",{id:paged.id,index:i});
  const first=await call("bob","bookGet",{id:paged.id,page:0});
  const last=await call("bob","bookGet",{id:paged.id,page:2});
  assert.equal(first.pages,3);assert.equal(first.items.length,3);
  assert.equal(last.items.length,1);assert.equal(last.items[0].index,6);
  await assert.rejects(call("bob","bookGet",{id:paged.id,page:3}),/最后一页/);
  rows.get("zdyp_kitchens/"+owner).state.recipes=[{...original,id:"forged",coverFile:"cloud://env/covers/someone/private.jpg"}];
  const forged=await call("alice","bookCreate",{ids:["forged"],requestId:"test-book-forged"});
  await assert.rejects(call("alice","bookProcess",{id:forged.id,index:0}),/来源/);
  const vm=require("vm"),fs=require("fs");
  let pageOptions;
  const fakeApi={call:async(action,{page})=>({nickname:"测试",count:7,pages:3,page,items:[{title:"菜"+page,index:page*3,ingredients:[]}]})};
  vm.runInNewContext(fs.readFileSync(require.resolve("../miniprogram/pages/book/book"),"utf8"),{
    Page:p=>pageOptions=p,require:n=>n.endsWith("/books")?fakeApi:n.endsWith("/book-cover")?{prepare:async()=>"/tmp/share.jpg"}:{role:()=>"main"},
    wx:{setNavigationBarTitle(){}},setTimeout:callback=>{callback();return 0;},clearTimeout(){}
  });
  const reader={...pageOptions,data:copy(pageOptions.data),id:"test",active:true,setData(update){Object.assign(this.data,update);}};
  await reader.load(0);reader.next();await new Promise(setImmediate);assert.equal(reader.data.page,1);
  reader.previous();await new Promise(setImmediate);assert.equal(reader.data.page,0);
  reader.previous();assert.equal(reader.data.page,0);
  reader.touchStart({changedTouches:[{clientX:200,clientY:100}]});
  reader.touchEnd({changedTouches:[{clientX:80,clientY:105}]});
  await new Promise(setImmediate);assert.equal(reader.data.page,1);
  reader.pageCache.delete(2);
  const oldCall=fakeApi.call;
  fakeApi.call=async(action,data)=>{if(data.page===2)throw Error("下一页暂时断网");return oldCall(action,data);};
  await reader.next();
  assert.equal(reader.data.page,1);assert.equal(reader.data.preparingPage,false);assert.equal(reader.data.turning,"");
  assert.equal(reader.data.turnError,"下一页暂时断网");
  console.log("✓ 阅读页按钮翻页、横向手势和首页边界通过");
  console.log("✓ 分享快照幂等、删除原菜后保留、收藏改编来源、审核拦截、跨账号只读与关闭分享通过");
})().catch(e=>{console.error(e);process.exitCode=1});

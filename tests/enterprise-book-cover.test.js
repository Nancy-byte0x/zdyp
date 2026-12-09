const assert=require("assert"),fs=require("fs"),vm=require("vm");
const text=[];let exportsCount=0;
global.wx={
  createCanvasContext:()=>({setFillStyle(){},fillRect(){},setFontSize(){},measureText:s=>({width:s.length*10}),fillText:s=>text.push(s),
    drawImage(){},setStrokeStyle(){},setLineWidth(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},draw:(_,callback)=>callback()}),
  getImageInfo:({fail})=>fail(),
  canvasToTempFilePath:({success})=>{exportsCount++;success({tempFilePath:"wxfile://book-cover.jpg"});},
};
const cover=require("../miniprogram/utils/book-cover");
function options(name) {
  let result;
  vm.runInNewContext(fs.readFileSync(require.resolve("../miniprogram/pages/"+name+"/"+name),"utf8"),{Page:p=>result=p,require:()=>({}),wx:global.wx});
  return result;
}
(async()=>{
  const book={id:"book-test",title:"一周下饭菜",nickname:"小陶",count:2,page:0,isOwner:true,items:[{title:"番茄炒蛋",cover:"/missing.png",tags:["快手菜"],ingredients:[{name:"番茄"},{name:"鸡蛋"}]}]};
  const image=await cover.prepare({},book.id,book);
  assert(text.includes(book.title));assert(text.includes("番茄炒蛋"));assert(text.includes("番茄 · 鸡蛋"));
  assert.equal(await cover.prepare({},book.id),image);assert.equal(exportsCount,1);
  const manager=options("sharebooks"),reader=options("book");
  manager.data.books=[{...book,status:"ready",shareImage:image}];
  reader.id=book.id;reader.data={book,shareImage:image};
  const fromList=manager.onShareAppMessage({target:{dataset:{id:book.id}}});
  const fromReader=reader.onShareAppMessage();
  assert.equal(fromList.title,fromReader.title);assert.equal(fromList.path,fromReader.path);assert.equal(fromList.imageUrl,fromReader.imageUrl);
  assert.equal(fromList.imageUrl,"wxfile://book-cover.jpg");
  let hidden=0,shown=0;wx.hideShareMenu=()=>hidden++;wx.showShareMenu=()=>shown++;
  reader.configureSharing();assert.equal(shown,1);
  reader.data.book={...book,isOwner:false};reader.configureSharing();assert.equal(hidden,1);assert.equal(reader.onShareAppMessage().path,"/pages/home/home");
  console.log("✓ 食谱本内容绘制、封面缓存、时间轴和阅读页分享名称/地址/图片一致通过");
})().catch(e=>{console.error(e);process.exitCode=1});

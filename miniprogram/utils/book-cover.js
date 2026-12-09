const api=require("./books");
const cache=new Map();
const jobs=new WeakMap();
function clipped(ctx,text,width) {
  let value=String(text || "");
  if(ctx.measureText(value).width<=width)return value;
  while(value && ctx.measureText(value+"…").width>width)value=value.slice(0,-1);
  return value+"…";
}
function imageInfo(src) {
  return new Promise(resolve=>wx.getImageInfo({src,success:resolve,fail:()=>resolve(null)}));
}
async function render(page,book) {
  const ctx=wx.createCanvasContext("bookShareCanvas",page);
  ctx.setFillStyle("#FBF3E9");ctx.fillRect(0,0,500,400);
  ctx.setFillStyle("#E8A87C");ctx.fillRect(15,12,470,376);
  ctx.setFillStyle("#FFFDF9");ctx.fillRect(26,19,450,360);
  ctx.setFillStyle("#EEDAC4");ctx.fillRect(26,19,10,360);
  ctx.setFillStyle("#C96F3B");ctx.fillRect(440,19,18,42);
  ctx.setFillStyle("#4A3628");ctx.setFontSize(25);
  ctx.fillText(clipped(ctx,book.title || book.nickname+"的家常食谱",385),50,57);
  ctx.setFontSize(13);ctx.setFillStyle("#9B8570");ctx.fillText(book.count+" 道家常 · 总算有谱",50,81);
  const rows=book.items.slice(0,3);
  const photos=await Promise.all(rows.map(r=>imageInfo(r.cover)));
  rows.forEach((recipe,index)=>{
    const y=101+index*87,photo=photos[index];
    ctx.setFillStyle("#FBF3E9");ctx.fillRect(49,y,72,72);
    if(photo) {
      const side=Math.min(photo.width,photo.height);
      ctx.drawImage(photo.path,(photo.width-side)/2,(photo.height-side)/2,side,side,49,y,72,72);
    }
    ctx.setFontSize(20);ctx.setFillStyle("#4A3628");ctx.fillText(clipped(ctx,recipe.title,320),136,y+23);
    ctx.setFontSize(12);ctx.setFillStyle("#C96F3B");ctx.fillText(clipped(ctx,(recipe.tags || []).slice(0,3).join(" · "),310),136,y+44);
    ctx.setFontSize(12);ctx.setFillStyle("#9B8570");ctx.fillText(clipped(ctx,recipe.ingredients.map(i=>i.name).join(" · "),310),136,y+65);
    ctx.setStrokeStyle("#E8A87C");ctx.setLineWidth(.5);ctx.beginPath();ctx.moveTo(49,y+79);ctx.lineTo(455,y+79);ctx.stroke();
  });
  await new Promise(resolve=>ctx.draw(false,resolve));
  return new Promise((resolve,reject)=>wx.canvasToTempFilePath({canvasId:"bookShareCanvas",width:500,height:400,destWidth:1000,destHeight:800,fileType:"jpg",quality:.85,success:r=>resolve(r.tempFilePath),fail:reject},page));
}
function prepare(page,id,firstPage) {
  if(cache.has(id))return Promise.resolve(cache.get(id));
  const previous=jobs.get(page) || Promise.resolve();
  const job=previous.catch(()=>{}).then(async()=>{
    if(cache.has(id))return cache.get(id);
    const book=firstPage && firstPage.page===0 ? firstPage : await api.call("bookGet",{id,page:0});
    const image=await render(page,book);
    if(cache.size>=30)cache.delete(cache.keys().next().value);
    cache.set(id,image);
    return image;
  });
  jobs.set(page,job);
  return job;
}
module.exports={prepare};

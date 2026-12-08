// A4 canvas layout. The measurement pass and rendering pass share every flow rule,
// so the directory points to actual recipe pages, including long continuations.
const role = require('./seasonings').role;
const COLORS = { paper:'#FFFDF9', cream:'#FBF3E9', orange:'#C96F3B', apricot:'#E8A87C', ink:'#4A3628', muted:'#9B8570', line:'#EBDACA' };
const WIDTH = 620, HEIGHT = 877, LEFT = 44, RIGHT = 576, BOTTOM = 811, TOC_ROWS = 6;
function create({ctx, images, render, onPage = async()=>{}, cancelled = ()=>false, startPage = 0}) {
  let page = startPage, y = 68, dirty = false, recipeTitle = '', section = '';
  const check = () => { if(cancelled()) throw Error('导出已取消，原食谱已保留'); };
  function font(size, bold=false, serif=false) { ctx.font = (bold?'bold ':'') + size + 'px ' + (serif?'serif':'sans-serif'); }
  function lines(value, width, size=15, bold=false, serif=false) {
    font(size,bold,serif);const out=[];let line='';
    for(const c of Array.from(String(value == null ? '' : value))) {
      if(c==='\r')continue;
      if(c==='\n'){out.push(line);line='';continue;}
      if(line && ctx.measureText(line+c).width>width){out.push(line);line=c;}else line+=c;
    }
    out.push(line);return out;
  }
  function fit(value,width,size=12,bold=false) {
    font(size,bold);let s=String(value||'');
    if(ctx.measureText(s).width<=width)return s;
    const chars=Array.from(s);while(chars.length && ctx.measureText(chars.join('')+'…').width>width)chars.pop();
    return chars.join('')+'…';
  }
  function ink(value,x,baseline,size=15,bold=false,color=COLORS.ink,align='left',serif=false) {
    if(!render)return;font(size,bold,serif);ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='alphabetic';ctx.fillText(String(value),x,baseline);
  }
  function line(x1,y1,x2,y2,color=COLORS.line) {
    if(!render)return;ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();
  }
  function round(x,top,w,h,r=9,fill=COLORS.cream) {
    if(!render)return;ctx.beginPath();ctx.moveTo(x+r,top);ctx.lineTo(x+w-r,top);ctx.quadraticCurveTo(x+w,top,x+w,top+r);ctx.lineTo(x+w,top+h-r);ctx.quadraticCurveTo(x+w,top+h,x+w-r,top+h);ctx.lineTo(x+r,top+h);ctx.quadraticCurveTo(x,top+h,x,top+h-r);ctx.lineTo(x,top+r);ctx.quadraticCurveTo(x,top,x+r,top);ctx.closePath();if(fill){ctx.fillStyle=fill;ctx.fill();}
  }
  function pill(value,x,top,width) {
    const label=fit(value,width?width-20:180,12,true);font(12,true);const w=width||ctx.measureText(label).width+22;
    round(x,top,w,23,11,COLORS.orange);ink(label,x+11,top+16,12,true,COLORS.paper);return w;
  }
  function fresh(header=true) {
    y=68;dirty=false;
    if(!render)return;
    ctx.fillStyle=COLORS.paper;ctx.fillRect(0,0,WIDTH,HEIGHT);
    if(header){ink('总算有谱',LEFT,31,11,false,COLORS.muted);ink(fit(recipeTitle||section,370,11),RIGHT,31,11,false,COLORS.muted,'right');line(LEFT,43,RIGHT,43);}
  }
  async function flush() {
    check();if(!dirty)return;
    const next=page+1;
    line(LEFT,832,RIGHT,832);ink(section==='目录'?'总算有谱 · 目录':'总算有谱'+(recipeTitle?' / '+fit(recipeTitle,360,10):''),LEFT,853,10,false,COLORS.muted);ink(String(next).padStart(2,'0'),RIGHT,853,11,false,COLORS.muted,'right');
    if(render)await onPage();page=next;fresh();
  }
  async function ensure(height) { check();if(y+height>BOTTOM && dirty)await flush(); }
  async function text(value,{x=LEFT,width=532,size=15,bold=false,color=COLORS.ink,gap=7,serif=false}={}) {
    const rows=lines(value,width,size,bold,serif),height=Math.ceil(size*1.55);
    for(const row of rows){await ensure(height);ink(row,x,y+size,size,bold,color,'left',serif);y+=height;dirty=true;}y+=gap;
  }
  async function imageAt(src,x,top,w,h,crop=false) {
    const info=await images.info(src);check();if(!render)return;
    const image=await images.load(src);check();
    const scale=Math.min(w/info.width,h/info.height),dw=info.width*scale,dh=info.height*scale;
    ctx.save();round(x,top,w,h,9,null);ctx.clip();
    if(crop){const scale=Math.max(w/info.width,h/info.height),sw=w/scale,sh=h/scale;ctx.drawImage(image,(info.width-sw)/2,(info.height-sh)/2,sw,sh,x,top,w,h);}
    else ctx.drawImage(image,x+(w-dw)/2,top+(h-dh)/2,dw,dh);
    ctx.restore();
  }
  async function photo(src,maxHeight=176,x=LEFT,width=532,crop=false) {
    const info=await images.info(src);const h=crop?maxHeight:Math.min(maxHeight,width*info.height/info.width);
    await ensure(h+12);round(x,y,width,h,9);await imageAt(src,x,y,width,h,crop);y+=h+12;dirty=true;
  }
  async function heading(label) { await ensure(64);pill(label,LEFT,y);y+=34;dirty=true; }
  function amount(i) { return i.unit==='适量'||!Number(i.quantity)?'适量':i.quantity+(i.unit?' '+i.unit:''); }
  function ingredientRows(items,width) {
    return items.map(i=>{
      const name=lines(i.name,width-92,14),value=lines(amount(i),65,13);
      return {name,value,height:Math.max(name.length,value.length)*20+4};
    });
  }
  function paintCard(label,rows,x,top,width,minHeight=0) {
    const h=Math.max(minHeight,38+rows.reduce((n,r)=>n+r.height,0));round(x,top,width,h,10);pill(label,x+12,top+11);let cy=top+52;
    for(const row of rows){row.name.forEach((s,j)=>ink(s,x+14,cy+j*20,14));row.value.forEach((s,j)=>ink(s,x+width-14,cy+j*20,13,false,COLORS.ink,'right'));cy+=row.height;}
    return h;
  }
  async function ingredientCard(label,items) {
    if(!items.length)return;
    const rows=ingredientRows(items,532);let index=0;
    while(index<rows.length){await ensure(38+rows[index].height+10);const chunk=[];let h=38;
      while(index<rows.length && y+h+rows[index].height<=BOTTOM){h+=rows[index].height;chunk.push(rows[index++]);}
      // Validation bounds ingredient names/units; this also guarantees progress for legacy text.
      if(!chunk.length){const row=rows[index++];chunk.push(row);}
      const cardHeight=paintCard(index===chunk.length?label:label+' · 续',chunk,LEFT,y,532);y+=cardHeight+12;dirty=true;
    }
  }
  async function ingredients(recipe) {
    const items=recipe.ingredients||[],main=items.filter(i=>role(i)==='main'),extra=items.filter(i=>role(i)==='extra'),seasoning=items.filter(i=>role(i)==='seasoning');
    await ingredientCard('所需主料',main);
    if(extra.length && seasoning.length){
      const a=ingredientRows(extra,260),b=ingredientRows(seasoning,260),h=38+Math.max(a.reduce((n,r)=>n+r.height,0),b.reduce((n,r)=>n+r.height,0));
      if(h<=500){await ensure(h+12);paintCard('所需辅料',a,LEFT,y,260,h);paintCard('所需调料',b,316,y,260,h);y+=h+12;dirty=true;return;}
    }
    await ingredientCard('所需辅料',extra);await ingredientCard('所需调料',seasoning);
  }
  async function tags(values) {
    if(!values.length)return;let x=LEFT;
    await ensure(27);
    for(const value of values){font(11);const label=fit(value,180,11),w=ctx.measureText(label).width+20;
      if(x+w>RIGHT){x=LEFT;y+=27;await ensure(27);}
      round(x,y,w,21,10,COLORS.cream);ink(label,x+10,y+15,11,false,COLORS.orange);x+=w+7;dirty=true;
    }y+=29;
  }
  async function steps(recipe) {
    if(!(recipe.steps||[]).length)return;
    let total=34,firstHeight=0;
    for(let i=0;i<recipe.steps.length;i++){
      const photo=(recipe.stepImages||[])[i];let h=lines(recipe.steps[i],482,15).length*24+10;
      if(photo&&(photo.coverFile||photo.coverLocal)){const info=await images.info(images.source(photo));h+=Math.min(174,482*info.height/info.width)+12;}
      if(i===0)firstHeight=h;total+=h;
    }
    const shortNote=recipe.note?lines(recipe.note,424,14):[];
    if(shortNote.length&&shortNote.length<=2&&total+(shortNote.length===1?56:78)<=650)total+=shortNote.length===1?56:78;
    await ensure(total<=650?total:34+(firstHeight<640?firstHeight:84));
    await heading('制作步骤');
    for(let i=0;i<recipe.steps.length;i++){
      const rows=lines(recipe.steps[i],482,15),photo=(recipe.stepImages||[])[i];
      const photoSrc=photo&&(photo.coverFile||photo.coverLocal)?images.source(photo):'';
      let pictureHeight=0;
      if(photoSrc){const info=await images.info(photoSrc);pictureHeight=Math.min(174,482*info.height/info.width)+12;}
      const whole=rows.length*24+12+pictureHeight;
      await ensure(Math.min(whole,84));
      if(whole<640 && y+whole>BOTTOM)await flush();
      let continued=false;
      for(let j=0;j<rows.length;j++){
        if(y+24>BOTTOM){await flush();continued=true;}
        if(j===0||continued){
          if(render){ctx.beginPath();ctx.strokeStyle=COLORS.orange;ctx.lineWidth=1.3;ctx.arc(LEFT+13,y+10,13,0,Math.PI*2);ctx.stroke();}
          ink(String(i+1).padStart(2,'0'),LEFT+13,y+15,12,true,COLORS.orange,'center');
          if(continued){ink('续',LEFT+30,y+14,9,false,COLORS.muted);continued=false;}
        }
        if(y+27<BOTTOM&&(j+1<rows.length||photoSrc||i+1<recipe.steps.length))line(LEFT+13,y+27,LEFT+13,Math.min(y+39,BOTTOM));ink(rows[j],94,y+16,15);y+=24;dirty=true;
      }
      y+=6;
      if(photoSrc){if(y+pictureHeight>BOTTOM){await flush();ink('第 '+(i+1)+' 步 · 配图',94,y+12,11,false,COLORS.muted);y+=23;dirty=true;}await photoImage(photoSrc,pictureHeight-12);}
      y+=4;
    }
  }
  async function photoImage(src,height) { await photo(src,height,94,482); }
  async function note(value) {
    if(!value)return;
    const compact=lines(value,424,14);
    if(compact.length<=2){const h=compact.length===1?44:66;await ensure(h+12);round(LEFT,y,532,h,10);pill('小记',LEFT+12,y+10);compact.forEach((row,i)=>ink(row,LEFT+86,y+27+i*23,14));y+=h+12;dirty=true;return;}
    const rows=lines(value,498,14);let index=0;
    while(index<rows.length){await ensure(77);const room=Math.max(1,Math.floor((BOTTOM-y-49)/23)),chunk=rows.slice(index,index+room),h=43+chunk.length*23;
      round(LEFT,y,532,h,10);pill(index?'小记 · 续':'小记',LEFT+14,y+10);chunk.forEach((row,j)=>ink(row,LEFT+17,y+55+j*23,14));y+=h+12;index+=chunk.length;dirty=true;
    }
  }
  async function recipe(recipe,index) {
    recipeTitle=recipe.title||'未命名食谱';section='食谱';fresh();
    ink(String(index+1).padStart(2,'0')+' / 我的家常',LEFT,y+11,11,false,COLORS.orange);y+=25;
    await text(recipeTitle,{size:27,bold:true,serif:true,gap:6});
    if(recipe.subtitle)await text(recipe.subtitle,{size:13,color:COLORS.muted,gap:5});
    if(recipe.originAuthor)await text('原作者：'+(recipe.originAuthor.nickname||'原作者')+(recipe.adapted?'（个人改编）':''),{size:11,color:COLORS.muted,gap:4});
    await tags(recipe.tags||[]);
    await photo(images.source(recipe,recipe.art),recipe.coverFile||recipe.coverLocal?180:120,LEFT,532,!!(recipe.coverFile||recipe.coverLocal));
    await ensure(49);const values=[String(recipe.servings||1)+' 人份',String(recipe.minutes||'—')+' 分钟',recipe.difficulty||'—',recipe.calories?'约 '+recipe.calories:'待估算'];
    const labels=['份量','用时','难度','千卡 / 份'];
    values.forEach((value,i)=>{const x=LEFT+i*133;ink(fit(value,120,15,true),x+66,y+16,15,true,COLORS.ink,'center');ink(labels[i],x+66,y+34,10,false,COLORS.muted,'center');if(i)line(x,y+3,x,y+35);});y+=48;dirty=true;
    await ingredients(recipe);await steps(recipe);await note(recipe.note);await flush();
  }
  async function cover(title,nickname,count,date) {
    recipeTitle='';section='封面';fresh(false);
    ink('总算有谱',310,84,21,true,COLORS.ink,'center',true);line(260,98,360,98,COLORS.orange);
    const titleRows=lines(title,464,43,true,true);const start=168;
    titleRows.forEach((row,i)=>ink(row,310,start+i*57,43,true,COLORS.ink,'center',true));
    const subY=Math.max(268,start+titleRows.length*57+16);ink('私人菜谱，慢慢攒成一本。',310,subY,17,false,COLORS.ink,'center',true);
    const artTop=Math.max(320,subY+30);await imageAt('/assets/kitchen.png',95,artTop,430,Math.min(280,664-artTop));
    line(90,695,530,695,COLORS.line);
    const owner=nickname?(nickname.endsWith('厨房')?nickname:nickname+'的厨房'):'我的厨房';
    ink(fit(owner,464,18),310,735,18,false,COLORS.ink,'center',true);
    ink(count+' 道家常 · '+date.getFullYear()+' 年 '+(date.getMonth()+1)+' 月',310,785,13,false,COLORS.muted,'center');dirty=true;await flush();
  }
  async function directory(recipes,entries) {
    recipeTitle='';section='目录';
    const countPages=Math.ceil(recipes.length/TOC_ROWS),base=Math.floor(recipes.length/countPages),extra=recipes.length%countPages;let offset=0;
    for(let directoryPage=0;directoryPage<countPages;directoryPage++){const count=base+(directoryPage<extra?1:0);fresh();await text('我的拿手菜',{size:27,bold:true,serif:true});pill(offset?'目录 · 续':'目录',LEFT,y);y+=39;
      for(let j=offset;j<offset+count;j++){
        check();const r=recipes[j],top=y;
        await imageAt(images.source(r,r.art),LEFT,top+2,68,62,!!(r.coverFile||r.coverLocal));
        ink(String(j+1).padStart(2,'0'),124,top+20,16,true,COLORS.orange);
        const titleRows=lines(r.title||'未命名食谱',328,15,true).slice(0,2);
        titleRows.forEach((row,k)=>ink(row,160,top+19+k*21,15,true));
        const names=[...new Set((r.ingredients||[]).filter(i=>role(i)==='main').map(i=>i.name))].join(' · ');
        const metaTop=top+24+titleRows.length*21;
        ink(fit(names,365,11),124,metaTop,11,false,COLORS.muted);
        ink((r.minutes||'—')+' 分钟',124,metaTop+20,11,false,COLORS.muted);
        let x=194;for(const tag of (r.tags||[]).slice(0,2)){const label=fit(tag,105,10);font(10);const w=ctx.measureText(label).width+16;round(x,metaTop+6,w,20,9);ink(label,x+8,metaTop+20,10,false,COLORS.orange);x+=w+6;}
        ink(String(entries[j].page).padStart(2,'0'),RIGHT,top+20,15,true,COLORS.orange,'right');
        line(124,top+91,RIGHT,top+91);y=top+104;dirty=true;
      }await flush();offset+=count;
    }
  }
  return {recipe,cover,directory,get page(){return page;}};
}
module.exports = {create, TOC_ROWS};

const writer=require('./pdf-writer'),cloud=require('./cloud'),sync=require('./sync'),role=require('./seasonings').role;
const invoke=(target,name,options)=>new Promise((resolve,reject)=>target[name]({...options,success:resolve,fail:reject}));
async function signedFiles(recipes,progress=()=>{},cancelled=()=>false){const ids=[...new Set(recipes.flatMap(r=>[r.coverFile,...(r.stepImages||[]).map(i=>i.coverFile)]).filter(f=>f&&f.startsWith('cloud://')))];const urls={};
 for(let i=0;i<ids.length;i+=50){if(cancelled())throw Error('导出已取消，原食谱已保留');progress('准备图片 '+Math.min(i+50,ids.length)+' / '+ids.length);const batch=ids.slice(i,i+50);let found=[];
  try{found=(await cloud.getTempFileURL({fileList:batch})).fileList||[];}catch(_){}
  for(const f of found)if(f.tempFileURL&&(f.status==null||f.status===0))urls[f.fileID]=f.tempFileURL;
  const missing=batch.filter(id=>!urls[id]);if(missing.length){let result;try{result=await sync.call('privateFiles',{fileIds:missing});}catch(error){if(/不支持的操作|未知操作/.test(error.message||''))throw Error('云端图片服务尚未更新，暂时无法导出，请联系管理员更新云函数。');throw error;}for(const f of result.files||[])urls[f.fileID]=f.tempFileURL;}
  if(batch.some(id=>!urls[id]))throw Error('部分图片暂时无法读取，请联网后重试。原食谱已保留。');
 }return urls;}
function imageLoader(canvas, urls, cancelled) {
  const infos=new Map();let lastSource='',lastImage=null;
  const check=()=>{if(cancelled())throw Error('导出已取消，原食谱已保留');};
  return {
    source(photo,art){return photo.coverFile?urls[photo.coverFile]:photo.coverLocal||('/assets/'+(art||'rice')+'.png');},
    async info(src){
      check();
      if(!infos.has(src))infos.set(src,invoke(wx,'getImageInfo',{src}).then(info=>{
        if(!info.width||!info.height)throw Error('图片尺寸无法读取，请重新选择图片');
        return info;
      }));
      return infos.get(src);
    },
    async load(src){
      check();if(lastSource===src&&lastImage)return lastImage;
      const info=await this.info(src),image=canvas.createImage();
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('图片加载超时，请联网后重试')),20000);
        image.onload=()=>{clearTimeout(timer);resolve();};
        image.onerror=()=>{clearTimeout(timer);reject(Error('图片加载失败，请重试'));};
        const path=info.path||src;image.src=path.startsWith('assets/')?'/'+path:path;
      });
      check();lastSource=src;lastImage=image;return image;
    }
  };
}
async function exportBook({canvas,recipes,title,nickname='',progress=()=>{},cancelled=()=>false}) {
  if(!recipes.length)throw Error('请先选择食谱');
  recipes=await require('./review-export').authorize(recipes,progress,cancelled);
  const urls=await signedFiles(recipes,progress,cancelled),files=require('./pdf-files');
  if(cancelled())throw Error('导出已取消，原食谱已保留');
  const session=files.create(title),fs=wx.getFileSystemManager(),layout=require('./pdf-layout');
  try {
    canvas.width=1240;canvas.height=1754;
    const ctx=canvas.getContext('2d');ctx.scale(2,2);
    const images=imageLoader(canvas,urls,cancelled),prefix=1+Math.ceil(recipes.length/layout.TOC_ROWS);
    const measure=layout.create({ctx,images,render:false,cancelled,startPage:prefix}),entries=[];
    for(let i=0;i<recipes.length;i++){
      progress('计算目录页码 '+(i+1)+' / '+recipes.length);
      const page=measure.page+1;await measure.recipe(recipes[i],i);
      entries.push({title:recipes[i].title,page,endPage:measure.page});
    }
    await invoke(fs,'writeFile',{filePath:session.filePath,data:''});
    const pdf=writer.create(data=>invoke(fs,'appendFile',{filePath:session.filePath,data:data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)}));
    const onPage=async()=>{
      if(cancelled())throw Error('导出已取消，原食谱已保留');
      const image=await invoke(wx,'canvasToTempFilePath',{canvas,fileType:'jpg',quality:0.88});
      try{const data=await invoke(fs,'readFile',{filePath:image.tempFilePath});await pdf.addPage(data.data,canvas.width,canvas.height);}
      finally{try{fs.unlinkSync(image.tempFilePath);}catch(_){}}
    };
    const output=layout.create({ctx,images,render:true,onPage,cancelled});
    progress('绘制封面与菜品目录');
    await output.cover(title||'我的家常食谱',nickname,recipes.length,new Date());
    await output.directory(recipes,entries);
    for(let i=0;i<recipes.length;i++){
      progress('生成食谱 '+(i+1)+' / '+recipes.length);
      if(output.page+1!==entries[i].page)throw Error('目录页码校验失败，请重新导出');
      await output.recipe(recipes[i],i);
      if(output.page!==entries[i].endPage)throw Error('食谱分页发生变化，请重新导出');
    }
    if(cancelled())throw Error('导出已取消，原食谱已保留');
    const result=await pdf.finish();
    return {...session,count:recipes.length,...result,entries};
  } catch(error) {files.remove(session.filePath);throw error;}
}
module.exports={exportBook,signedFiles};

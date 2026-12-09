const assert=require('assert'),fs=require('fs'),vm=require('vm');
const files=new Map(),text=[],pictures=[],pageTexts=[];let serial=0,imageFails=false;
let cursor=0;
const manager={
 mkdirSync(){},rmdirSync(dir){for(const p of [...files.keys()])if(p.startsWith(dir+'/'))files.delete(p);},
 writeFile(o){files.set(o.filePath,o.data);o.success({});},
 appendFile(o){files.set(o.filePath,Buffer.concat([Buffer.from(files.get(o.filePath)||''),Buffer.from(o.data)]));o.success({});},
 readFile(o){o.success({data:files.get(o.filePath)});},
 unlinkSync(p){files.delete(p);}
};
global.wx={env:{USER_DATA_PATH:'/local'},getFileSystemManager:()=>manager,
 getImageInfo(o){imageFails?o.fail(Error('image unavailable')):o.success({path:o.src.startsWith('/assets/')?o.src.slice(1):o.src,width:300,height:200});},
 canvasToTempFilePath(o){pageTexts.push(text.slice(cursor));cursor=text.length;const tempFilePath='/temp/'+(++serial)+'.jpg';files.set(tempFilePath,Buffer.from([255,216,255,217]));o.success({tempFilePath});}
};
function canvas(){
 const ctx={font:'15px sans-serif',scale(){},fillRect(){},save(){},restore(){},beginPath(){},closePath(){},moveTo(){},lineTo(){},quadraticCurveTo(){},fill(){},stroke(){},clip(){},arc(){},
 fillText(s,x,y){assert(y>=0&&y<=877,'text outside page: '+s);text.push(s);},
 measureText(s){const size=Number((this.font.match(/(\d+)px/)||[])[1])||15;return {width:Array.from(s).reduce((n,c)=>n+(/[^\x00-\x7f]/.test(c)?size:size*0.55),0)};},drawImage(){pictures.push(1);}};
 return {getContext:()=>ctx,createImage(){return {set src(v){assert(!v.startsWith('assets/'));this.onload();}};}};
}
const cloud=require('../miniprogram/utils/cloud'),sync=require('../miniprogram/utils/sync');
let batches=[];cloud.getTempFileURL=async({fileList})=>{batches.push(fileList);return {fileList:fileList.map(fileID=>({fileID,status:0,tempFileURL:'https://fixture/'+fileID}))};};
sync.call=async()=>({files:[]});
require('../miniprogram/config').cloudEnv=''; // Pure offline layout fixture; live export authorization is tested separately.
const api=require('../miniprogram/utils/pdf-export');
const recipe={title:'中文食谱',minutes:10,difficulty:'简单',servings:2,calories:200,originAuthor:{nickname:'原作者'},adapted:true,tags:['快手菜'],ingredients:[{name:'鸡蛋',quantity:2,unit:'个',role:'main'},{name:'葱',quantity:0,unit:'适量',role:'extra'},{name:'盐',quantity:0,unit:'适量',role:'seasoning'}],steps:['步骤中文'.repeat(500)],stepImages:[{coverFile:'cloud://env/step'}]};
(async()=>{
 const out=await api.exportBook({canvas:canvas(),recipes:[recipe],title:'固定备份'});
 assert(out.pages>=3);assert(text.includes('所需主料'));assert(text.includes('所需辅料'));assert(text.includes('所需调料'));assert(text.includes('原作者：原作者（个人改编）'));assert.equal(pictures.length,4);assert.equal(out.entries[0].page,3);assert.equal(out.entries[0].endPage,out.pages);assert(pageTexts[1].includes('03'));assert(!pageTexts[0].some(s=>s.includes('热量为参考估算')||s.includes('由本人选择')));assert.equal(files.get(out.filePath).length,out.bytes);
 const pageBase=pageTexts.length;
 const group=Array.from({length:7},(_,i)=>({...recipe,title:'目录测试菜'+i,stepImages:[],steps:['短步骤'],note:i===0?'很长的小记'.repeat(400):'',ingredients:i===1?Array.from({length:30},(_,j)=>({name:'很长的食材名称测试'+j,quantity:100,unit:'g',role:'main'})):recipe.ingredients}));
 const book=await api.exportBook({canvas:canvas(),recipes:group,title:'七道菜的目录',nickname:'示例饭友'});
 assert.equal(book.entries[0].page,4);assert.equal(book.entries[6].endPage,book.pages);
 book.entries.forEach((e,i)=>{if(i)assert.equal(e.page,book.entries[i-1].endPage+1);});
 assert(pageTexts[pageBase+2].includes(String(book.entries[6].page).padStart(2,'0')),'second directory page must point to actual recipe');
 const before=files.size;await assert.rejects(api.exportBook({canvas:canvas(),recipes:[recipe],cancelled:()=>true}),/取消/);assert.equal(files.size,before);
 imageFails=true;await assert.rejects(api.exportBook({canvas:canvas(),recipes:[recipe]}),/image unavailable/);assert.equal(files.size,before);imageFails=false;
 batches=[];await api.signedFiles(Array.from({length:51},(_,i)=>({coverFile:'cloud://env/'+i})));assert.deepEqual(batches.map(b=>b.length),[50,1]);
 cloud.getTempFileURL=async()=>({fileList:[]});await assert.rejects(api.signedFiles([recipe]),/图片暂时无法读取/);
 sync.call=async()=>{throw Error('不支持的操作');};await assert.rejects(api.signedFiles([recipe]),/云端图片服务尚未更新/);
 const app=require('../miniprogram/app.json');for(const route of app.pages.filter(p=>!['pages/home/home','pages/recipe/recipe','pages/plaza/plaza','pages/book/book','pages/sharebooks/sharebooks'].includes(p))){const source=fs.readFileSync('miniprogram/'+route+'.js','utf8');assert(source.includes('personalPage'),route);assert(!source.includes('onShareAppMessage'),route);}
 console.log('✓ PDF 中文分栏/长文分页/署名/步骤图片、50张批量签名、失败清理与取消、私人页禁分享通过');
})().catch(e=>{console.error(e);process.exitCode=1});

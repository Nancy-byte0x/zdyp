const assert=require('assert'),fs=require('fs'),vm=require('vm');
let owner='alice',calls=0,pending,request,page;const removed=[],opened=[];
const recipes=[{id:'own',mine:true,title:'原创'},{id:'copy',mine:true,title:'私人改编',originAuthor:{nickname:'示例作者'}},{id:'example',mine:true,example:true},{id:'foreign',mine:false}];
global.wx={hideShareMenu(){},setStorageSync(){assert.fail('must not retain PDF history');},getStorageSync(){assert.fail('must not read PDF history');}};
vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/pages/books/books'),'utf8'),{Page:v=>page=v,Set,JSON,wx:global.wx,require:name=>{
 if(name.endsWith('/personal-page'))return require('../miniprogram/utils/personal-page');
 if(name.endsWith('/pdf-files'))return {remove:path=>removed.push(path)};
 if(name.endsWith('/store'))return {read:()=>({recipes})};
 if(name.endsWith('/auth'))return {complete:()=>true,info:()=>({owner,profile:{nickname:'示例饭友'}})};
 if(name.endsWith('/pdf-export'))return {exportBook:opts=>{calls++;request=opts;return new Promise(resolve=>pending=resolve);}};
 return {};
}});
const ctx={...page,data:{...page.data},setData(u){Object.assign(this.data,u);},canvas:async()=>({}),async open(path){opened.push(path);this.onHide();}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 ctx.onShow();assert.equal(ctx.data.total,2);assert.equal(ctx.data.selectedCount,2);assert(ctx.data.items[1].source.includes('示例作者'));
 ctx.toggle({currentTarget:{dataset:{id:'copy'}}});const first=ctx.generate();await tick();assert.equal(request.recipes.length,1);assert.equal(request.nickname,'示例饭友');recipes[0].title='后来修改';assert.equal(request.recipes[0].title,'原创');
 ctx.cancel();assert(request.cancelled());assert(ctx.data.busy);await ctx.generate();assert.equal(calls,1);pending({filePath:'/cancelled.pdf'});await first;assert(removed.includes('/cancelled.pdf'));assert(!ctx.data.busy);
 owner='bob';ctx.onShow();assert.equal(ctx.data.selectedCount,2);assert.equal(ctx.data.bookTitle,'');
 const second=ctx.generate();await tick();owner='carol';assert(request.cancelled());pending({filePath:'/old-account.pdf'});await second;assert(removed.includes('/old-account.pdf'));assert.equal(opened.length,0);
 ctx.onShow();const third=ctx.generate();await tick();pending({filePath:'/preview.pdf'});await third;assert.equal(opened[0],'/preview.pdf');assert(!removed.includes('/preview.pdf'),'do not delete while native preview is open');
 ctx.onShow();assert(removed.includes('/preview.pdf'),'delete after returning from preview');assert(!('last' in ctx.data));assert.equal(ctx.openLast,undefined);
 ctx.open=async()=>{throw Error('preview failed');};const fourth=ctx.generate();await tick();pending({filePath:'/failed.pdf'});await fourth;assert(removed.includes('/failed.pdf'));assert.equal(ctx.data.error,'preview failed');
 const fifth=ctx.generate();await tick();ctx.onUnload();assert(request.cancelled());pending({filePath:'/unloaded.pdf'});await fifth;assert(removed.includes('/unloaded.pdf'));
 console.log('✓ 选谱及账号隔离、取消防并发、无导出历史、预览期间保留/返回清理、预览失败/退出清理通过');
})().catch(e=>{console.error(e);process.exitCode=1});

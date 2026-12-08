const assert=require('assert'),api=require('../miniprogram/utils/pdf-files');
const old='午饭-1796571811691-lpmvi.pdf',old2='家常-1796571811691.pdf';
const files=new Set(['/user/'+old,'/user/'+old2,'/user/自己保存的文档.pdf','/user/covers/food.jpg','/user/zdyp-pdf-temp/1796571811691-abc/book.pdf']);
const keys=['pdf.latest.alice','pdf.latest.bob.production','kitchen'];
const removed=[];
global.wx={env:{USER_DATA_PATH:'/user'},getStorageInfoSync:()=>({keys}),removeStorageSync:k=>removed.push(k),getFileSystemManager:()=>({
 mkdirSync(){},readdirSync:()=>[old,old2,'自己保存的文档.pdf','covers','zdyp-pdf-temp'],
 rmdirSync(dir){for(const f of [...files])if(f.startsWith(dir+'/'))files.delete(f);},unlinkSync:path=>files.delete(path)
})};
assert.equal(api.remove('/user/covers/food.jpg'),false);assert.equal(api.remove('/outside/book.pdf'),false);
api.cleanup();assert(!files.has('/user/'+old));assert(!files.has('/user/'+old2));assert(files.has('/user/covers/food.jpg'));assert(files.has('/user/自己保存的文档.pdf'));assert.deepEqual(removed,keys.slice(0,2));
const session=api.create('周末/食谱');assert(session.filePath.startsWith('/user/zdyp-pdf-temp/'));assert(!session.filename.includes('/'));files.add(session.filePath);assert(api.remove(session.filePath));assert(!files.has(session.filePath));
assert(!api.remove('/user/zdyp-pdf-temp/../covers/book.pdf'));
console.log('✓ 专用临时目录、旧导出迁移清理、拒绝路径越界，不删除照片/其他PDF/厨房数据');

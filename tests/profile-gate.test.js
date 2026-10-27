const assert=require('assert'),fs=require('fs'),vm=require('vm');
let component, complete=false, loggedIn=true, saves=0, resumed=0, events=0;
const auth={complete:()=>complete,info:()=>({loggedIn,profile:null}),avatar:async()=>'/default',login:async()=>{loggedIn=true;return true;},save:async()=>{saves++;complete=true;}};
vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/components/profile-gate/index'),'utf8'),{require:()=>auth,Component:c=>component=c,wx:{}});
function instance(){return {...component.methods,data:{...component.data},setData(d){Object.assign(this.data,d);},triggerEvent(){events++;}};}
(async()=>{
 const c=instance();assert(!c.data.visible);
 await c.open(()=>resumed++);assert(c.data.visible);assert.equal(resumed,0);
 c.cancel();assert(!c.data.visible);assert.equal(saves,0);
 await c.open(()=>resumed++);c.choose({detail:{avatarUrl:'/chosen'}});
 await c.save({detail:{value:{nickname:'饭友'}}});
 assert.equal(saves,1);assert.equal(resumed,1);assert.equal(events,1);assert(!c.data.visible);
 await c.open(()=>resumed++);assert.equal(resumed,2);assert(!c.data.visible);
 console.log('✓ 默认不弹窗、取消不保存、资料完成继续原操作、老用户直接进入');
})().catch(e=>{console.error(e);process.exitCode=1;});
let route='',prompted=0,next;
const context={module:{exports:{}},require:()=>({complete:()=>false}),getCurrentPages:()=>[{selectComponent:()=>({open:fn=>{prompted++;next=fn;}})}],wx:{navigateTo:o=>route=o.url,showToast:()=>{}}};
vm.runInNewContext(fs.readFileSync(require.resolve('../miniprogram/utils/ui'),'utf8'),context);
context.module.exports.go('editor','?mode=fridge&voice=1');
assert.equal(route,'');assert.equal(prompted,1);next();assert.equal(route,'/pages/editor/editor?mode=fridge&voice=1');
console.log('✓ 麦克风进入编辑页前才申请资料，并保留原来的录音入口');

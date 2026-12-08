const assert=require('assert'),crypto=require('crypto'),{verify}=require('../cloudfunctions/security_callback/verify'),{handle}=require('../cloudfunctions/security_callback/handler'),{create}=require('./helpers/security-db');
const settings={token:'synthetic-test-token',aesKey:Buffer.alloc(32,7).toString('base64').slice(0,43),appId:'wx1111111111111111'},timestamp=String(Math.floor(Date.now()/1000)),nonce='fixture-nonce';
const sign=parts=>crypto.createHash('sha1').update(parts.sort().join('')).digest('hex'),hash=s=>crypto.createHash('sha256').update(s).digest('hex');
function envelope(message,appId=settings.appId){
 const content=Buffer.from(JSON.stringify(message)),size=Buffer.alloc(4);size.writeUInt32BE(content.length);let body=Buffer.concat([Buffer.alloc(16,1),size,content,Buffer.from(appId)]);const pad=32-body.length%32;body=Buffer.concat([body,Buffer.alloc(pad,pad)]);
 const key=Buffer.from(settings.aesKey+'=','base64'),cipher=crypto.createCipheriv('aes-256-cbc',key,key.subarray(0,16));cipher.setAutoPadding(false);const Encrypt=Buffer.concat([cipher.update(body),cipher.final()]).toString('base64');
 return {httpMethod:'POST',queryStringParameters:{timestamp,nonce,msg_signature:sign([settings.token,timestamp,nonce,Encrypt])},body:JSON.stringify({Encrypt})};
}
(async()=>{
 const message={Event:'wxa_media_check',trace_id:'trace-fixture',result:{suggest:'pass'}};const event=envelope(message);assert.deepEqual(verify(event,settings),{traceId:'trace-fixture',status:'approved'});
 assert.throws(()=>verify({...event,queryStringParameters:{...event.queryStringParameters,msg_signature:'0'.repeat(40)}},settings),/SIGNATURE/);
 assert.throws(()=>verify({...event,body:JSON.stringify(message)},settings),/SIGNATURE/);
 assert.throws(()=>verify(envelope(message,'wx2222222222222222'),settings),/APP/);
 assert.throws(()=>verify(event,settings,Date.now()+600000),/SIGNATURE/);
 assert.throws(()=>verify(envelope({...message,result:{suggest:'unknown'}}),settings),/RESULT/);
 const xml={...event,body:'<xml><Encrypt><![CDATA['+JSON.parse(event.body).Encrypt+']]></Encrypt></xml>'};assert.equal(verify(xml,settings).status,'approved');
 const native=require('../cloudfunctions/security_callback/native'),ctx={SOURCE:'wx_callback',APPID:settings.appId};
 const raw={...message,MsgType:'event',version:2,errcode:0,appid:settings.appId};
 assert.deepEqual(native.verify(raw,ctx,settings),{traceId:message.trace_id,status:'approved'});
 for(const source of ['wx_client','wx_devtools','wx_client,scf','wx_callback,scf','','wx_trigger'])assert.throws(()=>native.verify({...raw,SOURCE:'wx_callback',tcbContext:ctx,userInfo:ctx},{...ctx,SOURCE:source},settings),/SOURCE/);
 assert.throws(()=>native.verify(raw,{...ctx,APPID:'wx_other'},settings),/SOURCE/);
 assert.throws(()=>native.verify({...raw,appid:'wx_other'},ctx,settings),/APP/);
 assert.throws(()=>native.verify({...raw,errcode:1},ctx,settings),/INCOMPLETE/);
 assert.throws(()=>native.verify({...raw,version:1},ctx,settings),/INCOMPLETE/);
 assert.throws(()=>native.verify({...raw,result:{suggest:'unknown'}},ctx,settings),/RESULT/);
 // Exercise the deployed entry point, not just the native parser.
 let caller={SOURCE:'wx_client',APPID:settings.appId},handled=0;
 const vm=require('vm'),fs=require('fs'),box={exports:{},console:{info(){}},process:{env:{}},require:n=>n==='wx-server-sdk'?{init(){},database:()=>({}),getWXContext:()=>caller}:n==='./settings'?{appId:settings.appId}:n==='./handler'?{handle:async()=>{handled++;}}:require('../cloudfunctions/security_callback/'+n.slice(2))};
 vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/security_callback/index'),'utf8'),box);
 const forged=await box.exports.main({...raw,SOURCE:'wx_callback',tcbContext:ctx,userInfo:ctx});assert.equal(forged.statusCode,403);assert.equal(handled,0);
 caller=ctx;await box.exports.main(raw);assert.equal(handled,1);
 await assert.rejects(box.exports.main({...raw,errcode:1}),/INCOMPLETE/);assert.equal(handled,1);
 // Native cross-environment dispatch only follows a trusted unknown trace.
 let forwarded=0;const bridgeSettings={appId:settings.appId,bridgeUrl:'https://fixture.invalid/callback',bridgeKey:'synthetic-bridge-key-'.repeat(3)};
 const relayBox={exports:{},console:{info(){}},process:{env:{}},require:n=>n==='wx-server-sdk'?{init(){},database:()=>({}),getWXContext:()=>caller}:n==='./settings'?bridgeSettings:n==='./handler'?{handle:async()=>{throw Error('UNKNOWN_TRACE');}}:n==='./bridge'?{forward:async(url,key,appId,msg)=>{assert.equal(url,bridgeSettings.bridgeUrl);assert.equal(key,bridgeSettings.bridgeKey);assert.equal(msg.traceId,message.trace_id);forwarded++;return true;}}:require('../cloudfunctions/security_callback/'+n.slice(2))};
 vm.runInNewContext(fs.readFileSync(require.resolve('../cloudfunctions/security_callback/index'),'utf8'),relayBox);
 await relayBox.exports.main(raw);assert.equal(forwarded,1);
 caller={SOURCE:'wx_client',APPID:settings.appId};assert.equal((await relayBox.exports.main(raw)).statusCode,403);assert.equal(forwarded,1);
 caller=ctx;delete bridgeSettings.bridgeUrl;await assert.rejects(relayBox.exports.main(raw),/UNKNOWN_TRACE/);assert.equal(forwarded,1);
 const db=create(),file='cloud://fixture.bucket/covers/owner/sealed.jpg',owner='owner';
 db.rows.set('zdyp_kitchens/media_'+hash(message.trace_id),{recordType:'media_review',traceId:message.trace_id,fileID:file,ownerHash:owner,status:'processing'});
 db.rows.set('zdyp_kitchens/photo_'+hash(file),{recordType:'review_photo',fileID:file,ownerHash:owner,status:'processing'});
 db.rows.set('zdyp_kitchens/'+owner,{revision:2,state:{recipes:[{id:'food',title:'食谱',coverFile:file,reviewStatus:'approved'}]}});
 let deleted=0;const cloud={deleteFile:async()=>{deleted++;return {fileList:[{fileID:file,status:0}]};}};
 await handle(db,verify(event,settings),cloud);assert.equal(db.rows.get('zdyp_kitchens/photo_'+hash(file)).status,'approved');
 await handle(db,verify(event,settings),cloud);assert.equal(deleted,0);
 const risky=verify(envelope({...message,result:{suggest:'risky'}}),settings);await handle(db,risky,cloud);assert.equal(deleted,1);assert.equal(db.rows.get('zdyp_kitchens/'+owner).state.recipes[0].reviewStatus,'rejected');assert.equal(db.rows.get('zdyp_kitchens/photo_'+hash(file)).status,'deleted');
 await handle(db,verify(event,settings),cloud);assert.equal(db.rows.get('zdyp_kitchens/photo_'+hash(file)).status,'deleted','late pass must not resurrect rejected/deleted files');
 await assert.rejects(handle(db,{traceId:'forged-trace',status:'approved'},cloud),/UNKNOWN_TRACE/);
 console.log('✓ 回调 AES 解密/验签、XML/JSON、错签名/错App/过期/伪造拒绝、重复与乱序回调、违规文件清理及撤销可见性、原生可信来源与客户端伪造拒绝通过');
})().catch(e=>{console.error(e);process.exitCode=1});

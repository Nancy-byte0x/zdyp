// Internal native-callback bridge. Only a server-held key may sign results.
const crypto=require('crypto'),https=require('https');
const digest=(key,body)=>crypto.createHmac('sha256',key).update(body).digest('hex');
function verify(event,key,appId,now=Date.now()){
 if(!key||key.length<32||!appId)throw Error('BRIDGE_DISABLED');
 const body=event.isBase64Encoded?Buffer.from(event.body||'','base64').toString('utf8'):String(event.body||'');
 if(Buffer.byteLength(body)>2048)throw Error('BRIDGE_TOO_LARGE');
 const headers=event.headers||{},name=Object.keys(headers).find(k=>k.toLowerCase()==='x-zdyp-review-signature'),signature=String(headers[name]||'');
 const expected=digest(key,body);
 if(!/^[a-f0-9]{64}$/.test(signature)||!crypto.timingSafeEqual(Buffer.from(signature),Buffer.from(expected)))throw Error('INVALID_BRIDGE_SIGNATURE');
 const data=JSON.parse(body);
 if(data.appId!==appId||!Number.isFinite(data.timestamp)||Math.abs(now-data.timestamp)>300000)throw Error('EXPIRED_BRIDGE');
 if(typeof data.traceId!=='string'||!data.traceId||data.traceId.length>200||!['approved','pending','rejected'].includes(data.status))throw Error('INVALID_BRIDGE_RESULT');
 return {traceId:data.traceId,status:data.status};
}
async function forward(endpoint,key,appId,message){
 if(!key||key.length<32||!appId)return false;
 const url=new URL(endpoint);if(url.protocol!=='https:'||url.username||url.password)return false;
 const body=JSON.stringify({appId,timestamp:Date.now(),traceId:message.traceId,status:message.status});
 return new Promise(resolve=>{const request=https.request(url,{method:'POST',headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),'X-Zdyp-Review-Signature':digest(key,body)}},response=>{response.resume();resolve(response.statusCode===200);});request.setTimeout(8000,()=>{request.destroy();resolve(false);});request.on('error',()=>resolve(false));request.end(body);});
}
module.exports={verify,forward};

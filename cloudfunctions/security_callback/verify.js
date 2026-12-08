// Accept only WeChat AES safe-mode messages. Never trust caller-provided event fields.
const crypto=require('crypto');
const field=(body,name)=>{const m=String(body).match(new RegExp('<'+name+'>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</'+name+'>','i'));return m?m[1]:'';};
function verify(event,settings,now=Date.now()){
 const q=event.queryStringParameters||{},token=settings.token,key=settings.aesKey,appId=settings.appId;
 if(!token||!key||!appId)throw Error('CALLBACK_NOT_CONFIGURED');
 const timestamp=String(q.timestamp||''),nonce=String(q.nonce||'');
 if(!/^\d{10}$/.test(timestamp)||Math.abs(now/1000-Number(timestamp))>300||nonce.length>128||!nonce)throw Error('INVALID_SIGNATURE');
 const method=(event.httpMethod||event.requestContext&&event.requestContext.httpMethod||'POST').toUpperCase();
 function matches(parts,signature){const expected=crypto.createHash('sha1').update(parts.sort().join('')).digest('hex');return /^[a-f0-9]{40}$/i.test(signature||'')&&crypto.timingSafeEqual(Buffer.from(expected),Buffer.from(signature.toLowerCase()));}
 if(method==='GET'){if(!matches([token,timestamp,nonce],q.signature))throw Error('INVALID_SIGNATURE');return {echo:String(q.echostr||'').slice(0,2000)};}
 if(method!=='POST')throw Error('INVALID_METHOD');
 const raw=event.isBase64Encoded?Buffer.from(event.body||'','base64').toString('utf8'):(event.body&&typeof event.body==='object'?JSON.stringify(event.body):String(event.body||''));
 if(Buffer.byteLength(raw)>100000)throw Error('MESSAGE_TOO_LARGE');
 let envelope;try{envelope=JSON.parse(raw);}catch(_){envelope={Encrypt:field(raw,'Encrypt')};}
 const encrypted=envelope.Encrypt||envelope.encrypt;
 if(typeof encrypted!=='string'||!matches([token,timestamp,nonce,encrypted],q.msg_signature))throw Error('INVALID_SIGNATURE');
 const bytes=Buffer.from(key+'=','base64');if(bytes.length!==32)throw Error('INVALID_KEY');
 const decipher=crypto.createDecipheriv('aes-256-cbc',bytes,bytes.subarray(0,16));decipher.setAutoPadding(false);
 let decoded=Buffer.concat([decipher.update(Buffer.from(encrypted,'base64')),decipher.final()]);const pad=decoded[decoded.length-1];
 if(pad<1||pad>32||decoded.subarray(decoded.length-pad).some(x=>x!==pad))throw Error('INVALID_PADDING');
 decoded=decoded.subarray(0,decoded.length-pad);if(decoded.length<20)throw Error('INVALID_MESSAGE');
 const size=decoded.readUInt32BE(16);if(size>decoded.length-20||decoded.subarray(20+size).toString('utf8')!==appId)throw Error('INVALID_APP');
 const content=decoded.subarray(20,20+size).toString('utf8');let message;
 try{message=JSON.parse(content);}catch(_){message={Event:field(content,'Event'),trace_id:field(content,'trace_id')||field(content,'TraceId'),result:{suggest:field(content,'suggest')||field(content,'Suggest')}};}
 if((message.Event||message.event)!=='wxa_media_check')throw Error('INVALID_EVENT');
 const traceId=message.trace_id||message.TraceId,result=message.result||message.Result,suggest=result&&(result.suggest||result.Suggest);
 if(typeof traceId!=='string'||!traceId||traceId.length>200||!['pass','review','risky'].includes(suggest))throw Error('INVALID_RESULT');
 return {traceId,status:suggest==='pass'?'approved':suggest==='risky'?'rejected':'pending'};
}
module.exports={verify};

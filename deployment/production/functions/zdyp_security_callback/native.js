// SOURCE/APPID come only from cloud.getWXContext(), never from event.userInfo/tcbContext.
function verify(event,context,settings){
 if(!context||context.SOURCE!=='wx_callback'||!settings.appId||context.APPID!==settings.appId)throw Error('UNTRUSTED_NATIVE_SOURCE');
 if(!event||event.MsgType!=='event'||event.Event!=='wxa_media_check')throw Error('INVALID_NATIVE_EVENT');
 if(event.appid&&event.appid!==settings.appId)throw Error('INVALID_NATIVE_APP');
 if(Number(event.errcode||event.errCode||0)!==0||Number(event.version)!==2)throw Error('INCOMPLETE_NATIVE_RESULT');
 const traceId=event.trace_id||event.traceId,suggest=event.result&&event.result.suggest;
 if(typeof traceId!=='string'||!traceId||traceId.length>200||!['pass','review','risky'].includes(suggest))throw Error('INVALID_NATIVE_RESULT');
 return {traceId,status:suggest==='pass'?'approved':suggest==='risky'?'rejected':'pending'};
}
module.exports={verify};

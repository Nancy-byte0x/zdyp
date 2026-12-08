const sdk=require('@cloudbase/node-sdk'),settings=require('./settings');
const app=sdk.init({env:settings.cloudEnv}),cloud={deleteFile:options=>app.deleteFile(options)};
const db=require('./database').database(app.database()),verify=require('./verify').verify;
exports.main=async event=>{
 const context=cloud.getWXContext?cloud.getWXContext():{};
 if(context.SOURCE==='wx_callback'){
  const message=require('./native').verify(event,context,require('./settings'));
  try{await require('./handler').handle(db,message,cloud);}
  catch(error){if(error.message!=='UNKNOWN_TRACE'||!process.env.WX_SECURITY_BRIDGE_URL||!await require('./bridge').forward(process.env.WX_SECURITY_BRIDGE_URL,process.env.WX_SECURITY_BRIDGE_KEY,require('./settings').appId,message))throw error;}
  console.info('ZDYP_NATIVE_REVIEW',JSON.stringify({status:message.status,source:'wx_callback'}));
  return {};
 }
 if(Object.keys(event.headers||{}).some(k=>k.toLowerCase()==='x-zdyp-review-signature')){
  let message;try{message=require('./bridge').verify(event,process.env.WX_SECURITY_BRIDGE_KEY,require('./settings').appId);}catch(_){return {statusCode:403,body:'forbidden'};}
  try{await require('./handler').handle(db,message,cloud);return {statusCode:200,body:'success'};}catch(_){return {statusCode:503,body:'retry'};}
 }
 let message;
 try{message=verify(event,{token:process.env.WX_SECURITY_TOKEN,aesKey:process.env.WX_SECURITY_AES_KEY,appId:require("./settings").appId});}
 catch(_){return {statusCode:403,headers:{'Content-Type':'text/plain; charset=utf-8'},body:'forbidden'};}
 if(message.echo!==undefined)return {statusCode:200,headers:{'Content-Type':'text/plain; charset=utf-8'},body:message.echo};
 try{await require('./handler').handle(db,message,cloud);return {statusCode:200,headers:{'Content-Type':'text/plain; charset=utf-8'},body:'success'};}
 catch(error){
  const forward=process.env.WX_SECURITY_FORWARD_URL,headers=event.headers||{};
  if(error.message==='UNKNOWN_TRACE'&&/^https:\/\//.test(forward||'')&&!Object.keys(headers).some(k=>k.toLowerCase()==='x-zdyp-security-forwarded')){
   try{if(await require('./forward').forward(forward,event))return {statusCode:200,headers:{'Content-Type':'text/plain'},body:'success'};}catch(_){}
  }
  return {statusCode:503,headers:{'Content-Type':'text/plain; charset=utf-8'},body:'retry'};}
};

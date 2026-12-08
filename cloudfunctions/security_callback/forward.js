const https=require('https');
async function forward(endpoint,event){
 const url=new URL(endpoint);if(url.protocol!=='https:')return false;
 for(const [key,value] of Object.entries(event.queryStringParameters||{}))url.searchParams.set(key,String(value));
 const body=event.isBase64Encoded?Buffer.from(event.body||'','base64'):Buffer.from(String(event.body||''));
 return new Promise(resolve=>{
  const request=https.request(url,{method:'POST',headers:{'Content-Type':'text/xml; charset=utf-8','Content-Length':body.length,'X-Zdyp-Security-Forwarded':'1'}},response=>{response.resume();resolve(response.statusCode===200);});
  request.setTimeout(8000,()=>{request.destroy();resolve(false);});request.on('error',()=>resolve(false));request.end(body);
 });
}
module.exports={forward};

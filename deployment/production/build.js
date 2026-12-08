// Build isolated production copies; existing WeChat functions remain untouched.
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../..');
for (const name of ['kitchen', 'community']) {
  const target = path.join(__dirname, 'functions/zdyp_' + name);
  fs.mkdirSync(target, {recursive:true});
  for (const file of fs.readdirSync(path.join(root,'cloudfunctions',name))) {
    if (file.endsWith('.local.json') || file === 'tcb_custom_login.json' || !/\.(js|json)$/.test(file) || ['package.json','package-lock.json','config.json','admins.json'].includes(file)) continue;
    let content = fs.readFileSync(path.join(root,'cloudfunctions',name,file),'utf8');
    if(file === 'index.js') {
      content = content.replace('require("wx-server-sdk")','require("./cloud")');
      content += '\nconst businessHandler = exports.main;\nexports.main = event => cloud.invoke(businessHandler, event, '+JSON.stringify(name)+');\n';
    }
    fs.writeFileSync(path.join(target,file),content);
  }
  for(const file of ['cloud.js','database.js','files.js','settings.js'])fs.copyFileSync(path.join(__dirname,'runtime',file),path.join(target,file));
  const settings = path.join(__dirname,'runtime/settings.local.json');
  if(fs.existsSync(settings))fs.copyFileSync(settings,path.join(target,'settings.local.json'));
  // Production admins must be assigned explicitly; never copy development identities.
  if(!fs.existsSync(path.join(target,'admins.json')))fs.writeFileSync(path.join(target,'admins.json'),'[]\n');
  fs.writeFileSync(path.join(target,'package.json'),JSON.stringify({name:'zdyp-'+name,version:'1.0.0',main:'index.js',dependencies:{'@cloudbase/node-sdk':'3.18.1',...(name==='community'?{jimp:'0.22.12','image-size':'1.2.1'}:{})}},null,2)+'\n');
}
// Signature-verified public HTTP callback; it must not require a mini-program login token.
{
 const target=path.join(__dirname,'functions/zdyp_security_callback');fs.mkdirSync(target,{recursive:true});
 const source=path.join(root,'cloudfunctions/security_callback');
 for(const name of ['verify.js','handler.js','settings.js','forward.js','native.js','bridge.js'])fs.copyFileSync(path.join(source,name),path.join(target,name));
 let index=fs.readFileSync(path.join(source,'index.js'),'utf8');
 index=index.replace("const cloud=require('wx-server-sdk');cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});\nconst db=cloud.database(),verify=require('./verify').verify;", "const sdk=require('@cloudbase/node-sdk'),settings=require('./settings');\nconst app=sdk.init({env:settings.cloudEnv}),cloud={deleteFile:options=>app.deleteFile(options)};\nconst db=require('./database').database(app.database()),verify=require('./verify').verify;");
 fs.writeFileSync(path.join(target,'index.js'),index);
 fs.copyFileSync(path.join(__dirname,'runtime/database.js'),path.join(target,'database.js'));
 const settings=path.join(__dirname,'runtime/settings.local.json');if(fs.existsSync(settings))fs.copyFileSync(settings,path.join(target,'settings.local.json'));
 fs.writeFileSync(path.join(target,'package.json'),JSON.stringify({name:'zdyp-security-callback',version:'1.0.0',main:'index.js',dependencies:{'@cloudbase/node-sdk':'3.18.1'}},null,2)+'\n');
}

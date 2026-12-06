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

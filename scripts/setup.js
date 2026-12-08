// Generate local configuration without overwriting an existing installation.
const fs=require('fs'),path=require('path');
const root=path.resolve(__dirname,'..');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const config=fs.existsSync(path.join(root,'config.local.json'))?read('config.local.json'):read('config.example.json');
function write(file,value,force=false){const p=path.join(root,file);if(force||!fs.existsSync(p))fs.writeFileSync(p,JSON.stringify(value,null,2)+'\n');}
const refresh=process.argv.includes('--refresh');
write('miniprogram/settings.local.json',config,refresh);
// The mini-program runtime imports JS modules, not Node-style JSON modules.
// Preserve the existing local configuration unless refresh was explicitly requested.
const clientSettings='miniprogram/settings.local.js';
if(refresh||!fs.existsSync(path.join(root,clientSettings)))
 fs.writeFileSync(path.join(root,clientSettings),'module.exports = '+JSON.stringify(read('miniprogram/settings.local.json'),null,2)+';\n');
const server={cloudEnv:config.production.cloudEnv,appId:config.appId};
if(fs.existsSync(path.join(root,'cloudfunctions/security_callback')))write('cloudfunctions/security_callback/settings.local.json',{appId:config.appId},refresh);
for(const folder of ['runtime','functions/zdyp_login','functions/zdyp_kitchen','functions/zdyp_community',...(fs.existsSync(path.join(root,'deployment/production/functions/zdyp_security_callback'))?['functions/zdyp_security_callback']:[])])write('deployment/production/'+folder+'/settings.local.json',server,refresh);
for(const folder of ['kitchen','community','maintenance'])write('cloudfunctions/'+folder+'/admins.local.json',[]);
for(const folder of ['zdyp_kitchen','zdyp_community'])write('deployment/production/functions/'+folder+'/admins.local.json',[]);
const project=fs.existsSync(path.join(root,'project.local.json'))?read('project.local.json'):read('project.config.example.json');
project.appid=config.appId && config.appId!=='wx0000000000000000'?config.appId:'touristappid';
write('project.config.json',project,refresh);
const manifest=read('deployment/production/cloudbaserc.example.json');manifest.envId=config.production.cloudEnv;write('deployment/production/cloudbaserc.json',manifest,refresh);
console.log('Local configuration ready. Real environments remain opt-in in config.local.json.');

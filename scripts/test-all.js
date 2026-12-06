const fs=require('fs'),path=require('path'),cp=require('child_process');
if(Number(process.versions.node.split('.')[0])<20){console.error('Node.js 20+ is required.');process.exit(1);}
const root=path.resolve(__dirname,'..');
cp.execFileSync(process.execPath,[path.join(__dirname,'setup.js')],{stdio:'inherit'});
for(const file of fs.readdirSync(path.join(root,'tests')).filter(f=>f.endsWith('.test.js')).sort()){
 console.log('\n--- '+file+' ---');
 const result=cp.spawnSync(process.execPath,[path.join(root,'tests',file)],{cwd:root,stdio:'inherit'});
 if(result.status!==0)process.exit(result.status||1);
}

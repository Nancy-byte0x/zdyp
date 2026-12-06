// Scan the current publishable file set, never local config or raw secret values.
const fs=require('fs'),cp=require('child_process');
const files=[...new Set(cp.execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],{encoding:'utf8'}).split('\0').filter(Boolean))];
const findings=[];
for(const file of files){if(!fs.existsSync(file)||!fs.statSync(file).isFile())continue;
 if(/(?:\.local\.(?:json|js)|tcb_custom_login\.json|\.pem|\.key)$/.test(file))findings.push({file,type:'local configuration/credential path'});
 const bytes=fs.readFileSync(file);if(bytes.includes(0))continue;const source=bytes.toString('utf8');
 for(const [type,pattern] of [['private key',/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/],['Tencent SecretID',/AKID[A-Za-z0-9]{28,}/],['GitHub token',/gh[pousr]_[A-Za-z0-9]{30,}/]])if(pattern.test(source))findings.push({file,type});
 if(file.endsWith('/admins.json')&&JSON.parse(source).length)findings.push({file,type:'non-empty public administrator list'});
}
if(findings.length){console.error(JSON.stringify(findings,null,2));process.exit(1);}
console.log('Public file checks passed. This is not a full credential or history audit.');

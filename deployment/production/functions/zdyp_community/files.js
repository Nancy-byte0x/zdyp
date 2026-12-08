const crypto = require('crypto');
const {cloudEnv: ENV, appId: APPID} = require('./settings');
const ownerOf = id => crypto.createHash('sha256').update(id).digest('hex');
function ownFile(file, identity) {
  return !!ENV && typeof file === 'string' && file.startsWith('cloud://'+ENV+'.') && ['covers','avatars'].some(folder=>file.includes('/zdyp/'+folder+'/'+ownerOf(identity)+'/'));
}
function uploadPath(path, identity) {
  const owner = ownerOf(identity);
  if(typeof path!=='string' || /\/sealed-/.test(path) || !new RegExp('^(covers|avatars)/'+owner+'/[A-Za-z0-9-]+\\.(jpg|jpeg|png|webp)$').test(path))throw Error('不允许上传至其他用户目录');
  return 'zdyp/'+path;
}
module.exports={ownerOf,ownFile,uploadPath};

const fs=require('fs'),path=require('path');const root=path.resolve(__dirname,'..');
const foods=JSON.parse(fs.readFileSync(path.join(root,'cloudfunctions/kitchen/foods.json')));
fs.writeFileSync(path.join(root,'miniprogram/data/foods.js'),'module.exports = '+JSON.stringify(foods,null,2)+';\n');
fs.writeFileSync(path.join(root,'data/foods.seed.json'),JSON.stringify(foods,null,2)+'\n');
console.log('Synchronized default food catalogue; existing database records are not modified.');

const crypto=require('crypto');
const categories=['蔬果','肉鲜','蛋奶','主食','其他'];
const arts=[...new Set([...require('./foods.json'),...require('./produce-visuals.json'),...require('./meat-visuals.json')].map(f=>f.art).concat('jar'))];
async function rows(db){let result=[];for(let offset=0;offset<3000;offset+=100){const table=db.collection('zdyp_foods');const page=await (offset?table.skip(offset):table).limit(100).get();result.push(...page.data);if(page.data.length<100)return result;}throw Error('食材目录过大，请联系开发者');}
function text(value,max,required=false){if(typeof value!=='string'||value.trim().length>max||(required&&!value.trim()))throw Error('食材字段格式不正确');return value.trim();}
async function handle(cloud,db,openid,event){
 if(!require('./moderation').isAdmin(openid))return {error:'仅管理员可以维护食材'};
 const records=await rows(db),foods=records.filter(f=>!['count_units_v1','produce_visuals_v1','meat_visuals_v1'].includes(f._id));
 if(event.action==='foodAdminList'){
  const visuals=records.filter(f=>['produce_visuals_v1','meat_visuals_v1'].includes(f._id)).flatMap(f=>f.items||[]);
  const items=foods.map(f=>({...f,id:f.id||f._id}));
  for(const v of visuals)if(!items.some(f=>[f.name,...(f.aliases||[])].includes(v.name)))items.push({...v,id:'',kcal100g:null,state:'',source:''});
  return {items,categories,arts};
 }
 const input=event.food||{},name=text(input.name,30,true),id=input.id?text(input.id,80):'food_'+crypto.createHash('sha256').update(name).digest('hex').slice(0,24);
 if(!/^[a-zA-Z0-9_-]+$/.test(id)||['count_units_v1','produce_visuals_v1','meat_visuals_v1'].includes(id))throw Error('食材编号不正确');
 if(!categories.includes(input.category)||!arts.includes(input.art))throw Error('分类或图标不正确');
 if(!Array.isArray(input.aliases)||input.aliases.length>30)throw Error('别名最多30个');
 const aliases=[...new Set(input.aliases.map(a=>text(a,30,true)))].filter(a=>a!==name);
 const kcal=input.kcal100g===''||input.kcal100g==null?null:Number(input.kcal100g);
 if(kcal!==null&&(!Number.isFinite(kcal)||kcal<0||kcal>2000))throw Error('热量应为0至2000的数字');
 if(foods.some(f=>(f.id||f._id)!==id&&[f.name,...(f.aliases||[])].some(n=>[name,...aliases].includes(n))))throw Error('名称或别名已被其他食材使用');
 const state=text(input.state||'',60),source=text(input.source||'',200);
 return db.runTransaction(async tx=>{
  const ref=tx.collection('zdyp_foods').doc(id);let old;
  try{old=(await ref.get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||e.errMsg||''))throw e;}
  if((old&&old.adminRevision||0)!==(input.adminRevision||0))throw Error('食材已更新，请刷新后重试');
  const {_id,...previous}=old||{};
  const data={...previous,id,name,aliases,category:input.category,art:input.art,kcal100g:kcal,state,source,managed:true,adminRevision:(old&&old.adminRevision||0)+1,updatedAt:Date.now()};
  if(old && old.art!==input.art){delete data.imageFile;delete data.imageUrl;}
  await ref.set({data});return {saved:true,id};
 });
}
module.exports={handle,rows};

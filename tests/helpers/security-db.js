const clone=x=>JSON.parse(JSON.stringify(x));
function create(){
 const rows=new Map();let tail=Promise.resolve();
 const db={rows,command:{neq:v=>({$ne:v}),gt:v=>({$gt:v}),in:values=>({$in:values}),and:items=>({$and:items}),or:items=>({$or:items})},RegExp:options=>options,serverDate:()=>Date.now(),createCollection:async()=>{},
 collection(table){
  const values=(v,keys)=>!keys.length?[v]:Array.isArray(v)?v.flatMap(i=>values(i,keys)):values(v&&v[keys[0]],keys.slice(1));
  const matches=(row,q)=>Object.entries(q).every(([key,value])=>{
   if(key==='$and')return value.every(v=>matches(row,v));if(key==='$or')return value.some(v=>matches(row,v));
   return values(row,key.split('.')).some(actual=>{
    if(value&&typeof value==='object'){
     if(value.regexp!==undefined)return new RegExp(value.regexp,value.options||'').test(actual||'');
     if(value.$in)return (Array.isArray(actual)?actual:[actual]).some(v=>value.$in.includes(v));
     if('$ne' in value)return actual!==value.$ne;if('$gt' in value&&!(actual>value.$gt))return false;
     if('$lte' in value&&!(actual<=value.$lte))return false;if('$exists' in value)return (actual!==undefined)===value.$exists;
     if('$gt' in value||'$lte' in value)return true;
    }
    return Array.isArray(actual)?actual.includes(value):actual===value;
   });
  });
  const update=(row,data)=>{const next=clone(row);for(const [key,value] of Object.entries(data)){let target=next;const keys=key.split('.');for(const part of keys.slice(0,-1)){if(target[part]==null)target[part]={};target=target[part];}target[keys[keys.length-1]]=clone(value);}return next;};
  const query=(q={})=>{let offset=0,limit=100,order=[];const chain={where:next=>query(next),async update({data}){for(const [k,v] of rows)if(k.startsWith(table+'/')&&matches(v,q))rows.set(k,update(v,data));},skip(n){offset=n;return chain;},limit(n){limit=n;return chain;},orderBy(key,dir){order.push([key,dir]);return chain;},field(){return chain;},async get(){let data=[...rows.entries()].filter(([k,v])=>k.startsWith(table+'/')&&matches({_id:k.slice(table.length+1),...v},q)).map(([k,v])=>({_id:k.slice(table.length+1),...clone(v)}));data.sort((a,b)=>{for(const [key,dir]of order){if(a[key]!==b[key])return (a[key]>b[key]?1:-1)*(dir==='desc'?-1:1);}return 0;});return {data:data.slice(offset,offset+limit)};}};return chain;};
  return {...query(),doc(id){if(typeof id!=='string')throw Error('invalid document id');const key=table+'/'+id;return {async get(){if(!rows.has(key))throw Error('not found');return {data:{_id:id,...clone(rows.get(key))}};},async set({data}){const value=clone(data);delete value._id;rows.set(key,value);},async update({data}){if(!rows.has(key))throw Error('not found');rows.set(key,update(rows.get(key),data));}};}};
 },
 runTransaction(fn){const next=tail.then(()=>fn(db));tail=next.catch(()=>{});return next;}};
 return db;
}
module.exports={create};

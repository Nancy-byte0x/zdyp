const clone=x=>JSON.parse(JSON.stringify(x));
function create(){
 const rows=new Map();let tail=Promise.resolve();
 const db={rows,command:{neq:v=>({$ne:v}),gt:v=>({$gt:v}),in:values=>({$in:values}),and:items=>({$and:items}),or:items=>({$or:items})},serverDate:()=>Date.now(),createCollection:async()=>{},
 collection(table){
  const matches=(row,q)=>Object.entries(q).every(([key,value])=>key==='$and'?value.every(v=>matches(row,v)):key==='$or'?value.some(v=>matches(row,v)):value&&value.$in?value.$in.includes(row[key]):value&&Object.prototype.hasOwnProperty.call(value,'$ne')?row[key]!==value.$ne:value&&Object.prototype.hasOwnProperty.call(value,'$gt')?row[key]>value.$gt:row[key]===value);
  const query=(q={})=>{let offset=0,limit=100,order=[];const chain={where:next=>query(next),skip(n){offset=n;return chain;},limit(n){limit=n;return chain;},orderBy(key,dir){order.push([key,dir]);return chain;},field(){return chain;},async get(){let data=[...rows.entries()].filter(([k,v])=>k.startsWith(table+'/')&&matches({_id:k.slice(table.length+1),...v},q)).map(([k,v])=>({_id:k.slice(table.length+1),...clone(v)}));data.sort((a,b)=>{for(const [key,dir]of order){if(a[key]!==b[key])return (a[key]>b[key]?1:-1)*(dir==='desc'?-1:1);}return 0;});return {data:data.slice(offset,offset+limit)};}};return chain;};
  return {...query(),doc(id){if(typeof id!=='string')throw Error('invalid document id');const key=table+'/'+id;return {async get(){if(!rows.has(key))throw Error('not found');return {data:{_id:id,...clone(rows.get(key))}};},async set({data}){const value=clone(data);delete value._id;rows.set(key,value);},async update({data}){if(!rows.has(key))throw Error('not found');rows.set(key,{...rows.get(key),...clone(data)});}};}};
 },
 runTransaction(fn){const next=tail.then(()=>fn(db));tail=next.catch(()=>{});return next;}};
 return db;
}
module.exports={create};

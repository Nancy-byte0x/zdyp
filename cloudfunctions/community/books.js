const crypto = require("crypto");
const moderation = require("./moderation");
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
const missing = error => /not exist|not found|不存在/i.test(error.message || error.errMsg || "");
async function read(ref) {
  try { return (await ref.get()).data; }
  catch (error) { if (!missing(error)) throw error; return null; }
}
function summary(book) {
  return {id:book._id, title:book.title || book.profile.nickname+"的家常食谱", nickname:book.profile.nickname, count:book.count || book.recipes.length,
    automaticPending:!!book.automaticPending,status:book.securityPolicy!=="strict-v1"||book.policyVersion!==require("./sensitive-words.json").version?(["closed","rejected"].includes(book.status)?book.status:"pending"):book.status, createdAt:book.createdAt, checked:book.checked || 0};
}
async function urls(cloud, files) {
  const ids = [...new Set(files.filter(file => typeof file === "string" && file.startsWith("cloud://")))];
  const result = {};
  for (let i=0; i<ids.length; i+=50) {
    const response = await cloud.getTempFileURL({fileList:ids.slice(i,i+50)});
    for (const item of response.fileList || []) if (item.status === 0) result[item.fileID] = item.tempFileURL;
  }
  return result;
}
async function verifySource(db,openid,ownerHash,recipe){
 const allowed=await require('./review-files').authorized(db,openid,recipe);
 const originAuthor=await require('./review-files').sourceAuthor(db,openid,recipe);
 for(const file of [recipe.coverFile,...(recipe.stepImages||[]).map(i=>i.coverFile)].filter(Boolean)){
  if(!file.startsWith('cloud://')||!file.includes('/covers/'+ownerHash+'/')&&!allowed.has(file))throw Error('部分图片无法验证来源，请重新上传');
  allowed.add(file);
 }
 return {authorizedFiles:allowed,originAuthor};
}
async function handle(cloud, db, openid, event) {
  const access=require("./public-access"),policyVersion=require("./sensitive-words.json").version;
  const table = db.collection("zdyp_kitchens");
  const ownerHash = hash(openid);
  if (event.action === "bookCreate") {
    if (!Array.isArray(event.ids) || !event.ids.length || !/^[a-zA-Z0-9_-]{8,100}$/.test(event.requestId || "")) throw Error("请选择要分享的食谱");
    const id = "book_" + hash(openid + "|" + event.requestId);
    const old = await read(table.doc(id));
    if (old) {
      if (old.recordType !== "shared_book") throw Error("该分享版本已删除，请重新生成");
      return summary(old);
    }
    const kitchen = await read(table.doc(ownerHash));
    if (!kitchen || !kitchen.profile || !kitchen.profile.nickname) throw Error("请先完善头像和昵称");
    const title=typeof event.title === "string" ? event.title.trim() : "";
    if(title.length>30)throw Error("食谱本名称最多30个字");
    if(title)await moderation.assertSafePublic(cloud,openid,{text:title,scene:3});
    const selected = new Set(event.ids);
    const recipes = ((kitchen.state || {}).recipes || []).filter(r => r.mine && !r.example && selected.has(r.id));
    if (recipes.length !== selected.size) throw Error("部分食谱已变更，请刷新后重新选择");
    // All content comes from this user's saved kitchen. Never accept recipe bodies from callers.
    const checkedProfile=await access.profile(cloud,db,openid,kitchen.profile);
    const book = {securityPolicy:"strict-v1",policyVersion,recordType:"shared_book", ownerHash, title:title || kitchen.profile.nickname+"的家常食谱", profile:checkedProfile,
      recipes:recipes.map(r => ({id:r.id,title:r.title,minutes:r.minutes,difficulty:r.difficulty,calories:r.calories,servings:r.servings,
        tags:r.tags || [],ingredients:r.ingredients || [],steps:r.steps || [],stepImages:r.stepImages || [],coverFile:r.coverFile || "",art:r.art || "rice",note:r.note || "",
        ...(r.originAuthor ? {originAuthor:{nickname:r.originAuthor.nickname || "原作者",avatarFile:r.originAuthor.avatarFile || "",publicId:r.originAuthor.publicId || ""},adapted:!!r.adapted} : {})})),
      count:recipes.length,status:"checking",checked:0,reviews:{},reviewIds:{},contentHashes:{},createdAt:Date.now()};
    if (Buffer.byteLength(JSON.stringify(book)) > 850000) throw Error("食谱本内容过大，请分成两本分享");
    await db.runTransaction(async tx => {
      const ref = tx.collection("zdyp_kitchens").doc(id);
      if (!(await read(ref))) await ref.set({data:book});
    });
    return summary({_id:id,...book});
  }
  if (event.action === "bookList") {
    const offset = Number.isInteger(event.offset) && event.offset >= 0 ? event.offset : 0;
    const {data} = await table.where({recordType:"shared_book",ownerHash}).field({_id:true,title:true,profile:true,count:true,status:true,securityPolicy:true,policyVersion:true,createdAt:true,checked:true}).orderBy("createdAt","desc").orderBy("_id","desc").skip(offset).limit(20).get();
    return {items:data.map(summary),hasMore:data.length === 20};
  }
  if (!/^book_[a-f0-9]{64}$/.test(event.id || "")) throw Error("食谱本地址不正确");
  const ref = table.doc(event.id);
  if (event.action === "bookDelete") {
    return db.runTransaction(async tx => {
      const target = tx.collection("zdyp_kitchens").doc(event.id);
      const current = await read(target);
      if (!current) return {deleted:true};
      if (!["shared_book","deleted_book"].includes(current.recordType) || current.ownerHash !== ownerHash)
        throw Error("只能删除自己的食谱本");
      // Retain only a tiny revocation marker so retries cannot revive an old shared URL.
      await target.set({data:{recordType:"deleted_book",ownerHash,deletedAt:Date.now()}});
      return {deleted:true};
    });
  }
  const book = await read(ref);
  if (!book || book.recordType !== "shared_book") throw Error("食谱本不存在或已关闭分享");
  if (["bookClose","bookProcess"].includes(event.action)) {
    if (book.ownerHash !== ownerHash) throw Error("只能管理自己的食谱本");
    if (event.action === "bookClose") {
      await ref.update({data:{status:"closed"}});
      return {closed:true};
    }
    if (book.status === "closed") throw Error("此食谱本已关闭分享");

    const index = Number.isInteger(event.index) ? event.index : book.checked;
    if (index < 0 || index >= book.recipes.length) throw Error("审核进度不正确");
    const recipe = require("./recipe-input").validate(book.recipes[index]);
    const source = await verifySource(db,openid,ownerHash,recipe);
    if(source.originAuthor)recipe.originAuthor=source.originAuthor;
    const assessment = await moderation.assess(cloud, db, openid, recipe, {authorizedFiles:source.authorizedFiles});
    const checkedProfile=await access.profile(cloud,db,openid,book.profile);
    // Include the attribution and sharer profile in moderation, without dropping long recipe text.
    const attribution = [book.title,book.profile.nickname,source.originAuthor && source.originAuthor.nickname,recipe.difficulty,...recipe.ingredients.map(i=>i.unit)].filter(Boolean).join("\n");
    await moderation.assertSafePublic(cloud,openid,{text:attribution,scene:3});

    return db.runTransaction(async tx => {
      const target = tx.collection("zdyp_kitchens").doc(event.id);
      const current = await read(target);
      if (!current || current.recordType!=="shared_book" || current.status === "closed") throw Error("食谱本已关闭分享");
      const reviews = {...(current.policyVersion===policyVersion?current.reviews:{}),[index]:assessment.status};
      const reviewIds={...(current.policyVersion===policyVersion?current.reviewIds:{}),[index]:assessment.id};
      const contentHashes={...(current.policyVersion===policyVersion?current.contentHashes:{}),[index]:assessment.contentHash};
      const checked = Object.keys(reviews).length;
      const status = checked === current.recipes.length ? Object.values(reviews).every(s=>s==="approved") ? "ready" : Object.values(reviews).includes("rejected") ? "rejected" : "pending" : "checking";
      const updates={reviews,reviewIds,contentHashes,checked,status,automaticPending:!!assessment.automaticPending,securityPolicy:"strict-v1",policyVersion,profile:checkedProfile};
      updates["recipes."+index]=recipe;

      await target.update({data:updates});
      return summary({...current,...updates});
    });
  }
  if (event.action !== "bookGet" || book.status !== "ready" || book.securityPolicy!=="strict-v1" || book.policyVersion!==policyVersion) throw Error("食谱本不存在、正在审核或已关闭分享");
  const page = Number.isInteger(event.page) && event.page >= 0 ? event.page : 0;
  const detail = Number.isInteger(event.recipeIndex) ? event.recipeIndex : -1;
  if (detail < 0 && page >= Math.ceil(book.recipes.length/3)) throw Error("已到食谱本最后一页");
  if (detail >= book.recipes.length) throw Error("食谱不存在");
  const chosen = detail >= 0 ? [book.recipes[detail]] : book.recipes.slice(page*3,page*3+3);
  if(!await access.imageApproved(db,book.profile.avatarFile))throw Error('头像审核状态已变更');
  for(let i=0;i<chosen.length;i++){
    const index=detail>=0?detail:page*3+i;
    if(!await access.reviewed(db,book.ownerHash,chosen[i],(book.reviewIds||{})[index],(book.contentHashes||{})[index]))throw Error('食谱审核状态已变更，暂不可查看');
  }
  const files = [book.profile.avatarFile,...chosen.flatMap(r=>[r.coverFile,r.originAuthor && r.originAuthor.avatarFile,
    ...(detail >= 0 ? r.stepImages.map(i=>i.coverFile) : [])])];
  const permitted=[];for(const file of [...new Set(files.filter(Boolean))])if(await access.imageApproved(db,file))permitted.push(file);
  const signed = await urls(cloud,permitted);
  return {id:event.id,title:book.title || book.profile.nickname+"的家常食谱",isOwner:book.ownerHash===ownerHash,nickname:book.profile.nickname,avatar:signed[book.profile.avatarFile] || "",count:book.recipes.length,
    pages:Math.ceil(book.recipes.length/3),page,items:chosen.map((r,i)=>({
      title:r.title,minutes:r.minutes,difficulty:r.difficulty,calories:r.calories,servings:r.servings,tags:r.tags,
      index:detail >= 0 ? detail : page*3+i,cover:signed[r.coverFile] || "/assets/"+r.art+".png",
      ingredients:detail >= 0 ? r.ingredients : r.ingredients.filter(i=>require("./seasonings").role(i)==="main").map(i=>({name:i.name})),
      ...(r.originAuthor ? {originAuthor:{nickname:r.originAuthor.nickname,avatar:signed[r.originAuthor.avatarFile] || ""},adapted:r.adapted} : {}),
      ...(detail >= 0 ? {steps:r.steps.map((text,i)=>({text,image:signed[(r.stepImages[i] || {}).coverFile] || ""})),note:r.note} : {})
    }))};
}
module.exports = {handle};

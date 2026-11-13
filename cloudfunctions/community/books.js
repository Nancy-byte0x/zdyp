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
    status:book.status, createdAt:book.createdAt, checked:book.checked || 0};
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
async function verifySource(db, openid, ownerHash, recipe) {
  const files = [recipe.coverFile,...(recipe.stepImages || []).map(i=>i.coverFile)].filter(Boolean);
  const authorizedFiles = new Set();
  let originAuthor;
  if (recipe.originAuthor) {
    const id = recipe.originAuthor.publicId;
    if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id)) throw Error("收藏食谱的原作信息不完整，请重新收藏后分享");
    const source = await read(db.collection("zdyp_public_recipes").doc(id));
    const proof = await read(db.collection("zdyp_kitchens").doc("collect_"+hash(openid+"|"+id)));
    if (!source || !proof || proof.ownerHash !== ownerHash) throw Error("无法验证收藏食谱的原作来源");
    if (source.status !== "approved" && !(source.status === "withdrawn" && (!source.withdrawnFrom || source.withdrawnFrom === "approved"))) throw Error("原作内容暂不可公开分享");
    const allowed = [source.recipe.coverFile,...(source.recipe.stepImages || []).map(i=>i.coverFile),...(proof.files || [])];
    for (const file of allowed) if (file) authorizedFiles.add(file);
    originAuthor = {publicId:id,nickname:(source.author || {}).nickname || "原作者",avatarFile:(source.author || {}).avatarFile || ""};
  }
  for (const file of files) {
    if (!file.startsWith("cloud://") || (!file.includes("/covers/"+ownerHash+"/") && !authorizedFiles.has(file)))
      throw Error("部分图片无法验证来源，请重新上传后分享");
    authorizedFiles.add(file);
  }
  return {authorizedFiles,originAuthor};
}
async function handle(cloud, db, openid, event) {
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
    const book = {recordType:"shared_book", ownerHash, title:title || kitchen.profile.nickname+"的家常食谱", profile:{nickname:kitchen.profile.nickname,avatarFile:kitchen.profile.avatarFile || ""},
      recipes:recipes.map(r => ({id:r.id,title:r.title,minutes:r.minutes,difficulty:r.difficulty,calories:r.calories,servings:r.servings,
        tags:r.tags || [],ingredients:r.ingredients || [],steps:r.steps || [],stepImages:r.stepImages || [],coverFile:r.coverFile || "",art:r.art || "rice",note:r.note || "",
        ...(r.originAuthor ? {originAuthor:{nickname:r.originAuthor.nickname || "原作者",avatarFile:r.originAuthor.avatarFile || "",publicId:r.originAuthor.publicId || ""},adapted:!!r.adapted} : {})})),
      count:recipes.length,status:"checking",checked:0,reviews:{},createdAt:Date.now()};
    if (Buffer.byteLength(JSON.stringify(book)) > 850000) throw Error("食谱本内容过大，请分成两本分享");
    await db.runTransaction(async tx => {
      const ref = tx.collection("zdyp_kitchens").doc(id);
      if (!(await read(ref))) await ref.set({data:book});
    });
    return summary({_id:id,...book});
  }
  if (event.action === "bookList") {
    const offset = Number.isInteger(event.offset) && event.offset >= 0 ? event.offset : 0;
    const {data} = await table.where({recordType:"shared_book",ownerHash}).field({_id:true,title:true,profile:true,count:true,status:true,createdAt:true,checked:true}).orderBy("createdAt","desc").orderBy("_id","desc").skip(offset).limit(20).get();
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
    if (book.status === "ready") return summary(book);
    const index = Number.isInteger(event.index) ? event.index : book.checked;
    if (index < 0 || index >= book.recipes.length) throw Error("审核进度不正确");
    const recipe = book.recipes[index];
    const source = await verifySource(db,openid,ownerHash,recipe);
    const assessment = await moderation.assess(cloud, db, openid, recipe, {authorizedFiles:source.authorizedFiles});
    // Include the attribution and sharer profile in moderation, without dropping long recipe text.
    const attribution = [book.title,book.profile.nickname,source.originAuthor && source.originAuthor.nickname,recipe.difficulty,...recipe.ingredients.map(i=>i.unit)].filter(Boolean).join("\n");
    await moderation.assertSafePublic(cloud,openid,{text:attribution,avatarFile:book.profile.avatarFile,scene:3});
    if (source.originAuthor && source.originAuthor.avatarFile)
      await moderation.assertSafePublic(cloud,openid,{text:source.originAuthor.nickname,avatarFile:source.originAuthor.avatarFile,scene:3});
    return db.runTransaction(async tx => {
      const target = tx.collection("zdyp_kitchens").doc(event.id);
      const current = await read(target);
      if (!current || current.status === "closed") throw Error("食谱本已关闭分享");
      const reviews = {...current.reviews,[index]:assessment.status};
      const checked = Object.keys(reviews).length;
      const status = checked === current.recipes.length ? Object.values(reviews).every(s=>s==="approved") ? "ready" : Object.values(reviews).includes("rejected") ? "rejected" : "pending" : "checking";
      const updates={reviews,checked,status};
      if (source.originAuthor) updates["recipes."+index+".originAuthor"]=source.originAuthor;
      await target.update({data:updates});
      return summary({...current,reviews,checked,status});
    });
  }
  if (event.action !== "bookGet" || book.status !== "ready") throw Error("食谱本不存在、正在审核或已关闭分享");
  const page = Number.isInteger(event.page) && event.page >= 0 ? event.page : 0;
  const detail = Number.isInteger(event.recipeIndex) ? event.recipeIndex : -1;
  if (detail < 0 && page >= Math.ceil(book.recipes.length/3)) throw Error("已到食谱本最后一页");
  if (detail >= book.recipes.length) throw Error("食谱不存在");
  const chosen = detail >= 0 ? [book.recipes[detail]] : book.recipes.slice(page*3,page*3+3);
  const files = [book.profile.avatarFile,...chosen.flatMap(r=>[r.coverFile,r.originAuthor && r.originAuthor.avatarFile,
    ...(detail >= 0 ? r.stepImages.map(i=>i.coverFile) : [])])];
  const signed = await urls(cloud,files);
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

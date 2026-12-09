const crypto = require("crypto");
let admins = require("./admins.json");
try {admins = require("./admins.local.json");} catch (error) {if (!/not.*(?:found|exist)|cannot find/i.test(error.message || "")) throw error;}

const sensitiveWords = require("./sensitive-words.json");
function sensitiveReasons(text) {
  const normalized = text.normalize("NFKC").replace(/[\s\u200B-\u200D\uFEFF，。！？、；：,.!?;:·*_*~～-]/g, "");
  return sensitiveWords.groups.flatMap((group) => {
    const hits = group.words.filter((word) => normalized.includes(word));
    return hits.length ? ["敏感词需人工复核（" + group.name + "）：" + hits.join("、")] : [];
  });
}
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
function snapshot(r) {
  return {
    minutes:r.minutes||20, servings:r.servings||1, calories:r.calories||0, difficulty:r.difficulty||"简单", art:r.art||"rice",
    originAuthor:r.originAuthor||null, adapted:!!r.adapted, dismissedAutoTags:r.dismissedAutoTags||[],
    title: r.title || "",
    subtitle: r.subtitle || "",
    note: r.note || "",
    tags: r.tags || [],
    ingredients: (r.ingredients || []).map((i) => ({
      name: i.name,
      role: i.role || (i.isSeasoning ? "seasoning" : "main"),
      isSeasoning: i.isSeasoning === true,
      grams: Number(i.grams) || 0,
      nutritionId: i.nutritionId || "",
      quantity: i.quantity,
      unit: i.unit,
    })),
    steps: r.steps || [],
    coverFile: r.coverFile || "",
    stepImages: (r.steps || []).map((_, i) => ({
      coverFile:
        (r.stepImages && r.stepImages[i] && r.stepImages[i].coverFile) || "",
    })),
  };
}
const digest = (r) => hash(JSON.stringify(snapshot(r)));
const isAdmin = (openid) => admins.includes(hash(openid));
async function get(db, table, id) {
  try {
    return (await db.collection(table).doc(id).get()).data;
  } catch (e) {
    if (/not exist|not found|不存在/i.test(e.message || e.errMsg || ""))
      return null;
    throw e;
  }
}
async function ensure(db) {
  /* Existing private kitchens rules protect review snapshots. */
}
async function assess(cloud, db, openid, recipe, options = {}) {
  await ensure(db);
  await require('./freeze-photos').freeze(cloud,db,openid,recipe,options.authorizedFiles);
  const content = snapshot(recipe),
    contentHash = digest(recipe),
    id = "review_" + hash(openid + "|" + (recipe.id||"") + "|" + contentHash + "|words-v" + sensitiveWords.version);
  const old = await get(db, "zdyp_kitchens", id);
  const imageIds=[content.coverFile,...content.stepImages.map(i=>i.coverFile)].filter(Boolean);
  const sealed=await Promise.all(imageIds.map(async file=>{
    const proof=await get(db,'zdyp_kitchens','photo_'+hash(file));
    return !!(proof&&proof.recordType==='review_photo'&&proof.fileID===file&&proof.fingerprint&&file.includes('/sealed-'+proof.fingerprint+'-')&&proof.status==='approved'&&proof.mediaV2Complete);
  }));
  const immutable=sealed.every(Boolean);
  if (old && old.status === 'approved' && immutable)
    return { id, status:'approved', contentHash };
  if (old && old.status === "rejected")
    return { id, status: "rejected", contentHash };
  if (old && old.status === "pending" && !old.automaticPending)
    return { id, status: "pending", contentHash };
  const reasons = [];
  let rejected = false;
  const body = [
    content.originAuthor&&content.originAuthor.nickname||"",
    content.title,
    content.subtitle,
    content.note,
    ...content.tags,
    ...content.ingredients.map((i) => i.name+' '+i.unit),
    ...content.steps,
  ].join("\n");
  reasons.push(...sensitiveReasons(body));
  const chunks=[];
  for(let start=0;start<body.length;start+=1700)chunks.push(body.slice(start,start+1800));
  if(!(old&&old.automaticPending))for(let start=0;start<chunks.length;start+=3)await Promise.all(chunks.slice(start,start+3).map(async content=>{
    try {
      const res=await cloud.openapi.security.msgSecCheck({openid,version:2,scene:3,content});
      const suggest=res.result&&res.result.suggest;
      if(suggest==='risky'||Number(res.errcode||res.errCode)===87014){rejected=true;reasons.push('文字安全检测未通过');}
      else if(Number(res.errcode||res.errCode||0)!==0||suggest!=='pass')reasons.push('文字检测需人工复核');
    }catch(e){if(Number(e.errCode||e.errcode)===87014){rejected=true;reasons.push('文字安全检测未通过');}else reasons.push('文字检测未完成，需人工复核');}
  }));
  const owner = hash(openid);
  const files = [
    ...new Set(
      [content.coverFile, ...content.stepImages.map((i) => i.coverFile)].filter(
        Boolean,
      ),
    ),
  ];
  const inspectImage = async ([index, file]) => {
    let allowed =
      file.startsWith("cloud://") && file.includes("/covers/" + owner + "/");
    if (!allowed && !(options.authorizedFiles && options.authorizedFiles.has(file))) throw Error("图片来源无法验证，请重新上传自己的照片");
    try {
      let proof=await get(db,'zdyp_kitchens','photo_'+hash(file));
      if(proof&&['rejected','deleted'].includes(proof.status)){rejected=true;reasons.push('图片安全检测未通过');return;}
      if(!proof||!proof.mediaV2Complete){
        await require('./media-review').queue(cloud,db,openid,file);
        proof=await get(db,'zdyp_kitchens','photo_'+hash(file));
      }
      if(proof&&proof.mediaV2Complete&&proof.status==='approved')return;
      if(proof&&['rejected','deleted'].includes(proof.status)){rejected=true;reasons.push('图片安全检测未通过');}
      else reasons.push(proof&&proof.status==='processing'?'图片检测进行中':'图片检测需人工复核');
    }catch(e){reasons.push('图片检测未完成，需人工复核');}

  };
  const entries = [...files.entries()];
  // Bound concurrency to avoid serial download + safety-check round trips.
  for (let start=0; start<entries.length; start+=3) {
    await Promise.all(entries.slice(start,start+3).map(inspectImage));
  }
  const status = rejected ? "rejected" : reasons.length ? "pending" : "approved";
  const automaticPending=status==='pending'&&reasons.length>0&&reasons.every(r=>r==='图片检测进行中');
  const saved = await db.runTransaction(async (tx) => {
    const ref = tx.collection("zdyp_kitchens").doc(id);
    let existing;
    try {
      existing = (await ref.get()).data;
    } catch (e) {
      if (!/not exist|not found|不存在/i.test(e.message || e.errMsg || ""))
        throw e;
    }
    if (existing && (existing.status==='rejected'||existing.status==='pending'&&!existing.automaticPending)) return {status:existing.status,automaticPending:!!existing.automaticPending};
    if (existing && existing.status==='approved' && immutable) return {status:existing.status,automaticPending:!!existing.automaticPending};
    await ref.set({
      data: {
        recordType: "recipe_review",
        ownerHash: owner,
        sourceId: typeof recipe.id === "string" ? recipe.id.slice(0,100) : "",
        contentHash,
        ruleVersion: sensitiveWords.version,
        recipe: content,
        status,
        reasons,
        automaticPending,
        createdAt: old&&old.createdAt||Date.now(),
        updatedAt: Date.now(),
      },
    });
    return {status,automaticPending};
  });
  if(saved.status==='rejected')await require('./rejected-files').cleanup(cloud,db,openid,content);
  return { id, status:saved.status, automaticPending:saved.automaticPending, contentHash };
}
async function admin(cloud, db, openid, event) {
  if (event.action === "adminStatus") return { isAdmin: isAdmin(openid) };
  if (!isAdmin(openid)) return { error: "仅项目管理员可以审核" };
  await ensure(db);
  if (event.action === "reviewList") {
    const res = await db
      .collection("zdyp_kitchens")
      .where({ status: "pending", recordType: "recipe_review" })
      .limit(50)
      .get();
    const items = await Promise.all(
      res.data.map(async (r) => {
        const files = [
          r.recipe.coverFile,
          ...r.recipe.stepImages.map((i) => i.coverFile),
        ].filter(Boolean);
        let images = [];
        if (files.length) {
          const urls = await cloud.getTempFileURL({ fileList: files });
          images = urls.fileList
            .filter((f) => f.status === 0)
            .map((f) => f.tempFileURL);
        }
        return {
          id: r._id,
          title: r.recipe.title,
          recipe: r.recipe,
          images,
          reasons: r.reasons,
          contentHash: r.contentHash,
        };
      }),
    );
    return { items };
  }
  if (event.action === "reviewDecision") {
    if (!["approved", "rejected"].includes(event.status))
      return { error: "审核操作不正确" };
    return db.runTransaction(async (tx) => {
      const ref = tx.collection("zdyp_kitchens").doc(event.id);
      const old = (await ref.get()).data;
      if (
        !old ||
        old.status !== "pending" ||
        old.contentHash !== event.contentHash
      )
        return { error: "审核内容已经变化，请刷新" };
      const photoUpdates=[];
      if(event.status==='approved'){
        for(const file of [old.recipe.coverFile,...(old.recipe.stepImages||[]).map(i=>i.coverFile)].filter(Boolean)){
          const pRef=tx.collection('zdyp_kitchens').doc('photo_'+hash(file));let p;
          try{p=(await pRef.get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
          if(!p||p.recordType!=='review_photo'||['deleted','rejected'].includes(p.status))return {error:'审核图片已失效，请让用户重新提交'};
          if(p.status==='processing'&&!p.mediaV2Complete)return {error:'图片仍在自动检测，请稍后再审核'};
          const {_id,...data}=p;photoUpdates.push({ref:pRef,data:{...data,status:'approved',mediaV2Complete:true,manuallyReviewed:true}});
        }
      }
      const publications=await require('./public-access').reconcile(tx,old,event.id,event.status);
      for(const update of photoUpdates)await update.ref.set({data:update.data});
      const { _id, ...rest } = old;
      await ref.set({
        data: {
          ...rest,
          status: event.status,
          reviewerHash: hash(openid),
          reviewedAt: Date.now(),
        },
      });
      for(const publication of publications)await publication.ref.update({data:publication.data});
      return { status: event.status };
    });
  }
  return { error: "不支持的审核操作" };
}
// Public profile/comment content fails closed; recipe review remains a separate flow.
async function assertSafePublic(cloud, openid, { text, avatarFile, scene = 2 }) {
  if (sensitiveReasons(text).length) throw Error("内容包含敏感词，请修改后重试");
  try {
    const result = await cloud.openapi.security.msgSecCheck({
      openid, version: 2, scene, content: text,
    });
    if (!result.result || result.result.suggest !== "pass")
      throw Error("UNSAFE_CONTENT");
    if (avatarFile) {
      const image = await cloud.downloadFile({ fileID: avatarFile });
      if (!image.fileContent || image.fileContent.length > 1024 * 1024)
        throw Error("IMAGE_TOO_LARGE");
      const checked = await cloud.openapi.security.imgSecCheck({
        media: { contentType: /\.png$/i.test(avatarFile) ? "image/png" : "image/jpeg", value: image.fileContent },
      });
      if (!checked || Number(checked.errCode || checked.errcode || 0) !== 0)
        throw Error("UNSAFE_CONTENT");
    }
  } catch (e) {
    if (e.message === "UNSAFE_CONTENT" || Number(e.errcode || e.errCode) === 87014)
      throw Error("内容安全检测未通过，请更换文字或头像后重试");
    throw Error("内容安全检测暂未完成，请稍后重试，内容尚未保存");
  }
}
async function inspectUpload(cloud,bytes,ext){
 try{const r=await cloud.openapi.security.imgSecCheck({media:{contentType:ext==='png'?'image/png':'image/jpeg',value:bytes}});
  const code=r&&Number(r.errcode||r.errCode||0);if(r&&r.result&&r.result.suggest!=='pass')return r.result.suggest==='risky'?'rejected':'pending';return code===0?'approved':code===87014?'rejected':'pending';
 }catch(e){return Number(e.errcode||e.errCode)===87014?'rejected':'pending';}
}
module.exports = { inspectUpload, assess, admin, isAdmin, digest, snapshot, assertSafePublic };

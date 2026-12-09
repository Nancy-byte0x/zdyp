const cloud = require("./cloud"),
  crypto = require("crypto"),
  foods = require("./foods.json");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
let prepared = false;
const empty = () => ({
  version: 2,
  demo: false,
  inventory: [],
  recipes: [],
  shopping: [],
  plans: [],
  logs: [],
});
async function prepare() {
  if (prepared) return;
  // Existing environments are initialized once, not recreated on every cold start.
  try {
    const probe = await db.collection("zdyp_kitchens").doc("_privacy_probe").get();
    if (probe.data && probe.data.purpose === "non-sensitive permission probe") { prepared = true; return; }
  } catch (error) {
    if (!/not exist|not found|不存在/i.test(error.message || error.errMsg || "")) throw error;
  }
  await Promise.all(
    [
      "zdyp_kitchens",
      "zdyp_foods",
      "zdyp_public_recipes",
      "zdyp_recipe_comments",
      "zdyp_recipe_tags",
    ].map(async (name) => {
      try {
        await db.createCollection(name);
      } catch (e) {
        await db.collection(name).limit(1).get();
      }
    }),
  );
  await db
    .collection("zdyp_kitchens")
    .doc("_privacy_probe")
    .set({ data: { purpose: "non-sensitive permission probe" } });
  prepared = true;
}
function validate(state) {
  if (
    !state ||
    state.version !== 2 ||
    Buffer.byteLength(JSON.stringify(state)) > 700000
  )
    throw Error("厨房数据格式或大小不符合要求");
  for (const table of ["inventory", "recipes", "shopping", "plans", "logs"]) {
    if (!Array.isArray(state[table]) || state[table].length > 2000)
      throw Error("记录数量超出当前版本容量");
    const ids = new Set();
    for (const item of state[table]) {
      if (
        typeof item.id !== "string" ||
        !item.id ||
        item.id.length > 100 ||
        ids.has(item.id)
      )
        throw Error("记录 ID 不正确");
      ids.add(item.id);
    }
  }
  for (const i of [...state.inventory, ...state.shopping]) {
    if (
      typeof i.name !== "string" ||
      !i.name.trim() ||
      i.name.length > 30 ||
      typeof i.unit !== "string" ||
      i.unit.length > 10 ||
      !Number.isFinite(i.quantity) ||
      i.quantity <= 0
    )
      throw Error("食材数量不正确");
  }
  for (const i of state.inventory) {
    if (
      !["chilled", "frozen"].includes(i.zone) ||
      typeof i.storedOn !== "string" ||
      (i.storedOn && !/^\d{4}-\d{2}-\d{2}$/.test(i.storedOn))
    )
      throw Error("存放信息不正确");
  }
  for (const r of state.recipes) {
    if (
      !r.title ||
      r.title.length > 100 ||
      !Array.isArray(r.ingredients) ||
      !Array.isArray(r.steps) ||
      !Number.isFinite(r.servings) ||
      r.servings <= 0 ||
      r.coverLocal
    )
      throw Error("食谱格式不正确或封面尚未上传");
    if (
      r.stepImages &&
      (!Array.isArray(r.stepImages) ||
        r.stepImages.length !== r.steps.length ||
        r.stepImages.some(
          (i) =>
            !i ||
            i.coverLocal ||
            (i.coverFile &&
              (typeof i.coverFile !== "string" ||
                !i.coverFile.startsWith("cloud://"))),
        ))
    )
      throw Error("步骤图片格式不正确或尚未上传");
    if (r.coverFile && !/^cloud:\/\//.test(r.coverFile))
      throw Error("封面必须为云存储文件");
  }
  return JSON.parse(JSON.stringify({...state, recipes:state.recipes.map(require("./recipe-classification").decorate)}));
}
async function document(owner) {
  const result = await db
    .collection("zdyp_kitchens")
    .where({ _id: owner })
    .limit(1)
    .get();
  return result.data[0] || null;
}
exports.main = async (event) => {
  try {
    const { OPENID } = cloud.getWXContext();
    if (!OPENID) return { error: "请先登录微信" };
    const owner = crypto.createHash("sha256").update(OPENID).digest("hex");
    if (event.action === "migrateCollections") return await require("./migration").run(db, owner, event);
    if (event.action === "identity") return { owner };
    if(event.action==='uploadMetadata')return await require('./upload-metadata').create(cloud,OPENID,event.folder);
    if (event.action === "uploadPhoto" || event.action === "verifyPhoto") {
      let bytes;
      if (event.action === "verifyPhoto") {
        const folder = event.folder === "avatars" ? "avatars" : "covers";
        const pattern = new RegExp("^cloud://[a-zA-Z0-9._-]+/(?:zdyp/)?"+folder+"/"+owner+"/photo-[0-9]+-[a-z0-9]+\\.(?:png|webp|jpg|jpeg)$");
        if (typeof event.fileID !== "string" || !pattern.test(event.fileID)) return {error:"图片来源无法验证"};
        bytes=(await cloud.downloadFile({fileID:event.fileID})).fileContent;
      } else {
      const data = event.data;
      if (typeof data !== "string" || data.length > 4*Math.ceil(512000/3)) return {error:"图片不能超过500KiB"};
      bytes = Buffer.from(data,"base64");
      }
      if (!Buffer.isBuffer(bytes) || bytes.length>512000) return {error:"图片不能超过500KiB"};
      const ext = bytes[0]===255 && bytes[1]===216 ? "jpg" :
        bytes.subarray(0,8).toString("hex")==="89504e470d0a1a0a" ? "png" :
        bytes.toString("ascii",0,4)==="RIFF" && bytes.toString("ascii",8,12)==="WEBP" ? "webp" : "";
      if (!ext || bytes.length>512000) return {error:"图片格式或大小不正确"};
      const photoStatus=await require('./moderation').inspectUpload(cloud,bytes,ext);
      if(photoStatus==='rejected'){
        if(event.action==='verifyPhoto'){
          const previous=await document(owner),used=previous&&((previous.profile&&previous.profile.avatarFile===event.fileID)||(previous.state&&(previous.state.recipes||[]).some(r=>r.coverFile===event.fileID||(r.stepImages||[]).some(i=>i.coverFile===event.fileID))));
          if(!used&&cloud.deleteFile)await cloud.deleteFile({fileList:[event.fileID]});
        }
        return {error:'图片内容安全检测未通过，请更换图片'};
      }
      const folder=event.folder==='avatars'?'avatars':'covers';
      const fingerprint=crypto.createHash('sha256').update(bytes).digest('hex');
      const saved=await cloud.uploadFile({cloudPath:folder+'/'+owner+'/sealed-'+fingerprint+'-'+crypto.randomBytes(12).toString('hex')+'.'+ext,fileContent:bytes});
      await db.collection('zdyp_kitchens').doc('photo_'+crypto.createHash('sha256').update(saved.fileID).digest('hex')).set({data:{recordType:'review_photo',ownerHash:owner,fileID:saved.fileID,fingerprint,status:photoStatus,ruleVersion:2,createdAt:Date.now()}});
      if(event.action==='verifyPhoto'&&cloud.deleteFile)try{await cloud.deleteFile({fileList:[event.fileID]});}catch(_){}
      const reviewStatus=await require('./media-review').queue(cloud,db,OPENID,saved.fileID);
      return {fileID:saved.fileID,reviewStatus};
    }
    await prepare();
    if (["foodAdminList", "foodAdminSave"].includes(event.action)) return await require("./food-admin").handle(cloud, db, OPENID, event);
    if(event.action==='checkText'){
      if(typeof event.text!=='string'||event.text.length>5000)return {error:'文字格式不正确'};
      for(let start=0;start<event.text.length;start+=1700)await require('./moderation').assertSafePublic(cloud,OPENID,{text:event.text.slice(start,start+1800)});
      return {safe:true,securityPolicy:'strict-v1'};
    }
    if (event.action === "read") {
      const record = await document(owner);
      return {
        owner,
        state: record&&record.state?{...record.state,recipes:(record.state.recipes||[]).filter(r=>!['pending','rejected','withdrawn'].includes(r.reviewStatus))}:null,
        revision: record ? record.revision || 0 : 0,
        profile: record ? record.profile || null : null,
      };
    }
    if (event.action === "profile") {
      if (event.owner !== owner) return { error: "微信账号已变更，请重新登录" };
      const nickname =
        typeof event.nickname === "string" ? event.nickname.trim() : "";
      let avatarFile = event.avatarFile || "";
      if (!nickname || nickname.length > 24)
        return { error: "昵称须为 1 到 24 个字" };
      if (
        typeof avatarFile !== "string" ||
        avatarFile.length > 600 ||
        (avatarFile &&
          (!avatarFile.startsWith("cloud://") ||
            !avatarFile.includes("/avatars/" + owner + "/")))
      )
        return { error: "请重新选择自己的头像" };
      if(avatarFile){
        const candidate={coverFile:avatarFile,stepImages:[]};await require('./freeze-photos').freeze(cloud,db,OPENID,candidate,new Set(),'avatars');avatarFile=candidate.coverFile;
        await require('./media-review').queue(cloud,db,OPENID,avatarFile);
        const proof=await db.collection('zdyp_kitchens').doc('photo_'+crypto.createHash('sha256').update(avatarFile).digest('hex')).get().catch(()=>({data:null}));
        if(!proof.data||!proof.data.mediaV2Complete||proof.data.status!=='approved')return {error:'头像安全检测尚未通过，请稍后重试或更换头像'};
      }
      await require("./moderation").assertSafePublic(cloud, OPENID, { text: nickname, scene: 1 });
      const profile = { nickname, avatarFile };
      await db.runTransaction(async (tx) => {
        const ref = tx.collection("zdyp_kitchens").doc(owner);
        let old = {};
        try {
          old = (await ref.get()).data || {};
        } catch (e) {
          if (!/not exist|不存在|not found/i.test(e.message || e.errMsg || ""))
            throw e;
        }
        const { _id, ...rest } = old;
        await ref.set({
          data: { ...rest, owner, profile, updatedAt: db.serverDate() },
        });
      });
      return { profile };
    }
    if (event.action === "write") {
      if (event.owner && event.owner !== owner)
        return { error: "微信账号已变更，请重新登录" };
      const state = validate(event.state);
      const oldKitchen = await document(owner);
      const names=[...state.inventory,...state.shopping,...state.plans].map(i=>[i.name,i.unit,i.category].filter(Boolean).join(' ')).filter(Boolean).join('\n');
      const oldNames=oldKitchen&&oldKitchen.state?[...oldKitchen.state.inventory,...oldKitchen.state.shopping,...oldKitchen.state.plans].map(i=>[i.name,i.unit,i.category].filter(Boolean).join(' ')).filter(Boolean).join('\n'):'';
      if(names&&names!==oldNames){for(let start=0;start<names.length;start+=1700)await require('./moderation').assertSafePublic(cloud,OPENID,{text:names.slice(start,start+1800)});}

      // Preserve complete legacy pending records before replacing the active kitchen.
      for(const r of (oldKitchen&&oldKitchen.state&&oldKitchen.state.recipes)||[]){
        if(!['pending','rejected'].includes(r.reviewStatus))continue;
        const id='review_'+crypto.createHash('sha256').update(OPENID+'|legacy|'+r.id+'|'+require('./moderation').digest(r)).digest('hex');
        const ref=db.collection('zdyp_kitchens').doc(id);let exists;
        try{exists=(await ref.get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
        if(!exists)await ref.set({data:{recordType:'recipe_review',ownerHash:owner,sourceId:r.id,recipe:require('./moderation').snapshot(r),status:r.reviewStatus,contentHash:require('./moderation').digest(r),ruleVersion:2,reasons:['旧版隔离记录，重新保存时需完整检测'],createdAt:Date.now()}});
      }
      const active=[];
      for(let r of state.recipes){
        const old=oldKitchen&&oldKitchen.state&&oldKitchen.state.recipes.find(x=>x.id===r.id);
        const moderation=require('./moderation');
        if(old&&moderation.digest(old)===moderation.digest(r)){if(!['pending','rejected'].includes(old.reviewStatus))active.push({...r,reviewStatus:old.reviewStatus,reviewId:old.reviewId});continue;}
        const validated=require('./recipe-input').validate(r);
        const originAuthor=old&&old.originAuthor||await require('./review-files').sourceAuthor(db,OPENID,r);
        r={...validated,mine:true,example:false,originAuthor,adapted:!!originAuthor&&(!!old||!!r.adapted),author:originAuthor?originAuthor.nickname:'我的家常',...(old&&old.sharedId?{sharedId:old.sharedId}:{})};
        const result=await moderation.assess(cloud,db,OPENID,r,{authorizedFiles:await require('./review-files').authorized(db,OPENID,r)});
        if(result.status==='approved')active.push(require('./recipe-classification').decorate({...r,reviewStatus:'approved',reviewId:result.id}));
        else if(old&&!['pending','rejected'].includes(old.reviewStatus))active.push(old);
      }
      state.recipes=active;
      if (!Number.isInteger(event.revision) || event.revision < 0)
        throw Error("版本号不正确");
      return await db.runTransaction(async (transaction) => {
        const ref = transaction.collection("zdyp_kitchens").doc(owner);
        let data;
        try {
          const res = await ref.get();
          data = res.data;
        } catch (e) {
          if (
            !/does not exist|not exist|不存在|not found/i.test(
              e.errMsg || e.message || "",
            )
          )
            throw e;
        }
        const revision = (data && data.revision) || 0;
        if (revision !== event.revision) return { conflict: true, revision };
        // Withdraw only publications owned by this kitchen, atomically with deletion.
        const remaining = new Set(state.recipes.map((r) => r.id));
        for (const recipe of (data && data.state && data.state.recipes) || []) {
          if (remaining.has(recipe.id)) continue;
          const publicId = crypto.createHash("sha256").update(OPENID + "|" + recipe.id).digest("hex");
          const publicRef = transaction.collection("zdyp_public_recipes").doc(publicId);
          let published;
          try { published = (await publicRef.get()).data; }
          catch (e) {
            if (!/not exist|not found|不存在/i.test(e.message || e.errMsg || "")) throw e;
          }
          if (published && published.owner === OPENID) {
            const { _id, ...rest } = published;
            await publicRef.set({ data: { ...rest, status: "withdrawn", withdrawnFrom: published.status, updatedAt: db.serverDate() } });
          }
        }
        for(const recipe of state.recipes){
          if(recipe.originAuthor||recipe.publicId||recipe.adapted)continue;
          const publicId=crypto.createHash('sha256').update(OPENID+'|'+recipe.id).digest('hex');
          const publicRef=transaction.collection('zdyp_public_recipes').doc(publicId);
          const published=await require('./public-access').read(publicRef);
          if(!published||published.owner!==OPENID||published.status==='withdrawn'||published.securityPolicy!=='strict-v1')continue;
          if(recipe.reviewStatus!=='approved'||!recipe.reviewId)continue;
          const contentHash=require('./moderation').digest(recipe);
          if(contentHash===published.contentHash)continue;
          const {_id,...rest}=published;
          await publicRef.set({data:{...rest,recipe,contentHash,sourceDigest:contentHash,reviewId:recipe.reviewId,status:'approved',updatedAt:db.serverDate()}});
        }
        await ref.set({
          data: {
            owner,
            profile: (data && data.profile) || null,
            revision: revision + 1,
            state,
            updatedAt: db.serverDate(),
          },
        });
        return { revision: revision + 1 };
      });
    }
    if (event.action === "tags" || event.action === "recipeFilters") {
      const table = db.collection("zdyp_recipe_tags"),
        seeds = event.action === "recipeFilters"
          ? require("./recipe-filters.json") : require("./tags.json");
      const existing = await table.limit(100).get();
      const initialized = seeds.every(seed => existing.data.some(row => row._id === seed.id));
      const solo = existing.data.find(row => row._id === "solo");
      const stock = existing.data.find(row => row._id === "stock");
      const layoutReady = seeds.every(seed => existing.data.some(row => row._id === seed.id && row.filterLayoutVersion === 2));
      const tasteReady = !(existing.data.find(row => row._id === "taste")?.options || []).some(o => o.id === "mild" || o.name === "麻辣");
      if (initialized && (event.action === "tags" ? solo && solo.soloRecommendationDisabledV1 : layoutReady && tasteReady && stock && stock.expiringFilterMigrated && stock.stockOrderVersion === 1))
        return {items:existing.data.filter(t => event.action === "recipeFilters" ? t.type === "recipeFilter" : t.type !== "recipeFilter")};
      if (event.action === "recipeFilters") {
        await Promise.all(seeds.map(async seed => {
          const current = existing.data.find(item => item._id === seed.id);
          if (!current || current.filterLayoutVersion === 2) return;
          await db.runTransaction(async tx => {
            const ref = tx.collection("zdyp_recipe_tags").doc(seed.id);
            const fresh = (await ref.get()).data;
            if (fresh.filterLayoutVersion !== 2)
              await ref.update({data:{order:seed.order,filterLayoutVersion:2}});
          });
        }));
      }
      const taste = existing.data.find(t => t._id === "taste");
      if (event.action === "recipeFilters" && taste && (taste.options || []).some(o => o.id === "mild" || o.name === "麻辣")) {
        await table.doc("taste").update({data:{options:seeds.find(t => t.id === "taste").options}});
      }
      const ids = new Set(existing.data.map((t) => t._id));
      await Promise.all(
        seeds
          .filter((t) => !ids.has(t.id))
          .map((tag) =>
            table.doc(tag.id).set({ data: { enabled: true, ...tag } }),
          ),
      );
      if (event.action === "tags") {
        await db.runTransaction(async (tx) => {
          const ref = tx.collection("zdyp_recipe_tags").doc("solo");
          const current = (await ref.get()).data;
          if (!current.soloRecommendationDisabledV1)
            await ref.update({ data: { enabled: false, soloRecommendationDisabledV1: true } });
        });
      }
      if (event.action === "recipeFilters") {
        // Add the new option once without overwriting administrator edits.
        await db.runTransaction(async (tx) => {
          const ref = tx.collection("zdyp_recipe_tags").doc("stock");
          const current = (await ref.get()).data;
          if (current.expiringFilterMigrated && current.stockOrderVersion === 1) return;
          const options = Array.isArray(current.options) ? current.options : [];
          const extra = seeds.find((g) => g.id === "stock").options.find((o) => o.id === "expiring");
          const updated = !current.expiringFilterMigrated && !options.some((o) => o.id === "expiring") ? [...options, extra] : options;
          const order = ["ready", "expiring", "one", "two"];
          if (current.stockOrderVersion !== 1)
            updated.sort((a, b) => (order.includes(a.id) ? order.indexOf(a.id) : 99) - (order.includes(b.id) ? order.indexOf(b.id) : 99));
          await ref.update({ data: {
            options: updated,
            stockOrderVersion: 1,
            expiringFilterMigrated: true,
          } });
        });
      }
      const result = await table.limit(100).get();
      return { items: result.data.filter((t) =>
        event.action === "recipeFilters" ? t.type === "recipeFilter" : t.type !== "recipeFilter"
      ) };
    }
    if (event.action === "foods") {
      const existing = {data:await require("./food-admin").rows(db)};
      {
        const ids = new Set(existing.data.map((f) => f._id));
        for (const f of foods) {
          if (!ids.has(f.id))
            await db.collection("zdyp_foods").doc(f.id).set({ data: f });
        }
      }
      const ruleId="count_units_v1";
      if (!existing.data.some(f=>f._id===ruleId)) {
        // Create once; subsequent requests must respect console edits.
        try { await db.collection("zdyp_foods").add({data:{_id:ruleId,type:"countUnits",rules:require("./count-units.json")}}); }
        catch (err) { const found=await db.collection("zdyp_foods").doc(ruleId).get(); if(!found.data)throw err; }
      }
      const visualId="produce_visuals_v1";
      if(!existing.data.some(f=>f._id===visualId)) {
        try { await db.collection("zdyp_foods").add({data:{_id:visualId,type:"produceVisuals",items:require("./produce-visuals.json")}}); }
        catch(err) { const saved=await db.collection("zdyp_foods").doc(visualId).get();if(!saved.data)throw err; }
      }
      const meatVisualId="meat_visuals_v1";
      if(!existing.data.some(f=>f._id===meatVisualId)) {
        try {await db.collection("zdyp_foods").add({data:{_id:meatVisualId,type:"meatVisuals",items:require("./meat-visuals.json")}});}
        catch(error){const saved=await db.collection("zdyp_foods").doc(meatVisualId).get();if(!saved.data)throw error;}
      }
      const complete = foods.every(f => existing.data.some(row => row._id === f.id)) && [ruleId,visualId,meatVisualId].every(id => existing.data.some(row => row._id === id));
      const result = complete ? existing : {data:await require("./food-admin").rows(db)};
      const config=result.data.find(f=>f._id===ruleId);
      const items = result.data.filter(f=>f._id!==ruleId && f._id!==visualId && f._id!==meatVisualId).map(({ _id, ...f }) => f);
      const files = items
        .filter((f) => f.imageFile && f.imageFile.startsWith("cloud://"))
        .map((f) => f.imageFile);
      if (files.length) {
        const urls = await cloud.getTempFileURL({ fileList: files });
        for (const f of items) {
          const u = urls.fileList.find(
            (u) => u.fileID === f.imageFile && u.status === 0,
          );
          if (u) f.imageUrl = u.tempFileURL;
        }
      }
      return { items, meatVisuals:(result.data.find(f=>f._id===meatVisualId) || {}).items,countUnits: config && config.rules, produceVisuals:(result.data.find(f=>f._id===visualId) || {}).items };
    }
    if(event.action==='authorizeExport'){
      if(!Array.isArray(event.ids)||!event.ids.length||event.ids.length>5)throw Error('导出数量格式不正确');
      const kitchen=await document(owner),recipes=[];
      for(const id of [...new Set(event.ids)]){
        let r=kitchen&&kitchen.state&&kitchen.state.recipes.find(x=>x.id===id);
        if(!r)return {error:'部分食谱尚未同步，请同步后重试'};
        r={...r,...require('./recipe-input').validate(r)};
        const result=await require('./moderation').assess(cloud,db,OPENID,r,{authorizedFiles:await require('./review-files').authorized(db,OPENID,r)});
        if(result.status!=='approved')return {error:'所选食谱尚未通过内容审核，暂不可导出',reviewStatus:result.status};
        recipes.push({...r,reviewStatus:'approved',reviewId:result.id});
      }
      return {recipes,securityPolicy:'strict-v1'};
    }
    if(event.action==="publicCovers")return await require("./public-files").resolve(cloud,db,event.fileIds);
    if(event.action==="privateFiles"){
      const own=await require('./private-files').resolve(cloud,db,OPENID,event.fileIds);
      const remaining=event.fileIds.filter(id=>!own.files.some(f=>f.fileID===id));
      const shared=await require('./public-files').resolve(cloud,db,remaining);
      return {files:[...own.files,...shared.files]};
    }
    return { error: "不支持的操作" };
  } catch (e) {
    console.error("kitchen", e);
    return {
      error:
        e.message && /图片上传|图片不能超过|内容包含敏感词|内容安全检测|格式|数量|封面|容量|版本|存放|记录|食材|别名|分类|图标|热量|名称/.test(e.message)
          ? e.message
          : "云厨房连接失败，请检查环境、云函数和数据库配置。",
    };
  }
};
exports.validate = validate;

const businessHandler = exports.main;
exports.main = event => cloud.invoke(businessHandler, event, "kitchen");

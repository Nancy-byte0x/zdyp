const cloud = require("./cloud");
const crypto = require("crypto");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const collection = db.collection("zdyp_public_recipes");
const moderation = require("./moderation");
function text(value, max, required = true) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw Error("文本格式不正确");
  return value.trim();
}
function number(value, min, max) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  )
    throw Error("数值超出范围");
  return value;
}
function validate(r) {
  if (
    !r ||
    !Array.isArray(r.ingredients) ||
    !r.ingredients.length ||
    r.ingredients.length > 30 ||
    !Array.isArray(r.steps) ||
    !r.steps.length ||
    r.steps.length > 40 ||
    !Array.isArray(r.tags) ||
    r.tags.length > 8
  )
    throw Error("食谱内容不完整");
  if (!["简单", "进阶", "挑战"].includes(r.difficulty))
    throw Error("难度不正确");
  r = { ...r, servings: r.servings == null ? 1 : r.servings };
  if (!Number.isInteger(r.servings)) throw Error("份数须为整数");
  if (r.coverLocal || (r.coverFile &&
    (typeof r.coverFile !== "string" || !r.coverFile.startsWith("cloud://"))))
    throw Error("封面尚未上传或格式不正确");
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
    throw Error("步骤图片未上传或格式不正确");
  return {
    stepImages: r.steps.map((_, i) => ({
      coverFile:
        (r.stepImages && r.stepImages[i] && r.stepImages[i].coverFile) || "",
    })),
    coverFile: r.coverFile ? text(r.coverFile, 600) : "",
    calorieMode: r.calorieMode || "manual",
    calorieComplete: r.calorieComplete !== false,
    title: text(r.title, 30),
    subtitle: text(r.subtitle || "", 100, false),
    minutes: number(r.minutes, 1, 1440),
    calories: number(r.calories, 0, 10000),
    servings: number(r.servings, 1, 20),
    difficulty: r.difficulty,
    tags: r.tags.map((t) => text(t, 20)),
    ingredients: r.ingredients.map((i) => ({
      name: text(i.name, 20),
      ...(["main","extra","seasoning"].includes(i.role)?{role:i.role}:{}),
      isSeasoning: i.isSeasoning === true,
      quantity: number(i.quantity, i.isSeasoning === true && i.unit === "适量" ? 0 : 0.001, 100000),
      unit: text(i.unit, 6),
      grams: Number(i.grams) || 0,
      nutritionId:
        typeof i.nutritionId === "string" ? i.nutritionId.slice(0, 50) : "",
    })),
    steps: r.steps.map((x) => text(x, 2000)),
    note: text(r.note || "", 1000, false),
    art: ["rice", "noodles", "broccoli", "soup"].includes(r.art)
      ? r.art
      : "rice",
  };
}
async function publicView(record, viewer, listOnly = false) {
  let thumbnailURL = "";
  if (listOnly && record.recipe.coverFile) {
    try {
      const cover = record.recipe.coverFile;
      let thumb = record.thumbnailSource === cover && record.thumbnailFile;
      if (!thumb) {
        const Jimp = require("jimp");
        const raw = (await cloud.downloadFile({fileID:cover})).fileContent;
        if (!raw || raw.length > 1024*1024) throw Error("oversize");
        const dims=require("image-size")(raw);
        if (!dims.width || !dims.height || dims.width*dims.height>16000000) throw Error("oversize");
        const pic = await Jimp.read(raw);
        pic.scaleToFit(360,360).background(0xffffffff).quality(70);
        let jpg = await pic.getBufferAsync(Jimp.MIME_JPEG);
        if (jpg.length>81920) jpg=await pic.scaleToFit(240,240).quality(55).getBufferAsync(Jimp.MIME_JPEG);
        if (jpg.length>81920) throw Error("oversize");
        const key=crypto.createHash("sha256").update(cover).digest("hex");
        thumb=(await cloud.uploadFile({cloudPath:"thumbs/"+key+".jpg",fileContent:jpg})).fileID;
        await collection.where({_id:record._id,"recipe.coverFile":cover,status:"approved"}).update({data:{thumbnailSource:cover,thumbnailFile:thumb}});
      }
      const item=(await cloud.getTempFileURL({fileList:[thumb]})).fileList[0];
      if(item && item.status===0) thumbnailURL=item.tempFileURL;
    } catch (_) { /* Older or unsupported images retain their authorized cover. */ }
  }
  const authorId = crypto
    .createHash("sha256")
    .update("public|" + record.owner)
    .digest("hex");
  const author = record.author || {
    nickname: "饭友 " + authorId.slice(0, 6),
    avatarFile: "",
  };
  let avatarUrl = "";
  if (author.avatarFile) {
    try {
      const res = await cloud.getTempFileURL({
        fileList: [{ fileID: author.avatarFile, maxAge: 3600 }],
      });
      const f = res.fileList[0];
      if (f && f.status === 0) avatarUrl = f.tempFileURL;
    } catch (e) {
      /* Avatar unavailable: keep the nickname and fallback icon. */
    }
  }
  return {
    ...(listOnly ? {
      title:record.recipe.title, minutes:record.recipe.minutes, difficulty:record.recipe.difficulty,
      calories:record.recipe.calories, tags:record.recipe.tags, classification:record.recipe.classification,
      ingredients:(record.recipe.ingredients || []).filter(i => require("./recipe-classification").derive({ingredients:[i]}).mainCount > 0),
      coverFile:record.recipe.coverFile, art:record.recipe.art,
    } : record.recipe),
    ...(thumbnailURL ? {thumbnailURL} : {}),
    id: record._id,
    publicId: record._id,
    mine: false,
    isOwner: record.owner === viewer,
    sourceId: record.sourceId || "",
    collectionCount: Number(record.collectionCount) || 0,
    authorAvatarFile: author.avatarFile || "",
    author: author.nickname,
    authorId,
    authorCode: authorId.slice(0, 6),
    authorAvatar: avatarUrl,
  };
}
let commentsReady = false;
async function commentsCollection() {
  if (!commentsReady) {
    try {
      await db.createCollection("zdyp_recipe_comments");
    } catch (e) {
      await db.collection("zdyp_recipe_comments").limit(1).get();
    }
    commentsReady = true;
  }
  return db.collection("zdyp_recipe_comments");
}
async function getProfile(openid) {
  const owner = crypto.createHash("sha256").update(openid).digest("hex");
  const res = await db
    .collection("zdyp_kitchens")
    .where({ _id: owner })
    .limit(1)
    .get();
  return res.data[0] && res.data[0].profile;
}
async function commentsAction(event, openid) {
  const recipeId = text(event.recipeId, 100);
  const parent = await collection
    .where({ _id: recipeId, status: "approved" })
    .limit(1)
    .get();
  if (!parent.data.length)
    return { error: "食谱未公开或已下架，无法查看或发表评论" };
  const comments = await commentsCollection();
  if (event.action === "comments") {
    const result = await comments
      .where({ recipeId })
      .orderBy("createdAt", "desc")
      .limit(50)
      .get();
    return {
      comments: result.data.map((c) => ({
        id: c._id,
        text: c.text,
        nickname: c.nickname,
        authorCode: crypto
          .createHash("sha256")
          .update("public|" + c.owner)
          .digest("hex")
          .slice(0, 6),
        createdAt: c.createdAt,
        mine: c.owner === openid,
      })),
    };
  }
  const profile = await getProfile(openid);
  if (!profile || !profile.nickname) return { error: "请先填写昵称再评论" };
  const content = text(event.text, 500);
  const requestId = text(event.requestId, 80);
  if (!/^[a-zA-Z0-9_-]+$/.test(requestId))
    return { error: "评论请求格式不正确" };
  const id = crypto
    .createHash("sha256")
    .update(openid + "|" + recipeId + "|" + requestId)
    .digest("hex");
  await moderation.assertSafePublic(cloud, openid, { text: content, scene: 2 });
  await db.runTransaction(async (tx) => {
    const ref = tx.collection("zdyp_recipe_comments").doc(id);
    let old;
    try {
      old = (await ref.get()).data;
    } catch (e) {
      if (!/not exist|not found|不存在/i.test(e.errMsg || e.message || ""))
        throw e;
    }
    if (old) return;
    await ref.set({
      data: {
        recipeId,
        owner: openid,
        nickname: profile.nickname,
        text: content,
        createdAt: Date.now(),
      },
    });
  });
  return { id };
}
exports.main = async (event) => {
  try {
    const { OPENID } = cloud.getWXContext();
    if (!OPENID) return { error: "请从已登录的小程序访问" };
    if (["bookCreate","bookList","bookClose","bookDelete","bookProcess","bookGet"].includes(event.action))
      return await require("./books").handle(cloud,db,OPENID,event);
    if (["adminStatus", "reviewList", "reviewDecision"].includes(event.action))
      return await moderation.admin(cloud, db, OPENID, event);
    if (event.action === "checkRecipe")
      return await moderation.assess(cloud, db, OPENID, validate(event.recipe));
    if (["comments", "comment"].includes(event.action))
      return await commentsAction(event, OPENID);
    if (event.action === "collect") {
      const recipeId = text(event.recipeId, 100);

      return await db.runTransaction(async (tx) => {
        const ref = tx.collection("zdyp_public_recipes").doc(recipeId);
        const r = (await ref.get()).data;
        if (!r || r.status !== "approved")
          return { error: "食谱未公开或已下架" };
        if (r.owner === OPENID) return { error: "这是你发布的食谱" };
        const id =
          "collect_" +
          crypto
            .createHash("sha256")
            .update(OPENID + "|" + recipeId)
            .digest("hex");
        const item = tx.collection("zdyp_kitchens").doc(id);
        let old;
        try {
          old = (await item.get()).data;
        } catch (e) {
          if (!/not exist|not found|不存在/i.test(e.message || e.errMsg || ""))
            throw e;
        }
        const count = (Number(r.collectionCount) || 0) + (old ? 0 : 1);
        if (!old) {
          await item.set({
            data: {
              recordType: "recipe_collection",
              files:[r.recipe.coverFile,...(r.recipe.stepImages || []).map(i=>i.coverFile)].filter(Boolean),
              recipeId,
              ownerHash: crypto
                .createHash("sha256")
                .update(OPENID)
                .digest("hex"),
              createdAt: Date.now(),
            },
          });
          const { _id, ...rest } = r;
          await ref.set({ data: { ...rest, collectionCount: count } });
        }
        return { collectionCount: count };
      });
    }
    if (event.action === "migratePublishedAt") {
      if (!moderation.isAdmin(OPENID)) return { error: "仅管理员可执行" };
      const records = await db.collection("zdyp_public_recipes").where({ publishedAt: db.command.exists(false) }).limit(100).get();
      for (const record of records.data) {
        await db.runTransaction(async (tx) => {
          const ref = tx.collection("zdyp_public_recipes").doc(record._id);
          const { _id, ...current } = (await ref.get()).data;
          if (!current.publishedAt) await ref.set({ data: { ...current, publishedAt: current.updatedAt || db.serverDate(), collectionCount: Number(current.collectionCount) || 0 } });
        });
      }
      return { migrated: records.data.length };
    }
    if (event.action === "list") {
      const query =
        typeof event.query === "string" ? event.query.trim().slice(0, 60) : "";
      const tag =
        typeof event.tag === "string" && event.tag !== "全部"
          ? event.tag.slice(0, 20)
          : "";
      const offset =
        Number.isInteger(event.offset) &&
        event.offset >= 0 &&
        event.offset <= 10000
          ? event.offset
          : 0;
      const conditions = [{ status: "approved" }];
      if (query) {
        const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const pattern = db.RegExp({ regexp: escaped, options: "i" });
        conditions.push(
          db.command.or([
            { "recipe.title": pattern },
            { "author.nickname": pattern },
            { "recipe.ingredients.name": db.RegExp({regexp:require("./recipe-search").terms(query).map(term=>term.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).join("|"),options:"i"}) },
          ]),
        );
      }
      if (tag) conditions.push({ "recipe.tags": tag });
      const selected = event.filters || {};
      if (Array.isArray(selected.tags) && selected.tags.length > 0 && selected.tags.length <= 10) {
        const tags = selected.tags.filter(t => typeof t === "string" && t.length > 0 && t.length <= 20);
        if (tags.length) conditions.push({"recipe.tags":db.command.in(tags)});
      }
      if (["荤菜", "素菜"].includes(selected.foodType)) conditions.push({"recipe.classification.foodType":selected.foodType});
      if (["plain", "hot"].includes(selected.taste)) conditions.push({"recipe.classification.taste":selected.taste});
      if ([300,500].includes(selected.energy)) conditions.push({"recipe.calories":db.command.gt(0).and(db.command.lte(selected.energy))});
      let request = collection.where(
        conditions.length === 1 ? conditions[0] : db.command.and(conditions),
      );
      if (event.thumbnails === true && typeof request.field === "function") request = request.field({
        _id:true, owner:true, author:true, sourceId:true, status:true, publishedAt:true, collectionCount:true,
        thumbnailSource:true, thumbnailFile:true, "recipe.title":true,"recipe.minutes":true,"recipe.difficulty":true,
        "recipe.calories":true,"recipe.tags":true,"recipe.classification":true,"recipe.ingredients":true,
        "recipe.coverFile":true,"recipe.art":true
      });
      if (event.sort === "popular") request = request.orderBy("collectionCount", "desc");
      request = request.orderBy("publishedAt", "desc").orderBy("_id", "desc");
      const limit = Number.isInteger(event.limit) && event.limit > 0 ? Math.min(50,event.limit) : 12;
      const stock = selected.stock;
      const mainIngredient = typeof selected.mainIngredient === "string" ? require("./domain").name(selected.mainIngredient.slice(0,30)) : "";
      if (!query && !mainIngredient && !["ready","one","two","expiring"].includes(stock)) {
        if (offset) request = request.skip(offset);
        const {data} = await request.limit(limit).get();
        return {recipes:await Promise.all(data.map(r => publicView(r, OPENID,event.thumbnails === true))), hasMore:data.length === limit, nextOffset:offset + data.length};
      }
      const inventory = Array.isArray(event.inventory) ? event.inventory.slice(0,2000) : [];
      const classify = require("./recipe-stock").index(inventory);
      let cursor = offset, result = [], more = true;
      // Fetch only matching output records for image signing.
      while (more && result.length < limit) {
        const {data} = await request.skip(cursor).limit(100).get();
        if (!data.length) {more=false;break;}
        for (const r of data) {
          cursor++;
          const info = classify(r.recipe);
          const mainMatches = !mainIngredient || info.mainNames.some(name=>name.includes(mainIngredient));
          const stockMatches = stock === "expiring" ? info.usesExpiring : ["ready","one","two"].includes(stock) ? info.missing === ({ready:0,one:1,two:2})[stock] : true;
          if (mainMatches && stockMatches && require("./recipe-search").matches(r.recipe,query,(r.author || {}).nickname || "")) result.push(r);
          if (result.length === limit) break;
        }
        if (data.length < 100 && result.length < limit) more=false;
      }
      return {recipes:await Promise.all(result.map(r => publicView(r,OPENID,event.thumbnails === true))),hasMore:more,nextOffset:cursor};

    }
    if (event.action === "sourceStatus") {
      const id = text(event.id, 100);
      const collectionId = "collect_" + crypto.createHash("sha256").update(OPENID + "|" + id).digest("hex");
      const proof = await db.collection("zdyp_kitchens").where({ _id: collectionId }).limit(1).get();
      if (!proof.data.length) return { error: "仅收藏者可查询来源状态" };
      const source = await collection.where({ _id: id }).limit(1).get();
      const status = source.data[0] && source.data[0].status;
      return { status: status === "approved" ? "available" : (status === "withdrawn" && (!source.data[0].withdrawnFrom || source.data[0].withdrawnFrom === "approved")) || !status ? "withdrawn" : "restricted" };
    }
    if (event.action === "get") {
      const id = text(event.id, 100);
      const res = await collection
        .where({ _id: id, status: "approved" })
        .limit(1)
        .get();
      return res.data.length
        ? { recipe: await publicView(res.data[0], OPENID) }
        : { error: "食谱未公开或已下架" };
    }
    if (event.action === "publish") {
      const ownerKey = crypto.createHash("sha256").update(OPENID).digest("hex");
      const account = await db
        .collection("zdyp_kitchens")
        .where({ _id: ownerKey })
        .limit(1)
        .get();
      const profile = account.data[0] && account.data[0].profile;
      if (!profile || !profile.nickname)
        return { error: "请先登录并填写昵称，再分享食谱" };
      if (event.recipe.coverLocal && !event.recipe.coverFile)
        return { error: "请等待封面上传完成后再发布" };
      if (event.recipe.originAuthor || event.recipe.publicId || event.recipe.adapted)
        return { error: "收藏及改编食谱仅供私人使用，不能发布到广场" };
      const sourceIdCheck = text(event.recipe.id, 100);
      const ownSaved = account.data[0] && account.data[0].state && account.data[0].state.recipes.find((r) => r.id === sourceIdCheck);
      if (ownSaved && (ownSaved.originAuthor || ownSaved.publicId || ownSaved.adapted))
        return { error: "收藏及改编食谱仅供私人使用，不能发布到广场" };
      const recipe = require("./recipe-classification").decorate(validate(event.recipe));
      const files = [
        recipe.coverFile,
        ...recipe.stepImages.map((i) => i.coverFile),
      ].filter(Boolean);
      for (const file of files) {
        if (file.includes("/covers/" + ownerKey + "/")) continue;
        return {
          error:
            "请保留原作者，收藏的食谱请分享原作链接；自创食谱需使用自己的照片",
        };
      }

      if (event.recipe.originAuthor || event.recipe.publicId)
        return { error: "收藏的食谱保留原作者，请直接分享原作" };
      const assessment = await moderation.assess(cloud, db, OPENID, recipe);
      const sourceId = text(event.recipe.id, 100);
      const id = crypto
        .createHash("sha256")
        .update(OPENID + "|" + sourceId)
        .digest("hex");
      const publication = await db.runTransaction(async (tx) => {
        const reviewRef = tx.collection("zdyp_kitchens").doc(assessment.id);
        let review;
        try {
          review = (await reviewRef.get()).data;
        } catch (e) {
          if (!/not exist|not found|不存在/i.test(e.message || e.errMsg || ""))
            throw e;
        }
        const status =
          (review ? review.status : assessment.status) === "approved"
            ? "approved"
            : "pending";
        const ref = tx.collection("zdyp_public_recipes").doc(id);
        let previous;
        try {
          previous = (await ref.get()).data;
        } catch (e) {
          if (!/not exist|not found|不存在/i.test(e.message || e.errMsg || ""))
            throw e;
        }
        await ref.set({
          data: {
            owner: OPENID,
            sourceId,
            publishedAt: (previous && (previous.publishedAt || previous.updatedAt)) || db.serverDate(),
            collectionCount: Number(previous && previous.collectionCount) || 0,
            author: {
              nickname: profile.nickname,
              avatarFile: profile.avatarFile || "",
            },
            recipe,
            status,
            reviewId: assessment.id,
            updatedAt: db.serverDate(),
          },
        });
        if (review) {
          const { _id, ...rest } = review;
          await reviewRef.set({
            data: {
              ...rest,
              publicIds: [...new Set([...(review.publicIds || []), id])],
            },
          });
        }
        return {
          pending: status !== "approved",
          reviewStatus: review ? review.status : assessment.status,
        };
      });
      return {
        id,
        pending: publication.pending,
        reviewStatus: publication.reviewStatus,
      };
    }
    return { error: "不支持的操作" };
  } catch (e) {
    console.error("community", e);
    return {
      error: /内容包含敏感词|内容安全检测|封面|步骤图片|文本格式|食谱内容|难度|份数|数值/.test(
        e.message || "",
      )
        ? e.message
        : "提交或读取失败，请稍后重试。",
    };
  }
};
exports.validate = validate;

const businessHandler = exports.main;
exports.main = event => cloud.invoke(businessHandler, event, "community");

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
    title: r.title || "",
    subtitle: r.subtitle || "",
    note: r.note || "",
    tags: r.tags || [],
    ingredients: (r.ingredients || []).map((i) => ({
      name: i.name,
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
  const content = snapshot(recipe),
    contentHash = digest(recipe),
    id = "review_" + hash(openid + "|" + contentHash + "|words-v" + sensitiveWords.version);
  const old = await get(db, "zdyp_kitchens", id);
  if (old && old.status === "approved")
    return { id, status: "approved", contentHash };
  if (old && old.status === "rejected")
    return { id, status: "rejected", contentHash };
  if (old && old.status === "pending")
    return { id, status: "pending", contentHash };
  const reasons = [];
  const body = [
    content.title,
    content.subtitle,
    content.note,
    ...content.tags,
    ...content.ingredients.map((i) => i.name),
    ...content.steps,
  ].join("\n");
  reasons.push(...sensitiveReasons(body));
  if (body.length > 2000) reasons.push("文字较长，完整内容需人工复核");
  try {
    const res = await cloud.openapi.security.msgSecCheck({
      openid,
      version: 2,
      scene: 3,
      content: body.slice(0, 2000),
    });
    if (!res.result || res.result.suggest !== "pass")
      reasons.push(
        "文字检测需复核：" +
          ((res.result && res.result.suggest) || "无有效结果"),
      );
  } catch (e) {
    reasons.push(
      "文字检测未完成：" +
        String(e.errCode || e.errcode || e.code || "服务暂不可用"),
    );
  }
  const owner = hash(openid);
  const files = [
    ...new Set(
      [content.coverFile, ...content.stepImages.map((i) => i.coverFile)].filter(
        Boolean,
      ),
    ),
  ];
  if (files.length > 6) reasons.push("图片较多，完整内容需人工复核");
  const inspectImage = async ([index, file]) => {
    let allowed =
      file.startsWith("cloud://") && file.includes("/covers/" + owner + "/");
    if (!allowed && !(options.authorizedFiles && options.authorizedFiles.has(file))) {
      const found = await db
        .collection("zdyp_public_recipes")
        .where(
          db.command.and([
            { status: "approved" },
            db.command.or([
              { "recipe.coverFile": file },
              { "recipe.stepImages.coverFile": file },
            ]),
          ]),
        )
        .limit(1)
        .get();
      allowed = !!found.data.length;
    }
    if (!allowed && !(options.authorizedFiles && options.authorizedFiles.has(file))) throw Error("图片来源无法验证，请重新上传自己的照片");
    if (index >= 6) return;
    try {
      const downloaded = await cloud.downloadFile({ fileID: file });
      if (
        !downloaded.fileContent ||
        downloaded.fileContent.length > 1024 * 1024
      ) {
        reasons.push("图片超过检测尺寸，需人工复核");
        return;
      }
      const res = await cloud.openapi.security.imgSecCheck({
        media: {
          contentType: /\.png$/i.test(file) ? "image/png" : "image/jpeg",
          value: downloaded.fileContent,
        },
      });
      if (Number(res.errCode || res.errcode || 0) !== 0)
        reasons.push("图片检测需复核");
    } catch (e) {
      reasons.push(
        "图片检测未完成：" +
          String(e.errCode || e.errcode || e.code || "服务暂不可用"),
      );
    }
  };
  const entries = [...files.entries()];
  // Bound concurrency to avoid serial download + safety-check round trips.
  for (let start=0; start<entries.length; start+=3) {
    await Promise.all(entries.slice(start,start+3).map(inspectImage));
  }
  const status = reasons.length ? "pending" : "approved";
  const savedStatus = await db.runTransaction(async (tx) => {
    const ref = tx.collection("zdyp_kitchens").doc(id);
    let existing;
    try {
      existing = (await ref.get()).data;
    } catch (e) {
      if (!/not exist|not found|不存在/i.test(e.message || e.errMsg || ""))
        throw e;
    }
    if (existing) return existing.status;
    await ref.set({
      data: {
        recordType: "recipe_review",
        ownerHash: owner,
        contentHash,
        ruleVersion: sensitiveWords.version,
        recipe: content,
        status,
        reasons,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    });
    return status;
  });
  return { id, status: savedStatus, contentHash };
}
async function admin(cloud, db, openid, event) {
  if (event.action === "adminStatus") return { isAdmin: isAdmin(openid) };
  if (!isAdmin(openid)) return { error: "仅项目管理员可以审核" };
  await ensure(db);
  if (event.action === "reviewList") {
    const res = await db
      .collection("zdyp_kitchens")
      .where({ status: "pending" })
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
      const updates = [];
      for (const publicId of old.publicIds || []) {
        const publicRef = tx.collection("zdyp_public_recipes").doc(publicId);
        let published;
        try {
          published = (await publicRef.get()).data;
        } catch (e) {
          if (!/not exist|not found|不存在/i.test(e.message || e.errMsg || ""))
            throw e;
        }
        if (
          published &&
          published.status !== "withdrawn" &&
          published.reviewId === event.id &&
          digest(published.recipe) === old.contentHash
        ) {
          const { _id, ...data } = published;
          updates.push({
            ref: publicRef,
            data: {
              ...data,
              status: event.status === "approved" ? "approved" : "rejected",
              updatedAt: db.serverDate(),
            },
          });
        }
      }
      const { _id, ...rest } = old;
      await ref.set({
        data: {
          ...rest,
          status: event.status,
          reviewerHash: hash(openid),
          reviewedAt: Date.now(),
        },
      });
      for (const update of updates) await update.ref.set({ data: update.data });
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
module.exports = { assess, admin, isAdmin, digest, snapshot, assertSafePublic };

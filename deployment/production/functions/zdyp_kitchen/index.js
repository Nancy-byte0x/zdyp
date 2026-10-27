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
  await Promise.all(
    [
      "kitchens",
      "foods",
      "public_recipes",
      "recipe_comments",
      "recipe_tags",
    ].map(async (name) => {
      try {
        await db.createCollection(name);
      } catch (e) {
        await db.collection(name).limit(1).get();
      }
    }),
  );
  await db
    .collection("kitchens")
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
  return JSON.parse(JSON.stringify(state));
}
async function document(owner) {
  const result = await db
    .collection("kitchens")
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
    if (event.action === "identity") return { owner };
    await prepare();
    if (event.action === "read") {
      const record = await document(owner);
      return {
        owner,
        state: record ? record.state || null : null,
        revision: record ? record.revision || 0 : 0,
        profile: record ? record.profile || null : null,
      };
    }
    if (event.action === "profile") {
      if (event.owner !== owner) return { error: "微信账号已变更，请重新登录" };
      const nickname =
        typeof event.nickname === "string" ? event.nickname.trim() : "";
      const avatarFile = event.avatarFile || "";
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
      await require("./moderation").assertSafePublic(cloud, OPENID, { text: nickname, avatarFile, scene: 1 });
      const profile = { nickname, avatarFile };
      await db.runTransaction(async (tx) => {
        const ref = tx.collection("kitchens").doc(owner);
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
      for (const r of state.recipes) {
        if (r.author !== "我的家常" || r.originAuthor || !r.coverFile) continue;
        const old =
          oldKitchen &&
          oldKitchen.state &&
          oldKitchen.state.recipes.find((x) => x.id === r.id);
        const moderation = require("./moderation");
        if (!old || moderation.digest(old) !== moderation.digest(r))
          await moderation.assess(cloud, db, OPENID, r);
      }
      if (!Number.isInteger(event.revision) || event.revision < 0)
        throw Error("版本号不正确");
      return await db.runTransaction(async (transaction) => {
        const ref = transaction.collection("kitchens").doc(owner);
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
          const publicRef = transaction.collection("public_recipes").doc(publicId);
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
      const table = db.collection("recipe_tags"),
        seeds = event.action === "recipeFilters"
          ? require("./recipe-filters.json") : require("./tags.json");
      const existing = await table.limit(100).get();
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
          const ref = tx.collection("recipe_tags").doc("solo");
          const current = (await ref.get()).data;
          if (!current.soloRecommendationDisabledV1)
            await ref.update({ data: { enabled: false, soloRecommendationDisabledV1: true } });
        });
      }
      if (event.action === "recipeFilters") {
        // Add the new option once without overwriting administrator edits.
        await db.runTransaction(async (tx) => {
          const ref = tx.collection("recipe_tags").doc("stock");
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
      const existing = await db.collection("foods").limit(100).get();
      if (existing.data.length < foods.length) {
        const ids = new Set(existing.data.map((f) => f._id));
        for (const f of foods) {
          if (!ids.has(f.id))
            await db.collection("foods").doc(f.id).set({ data: f });
        }
      }
      const result = await db.collection("foods").limit(100).get();
      const items = result.data.map(({ _id, ...f }) => f);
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
      return { items };
    }
    if (event.action === "publicCovers") {
      if (!Array.isArray(event.fileIds) || event.fileIds.length > 50)
        throw Error("封面请求过多");
      const ids = event.fileIds.filter(
        (x) => typeof x === "string" && x.startsWith("cloud://"),
      );
      if (!ids.length) return { files: [] };
      const approved = await db
        .collection("public_recipes")
        .where(
          db.command.and([
            { status: db.command.in(["approved", "withdrawn"]) },
            db.command.or([
              { "recipe.coverFile": db.command.in(ids) },
              { "recipe.stepImages.coverFile": db.command.in(ids) },
              { "author.avatarFile": db.command.in(ids) },
            ]),
          ]),
        )
        .limit(50)
        .get();
      const accessible = [];
      for (const publication of approved.data) {
        if (publication.status === "approved") { accessible.push(publication); continue; }
        if (publication.withdrawnFrom && publication.withdrawnFrom !== "approved") continue;
        const collectionId = "collect_" + crypto.createHash("sha256")
          .update(OPENID + "|" + publication._id).digest("hex");
        if (await document(collectionId)) accessible.push(publication);
      }
      const allowed = [
        ...new Set(
          accessible
            .flatMap((x) => [
              x.recipe.coverFile,
              x.author && x.author.avatarFile,
              ...(x.recipe.stepImages || []).map((i) => i.coverFile),
            ])
            .filter((id) => ids.includes(id)),
        ),
      ];
      if (!allowed.length) return { files: [] };
      const result = await cloud.getTempFileURL({
        fileList: allowed.map((fileID) => ({ fileID, maxAge: 3600 })),
      });
      return {
        files: result.fileList
          .filter((f) => f.status === 0)
          .map((f) => ({ fileID: f.fileID, tempFileURL: f.tempFileURL })),
      };
    }
    return { error: "不支持的操作" };
  } catch (e) {
    console.error("kitchen", e);
    return {
      error:
        e.message && /内容包含敏感词|内容安全检测|格式|数量|封面|容量|版本|存放|记录/.test(e.message)
          ? e.message
          : "云厨房连接失败，请检查环境、云函数和数据库配置。",
    };
  }
};
exports.validate = validate;

const businessHandler = exports.main;
exports.main = event => cloud.invoke(businessHandler, event, "kitchen");

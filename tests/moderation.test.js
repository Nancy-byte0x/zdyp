const assert = require("assert"),
  fs = require("fs"),
  vm = require("vm"),
  crypto = require("crypto");
const hash = (x) => crypto.createHash("sha256").update(x).digest("hex");
const rows = new Map();
const db = {
  serverDate:()=>Date.now(),
  createCollection: async () => {},
  collection(name) {
    return {
      doc(id) {
        return {
          get: async () => {
            if (!rows.has(name + "/" + id)) throw Error("not found");
            return { data: rows.get(name + "/" + id) };
          },
          set: async ({ data }) =>
            rows.set(name + "/" + id, { _id: id, ...data }),
        };
      },
      where(q) {
        return {
          limit() {
            return this;
          },
          get: async () => ({
            data: [...rows.values()].filter((r) => r.status === q.status),
          }),
        };
      },
      limit() {
        return { get: async () => ({ data: [] }) };
      },
    };
  },
  runTransaction: async (fn) => fn(db),
};
let suggest = "pass",
  fail = false,
  calls = 0;
const cloud = {
  openapi: {
    security: {
      mediaCheckAsync:async()=>({trace_id:'unused'}),
      msgSecCheck: async () => {
        calls++;
        if (fail) throw Error("offline");
        return { result: { suggest } };
      },
      imgSecCheck: async () => ({ errCode: 0 }),
    },
  },
  uploadFile:async ({cloudPath})=>({fileID:'cloud://env/'+cloudPath}),
  downloadFile: async () => ({ fileContent: Buffer.from("image") }),
  getTempFileURL: async () => ({ fileList: [] }),
};
const ctx = {
  module: { exports: {} },
  require: (p) => (p === "./public-access" ? require("../cloudfunctions/community/public-access") : p === "./media-review" ? {queue:async(_cloud,_db,_openid,file)=>{const key='zdyp_kitchens/photo_'+hash(file);const r=rows.get(key);rows.set(key,{...r,status:'approved',mediaV2Complete:true});return 'approved';}} : p === "./freeze-photos" ? require("../cloudfunctions/community/freeze-photos") : p === "./rejected-files" ? require("../cloudfunctions/community/rejected-files") : p === "crypto" ? crypto : p === "./sensitive-words.json" ? require("../cloudfunctions/community/sensitive-words.json") : [hash("admin")]),
  Buffer,
};
vm.runInNewContext(
  fs.readFileSync(
    require.resolve("../cloudfunctions/community/moderation"),
    "utf8",
  ),
  ctx,
);
const m = ctx.module.exports;
const recipe = {
  title: "鸡蛋",
  ingredients: [{ name: "鸡蛋", quantity: 1, unit: "个" }],
  steps: ["煎熟"],
  coverFile: "cloud://env/covers/" + hash("alice") + "/a.jpg",
};
(async () => {
  let result = await m.assess(cloud, db, "alice", recipe);
  assert.equal(result.status, "approved");
  await m.assess(cloud, db, "alice", recipe);
  assert.equal(calls, 1);
  console.log("✓ 检测通过按内容指纹缓存，重复同步不重复请求");
  for (const term of ["傻逼", "贩毒", "杀 了 你"]) {
    const checked = await m.assess(cloud, db, "alice", { ...recipe, note: term });
    assert.equal(checked.status, "pending");
    assert(rows.get("zdyp_kitchens/" + checked.id).reasons.some((x) => x.includes("敏感词")));
  }
  const benign = await m.assess(cloud, db, "alice", { ...recipe, note: "杀鱼去鳞，剁肉切块，放入鸡精。" });
  assert.equal(benign.status, "approved");
  const longText = await m.assess(cloud, db, "alice", { ...recipe, note: "家常菜".repeat(700) + "去死吧" });
  assert(rows.get("zdyp_kitchens/" + longText.id).reasons.some((x) => x.includes("去死吧")));
  console.log("✓ 犯罪威胁辱骂及简单拆词转人工审核，烹饪措辞不误触，完整长文也扫描");
  suggest = "review";
  const changed = { ...recipe, title: "新菜" };
  result = await m.assess(cloud, db, "alice", changed);
  assert.equal(result.status, "pending");
  console.log("✓ 可疑内容进入待审，不自动通过");
  assert(
    (
      await m.admin(cloud, db, "alice", {
        action: "reviewDecision",
        id: result.id,
        status: "approved",
        contentHash: result.contentHash,
      })
    ).error,
  );
  console.log("✓ 普通用户不能冒用管理员审核");
  assert(
    (
      await m.admin(cloud, db, "admin", {
        action: "reviewDecision",
        id: result.id,
        status: "approved",
        contentHash: "old",
      })
    ).error,
  );
  const pendingRecord = rows.get("zdyp_kitchens/" + result.id);
  pendingRecord.publicIds = ["submitted", "newer"];
  rows.set("zdyp_public_recipes/submitted", {
    _id: "submitted",
    reviewId: result.id,
    recipe: changed,
    status: "pending",
    collectionCount: 3,
  });
  rows.set("zdyp_public_recipes/newer", {
    _id: "newer",
    reviewId: "new-review",
    recipe: { ...changed, title: "新版本" },
    status: "pending",
  });
  const decision = await m.admin(cloud, db, "admin", {
    action: "reviewDecision",
    id: result.id,
    status: "approved",
    contentHash: result.contentHash,
  });
  assert.equal(decision.status, "approved");
  assert.equal(rows.get("zdyp_public_recipes/submitted").status, "pending");
  assert.equal(rows.get("zdyp_public_recipes/submitted").collectionCount, 3);
  assert.equal(rows.get("zdyp_public_recipes/newer").status, "pending");
  console.log("✓ 审核结论仅绑定当前版本，个人版不自动公开任何内容");

  assert.equal(
    (await m.assess(cloud, db, "alice", changed)).status,
    "approved",
  );
  assert.notEqual(m.digest(changed), m.digest({ ...changed, note: "changed" }));
  console.log("✓ 审核绑定内容版本，修改文字或图片不能沿用旧审核");
  await assert.rejects(m.assertSafePublic(cloud, "alice", {text:"推广网络赌博"}), /敏感词/);
  assert.equal((await m.assess(cloud, db, "alice", {...recipe,id:"gambling-review-fixture",title:"网络赌博推广"})).status,"pending");
  console.log("✓ 网络赌博推广词句阻止普通提交，食谱隔离待审");
  fail = true;
  result = await m.assess(cloud, db, "alice", { ...recipe, title: "服务故障" });
  assert.equal(result.status, "pending");
  console.log("✓ 检测服务故障转人工审核，不放行");
  assert.equal(m.isAdmin("alice"), false);
  assert.equal(m.isAdmin("admin"), true);
  assert.equal(
    fs.readFileSync(
      require.resolve("../cloudfunctions/kitchen/moderation"),
      "utf8",
    ),
    fs.readFileSync(
      require.resolve("../cloudfunctions/community/moderation"),
      "utf8",
    ),
  );
  console.log("✓ 私人保存和公开发布采用同一服务端检测规则");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

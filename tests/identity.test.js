const assert = require("assert"),
  fs = require("fs"),
  vm = require("vm"),
  crypto = require("crypto");
const hash = (s) => crypto.createHash("sha256").update(s).digest("hex");
const records = new Map();
let openid = "alice";
const orderCalls = [];
function collection(name) {
  return {
    doc(id) {
      return {
        async get() {
          const data = records.get(name + "/" + id);
          if (!data) throw Error("not found");
          return { data: { ...data } };
        },
        async set({ data }) {
          records.set(name + "/" + id, { _id: id, ...data });
        },
      };
    },
    where(query) {
      const chain = {
        limit() {
          return chain;
        },
        orderBy(field, direction) {
          orderCalls.push([field, direction]);
          return chain;
        },
        async get() {
          return {
            data: [...records.entries()]
              .filter(
                ([k, v]) =>
                  k.startsWith(name + "/") &&
                  Object.entries(query).every(([a, b]) => v[a] === b),
              )
              .map(([, v]) => v),
          };
        },
      };
      return chain;
    },
    limit() {
      return { get: async () => ({ data: [] }) };
    },
  };
}
const db = {
  collection,
  createCollection: async () => {},
  serverDate: () => 1,
  runTransaction: async (fn) => fn({ collection }),
};
const cloud = {
  init() {},
  database: () => db,
  getWXContext: () => ({ OPENID: openid }),
  getTempFileURL: async () => ({ fileList: [] }),
};
function load(name) {
  const context = {
    require: (p) =>
      p === "wx-server-sdk"
        ? cloud
        : p === "crypto"
          ? crypto
          : p === "./recipe-classification"
            ? require("../cloudfunctions/"+name+"/recipe-classification")
            : p === "./moderation"
            ? {
                assertSafePublic: async () => {},
                assess: async () => ({ status: "approved", id: "review" }),
                digest: (r) => JSON.stringify(r),
              }
            : [],
    exports: {},
    Buffer,
    console,
  };
  vm.runInNewContext(
    fs.readFileSync(
      require.resolve("../cloudfunctions/" + name + "/index.js"),
      "utf8",
    ),
    context,
  );
  return context.exports.main;
}
const kitchen = load("kitchen"),
  community = load("community");
const empty = () => ({
  version: 2,
  demo: false,
  inventory: [],
  recipes: [],
  shopping: [],
  plans: [],
  logs: [],
});
(async () => {
  let r = await kitchen({
    action: "write",
    revision: 0,
    state: empty(),
    owner: hash("alice"),
  });
  assert.equal(r.revision, 1);
  r = await kitchen({
    action: "profile",
    owner: hash("alice"),
    nickname: "小陶",
    avatarFile: "",
  });
  assert.equal(r.profile.nickname, "小陶");
  await kitchen({
    action: "write",
    revision: 1,
    state: empty(),
    owner: hash("alice"),
  });
  assert.equal((await kitchen({ action: "read" })).profile.nickname, "小陶");
  console.log("✓ 保存厨房不覆盖头像昵称");
  openid = "bob";
  r = await kitchen({ action: "read", owner: hash("alice") });
  assert.equal(r.state, null);
  assert.equal(r.owner, hash("bob"));
  r = await kitchen({
    action: "write",
    revision: 0,
    state: empty(),
    owner: hash("alice"),
  });
  assert.ok(r.error);
  console.log("✓ 伪造 owner 无法读取或改写其他厨房");
  r = await kitchen({
    action: "profile",
    owner: hash("bob"),
    nickname: "B",
    avatarFile: "cloud://env/avatars/" + hash("alice") + "/a.jpg",
  });
  assert.ok(r.error);
  console.log("✓ 拒绝盗用其他账号头像文件");
  openid = "alice";
  const recipe = {
    id: "r1",
    coverFile: "cloud://env/covers/" + hash("alice") + "/cover.jpg",
    stepImages: [
      { coverFile: "cloud://env/covers/" + hash("alice") + "/step.jpg" },
    ],
    title: "鸡蛋",
    minutes: 10,
    calories: 100,
    // Omitted servings must default to one on the server.
    difficulty: "简单",
    tags: [],
    ingredients: [{ name: "鸡蛋", quantity: 1, unit: "个" }, { name: "盐", quantity: 0, unit: "适量", isSeasoning: true }],
    steps: ["煎熟"],
    author: "冒用名",
    authorId: "bob",
  };
  assert.ok(!(await community({ action: "checkRecipe", recipe: { ...recipe, coverFile: "" } })).error);
  assert.ok((await community({ action: "checkRecipe", recipe: { ...recipe, coverFile: "", coverLocal: "tmp/photo.jpg" } })).error);
  assert.ok((await community({ action: "checkRecipe", recipe: { ...recipe, coverFile: "https://invalid/photo.jpg" } })).error);
  console.log("✓ 默认插画可审核，未上传和非法封面仍被拒绝");
  r = await community({ action: "publish", recipe });
  assert.equal(r.pending, false);
  assert.ok(r.id);
  const id = r.id;
  const firstPublishedAt = records.get("zdyp_public_recipes/" + id).publishedAt;
  orderCalls.length = 0;
  await community({ action: "list", sort: "popular" });
  assert.deepEqual(orderCalls, [["collectionCount", "desc"], ["publishedAt", "desc"], ["_id", "desc"]]);
  orderCalls.length = 0;
  await community({ action: "list", sort: "latest" });
  assert.deepEqual(orderCalls, [["publishedAt", "desc"], ["_id", "desc"]]);
  assert.equal(records.get("zdyp_public_recipes/" + id).recipe.servings, 1);
  assert.equal(records.get("zdyp_public_recipes/" + id).recipe.ingredients[1].quantity, 0);
  assert.equal(records.get("zdyp_public_recipes/" + id).recipe.ingredients[1].isSeasoning, true);
  assert.equal(records.get("zdyp_public_recipes/" + id).author.nickname, "小陶");
  console.log("✓ 发布作者从服务器资料读取，忽略伪造作者");
  assert.equal((await community({ action: "list" })).recipes.length, 1);
  records.get("zdyp_public_recipes/" + id).status = "pending";
  assert.ok((await community({ action: "get", id })).error);
  console.log("✓ 未审核分享链接不可读取");
  records.get("zdyp_public_recipes/" + id).status = "approved";
  openid = "bob";
  r = await community({ action: "get", id });
  assert.equal(r.recipe.author, "小陶");
  assert.equal(r.recipe.authorId, hash("public|alice"));
  assert.ok(!JSON.stringify(r).includes('"owner"'));
  console.log("✓ 公开链接保留作者标识，不返回私有身份");
  assert.equal(r.recipe.isOwner, false);
  let saved = await community({ action: "collect", recipeId: id });
  assert.equal(saved.collectionCount, 1);
  saved = await community({ action: "collect", recipeId: id });
  assert.equal(saved.collectionCount, 1);
  openid = "alice";
  assert((await community({ action: "collect", recipeId: id })).error);
  assert.equal((await community({ action: "get", id })).recipe.isOwner, true);
  await community({ action: "publish", recipe });
  assert.equal(records.get("zdyp_public_recipes/" + id).publishedAt, firstPublishedAt);
  assert.equal(
    (await community({ action: "get", id })).recipe.collectionCount,
    1,
  );
  openid = "bob";
  console.log("✓ 作者识别、收藏去重与重新发布后统计保留");

  await kitchen({
    action: "profile",
    owner: hash("bob"),
    nickname: "小乙",
    avatarFile: "",
  });
  const comment = {
    action: "comment",
    recipeId: id,
    text: "这道菜好吃",
    requestId: "retry-1",
    nickname: "冒名",
  };
  const posted = await community(comment);
  assert.ok(posted.id);
  await community(comment);
  const comments = await community({ action: "comments", recipeId: id });
  assert.equal(comments.comments.length, 1);
  assert.equal(comments.comments[0].nickname, "小乙");
  assert.equal(comments.comments[0].mine, true);
  assert.ok(!JSON.stringify(comments).includes('"owner"'));
  console.log("✓ 评论绑定真实作者，重试不重复，列表不泄露身份");
  assert.ok((await community({ ...comment, text: " " })).error);
  assert.ok((await community({ ...comment, text: "字".repeat(501) })).error);
  records.get("zdyp_public_recipes/" + id).status = "pending";
  assert.ok((await community({ ...comment, requestId: "retry-2" })).error);
  assert.ok((await community({ action: "comments", recipeId: id })).error);
  console.log("✓ 拒绝空评论、超长评论及非公开食谱评论访问");
  openid = "alice";
  assert.ok((await community({ action: "publish", recipe: { ...recipe, adapted: true } })).error);
  records.get("zdyp_public_recipes/" + id).status = "approved";
  const account = records.get("zdyp_kitchens/" + hash("alice"));
  account.state.recipes = [{ ...recipe, servings: 1, author: "我的家常" }];
  records.set("zdyp_kitchens/" + hash("bob"), { state: { ...empty(), recipes: [{ ...recipe, id: "saved-copy", mine: true }] } });
  const savedCopy = JSON.stringify(records.get("zdyp_kitchens/" + hash("bob")));
  const deletion = await kitchen({ action: "write", revision: account.revision, owner: hash("alice"), state: empty() });
  assert.ok(!deletion.error);
  assert.equal(records.get("zdyp_public_recipes/" + id).status, "withdrawn");
  assert.equal((await community({ action: "list" })).recipes.length, 0);
  openid = "bob";
  assert.ok((await community({ action: "get", id })).error);
  assert.equal(JSON.stringify(records.get("zdyp_kitchens/" + hash("bob"))), savedCopy);
  assert.equal((await community({ action: "sourceStatus", id })).status, "withdrawn");
  records.get("zdyp_public_recipes/" + id).withdrawnFrom = "rejected";
  assert.equal((await community({ action: "sourceStatus", id })).status, "restricted");
  console.log("✓ 删除原作同步撤下广场，不改动他人收藏副本");
  openid = "";
  assert.ok((await kitchen({ action: "read" })).error);
  assert.ok((await community({ action: "list" })).error);
  console.log("✓ 缺失微信身份的请求被拒绝");
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

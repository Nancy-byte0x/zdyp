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
            : p === "./recipe-input" ? require("../cloudfunctions/"+name+"/recipe-input")
            : p === "./review-files" ? require("../cloudfunctions/"+name+"/review-files")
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
  const before=JSON.stringify([...records]);
  for(const action of ["publish","list","get","collect","commentAdd","comments","sourceStatus","bookCreate","bookGet","bookProcess","bookDelete","bookList","bookClose"]){
   const result=await community({action,recipe,id:"legacy",owner:"alice"});assert(result.error&&result.error.includes("个人版"),action);
  }
  assert.equal(JSON.stringify([...records]),before);
  console.log("✓ 个人版拒绝旧客户端全部公开/评论/食谱本路径，保留历史记录");
})().catch(e=>{console.error(e);process.exitCode=1;});

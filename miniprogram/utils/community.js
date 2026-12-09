const config = require("../config"),
  store = require("./store");
async function list(options = {}) {
  if (!config.cloudEnv)
    return {
      local: true,
      recipes: store.read().recipes.filter((r) => r.author !== "我的家常"),
    };
  const res = await require("./cloud").callFunction({
    name: "community",
    data: { action: "list", limit: 12, thumbnails: true, ...options },
  });
  if (!res.result || res.result.error) throw Error(res.result&&res.result.error||"发布暂时失败");
  if(res.result.securityPolicy!=="strict-v1")throw Error("企业版分享服务尚未更新");
  return {
    local: false,
    recipes: res.result.recipes,
    hasMore: res.result.hasMore,
    nextOffset:res.result.nextOffset,
  };
}
async function get(id) {
  const res = await require("./cloud").callFunction({
    name: "community",
    data: { action: "get", id },
  });
  if (!res.result || res.result.error)
    throw Error((res.result && res.result.error) || "食谱暂不可用");
  if(res.result.securityPolicy!=="strict-v1")throw Error("企业版公开食谱服务尚未更新");
  return res.result.recipe;
}
async function publish(recipe) {
  await require("./sync").sync();
  if(require("./sync").info().kind!=="synced")throw Error("请先完成同步，再分享到广场");
  if (recipe.originAuthor || recipe.publicId || recipe.adapted)
    throw Error("收藏及改编食谱仅供私人使用，不能发布到广场");
  const account = require("./auth").info();
  if (!account.loggedIn || !account.profile || !account.profile.nickname) {
    wx.switchTab({ url: "/pages/account/account" });
    throw Error("请先登录并填写厨房昵称");
  }
  if (!config.cloudEnv) throw Error("请先配置云环境，才能发布到线上广场。");
  const res = await require("./cloud").callFunction({
    name: "community",
    data: { action: "publish", recipe },
  });
  if (!res.result || res.result.error) throw Error(res.result&&res.result.error||"发布暂时失败");
  if(res.result.securityPolicy!=="strict-v1")throw Error("企业版分享服务尚未更新");
  return res.result;
}
async function commentCall(action, data) {
  const res = await require("./cloud").callFunction({
    name: "community",
    data: { action, ...data },
  });
  if (!res.result || res.result.error)
    throw Error((res.result && res.result.error) || "评论暂时不可用");
  if(["comments","comment","collect","sourceStatus"].includes(action)&&res.result.securityPolicy!=="strict-v1")throw Error("企业版分享审核服务尚未更新");
  return res.result;
}
const comments = (recipeId) => commentCall("comments", { recipeId });
const comment = (recipeId, text, requestId) =>
  commentCall("comment", { recipeId, text, requestId });
async function collect(recipe) {
  if (recipe.isOwner) throw Error("这是你发布的食谱");
  const full = await get(recipe.publicId || recipe.id);
  const result = await commentCall("collect", {
    recipeId: recipe.publicId || recipe.id,
  });
  store.collect({ ...(result.recipe||full), collectionCount: result.collectionCount });
  return result;
}
const checkRecipe = async recipe => {const r=await commentCall("checkRecipe",{recipe});if(r.securityPolicy!=="strict-v1")throw Error("内容审核服务尚未更新");return r;};
const adminStatus = () => commentCall("adminStatus", {});
const reviewList = () => commentCall("reviewList", {});
const reviewDecision = (id, contentHash, status) =>
  commentCall("reviewDecision", { id, contentHash, status });
module.exports = {
  sourceStatus: (id) => commentCall("sourceStatus", { id }),
  list,
  get,
  publish,
  comments,
  comment,
  collect,
  myReviews: () => commentCall("myReviews", {}),
  myReview: id => commentCall("myReview", {id}),
  withdrawReview: id => commentCall("withdrawReview", {id}),
  checkRecipe,
  adminStatus,
  reviewList,
  reviewDecision,
};

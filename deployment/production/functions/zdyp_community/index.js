const cloud = require("./cloud");
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const moderation = require("./moderation");
const {validate}=require('./recipe-input');
exports.main = async (event = {}) => {
  try {
    const { OPENID } = cloud.getWXContext();
    if (!OPENID) return { error: "请从已登录的小程序访问" };
    if (["adminStatus", "reviewList", "reviewDecision"].includes(event.action))
      return await moderation.admin(cloud, db, OPENID, event);
    if (["myReviews","myReview","withdrawReview"].includes(event.action))return await require('./review-drafts').handle(cloud,db,OPENID,event);
    if (event.action === "checkRecipe") {
      const recipe=validate(event.recipe);
      const owner=require('crypto').createHash('sha256').update(OPENID).digest('hex');
      let kitchen;try{kitchen=(await db.collection('zdyp_kitchens').doc(owner).get()).data;}catch(e){if(!/not exist|not found|不存在/i.test(e.message||''))throw e;}
      const previous=kitchen&&kitchen.state&&(kitchen.state.recipes||[]).find(r=>r.id===recipe.id);
      recipe.originAuthor=previous&&previous.originAuthor||await require('./review-files').sourceAuthor(db,OPENID,recipe);
      recipe.adapted=!!recipe.originAuthor&&(!previous||moderation.digest(previous)!==moderation.digest(recipe)||previous.adapted);
      const result=await moderation.assess(cloud, db, OPENID, recipe,{authorizedFiles:await require('./review-files').authorized(db,OPENID,recipe)});
      return {...result,recipe,securityPolicy:'strict-v1'};
    }
    if(["bookCreate","bookList","bookClose","bookDelete","bookProcess","bookGet"].includes(event.action))return {...await require('./books').handle(cloud,db,OPENID,event),securityPolicy:'strict-v1'};
    return {...await require('./social').handle(cloud,db,OPENID,event),securityPolicy:'strict-v1'};
  } catch (e) {
    console.error("community", e);
    return { error: e.message || "内容校验暂时失败，请重试" };
  }
};

const businessHandler = exports.main;
exports.main = event => cloud.invoke(businessHandler, event, "community");

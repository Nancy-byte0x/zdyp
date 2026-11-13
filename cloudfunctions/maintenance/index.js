const cloud=require("wx-server-sdk"),crypto=require("crypto");
cloud.init({env:cloud.DYNAMIC_CURRENT_ENV});
exports.main=async event=>{
 const {OPENID}=cloud.getWXContext();
 if(!OPENID)throw Error("请先登录");
 return require("./migration").run(cloud.database(),crypto.createHash("sha256").update(OPENID).digest("hex"),event);
};

const defaults = {development:{cloudEnv:"",provider:"wechat",ready:false},production:{cloudEnv:"",provider:"cloudbase",ready:false,loginUrl:""}};
let local = {};
try { local = require("./settings.local.js"); } catch (error) { if (!/not.*(?:found|exist)|cannot find|module [^\n]*settings\.local\.js[^\n]* is not defined|未定义|不存在/i.test(error.message || "")) throw error; }
module.exports = {development:{...defaults.development,...local.development},production:{...defaults.production,...local.production}};

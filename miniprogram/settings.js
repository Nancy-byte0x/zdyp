const defaults = {development:{cloudEnv:"",provider:"wechat",ready:false},production:{cloudEnv:"",provider:"cloudbase",ready:false,loginUrl:""}};
let local = {};
try { local = require("./settings.local.json"); } catch (error) { if (!/not.*(?:found|exist)|cannot find|未定义|不存在/i.test(error.message || "")) throw error; }
module.exports = {development:{...defaults.development,...local.development},production:{...defaults.production,...local.production}};

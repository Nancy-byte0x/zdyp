let local = {};
try {local = require('./settings.local.json');} catch (error) {if (!/not.*(?:found|exist)|cannot find/i.test(error.message || '')) throw error;}
module.exports = {cloudEnv:process.env.CLOUDBASE_ENV_ID || local.cloudEnv || '',appId:process.env.WX_APP_ID || local.appId || ''};

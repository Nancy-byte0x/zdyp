let local={};try{local=require('./settings.local.json');}catch(e){if(!/not.*(?:found|exist)|cannot find/i.test(e.message||''))throw e;}
module.exports={cloudEnv:process.env.CLOUDBASE_ENV_ID||local.cloudEnv||'',appId:process.env.WX_APP_ID||local.appId||'',bridgeUrl:process.env.WX_SECURITY_BRIDGE_URL||local.bridgeUrl||'',bridgeKey:process.env.WX_SECURITY_BRIDGE_KEY||local.bridgeKey||''};

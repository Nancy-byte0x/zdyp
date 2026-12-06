const https = require('https');
const {cloudEnv: ENV, appId: APPID} = require('./settings');
const crypto = require('crypto');
// App identity is fixed server-side, never trusted from request data.
const identityFor = (openid) => 'zdyp_' + crypto.createHash('sha256').update(APPID + ':' + openid).digest('base64url').slice(0,27);
function exchange(code, secret) {
  const query = new URLSearchParams({ appid: APPID, secret, js_code: code, grant_type: 'authorization_code' });
  return new Promise((resolve, reject) => {
    const request = https.get('https://api.weixin.qq.com/sns/jscode2session?' + query, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        body += chunk;
        if (body.length > 16384) request.destroy(new Error('response too large'));
      });
      response.on('error', reject);
      response.on('end', () => {
        try {
          const data = JSON.parse(body);
          if (response.statusCode !== 200 || data.errcode || typeof data.openid !== 'string' || !/^[\w-]{4,32}$/.test(data.openid))
            return reject(Object.assign(new Error('invalid WeChat session'), {wechatCode: Number.isInteger(data.errcode) ? data.errcode : 0}));
          resolve(data.openid);
        } catch (_) { reject(new Error('invalid WeChat response')); }
      });
    });
    request.setTimeout(10000, () => request.destroy(new Error('timeout')));
    request.on('error', reject);
  });
}
function createHandler({ getSecret, sign, verify = exchange }) {
  return async (event = {}) => {
    const reply = (statusCode, data) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(data) });
    if (event.httpMethod !== 'POST') return reply(405, { error: 'METHOD_NOT_ALLOWED' });
    let input;
    try {
      const body = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body;
      if (typeof body !== 'string' || body.length > 2048) throw Error();
      input = JSON.parse(body);
      if (typeof input.code !== 'string' || !/^[a-zA-Z0-9_-]{1,256}$/.test(input.code)) throw Error();
    } catch (_) { return reply(400, { error: 'INVALID_CODE' }); }
    const secret = getSecret();
    if (!secret) return reply(503, { error: 'LOGIN_NOT_CONFIGURED' });
    let stage = 'WECHAT_SESSION';
    try {
      const openid = await verify(input.code, secret);
      stage = 'TICKET_SIGNING';
      const ticket = await sign(openid);
      return reply(200, { ticket });
    } catch (error) {
      // Never log the code, AppSecret, signing key, ticket or session_key.
      return reply(502, { error: 'LOGIN_FAILED', stage, wechatCode: Number.isInteger(error.wechatCode) ? error.wechatCode : undefined, message: '登录未完成，请重新登录后重试' });
    }
  };
}
let app;
exports.main = createHandler({
  getSecret: () => ENV && APPID ? process.env.WX_APP_SECRET : undefined,
  sign: async (openid) => {
    if (!app) {
      const credentials = require('./tcb_custom_login.json');
      if (credentials.env_id !== ENV) throw Error('wrong signing environment');
      app = require('@cloudbase/node-sdk').init({ env: ENV, credentials });
    }
    const identity = identityFor(openid);
    // Private server-only mapping needed by WeChat content security checks.
    const result = await app.database().collection('zdyp_identities').doc(identity).set({appId:APPID,openid});
    if (result && result.code) throw Error('IDENTITY_MAPPING_FAILED');
    return app.auth().createTicket(identity);
  },
});
exports.createHandler = createHandler;

exports.identityFor = identityFor;

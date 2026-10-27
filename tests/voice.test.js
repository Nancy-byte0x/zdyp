const assert = require("assert"),
  vm = require("vm"),
  fs = require("fs");
function setup(withTimers = false) {
  const timers = new Map();
  let timerId = 0;
  let auth,
    starts = 0,
    stops = 0;
  const texts = [],
    states = [],
    phases = [],
    errors = [];
  const manager = {
    start: () => {
      starts++;
      manager.onStart();
    },
    stop: () => stops++,
  };
  const ctx = {
    module: { exports: {} },
    require: () => ({ voiceEnabled: true }),
    requirePlugin: () => ({ getRecordRecognitionManager: () => manager }),
    wx: { authorize: (o) => (auth = o) },
  };
  if (withTimers) {
    ctx.setTimeout = fn => { timers.set(++timerId, fn); return timerId; };
    ctx.clearTimeout = id => timers.delete(id);
  }
  vm.runInNewContext(
    fs.readFileSync(require.resolve("../miniprogram/utils/voice"), "utf8"),
    ctx,
  );
  const v = ctx.module.exports.create(
    (x) => texts.push(x),
    (x, phase) => {
      states.push(x);
      phases.push(phase);
    },
    (x) => errors.push(x),
  );
  return {
    v,
    timers,
    create: ctx.module.exports.create,
    manager,
    texts,
    phases,
    states,
    errors,
    get auth() {
      return auth;
    },
    get starts() {
      return starts;
    },
    get stops() {
      return stops;
    },
  };
}
let n = 0;
function test(name, fn) {
  fn();
  n++;
  console.log("✓ " + name);
}
test("授权完成前不录音，重复点击只启动一次", () => {
  const f = setup();
  f.v.start();
  f.v.start();
  assert.equal(f.starts, 0);
  f.auth.success();
  f.v.start();
  assert.equal(f.starts, 1);
});
test("识别完成只回填一次最终文字", () => {
  const f = setup();
  f.v.start();
  f.auth.success();
  f.manager.onStop({ result: "两个鸡蛋" });
  f.manager.onStop({ result: "重复结果" });
  assert.deepEqual(f.texts, ["两个鸡蛋"]);
  assert.equal(f.states.at(-1), false);
});
test("授权过程中离开页面不会延迟开始录音", () => {
  const f = setup();
  f.v.start();
  f.v.stop();
  f.auth.success();
  assert.equal(f.starts, 0);
});
test("销毁后忽略识别回调", () => {
  const f = setup();
  f.v.start();
  f.auth.success();
  const callback = f.manager.onStop;
  f.v.destroy();
  callback({ result: "离开后结果" });
  assert.equal(f.texts.length, 0);
});
test("拒绝授权提示重试，不启动麦克风", () => {
  const f = setup();
  f.v.start();
  f.auth.fail();
  assert.equal(f.starts, 0);
  assert.equal(f.errors.length, 1);
  f.v.start();
  f.auth.success();
  assert.equal(f.starts, 1);
});
test("空识别结果不保存虚构内容", () => {
  const f = setup();
  f.v.start();
  f.auth.success();
  f.manager.onStop({ result: " " });
  assert.equal(f.texts.length, 0);
  assert.equal(f.errors.length, 1);
});
test("插件停止抛错时退出录音状态并允许重试", () => {
  const f = setup();
  f.v.start();
  f.auth.success();
  f.manager.stop = () => {
    throw Error("stop failed");
  };
  f.v.stop();
  assert.equal(f.states.at(-1), false);
  assert.equal(f.errors.length, 1);
  f.v.start();
  f.auth.success();
  assert.equal(f.starts, 2);
});
test("录音状态依次为准备、录音、识别，重复结束不重复调用", () => {
  const f = setup();
  f.v.start();
  assert.equal(f.phases.at(-1), "preparing");
  f.auth.success();
  assert.equal(f.phases.at(-1), "listening");
  f.v.stop();
  f.v.stop();
  assert.equal(f.stops, 1);
  assert.equal(f.phases.at(-1), "processing");
  f.manager.onStop({ result: "鸡蛋" });
  assert.equal(f.phases.at(-1), "idle");
});
test('插件网络错误保留错误码并恢复空闲状态',()=>{const f=setup();f.v.start();f.auth.success();f.manager.onError({retcode:-30011,msg:'network unavailable'});assert(f.errors[0].includes('-30011'));assert.equal(f.phases.at(-1),'idle');});
test('销毁时同步停止回调也不能写回文字',()=>{const f=setup();f.v.start();f.auth.success();f.manager.stop=()=>f.manager.onStop({result:'不应写入'});f.v.destroy();assert.equal(f.texts.length,0);});
test("切换编辑页不停止已经结束的录音", () => {
  const f = setup(); f.v.start(); f.auth.success();
  f.manager.onStop({result: "鸡蛋"});
  const next = f.create(() => {}, () => {}, () => {});
  next.start(); f.auth.success();
  assert.equal(f.stops, 0); assert.equal(f.starts, 2);
});
test("隐藏再卸载只停止一次，旧回调完成前不启动新页录音", () => {
  const f = setup(); f.v.start(); f.auth.success(); f.v.stop(); f.v.destroy();
  assert.equal(f.stops, 1);
  const errors = [], texts = [];
  const next = f.create(x => texts.push(x), () => {}, x => errors.push(x));
  next.start(); assert.equal(f.starts, 1); assert.equal(errors.length, 1);
  f.manager.onStop({result: "旧页面结果"});
  assert.equal(f.texts.length, 0); assert.equal(texts.length, 0);
  next.start(); f.auth.success(); assert.equal(f.starts, 2);
  f.manager.onStop({result: "新菜谱"}); assert.deepEqual(texts, ["新菜谱"]);
});
test("插件录音错误后不追加停止指令，重试可正常回填", () => {
  const f = setup(); f.v.start(); f.auth.success();
  f.manager.onError({retcode: -30001, msg: "recorder error"});
  assert.equal(f.stops, 0); assert(f.errors[0].includes("-30001"));
  f.v.start(); f.auth.success(); f.manager.onStop({result: "西红柿炒蛋"});
  assert.deepEqual(f.texts, ["西红柿炒蛋"]);
});
test("同步开始回调正确清除启动超时，录音不会被误停", () => {
  const f = setup(true); f.v.start(); f.auth.success();
  assert.equal(f.timers.size, 0);
  f.v.stop(); assert.equal(f.timers.size, 1);
  f.manager.onStop({result: "做法"}); assert.equal(f.timers.size, 0);
});
test("卸载后停止回调丢失，超时释放且旧回调不污染新页", () => {
  const f=setup(true); f.v.start(); f.auth.success(); f.v.stop();
  const oldCallback=f.manager.onStop; f.v.destroy();
  assert.equal(f.stops,1); assert.equal(f.timers.size,1);
  const results=[], next=f.create(x=>results.push(x),()=>{},()=>{});
  next.start(); assert.equal(f.starts,1);
  [...f.timers.values()][0]();
  next.start(); f.auth.success(); assert.equal(f.starts,2);
  oldCallback({result:"旧结果"}); assert.equal(results.length,0);
  f.manager.onStop({result:"新结果"}); assert.deepEqual(results,["新结果"]);
});
test("卸载后正常停止回调及时清除恢复计时器", () => {
  const f=setup(true);f.v.start();f.auth.success();f.v.destroy();
  assert.equal(f.timers.size,1);f.manager.onStop({result:""});assert.equal(f.timers.size,0);
});
console.log(n + " voice tests passed");

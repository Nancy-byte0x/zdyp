const assert = require("assert");
const steps = require("../miniprogram/utils/steps");
const rows = steps.rows(
  ["切菜", "下锅", "装盘"],
  [{ coverFile: "cloud://cut" }, {}, { coverFile: "cloud://plate" }],
);
const next = steps.reconcile(rows, ["装盘", "切菜", "新步骤"]);
assert.equal(next[0].coverFile, "cloud://plate");
assert.equal(next[1].coverFile, "cloud://cut");
assert.equal(next[2].coverFile, "");
console.log("✓ 语音重新整理或重排只为相同文字保留配图，插入步骤不串图");
const edited = rows.map((r) =>
  r.key === rows[0].key ? { ...r, text: "切成小块" } : r,
);
assert.equal(edited[0].coverFile, "cloud://cut");
const removed = edited.filter((r) => r.key !== rows[1].key);
assert.equal(removed[1].coverFile, "cloud://plate");
console.log("✓ 编辑文字和删除步骤时图片跟随原步骤");
const media = require("../miniprogram/utils/media");
const view = media.view({
  steps: ["切菜", "下锅"],
  stepImages: [{ coverLocal: "/photo" }],
  coverLocal: "/cover",
});
assert.equal(view.stepViews[0].text, "切菜");
assert.equal(view.stepViews[0].imageSrc, "/photo");
assert.equal(view.stepViews[1].imageSrc, "");
const old = media.view({ steps: ["旧版做法"] });
assert.equal(old.stepViews[0].text, "旧版做法");
assert.equal(old.stepViews[0].imageSrc, "");
console.log("✓ 详情文字和图片同组展示，兼容没有步骤图片的旧食谱");

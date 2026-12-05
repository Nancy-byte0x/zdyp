const assert = require("assert");
global.wx = {getStorageSync(){},setStorageSync(){}};
const parser = require("../miniprogram/utils/parser");
for (const text of [
 "做法：1、洗菜，2、切菜，3、炒熟，4、出锅",
 "第一步洗菜，第二步切菜，第三步炒熟，第四步出锅",
 "做法：一、洗菜。二、切菜。三、炒熟。四、出锅",
]) assert.deepStrictEqual(parser.recipe(text).steps, ["洗菜","切菜","炒熟","出锅"]);
assert(!parser.recipe("食材：鸡蛋2个，牛奶250毫升").steps.length);
console.log("✓ 数字、中文编号四步拆分及数量不误拆通过");

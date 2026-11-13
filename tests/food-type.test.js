const assert=require("assert"),{classify,tags}=require("../miniprogram/utils/food-type");
for(const [ingredients,steps,expected] of [
 [["黄牛肉"],[],"荤菜"],[["鲈鱼"],[],"荤菜"],[["牛腩"],[],"荤菜"],[["番茄","鸡蛋"],[],"荤菜"],
 [["番茄"],["打入两个鸡蛋"],"荤菜"],[[],["把鲈鱼蒸熟"],"荤菜"],
 [["豆腐"],["不放肉，也可以加鸡蛋"],"素菜"],[["鸡蛋果","鱼腥草","肉桂","牛肉番茄","奶酪"],[],"素菜"],
 [["青菜","猪油"],[],"荤菜"],[["青菜","鸡汤"],[],"荤菜"],[["虾皮"],[],"荤菜"],[[],[],""]
])assert.equal(classify({title:"鱼香肉丝",ingredients:ingredients.map(name=>({name})),steps}),expected);
assert.equal(classify({ingredients:[],stepsText:"把鲈鱼蒸熟"}),"荤菜");
assert.deepEqual(tags({ingredients:[{name:"黄牛肉"}],tags:["素菜","快手菜"]}),["荤菜","快手菜"]);
console.log("荤素判定：主辅料、步骤、否定与可选、例外词及旧标签通过");

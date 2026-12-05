const d = require("./domain");
const digits = {
  零: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};
function number(s) {
  if (s === "半") return 0.5;
  if (/^\d/.test(s)) return Number(s);
  let result = 0,
    part = 0;
  for (const c of s) {
    if (c === "十" || c === "百" || c === "千") {
      result += (part || 1) * { 十: 10, 百: 100, 千: 1000 }[c];
      part = 0;
    } else part = digits[c] || 0;
  }
  return result + part;
}

const amount = "([0-9]+(?:\\.[0-9]+)?|[零一二两三四五六七八九十百千半]+)";
const units = "(千克|公斤|毫升|kg|ml|克|斤|升|g|L|个|颗|瓣|把|根|盒|袋|块|瓶|罐|包|条|棵|头|只|枚|穗|株|朵)";
function ingredients(text) {
  const cleaned = text
    .replace(/(?:食材|材料|配料)[：:]/g, "")
    .replace(/(?:我买了|买了|需要|准备|加入|放入|买|冰箱里有|冰箱有)/g, "")
    .replace(/和(?=[0-9零一二两三四五六七八九十百千半])/g, "，");
  const out = [];
  const convertedMilk = new Set();
  const add = (name, value, u) => {
    let quantity = number(value);
    name = d.name(name.replace(/^(和|以及|的)/, ""));
    if (u === "瓶" && /牛奶/.test(name)) {
      quantity *= 250;
      u = "ml";
      convertedMilk.add(name);
    }
    if (u === "斤") {
      quantity *= 500;
      u = "g";
    }
    u = d.foodUnit(name,u);
    if (quantity > 0)
      out.push({
        name: d.name(name.replace(/^(和|以及|的)/, "")),
        quantity,
        unit: d.unit(u),
      });
  };
  for (const part of cleaned
    .split(/[，,、。；;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    const reversed = new RegExp(
      "^" + amount + "\\s*" + units + "\\s*的?([\\u4e00-\\u9fa5a-zA-Z]{1,12})$",
    ).exec(part);
    if (reversed) {
      add(reversed[3], reversed[1], reversed[2]);
      continue;
    }
    const bare = new RegExp("^"+amount+"([^0-9]+)$").exec(part);
    const tail = new RegExp("^([^0-9]+?)"+amount+"$").exec(part);
    if (bare && d.foodUnit(bare[2],"")) { add(bare[2],bare[1],""); continue; }
    if (tail && d.foodUnit(tail[1],"")) { add(tail[1],tail[2],""); continue; }
    const forward = new RegExp(
      "([\\u4e00-\\u9fa5a-zA-Z]{1,12}?)\\s*" + amount + "\\s*" + units,
      "g",
    );
    let match;
    while ((match = forward.exec(part)) !== null)
      add(match[1], match[2], match[3]);
  }
  return d.aggregate(out).map((i) => convertedMilk.has(i.name) && i.unit === "ml"
    ? { ...i, conversionNote: "牛奶已按每瓶250ml换算，请按包装实际容量核对并修改总量。" }
    : i);
}
function recipe(text) {
  // Normalize explicit step labels before connective splitting. Require a
  // delimiter or 第…步 so ingredient quantities such as 2个 remain intact.
  const normalized = text.trim().replace(/(?:第\s*([一二三四五六七八九十]|\d{1,2})\s*步[：:、.．]?|(?:^|[\s，,。；;：:])([一二三四五六七八九十]|\d{1,2})[、.．：:](?!\d))/g,
    (_, explicit, numbered) => "\n第" + (explicit || numbered) + "步：");
  const titleMatch = normalized.match(/(?:菜名|名称)(?:叫做|叫|是|为)?[：:]?\s*([^，,。；;\n：:]+)/) ||
    normalized.match(/(?:今天(?:我们|我)?(?:来|要|想)?做|我(?:要|想|来)?做|做一道|这道菜叫(?:做)?)([^，,。；;\n：:]+)/);
  const head = normalized.split(/[，,。；;\n：:]/)[0];
  let title = titleMatch ? titleMatch[1] : "";
  // A short dish-like opening also works without saying “菜名”.
  if (!title && head.length <= 20 && /[炒煎蒸炖煮烤拌焖汤面饭粥羹饼]/.test(head) &&
      !/^(先|首先|然后|再|接着|最后|把|将|加入|放入|准备|食材|调料|做法|步骤)/.test(head) &&
      !/[0-9一二两三四五六七八九十]+(?:克|个|勺|毫升)/.test(head)) title = head;
  title = title.split(/(?:首先|然后|接着|做法|步骤|需要|食材|先把|先将)/)[0].trim();
  if (title.length > 30) title = "";
  const marker = /第(?:[一二三四五六七八九十]|\d{1,2})步：|(?:做法|步骤)(?:是)?[：:]?\s*|(?:首先|先|然后|接着|随后|最后)(?=\s*[\u4e00-\u9fa5])/.exec(normalized);
  let section = marker ? normalized.slice(marker.index + (/^(做法|步骤)/.test(marker[0]) ? marker[0].length : 0)) : "";
  if (!marker) {
    // Plain instructions after the title, or a recording containing instructions only.
    const action = /(?:^|[，,。；;\n])\s*(?=(?:把|将|加入|放入|倒入|切|洗|翻炒|搅拌|煮|蒸|煎|炒))/g;
    const match = action.exec(normalized);
    if (match) section = normalized.slice(match.index + match[0].length);
  }
  const before = section ? normalized.slice(0, normalized.length - section.length) : normalized;
  const steps = section
    .split(/[。；;\n]+|第(?:[一二三四五六七八九十]|\d{1,2})步：|(?:然后|接着|随后|最后)|再(?!次)/)
    .map((x) => x.replace(/^[\s，,、]*(?:首先|先)?\s*(?:\d+[、.．]\s*)?/, "").replace(/[，,\s]+$/, ""))
    .filter(Boolean);
  const items = ingredients(before);
  const spices = require("./seasonings").detect(normalized, items);
  return { title, ingredients: [...items, ...spices], steps };
}
module.exports = { ingredients, recipe, number };

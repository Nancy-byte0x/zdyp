function text(value, max, required = true) {
  if (
    typeof value !== "string" ||
    value.length > max ||
    (required && !value.trim())
  )
    throw Error("文本格式不正确");
  return value.trim();
}
function number(value, min, max) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < min ||
    value > max
  )
    throw Error("数值超出范围");
  return value;
}
function validate(r) {
  if (
    !r ||
    !Array.isArray(r.ingredients) ||
    !r.ingredients.length ||
    r.ingredients.length > 30 ||
    !Array.isArray(r.steps) ||
    !r.steps.length ||
    r.steps.length > 40 ||
    !Array.isArray(r.tags) ||
    r.tags.length > 8
  )
    throw Error("食谱内容不完整");
  if (!["简单", "进阶", "挑战"].includes(r.difficulty))
    throw Error("难度不正确");
  r = { ...r, servings: r.servings == null ? 1 : r.servings };
  if (!Number.isInteger(r.servings)) throw Error("份数须为整数");
  if (r.coverLocal || (r.coverFile &&
    (typeof r.coverFile !== "string" || !r.coverFile.startsWith("cloud://"))))
    throw Error("封面尚未上传或格式不正确");
  if (
    r.stepImages &&
    (!Array.isArray(r.stepImages) ||
      r.stepImages.length !== r.steps.length ||
      r.stepImages.some(
        (i) =>
          !i ||
          i.coverLocal ||
          (i.coverFile &&
            (typeof i.coverFile !== "string" ||
              !i.coverFile.startsWith("cloud://"))),
      ))
  )
    throw Error("步骤图片未上传或格式不正确");
  return {
    dismissedAutoTags:Array.isArray(r.dismissedAutoTags)?r.dismissedAutoTags.filter(x=>typeof x==='string'&&x.length<=20).slice(0,8):[],
    id:typeof r.id==="string"?text(r.id,100):"",
    originAuthor:r.originAuthor?{
      nickname:text(r.originAuthor.nickname||'原作者',24),publicId:text(r.originAuthor.publicId||'',100,false),
      avatarFile:typeof r.originAuthor.avatarFile==='string'&&r.originAuthor.avatarFile.startsWith('cloud://')?text(r.originAuthor.avatarFile,600):'',
    }:null,adapted:!!r.adapted,
    stepImages: r.steps.map((_, i) => ({
      coverFile:
        (r.stepImages && r.stepImages[i] && r.stepImages[i].coverFile) || "",
    })),
    coverFile: r.coverFile ? text(r.coverFile, 600) : "",
    calorieMode: r.calorieMode || "manual",
    calorieComplete: r.calorieComplete !== false,
    title: text(r.title, 100),
    subtitle: text(r.subtitle || "", 100, false),
    minutes: number(r.minutes, 1, 1440),
    calories: number(r.calories, 0, 10000),
    servings: number(r.servings, 1, 20),
    difficulty: r.difficulty,
    tags: r.tags.map((t) => text(t, 20)),
    ingredients: r.ingredients.map((i) => ({
      name: text(i.name, 20),
      ...(["main","extra","seasoning"].includes(i.role)?{role:i.role}:{}),
      isSeasoning: i.isSeasoning === true,
      quantity: number(i.quantity, (i.isSeasoning === true || ["extra","seasoning"].includes(i.role)) && i.unit === "适量" ? 0 : 0.001, 100000),
      unit: text(i.unit, 6),
      grams: Number(i.grams) || 0,
      nutritionId:
        typeof i.nutritionId === "string" ? i.nutritionId.slice(0, 50) : "",
    })),
    steps: r.steps.map((x) => text(x, 2000)),
    note: text(r.note || "", 1000, false),
    art: ["rice", "noodles", "broccoli", "soup"].includes(r.art)
      ? r.art
      : "rice",
  };
}
module.exports={validate};

module.exports = [
  {
    id: "quick",
    name: "快手菜",
    field: "minutes",
    op: "lte",
    value: 20,
  },
  {
    id: "solo",
    enabled: false,
    name: "一人食",
    field: "servings",
    op: "eq",
    value: 1,
  },
  {
    id: "easy",
    name: "新手友好",
    field: "difficulty",
    op: "eq",
    value: "简单",
  },
  {
    id: "few",
    name: "少食材",
    field: "ingredientCount",
    op: "lte",
    value: 5,
  },
  {
    id: "light",
    name: "轻食",
    field: "calories",
    op: "lte",
    value: 400,
  },
  {
    id: "steam",
    name: "清蒸",
    keywords: ["蒸"],
  },
  {
    id: "soup",
    name: "汤羹",
    keywords: ["汤", "羹"],
  },
  {
    id: "noodles",
    name: "面食",
    keywords: ["面条", "面粉", "面食", "饺子"],
  },
  {
    id: "rice",
    name: "米饭搭档",
    keywords: ["炒", "焖", "炖"],
  },
  {
    id: "bake",
    name: "烘焙",
    keywords: ["烤箱", "烘焙"],
  },
];

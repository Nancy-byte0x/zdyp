module.exports = [
  {
    "id": "foodType",
    "name": "荤素",
    "options": [
      {
        "id": "meat",
        "name": "荤菜",
        "kind": "tags",
        "values": [
          "荤菜"
        ]
      },
      {
        "id": "vegetable",
        "name": "素菜",
        "kind": "tags",
        "values": [
          "素菜"
        ]
      }
    ],
    "type": "recipeFilter",
    "enabled": true,
    "order": 0,
    "filterLayoutVersion": 2
  },
  {
    "id": "stock",
    "name": "冰箱食材",
    "options": [
      {
        "id": "ready",
        "name": "能做",
        "kind": "missing",
        "value": 0
      },
      {
        "id": "expiring",
        "name": "临期食材",
        "kind": "expiring"
      },
      {
        "id": "one",
        "name": "缺少1种",
        "kind": "missing",
        "value": 1
      },
      {
        "id": "two",
        "name": "缺少2种",
        "kind": "missing",
        "value": 2
      }
    ],
    "type": "recipeFilter",
    "enabled": true,
    "order": 1,
    "filterLayoutVersion": 2
  },
  {
    "id": "recipeTags",
    "name": "食谱标签",
    "type": "recipeFilter",
    "enabled": true,
    "order": 2,
    "options": [
      {
        "id": "quick",
        "name": "快手菜",
        "kind": "tags",
        "values": [
          "快手菜"
        ]
      },
      {
        "id": "easy",
        "name": "新手友好",
        "kind": "tags",
        "values": [
          "新手友好"
        ]
      },
      {
        "id": "few",
        "name": "少食材",
        "kind": "tags",
        "values": [
          "少食材"
        ]
      },
      {
        "id": "bake",
        "name": "烘焙",
        "kind": "tags",
        "values": [
          "烘焙"
        ]
      },
      {
        "id": "noodles",
        "name": "面食",
        "kind": "tags",
        "values": [
          "面食"
        ]
      },
      {
        "id": "rice",
        "name": "米饭搭档",
        "kind": "tags",
        "values": [
          "米饭搭档"
        ]
      },
      {
        "id": "light",
        "name": "轻食",
        "kind": "tags",
        "values": [
          "轻食"
        ]
      },
      {
        "id": "soup",
        "name": "汤羹",
        "kind": "tags",
        "values": [
          "汤羹"
        ]
      },
      {
        "id": "steam",
        "name": "清蒸",
        "kind": "tags",
        "values": [
          "清蒸"
        ]
      }
    ],
    "filterLayoutVersion": 2
  },
  {
    "id": "taste",
    "name": "口味",
    "options": [
      {
        "id": "plain",
        "name": "不辣",
        "kind": "taste"
      },
      {
        "id": "hot",
        "name": "辣",
        "kind": "taste"
      }
    ],
    "type": "recipeFilter",
    "enabled": true,
    "order": 3,
    "filterLayoutVersion": 2
  },
  {
    "id": "energy",
    "name": "热量",
    "options": [
      {
        "id": "300",
        "name": "300千卡内",
        "kind": "calories",
        "value": 300
      },
      {
        "id": "500",
        "name": "500千卡内",
        "kind": "calories",
        "value": 500
      }
    ],
    "type": "recipeFilter",
    "enabled": true,
    "order": 4,
    "filterLayoutVersion": 2
  }
];

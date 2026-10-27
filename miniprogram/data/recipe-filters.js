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
    "order": 0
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
    "order": 1
  },
  {
    "id": "taste",
    "name": "口味",
    "options": [
      {
        "id": "plain",
        "name": "不辣",
        "kind": "tags",
        "values": [
          "不辣"
        ]
      },
      {
        "id": "mild",
        "name": "微辣",
        "kind": "tags",
        "values": [
          "微辣"
        ]
      },
      {
        "id": "hot",
        "name": "麻辣",
        "kind": "tags",
        "values": [
          "麻辣"
        ]
      }
    ],
    "type": "recipeFilter",
    "enabled": true,
    "order": 2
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
    "order": 3
  }
];

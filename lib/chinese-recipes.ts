/** Original Shike home-cooking reference recipes; quantities are for two people.
 * Not copied from Mealie or a third-party recipe website. Times are estimates;
 * steps specifying prior soaking or ready-cooked ingredients assume these are available.
 * All ingredients other than plain water are explicitly listed.
 */
import type { Recipe } from "./meal-engine.ts";

export const CHINESE_RECIPES: Recipe[] = [
  {
    "id": "cn-millet-pumpkin-porridge",
    "title": "小米南瓜粥配煮蛋",
    "description": "小米南瓜粥配煮蛋，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "小米",
        "quantity": 100,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "南瓜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 2,
        "unit": "个",
        "category": "肉蛋水产"
      }
    ],
    "steps": [
      "小米淘洗，南瓜去皮切小丁。",
      "小米加水煮开后放入南瓜，小火煮至软烂。",
      "鸡蛋另锅煮至蛋黄凝固，去壳与粥同食。"
    ],
    "tone": "pumpkin",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-scallion-egg-pancake",
    "title": "葱香鸡蛋饼",
    "description": "葱香鸡蛋饼，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "面粉",
        "quantity": 120,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "小葱",
        "quantity": 20,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "鸡蛋、面粉、盐和少量清水搅成稀面糊，加入葱花。",
      "不粘锅刷油，分次倒入面糊摊薄。",
      "两面煎至金黄、中心熟透后切块。"
    ],
    "tone": "corn",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-sweet-potato-milk",
    "title": "蒸红薯配牛奶",
    "description": "蒸红薯配牛奶，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 30,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "红薯",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "牛奶",
        "quantity": 400,
        "unit": "ml",
        "category": "豆奶制品"
      },
      {
        "name": "鸡蛋",
        "quantity": 2,
        "unit": "个",
        "category": "肉蛋水产"
      }
    ],
    "steps": [
      "红薯洗净切段，放入蒸锅。",
      "水开后蒸约20分钟至筷子能轻松穿过，另煮鸡蛋至全熟。",
      "牛奶加热至适宜温度，与红薯和鸡蛋同食。"
    ],
    "tone": "pumpkin",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-yam-red-date-porridge",
    "title": "山药红枣大米粥",
    "description": "山药红枣大米粥，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 40,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "大米",
        "quantity": 100,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "山药",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "红枣",
        "quantity": 30,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "大米淘洗，红枣去核，山药去皮切块。",
      "米和红枣加水煮开，转小火熬粥。",
      "加入山药煮至软糯、米粒开花，搅匀分装。"
    ],
    "tone": "corn",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-tofu-egg-breakfast",
    "title": "香葱豆腐蒸蛋配馒头",
    "description": "香葱豆腐蒸蛋配馒头，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "北豆腐",
        "quantity": 200,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "馒头",
        "quantity": 2,
        "unit": "个",
        "category": "主食杂粮"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "香油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "豆腐切小丁，鸡蛋打散后加少量温水和盐。",
      "豆腐放耐热碗，倒蛋液，盖盘蒸至蛋羹凝固，同时热透馒头。",
      "蛋羹淋香油撒葱花，配馒头。"
    ],
    "tone": "green",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-black-rice-porridge",
    "title": "黑米燕麦粥",
    "description": "黑米燕麦粥，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 50,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "黑米",
        "quantity": 70,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "燕麦片",
        "quantity": 60,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "大米",
        "quantity": 40,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "红枣",
        "quantity": 20,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "黑米淘洗并提前浸泡，红枣去核。",
      "黑米与大米加水煮开后小火慢煮。",
      "加入燕麦片和红枣，继续煮至谷物完全软熟。"
    ],
    "tone": "berry",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-scallion-noodle-breakfast",
    "title": "葱油拌面配煎蛋",
    "description": "葱油拌面配煎蛋，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "面条",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "小葱",
        "quantity": 40,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 2,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "面条按包装煮熟沥水，鸡蛋煎至全熟。",
      "小葱切段，小火用油煸香至微黄。",
      "关火加入生抽拌匀，浇到面条上配煎蛋。"
    ],
    "tone": "green",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-corn-egg-congee",
    "title": "玉米鸡蛋粥",
    "description": "玉米鸡蛋粥，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 30,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "大米",
        "quantity": 100,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "熟玉米粒",
        "quantity": 180,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 2,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "大米淘净后加水煮成粥。",
      "加入熟玉米粒煮热，鸡蛋打散淋入沸粥。",
      "搅拌至蛋液全熟凝固，加盐和葱花。"
    ],
    "tone": "corn",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-mushroom-breakfast-noodle",
    "title": "香菇青菜鸡蛋汤面",
    "description": "香菇青菜鸡蛋汤面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "面条",
        "quantity": 160,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "鲜香菇",
        "quantity": 100,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "小白菜",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 2,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "香菇切片，小白菜洗净。",
      "锅中加水烧开，煮香菇与面条，磕入鸡蛋煮至全熟。",
      "加入小白菜煮软，加盐和少量油调味。"
    ],
    "tone": "mushroom",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-rice-roll-egg",
    "title": "蒸肠粉配鸡蛋",
    "description": "蒸肠粉配鸡蛋，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "原味肠粉",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "鸡蛋",
        "quantity": 2,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "香油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "选用可蒸热的原味肠粉，摆入耐热盘。",
      "鸡蛋打散另碗蒸至凝固，肠粉按包装蒸透。",
      "鸡蛋切条配肠粉，淋生抽与香油撒葱花。"
    ],
    "tone": "green",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-oat-pear-milk",
    "title": "雪梨牛奶燕麦粥",
    "description": "雪梨牛奶燕麦粥，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "燕麦片",
        "quantity": 100,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "牛奶",
        "quantity": 400,
        "unit": "ml",
        "category": "豆奶制品"
      },
      {
        "name": "梨",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "梨洗净去核切丁。",
      "燕麦加适量水按包装煮软，加入梨丁煮至温软。",
      "倒入牛奶轻轻加热，搅匀后盛碗。"
    ],
    "tone": "corn",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-sesame-pumpkin-cake",
    "title": "南瓜芝麻小饼",
    "description": "南瓜芝麻小饼，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 30,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "南瓜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "面粉",
        "quantity": 160,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "白芝麻",
        "quantity": 10,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "南瓜切薄片蒸软压泥。",
      "分次加入面粉揉成软面团，分成小饼，两面沾芝麻。",
      "平底锅加油小火煎至两面金黄且内部熟透。"
    ],
    "tone": "pumpkin",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-beef-breakfast-noodle",
    "title": "小青菜牛肉早餐面",
    "description": "小青菜牛肉早餐面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "早餐",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "面条",
        "quantity": 160,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "牛肉",
        "quantity": 180,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "小白菜",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "牛肉切薄片，姜切丝，青菜洗净。",
      "锅中加油煸香姜丝，加水煮沸，下入面条和牛肉。",
      "确认牛肉熟透后加青菜煮软，以生抽调味。"
    ],
    "tone": "pepper",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-rice-egg-seaweed-congee",
    "title": "紫菜蛋花米粥",
    "description": "紫菜蛋花米粥，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "熟米饭",
        "quantity": 250,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "干紫菜",
        "quantity": 5,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 2,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "熟米饭加水煮散成粥。",
      "紫菜检查杂质后放入粥中煮开。",
      "淋入打散的鸡蛋并煮至凝固，加盐撒葱花。"
    ],
    "tone": "green",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-potato-egg-breakfast",
    "title": "土豆丝鸡蛋饼",
    "description": "土豆丝鸡蛋饼，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "土豆",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "面粉",
        "quantity": 60,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "土豆去皮擦细丝，挤去多余水分。",
      "混合鸡蛋、面粉、葱花、盐与土豆丝。",
      "平底锅薄油摊成小饼，两面煎至熟透。"
    ],
    "tone": "pumpkin",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-steamed-corn-soymilk",
    "title": "蒸玉米豆浆配鸡蛋",
    "description": "蒸玉米豆浆配鸡蛋，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 25,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鲜玉米",
        "quantity": 2,
        "unit": "根",
        "category": "主食杂粮"
      },
      {
        "name": "无糖豆浆",
        "quantity": 400,
        "unit": "ml",
        "category": "豆奶制品"
      },
      {
        "name": "鸡蛋",
        "quantity": 2,
        "unit": "个",
        "category": "肉蛋水产"
      }
    ],
    "steps": [
      "玉米去外皮并洗净。",
      "蒸锅上汽后蒸玉米至熟软，另煮鸡蛋至全熟。",
      "将正规包装无糖豆浆加热，与玉米和鸡蛋同食。"
    ],
    "tone": "corn",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-shrimp-wonton",
    "title": "虾仁馄饨配青菜",
    "description": "虾仁馄饨配青菜，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 25,
    "tags": [
      "家常",
      "早餐",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "馄饨皮",
        "quantity": 200,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "虾仁",
        "quantity": 200,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "小白菜",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "香油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "虾仁剁碎，混入姜末和盐，逐个包入馄饨皮。",
      "沸水下馄饨，煮至皮熟且馅料全熟。",
      "加入青菜煮熟，出锅淋香油。"
    ],
    "tone": "shrimp",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-apple-millet-congee",
    "title": "苹果小米粥",
    "description": "苹果小米粥，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "小米",
        "quantity": 120,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "苹果",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "红枣",
        "quantity": 20,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "小米淘洗，苹果去核切丁，红枣去核。",
      "小米加水煮沸后转小火，煮至开始软烂。",
      "加入苹果和红枣继续煮至软熟，搅匀。"
    ],
    "tone": "pumpkin",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-egg-mantou-sandwich",
    "title": "煎馒头片夹鸡蛋",
    "description": "煎馒头片夹鸡蛋，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "馒头",
        "quantity": 2,
        "unit": "个",
        "category": "主食杂粮"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "黄瓜",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "馒头切厚片，黄瓜洗净切片。",
      "鸡蛋打散加盐，馒头片蘸蛋液后用油煎至熟透。",
      "夹入黄瓜，将剩余蛋液煎熟一起食用。"
    ],
    "tone": "corn",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-lotus-oat-porridge",
    "title": "莲子燕麦粥",
    "description": "莲子燕麦粥，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 45,
    "tags": [
      "家常",
      "早餐",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "干莲子",
        "quantity": 50,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "大米",
        "quantity": 80,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "燕麦片",
        "quantity": 50,
        "unit": "g",
        "category": "主食杂粮"
      }
    ],
    "steps": [
      "干莲子提前浸泡并去莲心，大米淘洗。",
      "莲子与大米加水煮至软烂。",
      "加入燕麦片按包装煮熟，搅至浓稠。"
    ],
    "tone": "corn",
    "emoji": "🥣",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-gongbao-chicken",
    "title": "宫保鸡丁配米饭",
    "description": "宫保鸡丁配米饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡胸肉",
        "quantity": 300,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "黄瓜",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "熟花生",
        "quantity": 30,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "干辣椒",
        "quantity": 5,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "大葱",
        "quantity": 20,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "米醋",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "白糖",
        "quantity": 6,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "淀粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米煮饭，鸡胸切丁用生抽和淀粉抓匀，黄瓜切丁。",
      "热油炒香葱和干辣椒，加入鸡丁炒熟。",
      "加黄瓜、米醋和糖翻炒，确认鸡肉全熟后拌熟花生配饭。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-mapo-tofu",
    "title": "麻婆豆腐配米饭",
    "description": "麻婆豆腐配米饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "北豆腐",
        "quantity": 400,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "猪肉末",
        "quantity": 120,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "豆瓣酱",
        "quantity": 20,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "花椒",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "大蒜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "淀粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "大米煮饭，豆腐切块。",
      "热油炒熟肉末，加入蒜末、豆瓣酱与花椒炒香。",
      "加水和豆腐小火煮透，水淀粉勾芡，撒葱花配饭。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-vegetarian-mapo",
    "title": "菌菇麻婆豆腐配饭",
    "description": "菌菇麻婆豆腐配饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "北豆腐",
        "quantity": 400,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "鲜香菇",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "纯植物豆瓣酱",
        "quantity": 20,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "花椒",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "大蒜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "淀粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "煮米饭，豆腐切块，香菇切碎。",
      "热油炒香菇至软，加入蒜末、豆瓣酱和花椒炒香。",
      "加豆腐与适量水煮透，水淀粉勾芡后配米饭。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-ginger-steamed-fish",
    "title": "姜葱清蒸鲈鱼配米饭",
    "description": "姜葱清蒸鲈鱼配米饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鲈鱼",
        "quantity": 500,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "小葱",
        "quantity": 30,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "姜",
        "quantity": 20,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米煮饭，鲈鱼处理清洗后在鱼身划几刀。",
      "鱼铺姜丝入蒸锅，蒸至最厚处鱼肉熟透。",
      "倒掉蒸鱼水，放葱丝、淋生抽和热油，配饭。"
    ],
    "tone": "shrimp",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-tomato-beef-stew",
    "title": "番茄牛腩炖土豆配饭",
    "description": "番茄牛腩炖土豆配饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 100,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "牛腩",
        "quantity": 350,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "番茄",
        "quantity": 400,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "土豆",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "牛腩切块焯水，番茄和土豆切块，大米煮饭。",
      "热油炒姜与番茄至出汁，加牛腩、生抽和水小火炖软。",
      "放土豆继续炖至全熟，加盐，配饭。"
    ],
    "tone": "tomato",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-fish-flavored-eggplant",
    "title": "鱼香茄子配饭（无鱼）",
    "description": "鱼香茄子配饭（无鱼），2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "茄子",
        "quantity": 400,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "北豆腐",
        "quantity": 200,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "大蒜",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "纯植物豆瓣酱",
        "quantity": 15,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "米醋",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "生抽",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "白糖",
        "quantity": 6,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "淀粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "米饭先煮好，茄子切条蒸软，豆腐切块。",
      "油锅炒香蒜末和豆瓣酱，轻煎豆腐。",
      "加茄子、生抽、醋和糖翻匀，水淀粉勾芡，配米饭。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-braised-chicken-potato",
    "title": "黄焖鸡土豆饭",
    "description": "黄焖鸡土豆饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 45,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡腿肉",
        "quantity": 400,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "土豆",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鲜香菇",
        "quantity": 100,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 20,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "白糖",
        "quantity": 5,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米煮饭，鸡腿肉切块，土豆和香菇切好。",
      "热油炒姜和鸡肉，加入生抽、糖和水炖煮。",
      "加入土豆和香菇焖至鸡肉熟透、土豆软烂，配饭。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-cabbage-tofu-vermicelli",
    "title": "白菜豆腐粉丝煲",
    "description": "白菜豆腐粉丝煲，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 25,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "白菜",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "北豆腐",
        "quantity": 300,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "干粉丝",
        "quantity": 100,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "香油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "白菜洗净切段，豆腐切块，粉丝按包装泡软。",
      "热油炒姜和白菜，加入清水和豆腐煮开。",
      "加入粉丝煮熟，加盐和香油。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-celery-beef-rice",
    "title": "芹菜牛肉丝盖饭",
    "description": "芹菜牛肉丝盖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "牛肉",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "芹菜",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "大蒜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "淀粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米煮饭，牛肉切丝拌生抽淀粉，芹菜切段。",
      "热油炒熟牛肉，盛出。",
      "爆香蒜末炒芹菜，再放回牛肉炒至全熟，配饭。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-lotus-pork-soup",
    "title": "莲藕排骨汤配米饭",
    "description": "莲藕排骨汤配米饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 80,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "猪排骨",
        "quantity": 400,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "莲藕",
        "quantity": 400,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 20,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 3,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "米饭煮好，排骨焯水冲净，莲藕去皮切块。",
      "排骨和姜加清水煮开后小火炖煮。",
      "加莲藕继续炖至肉熟软、藕熟透，加盐配饭。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-pepper-egg-rice",
    "title": "青椒炒蛋盖饭",
    "description": "青椒炒蛋盖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "青椒",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 4,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "熟米饭",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "青椒洗净去籽切丝，鸡蛋打散加盐。",
      "热油炒蛋至凝固盛出，锅中炒青椒。",
      "鸡蛋回锅炒熟，熟米饭充分加热后盖上菜。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-luffa-egg-noodles",
    "title": "丝瓜蛋花汤面",
    "description": "丝瓜蛋花汤面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "丝瓜",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "面条",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "丝瓜去皮切片，鸡蛋打散。",
      "热油炒姜和丝瓜，加水煮开下入面条。",
      "淋蛋液煮至完全凝固，加盐调味。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-shrimp-egg-rice",
    "title": "虾仁滑蛋盖饭",
    "description": "虾仁滑蛋盖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "高蛋白",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "虾仁",
        "quantity": 200,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "熟米饭",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "小白菜",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "虾仁洗净，小白菜焯熟，鸡蛋打散加盐。",
      "热油炒虾至完全熟透，倒蛋液轻推至全熟。",
      "米饭充分加热，搭配虾仁蛋和青菜。"
    ],
    "tone": "shrimp",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-cucumber-chicken-cold-noodles",
    "title": "鸡丝黄瓜凉面",
    "description": "鸡丝黄瓜凉面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 30,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡胸肉",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "黄瓜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "面条",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "大蒜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "米醋",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "香油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "鸡胸煮至中心全熟后撕丝，黄瓜切丝。",
      "面条煮熟沥干，用洁净冷开水过凉。",
      "蒜末、生抽、醋和香油拌面，加入鸡丝黄瓜即食。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-stir-fried-rice-noodle-beef",
    "title": "干炒牛河",
    "description": "干炒牛河，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鲜河粉",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "牛肉",
        "quantity": 220,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "绿豆芽",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "洋葱",
        "quantity": 80,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "牛肉切薄片，洋葱切丝，豆芽洗净。",
      "热油炒牛肉至熟透，再炒洋葱和豆芽至熟。",
      "河粉入锅快速翻炒，加入生抽与牛肉炒热。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-tomato-egg-dumpling",
    "title": "番茄鸡蛋面疙瘩汤",
    "description": "番茄鸡蛋面疙瘩汤，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 25,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "面粉",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "番茄",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 2,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "番茄切丁，面粉滴加清水搅成小疙瘩。",
      "热油炒番茄出汁，加水烧开。",
      "分次撒入面疙瘩煮透，再淋蛋液煮熟，加盐葱花。"
    ],
    "tone": "tomato",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-chicken-rice-porridge",
    "title": "鸡丝香菇粥",
    "description": "鸡丝香菇粥，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 45,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "大米",
        "quantity": 130,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "鸡胸肉",
        "quantity": 200,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "鲜香菇",
        "quantity": 120,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "大米淘洗，加水煮至米粒软烂。",
      "鸡胸切细丝，香菇切片，姜切丝。",
      "食材放入沸粥煮熟，确认鸡肉无生芯，加盐撒葱。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-seaweed-tofu-rice",
    "title": "紫菜豆腐蛋花汤配饭",
    "description": "紫菜豆腐蛋花汤配饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "北豆腐",
        "quantity": 300,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "干紫菜",
        "quantity": 5,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 2,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "熟米饭",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "豆腐切块，紫菜清理干净，鸡蛋打散。",
      "清水烧开煮豆腐，加入紫菜后淋蛋液煮熟。",
      "加盐撒葱花，配充分热透的米饭。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-douchi-fish-rice",
    "title": "豉香蒸鱼配米饭",
    "description": "豉香蒸鱼配米饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鲫鱼",
        "quantity": 500,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "豆豉",
        "quantity": 15,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "姜",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "小葱",
        "quantity": 20,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "米饭煮好，鱼处理干净，姜切丝。",
      "豆豉切碎与姜、生抽铺在鱼上，蒸至鱼肉全熟。",
      "撒葱花淋热油，剔除鱼刺后配饭。"
    ],
    "tone": "shrimp",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-pork-mushroom-rice",
    "title": "香菇肉片焖饭",
    "description": "香菇肉片焖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 40,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "猪瘦肉",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "鲜香菇",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "胡萝卜",
        "quantity": 100,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 160,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米淘洗，肉切片，香菇和胡萝卜切丁。",
      "用油炒肉片至熟，加入蔬菜和生抽炒香。",
      "倒入电饭煲与大米及适量水同煮，煮至米饭熟透。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-cumin-lamb-rice",
    "title": "孜然羊肉洋葱盖饭",
    "description": "孜然羊肉洋葱盖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "羊肉",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "洋葱",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "青椒",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "孜然粉",
        "quantity": 5,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米煮饭，羊肉切薄片，洋葱和青椒切丝。",
      "油锅炒羊肉至熟，加入洋葱和青椒炒熟。",
      "加孜然粉与盐翻匀，配饭。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-tomato-potato-rice",
    "title": "番茄土豆豆腐烩饭",
    "description": "番茄土豆豆腐烩饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "番茄",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "土豆",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "北豆腐",
        "quantity": 250,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "米饭煮好，番茄切块，土豆和豆腐切丁。",
      "热油炒番茄出汁，加土豆、水焖煮。",
      "土豆软熟后加入豆腐煮透，加盐浇饭。"
    ],
    "tone": "tomato",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-black-vinegar-lotus-rice",
    "title": "醋溜藕丁鸡蛋饭",
    "description": "醋溜藕丁鸡蛋饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "莲藕",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "米醋",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "大米煮饭，莲藕去皮切丁，鸡蛋打散。",
      "油锅炒蛋至熟盛出，炒藕丁并加少量水焖熟。",
      "加米醋、盐和鸡蛋翻炒，撒葱配饭。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-shiitake-chicken-steam",
    "title": "香菇蒸鸡饭",
    "description": "香菇蒸鸡饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 40,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡腿肉",
        "quantity": 350,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "鲜香菇",
        "quantity": 180,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "淀粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米煮饭，鸡腿肉切块，香菇切片。",
      "鸡肉拌姜丝、生抽、淀粉，铺在香菇上。",
      "蒸至鸡肉中心全熟且汁液沸热，配饭。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-garlic-shrimp-broccoli",
    "title": "蒜蓉西兰花虾仁饭",
    "description": "蒜蓉西兰花虾仁饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 30,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "虾仁",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "西兰花",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "大蒜",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米煮饭，西兰花洗净切小朵焯熟，虾仁洗净。",
      "热油炒香蒜末，加入虾仁炒熟。",
      "放西兰花和盐翻匀，配饭。"
    ],
    "tone": "shrimp",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-mushroom-bokchoy-noodle",
    "title": "香菇青菜豆皮汤面",
    "description": "香菇青菜豆皮汤面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "面条",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "鲜香菇",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "小白菜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "豆腐皮",
        "quantity": 150,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "香油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "香菇切片，青菜洗净，豆腐皮切丝。",
      "清水煮开下入面条、香菇和豆腐皮。",
      "加入青菜煮熟，盐和香油调味。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-chive-egg-dumpling",
    "title": "韭菜鸡蛋水饺",
    "description": "韭菜鸡蛋水饺，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 45,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "饺子皮",
        "quantity": 300,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "韭菜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 4,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 3,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "韭菜洗净沥干切碎，鸡蛋用油炒熟放凉。",
      "拌合韭菜、碎蛋和盐，包入饺子皮捏紧。",
      "沸水煮饺子至皮和馅料完全熟透。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-chinese-cabbage-pork-dumpling",
    "title": "白菜猪肉水饺",
    "description": "白菜猪肉水饺，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 50,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "饺子皮",
        "quantity": 300,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "猪肉末",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "白菜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "香油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "白菜切碎略加盐挤去水分，姜切末。",
      "肉末加入姜、生抽、香油和白菜搅匀，包入饺子皮。",
      "沸水煮饺子至馅料中心熟透。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-beef-radish-soup",
    "title": "白萝卜牛肉汤配饭",
    "description": "白萝卜牛肉汤配饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 80,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "牛腩",
        "quantity": 350,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "白萝卜",
        "quantity": 400,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 3,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "牛腩切块焯水，萝卜去皮切块，米饭煮好。",
      "牛肉加姜和水小火炖至接近软烂。",
      "加萝卜炖熟，加盐撒葱配饭。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-chicken-cabbage-vermicelli",
    "title": "鸡肉白菜粉丝汤",
    "description": "鸡肉白菜粉丝汤，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 25,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡胸肉",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "白菜",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "干粉丝",
        "quantity": 100,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "粉丝泡软，鸡胸切丝，白菜切段。",
      "热油煸姜，加水煮开后下鸡肉。",
      "鸡肉熟透后加白菜和粉丝煮熟，加盐。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-eggplant-pork-rice",
    "title": "肉末茄子盖饭",
    "description": "肉末茄子盖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "茄子",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "猪肉末",
        "quantity": 180,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "大蒜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "淀粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "煮米饭，茄子切条蒸软，蒜切末。",
      "热油炒熟肉末与蒜末，加入生抽。",
      "放茄子翻炒加少量水，勾芡至熟，盖饭。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-sweet-sour-chicken",
    "title": "糖醋鸡丁饭",
    "description": "糖醋鸡丁饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡胸肉",
        "quantity": 300,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "彩椒",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "番茄酱",
        "quantity": 25,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "米醋",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "白糖",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "淀粉",
        "quantity": 10,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "煮米饭，鸡胸切丁裹淀粉，彩椒切丁。",
      "热油煎炒鸡丁至全熟，加入彩椒炒熟。",
      "番茄酱、醋、糖加少量水调汁入锅收浓，配饭。"
    ],
    "tone": "tomato",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-three-fresh-vegetables",
    "title": "地三鲜豆腐配饭",
    "description": "地三鲜豆腐配饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 40,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "土豆",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "茄子",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "青椒",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "北豆腐",
        "quantity": 200,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "淀粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "大蒜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "煮米饭，土豆和茄子切块蒸至接近熟透。",
      "豆腐切片用油煎，加入土豆茄子和青椒炒熟。",
      "蒜末、生抽和水淀粉调汁收浓，配饭。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-celery-dried-tofu-rice",
    "title": "芹菜香干盖饭",
    "description": "芹菜香干盖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "芹菜",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "豆腐干",
        "quantity": 250,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "大蒜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "煮米饭，芹菜切段，香干切条。",
      "热油炒香蒜末和香干，放入芹菜。",
      "炒至芹菜熟透，加生抽翻匀配饭。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-pumpkin-chicken-rice",
    "title": "南瓜鸡肉焖饭",
    "description": "南瓜鸡肉焖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 40,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "南瓜",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡腿肉",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "大米",
        "quantity": 160,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "南瓜切丁，鸡腿肉切小块，大米淘洗。",
      "热油炒姜和鸡肉至熟，加入南瓜与生抽翻炒。",
      "电饭煲加大米、炒料和适量水煮透。"
    ],
    "tone": "pumpkin",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-pork-lettuce-noodle",
    "title": "生菜肉丝汤面",
    "description": "生菜肉丝汤面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "猪瘦肉",
        "quantity": 200,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "面条",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "生菜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "猪肉切细丝，生菜洗净，姜切丝。",
      "热油炒姜，肉丝入锅炒熟，加水煮沸下面条。",
      "面熟后放生菜煮软，加生抽。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-chili-pork-rice",
    "title": "辣椒炒肉饭",
    "description": "辣椒炒肉饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "猪瘦肉",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "青辣椒",
        "quantity": 180,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "大蒜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 12,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "米饭煮好，猪肉切薄片，辣椒去籽切片。",
      "热油炒猪肉至全熟，放入蒜末和辣椒炒软。",
      "加生抽翻匀配饭。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-ginger-beef-udon",
    "title": "姜葱牛肉乌冬面",
    "description": "姜葱牛肉乌冬面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "高蛋白",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "熟乌冬面",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "牛肉",
        "quantity": 220,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "大葱",
        "quantity": 50,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "小白菜",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "牛肉切薄片，葱姜和青菜切好。",
      "热油炒葱姜和牛肉至全熟。",
      "加入青菜、乌冬面与少量水，炒至全熟热透加生抽。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-wood-ear-egg-rice",
    "title": "木耳黄瓜炒蛋饭",
    "description": "木耳黄瓜炒蛋饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "干木耳",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "黄瓜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "熟米饭",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "木耳提前用冷水泡发，洗净焯熟，黄瓜切片。",
      "热油炒蛋至凝固盛出，木耳黄瓜入锅炒熟。",
      "蛋回锅加盐炒熟，搭配充分热透的米饭。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-tomato-shrimp-pasta",
    "title": "番茄虾仁米线",
    "description": "番茄虾仁米线，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "米线",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "虾仁",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "番茄",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "米线按包装处理，番茄切块，虾仁洗净。",
      "热油炒番茄出汁，加水煮开下米线。",
      "虾仁入锅煮熟，加盐和葱花。"
    ],
    "tone": "tomato",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-vegetable-rice-noodles",
    "title": "豆腐彩椒炒河粉",
    "description": "豆腐彩椒炒河粉，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鲜河粉",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "北豆腐",
        "quantity": 250,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "彩椒",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "绿豆芽",
        "quantity": 100,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "豆腐切条，彩椒切丝，豆芽洗净。",
      "油锅煎豆腐后加入彩椒和豆芽炒熟。",
      "加入河粉及生抽，炒到河粉完全热透。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-broccoli-egg-potato",
    "title": "西兰花鸡蛋土豆碗",
    "description": "西兰花鸡蛋土豆碗，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 25,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "西兰花",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "土豆",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 8,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "土豆去皮切小块蒸熟，西兰花焯熟。",
      "鸡蛋打散用油炒至全熟。",
      "土豆、西兰花和鸡蛋拌盐装碗。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-wintermelon-pork-rice",
    "title": "冬瓜肉丸汤配饭",
    "description": "冬瓜肉丸汤配饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "冬瓜",
        "quantity": 400,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "猪肉末",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "淀粉",
        "quantity": 10,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 3,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "大米煮饭，冬瓜去皮切片，肉末拌姜末、淀粉与盐。",
      "清水烧开，肉馅搓丸逐个下锅。",
      "加冬瓜煮至软熟，肉丸中心全熟后撒葱配饭。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-corn-carrot-chicken-soup",
    "title": "玉米胡萝卜鸡汤配饭",
    "description": "玉米胡萝卜鸡汤配饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 60,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡腿",
        "quantity": 450,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "鲜玉米",
        "quantity": 1,
        "unit": "根",
        "category": "主食杂粮"
      },
      {
        "name": "胡萝卜",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 120,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 3,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "煮米饭，鸡腿洗净焯水，玉米和胡萝卜切块。",
      "鸡腿加姜和水煮开后小火炖煮。",
      "放玉米和胡萝卜煮至全熟，鸡肉离骨软熟后加盐配饭。"
    ],
    "tone": "corn",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-sichuan-chicken-noodle",
    "title": "椒麻鸡丝拌面",
    "description": "椒麻鸡丝拌面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 30,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡胸肉",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "面条",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "黄瓜",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "花椒",
        "quantity": 3,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "辣椒油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "米醋",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "鸡胸加水煮至全熟撕丝，黄瓜切丝，面条煮熟。",
      "花椒研碎与辣椒油、生抽、醋混合。",
      "将面条和鸡丝黄瓜拌调味汁即食。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-scallion-oil-chicken-rice",
    "title": "葱油鸡腿饭",
    "description": "葱油鸡腿饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 40,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡腿肉",
        "quantity": 400,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "小葱",
        "quantity": 50,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "姜",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "小白菜",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "米饭煮好，鸡腿肉与姜蒸至中心全熟，青菜焯熟。",
      "小葱切碎，热油淋在葱花上并加生抽。",
      "鸡腿切块淋葱油，配青菜和米饭。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-soy-egg-braised-tofu",
    "title": "家常红烧豆腐鸡蛋饭",
    "description": "家常红烧豆腐鸡蛋饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "北豆腐",
        "quantity": 350,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "白糖",
        "quantity": 5,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "大米煮饭，鸡蛋煮熟剥壳，豆腐切块。",
      "豆腐用油煎至表面金黄，加鸡蛋、生抽、糖和水。",
      "小火焖至豆腐热透收汁，撒葱配饭。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-shrimp-vermicelli",
    "title": "蒜蓉虾仁粉丝煲",
    "description": "蒜蓉虾仁粉丝煲，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "虾仁",
        "quantity": 300,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "干粉丝",
        "quantity": 120,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "白菜",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大蒜",
        "quantity": 20,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "粉丝泡软，白菜切段，虾仁洗净。",
      "锅中用油炒香蒜末，铺白菜、粉丝和虾仁，加水和生抽。",
      "盖锅煮至虾仁全熟、粉丝熟透。"
    ],
    "tone": "shrimp",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-mushroom-green-pea-rice",
    "title": "香菇青豆焖饭",
    "description": "香菇青豆焖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鲜香菇",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "冷冻豌豆",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "胡萝卜",
        "quantity": 120,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 160,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "生抽",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米淘洗，香菇与胡萝卜切丁。",
      "热油炒香菇和蔬菜，加生抽。",
      "放入电饭煲与大米及水同煮，确认豌豆和米饭熟透。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-cabbage-egg-fried-noodles",
    "title": "卷心菜鸡蛋炒面",
    "description": "卷心菜鸡蛋炒面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "面条",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "卷心菜",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "面条按包装煮熟沥干，卷心菜切丝，鸡蛋打散。",
      "热油炒蛋至熟，加卷心菜炒熟。",
      "加入面条和生抽拌匀炒热。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-pork-scallion-pancake",
    "title": "猪肉大葱馅饼",
    "description": "猪肉大葱馅饼，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 40,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "面粉",
        "quantity": 250,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "猪肉末",
        "quantity": 220,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "大葱",
        "quantity": 80,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "面粉加温水揉面团静置，葱姜切碎与肉末、生抽拌馅。",
      "面团分剂擀皮包馅压扁。",
      "平底锅加油小火加盖煎制，两面金黄且肉馅中心熟透。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-vegetable-egg-fried-rice",
    "title": "豌豆玉米鸡蛋炒饭",
    "description": "豌豆玉米鸡蛋炒饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "熟米饭",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "冷冻豌豆",
        "quantity": 120,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "熟玉米粒",
        "quantity": 120,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "胡萝卜",
        "quantity": 100,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "胡萝卜切小丁，豌豆煮熟，鸡蛋打散。",
      "热油炒蛋凝固，加入豌豆、玉米和胡萝卜炒熟。",
      "加熟米饭与盐翻炒至整锅热透。"
    ],
    "tone": "corn",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-beef-tomato-noodles",
    "title": "番茄牛肉汤面",
    "description": "番茄牛肉汤面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 25,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "牛肉",
        "quantity": 220,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "番茄",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "面条",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "牛肉切薄片，番茄切块。",
      "热油炒姜和番茄出汁，加水烧开下面条。",
      "加入牛肉煮至全熟，盐调味。"
    ],
    "tone": "tomato",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-lotus-mushroom-tofu",
    "title": "莲藕香菇豆腐饭",
    "description": "莲藕香菇豆腐饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "莲藕",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鲜香菇",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "北豆腐",
        "quantity": 250,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "煮米饭，莲藕去皮切片，香菇豆腐切块。",
      "热油煎豆腐，加入藕片与香菇翻炒。",
      "加生抽和少量水焖至全部熟透，配饭。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-chicken-celery-cashew",
    "title": "腰果芹菜鸡丁饭",
    "description": "腰果芹菜鸡丁饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡胸肉",
        "quantity": 280,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "芹菜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "熟腰果",
        "quantity": 40,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "淀粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "米饭煮好，鸡肉切丁拌生抽淀粉，芹菜切段。",
      "热油将鸡丁炒熟，加入芹菜炒软。",
      "确认鸡肉全熟后加入熟腰果翻匀配饭。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-tomato-fish-rice",
    "title": "番茄鱼片汤配饭",
    "description": "番茄鱼片汤配饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 30,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "去刺鱼片",
        "quantity": 300,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "番茄",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "米饭煮好，鱼片检查鱼刺，番茄切块。",
      "热油炒姜和番茄至出汁，加水烧开。",
      "下鱼片煮熟至不透明，加盐配饭。"
    ],
    "tone": "tomato",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-soy-mushroom-rice-noodles",
    "title": "菌菇豆腐米线",
    "description": "菌菇豆腐米线，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "米线",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "北豆腐",
        "quantity": 250,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "鲜香菇",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "菠菜",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 5,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "米线按包装泡发，豆腐与香菇切好，菠菜洗净。",
      "油锅炒香菇后加水、豆腐煮开。",
      "加入米线、菠菜煮透，加生抽调味。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-mushroom-egg-rice",
    "title": "平菇炒蛋盖饭",
    "description": "平菇炒蛋盖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "平菇",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡蛋",
        "quantity": 4,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "熟米饭",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "平菇撕小块洗净，鸡蛋打散。",
      "热油炒蛋凝固盛出，炒平菇至全熟。",
      "鸡蛋回锅加盐葱花炒熟，配充分热透的米饭。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-carrot-beef-rice",
    "title": "胡萝卜牛肉焖饭",
    "description": "胡萝卜牛肉焖饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 45,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "牛肉",
        "quantity": 280,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "胡萝卜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "洋葱",
        "quantity": 100,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 160,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "大米淘洗，牛肉切小丁，胡萝卜洋葱切丁。",
      "热油炒姜、洋葱和牛肉至熟，加入胡萝卜、生抽。",
      "倒入电饭煲与米、水同煮至熟透。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-tofu-mushroom-buckwheat",
    "title": "香菇豆腐荞麦拌面",
    "description": "香菇豆腐荞麦拌面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "荞麦面",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "北豆腐",
        "quantity": 300,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "鲜香菇",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "黄瓜",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "米醋",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "荞麦面煮熟沥水，黄瓜切丝。",
      "豆腐切片煎熟，香菇切片炒熟。",
      "用生抽、醋拌面，加入豆腐香菇黄瓜。"
    ],
    "tone": "mushroom",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-chinese-pork-pumpkin-steam",
    "title": "南瓜蒸肉饼配饭",
    "description": "南瓜蒸肉饼配饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 40,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "猪肉末",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "南瓜",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "淀粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米煮饭，南瓜去皮切片铺碗底。",
      "肉末与姜末、生抽、淀粉混合，铺在南瓜上。",
      "蒸至肉饼中心完全熟透、南瓜软熟，配饭。"
    ],
    "tone": "pumpkin",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-bokchoy-mushroom-rice",
    "title": "青菜香菇豆干饭",
    "description": "青菜香菇豆干饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "小白菜",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鲜香菇",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "豆腐干",
        "quantity": 200,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "熟米饭",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "大蒜",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "生抽",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "青菜洗净切段，香菇豆干切片。",
      "油锅炒蒜、香菇和豆干至熟透，加入青菜。",
      "加生抽炒熟，配热透的米饭。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-chicken-potato-curry",
    "title": "鸡肉土豆咖喱饭",
    "description": "鸡肉土豆咖喱饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 40,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡胸肉",
        "quantity": 280,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "土豆",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "胡萝卜",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "洋葱",
        "quantity": 100,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "纯植物咖喱粉",
        "quantity": 8,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "大米煮饭，鸡肉、土豆和胡萝卜切块。",
      "热油炒洋葱与鸡肉，加咖喱粉、土豆、胡萝卜和水。",
      "煮到鸡肉全熟、蔬菜软烂，加盐配饭。"
    ],
    "tone": "pumpkin",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-cabbage-pork-rice-cake",
    "title": "白菜肉丝炒年糕",
    "description": "白菜肉丝炒年糕，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "切片年糕",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "猪瘦肉",
        "quantity": 200,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "白菜",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "生抽",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "年糕按包装泡软，白菜切段，猪肉切丝。",
      "热油炒肉丝至熟，加白菜炒软。",
      "年糕入锅加生抽、少量水焖煮到软熟，撒葱。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-tofu-tomato-rice-cake",
    "title": "番茄豆腐年糕汤",
    "description": "番茄豆腐年糕汤，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "素食",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "切片年糕",
        "quantity": 350,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "番茄",
        "quantity": 350,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "北豆腐",
        "quantity": 250,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "番茄切块，豆腐切丁，年糕按包装处理。",
      "热油炒番茄出汁后加水煮开。",
      "下年糕和豆腐煮至年糕软熟、豆腐热透，加盐。"
    ],
    "tone": "tomato",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-steamed-egg-mushroom-rice",
    "title": "香菇蒸蛋配青菜饭",
    "description": "香菇蒸蛋配青菜饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 20,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "鸡蛋",
        "quantity": 4,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "鲜香菇",
        "quantity": 120,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "小白菜",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "熟米饭",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "生抽",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "香菇切碎焯熟，鸡蛋打散加温水与盐。",
      "香菇放入蛋液，盖盘蒸至蛋羹完全凝固，青菜焯熟。",
      "加生抽，配充分热透的米饭和青菜。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-fish-tofu-soup-rice",
    "title": "豆腐鱼片汤配饭",
    "description": "豆腐鱼片汤配饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 30,
    "tags": [
      "家常",
      "高蛋白",
      "中式"
    ],
    "ingredients": [
      {
        "name": "去刺鱼片",
        "quantity": 300,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "北豆腐",
        "quantity": 300,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "姜",
        "quantity": 15,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "小葱",
        "quantity": 10,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "小白菜",
        "quantity": 150,
        "unit": "g",
        "category": "蔬菜水果"
      }
    ],
    "steps": [
      "煮米饭，鱼片检查鱼刺，豆腐切块青菜洗净。",
      "清水加姜烧开，放豆腐和鱼片煮至全熟。",
      "下青菜煮熟，加盐葱花配饭。"
    ],
    "tone": "shrimp",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-pepper-tofu-egg-rice",
    "title": "彩椒豆腐炒蛋饭",
    "description": "彩椒豆腐炒蛋饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "彩椒",
        "quantity": 250,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "北豆腐",
        "quantity": 200,
        "unit": "g",
        "category": "豆奶制品"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "熟米饭",
        "quantity": 400,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "食用油",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      }
    ],
    "steps": [
      "彩椒切丁，豆腐切块，鸡蛋打散。",
      "热油煎豆腐、炒彩椒，倒入蛋液炒至全熟。",
      "加盐调味，配充分热透的米饭。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-shredded-potato-chicken-rice",
    "title": "酸辣土豆丝鸡肉饭",
    "description": "酸辣土豆丝鸡肉饭，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 35,
    "tags": [
      "家常",
      "高蛋白",
      "实惠",
      "中式"
    ],
    "ingredients": [
      {
        "name": "土豆",
        "quantity": 300,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "鸡胸肉",
        "quantity": 250,
        "unit": "g",
        "category": "肉蛋水产"
      },
      {
        "name": "大米",
        "quantity": 150,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "干辣椒",
        "quantity": 3,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "米醋",
        "quantity": 15,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "盐",
        "quantity": 2,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "食用油",
        "quantity": 12,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "煮米饭，土豆擦丝冲去淀粉，鸡肉切丝。",
      "热油炒鸡肉至熟盛出，炒干辣椒与土豆丝至熟。",
      "放回鸡肉加醋盐翻匀，配饭。"
    ],
    "tone": "pepper",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  },
  {
    "id": "cn-soba-sesame-egg",
    "title": "芝麻鸡蛋拌荞麦面",
    "description": "芝麻鸡蛋拌荞麦面，2 人份家常备餐参考。",
    "servings": 2,
    "minutes": 15,
    "tags": [
      "家常",
      "素食",
      "高蛋白",
      "实惠",
      "快手",
      "中式"
    ],
    "ingredients": [
      {
        "name": "荞麦面",
        "quantity": 180,
        "unit": "g",
        "category": "主食杂粮"
      },
      {
        "name": "鸡蛋",
        "quantity": 3,
        "unit": "个",
        "category": "肉蛋水产"
      },
      {
        "name": "黄瓜",
        "quantity": 200,
        "unit": "g",
        "category": "蔬菜水果"
      },
      {
        "name": "芝麻酱",
        "quantity": 25,
        "unit": "g",
        "category": "调味配料"
      },
      {
        "name": "米醋",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      },
      {
        "name": "生抽",
        "quantity": 10,
        "unit": "ml",
        "category": "调味配料"
      }
    ],
    "steps": [
      "荞麦面煮熟沥干，鸡蛋煮至全熟后切块，黄瓜切丝。",
      "芝麻酱加少量凉开水、生抽和醋调开。",
      "拌面后配鸡蛋黄瓜，现做现吃。"
    ],
    "tone": "green",
    "emoji": "🍚",
    "source": "食刻内置菜谱"
  }
];

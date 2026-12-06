# 第三方依赖、数据与视觉资源

项目自有代码采用根目录 MIT License。该声明不替代第三方文件自带的许可证，也不授予使用「总算有谱」名称、标识或其他品牌元素的权利。

| 内容 | 位置 | 维护方式 |
| --- | --- | --- |
| CloudBase 客户端 SDK 与微信适配器 | miniprogram/vendor/cloudbase | 保留随包 Apache-2.0 许可证；升级时记录下载来源、版本和变更，不删除上游声明 |
| 微信云开发 SDK、CloudBase Node SDK | 各云函数 package.json | 从声明依赖安装，遵循各包许可证；不把安装后的 node_modules 提交仓库 |
| jimp、image-size | community 的 package.json / 正式构建配置 | 用于缩略图与图片尺寸校验，遵循依赖包许可证 |
| USDA 食材基础数据 | cloudfunctions/kitchen/foods.json | 每条保留 FDC 标识、来源链接和生熟状态，详见 data/食材库来源.md |
| 默认重量、做法及普通面条近似值 | nutrition.js / foods.json | 产品参考模型，不标作实测营养结果，不将近似值伪装成对应食物的官方数据 |
| 手绘图标与插画 | miniprogram/assets | 含项目绘制与辅助生成资源；发布自己的品牌前逐项核对来源并替换品牌视觉，当前无逐张作者和授权清单 |

当前内置客户端 SDK 目录未提供完整包版本清单，本轮未凭文件名推断其精确版本。后续升级应补充可核验的上游版本或制品哈希。不要将用户上传的封面、头像、食谱截图当作可自由使用的示例素材。功能文档的 docs/images 使用独立离线示例数据，来源说明见 docs/images/README.md。

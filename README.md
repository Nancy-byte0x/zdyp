# 总算有谱

把冰箱里的食材，变成今天的一顿好饭。微信原生小程序，使用 JavaScript、WXML、WXSS 和云函数，无前端框架或组件库依赖。

## 功能

- 冰箱分冷藏、冷冻管理，支持语音批量录入、存放日期提醒及单位归一。
- 记录私人食谱，区分主料、辅料和调料；封面可先使用默认插画，步骤可配图。
- 按食材用量和做法自动估算热量，常见计数单位使用参考重量；无需手填热量或可食重量。
- 首页按主料缺少种类推荐最多六道菜；私人食谱支持搜索与组合筛选。
- 菜单支持逐道人份和整餐采购、库存扣减；缺料可完成，只扣现有用量。
- 历史收藏、改编食谱保留为私人副本及原作者署名。
- 一次性导出 PDF 食谱本，含封面、菜品目录、图文步骤和自动分页；默认全选可改选，返回预览后清理临时文件，不保留导出历史。
- `person` 分支定位为私人厨房工具，不提供广场、评论、在线食谱或在线食谱本分享；首页仅分享固定应用入口。
- 管理员可在「我的」维护食材及审核内容，接口同时验证管理员权限。

## 分支与版本

当前 `enterprise` 恢复广场、收藏、评论、单道食谱分享和只读在线食谱本，继续保留当前内容审核、图片封存与一次性 PDF 导出。`main` / `person` 继续作为私人厨房工具。功能、审核边界和独立环境要求见 [企业版说明](docs/ENTERPRISE.md)。本分支尚未部署，不能直接覆盖个人版环境。

## 界面预览

以下截图来自个人版独立离线示例项目，使用演示数据，不包含真实用户内容。更多操作流程见 [功能说明](docs/FEATURES.md)。

<table>
  <tr><th>今天</th><th>冰箱</th><th>我的食谱</th><th>记录食谱</th></tr>
  <tr>
    <td><img src="docs/images/home.png" width="180" alt="今天：推荐与冰箱概览"></td>
    <td><img src="docs/images/fridge.png" width="180" alt="冰箱：分类与冷藏冷冻"></td>
    <td><img src="docs/images/recipes.png" width="180" alt="我的食谱：搜索与筛选"></td>
    <td><img src="docs/images/editor.png" width="180" alt="记录食谱：默认封面与整理入口"></td>
  </tr>
</table>

## 快速开始

需要 Node.js 20 或更新版本、微信开发者工具、自己的小程序 AppID 与云环境。语音功能另外需要获准使用 WechatSI 插件；当前声明版本为 0.3.10，实际以你的后台授权为准。

```sh
# 克隆你自己的仓库后，在项目根目录运行
cp config.example.json config.local.json
# 编辑 config.local.json：填写自己的 AppID、环境 ID，并按需设 ready=true
npm run setup
```

`npm run setup` 生成本地项目和运行配置，不覆盖已有文件。修改 `config.local.json` 后执行 `npm run config:refresh`，再重新编译。小程序端会生成 `miniprogram/settings.local.js`，以微信支持的 JS 模块方式加载；服务端仍使用 JSON 配置。生成的真实配置不进入 Git。

在开发者工具中导入项目根目录。不要使用原作者的环境或管理员身份；公开模板默认未配置，不能直接调用云服务。

### 接入方式

| 小程序版本 | 默认选择 | 用途 |
| --- | --- | --- |
| develop、trial | development | 开发、体验共用测试环境 |
| release | production | 正式环境 |
| 无法确定版本 | 阻止调用 | 不回退测试环境 |

可以按配置选择 `wechat`（原生微信云开发）或 `cloudbase`（独立 CloudBase 接入）。当前正式适配层的函数、集合和存储前缀固定为 `zdyp_` / `zdyp/`，不要只改客户端前缀来复用其他应用身份。

个人主体调整和提审检查见 [个人版说明](docs/PERSON_REVIEW.md)。PDF 为本机画布分页生成，中文和图片随页保存；当前属于图像型 PDF，不支持文字搜索。

审核规则、配置与模拟/真实测试边界见 [内容安全说明](docs/CONTENT_SAFETY.md)。新增审核服务需后端与回调一同配置，新前端不能配合旧审核后端保存或导出。

## 后端部署

两种接入方式的步骤、环境变量、权限、索引、管理员配置见 [部署说明](deployment/README.md)。首次使用建议先完成原生微信云开发，再按需要配置独立 CloudBase。

数据库集合为 `zdyp_kitchens`、`zdyp_foods`、`zdyp_public_recipes`、`zdyp_recipe_comments`、`zdyp_recipe_tags`；独立 CloudBase 另使用 `zdyp_identities`。客户端不直接读写业务集合，由云函数验证身份后访问。数据库规则参考 `cloudfunctions/database.rules.json`。

私人厨房采用版本化整文档同步，目前限制为 700,000 字节、每类最多 2,000 条记录；这不代表 2,000 道带完整步骤的食谱一定能放下。图片存云存储，数据库保留引用。

## 开发与验证

```sh
npm test                  # 自动发现 tests/*.test.js，运行全部离线测试
npm run check             # JS / JSON / 路由与可用的官方模板、样式编译检查
npm run test:production   # 正式接入适配层的离线专项测试，不访问线上
npm run build:production  # 从公共源码生成正式云函数，不部署
python3 scripts/build-preview.py
```

根项目测试使用 Node 内置模块，不必先安装前端依赖。云函数依赖由部署工具在云端安装。官方 WXML/WXSS 编译器路径可通过 `WECHAT_COMPILER_DIR` 指定，未找到时明确只做静态检查。

浏览器预览是独立示例，不支持真实微信登录、录音或云服务，不能代替真机验收。修改页面后需重新生成 `preview-data.js`。

实测报告位于 `deployment/`，仅代表报告中的样本、版本和网络条件；不是所有请求低于三秒的保证。发布前仍需测试真机录音、键盘选字、大照片、多图保存及跨账号权限。

## 目录与维护边界

```text
miniprogram/                  原生页面、组件、客户端业务与随包兜底数据
cloudfunctions/kitchen/       私有同步、食材与管理员食材管理
cloudfunctions/community/     内容审核；历史公开接口在个人版拒绝访问
cloudfunctions/maintenance/   集合迁移工具，非日常部署入口
deployment/production/runtime/  独立 CloudBase 适配层源码
deployment/production/functions/ 正式产物；业务文件通过构建生成
scripts/                      配置、构建、测试和维护工具
tests/                        离线回归测试
data/                         数据来源及维护文档
```

以 `cloudfunctions/` 中的业务源码为准；不要直接修改正式目录中由构建复制的业务文件。客户端与服务端共用规则目前存在必要副本，修改时同步对应文件并运行全量测试。食材默认数据以 `cloudfunctions/kitchen/foods.json` 为准，通过 `npm run sync:foods` 同步客户端与导入种子；运营修改通过数据库维护，不用默认种子覆盖。

[功能说明](docs/FEATURES.md) · [食材来源与估算说明](data/食材库来源.md) · [食材维护说明](data/食材与调料维护说明.md) · [贡献指南](CONTRIBUTING.md) · [安全说明](SECURITY.md) · [更新记录](CHANGELOG.md)

## 设计风格与配色

采用简约手绘插画，搭配暖奶油底色、陶土橘与暖深棕。灰绿仅少量用于状态提示，用户上传的照片保留原貌。

| 用途 | 色值 |
| --- | --- |
| 页面底色 | `#FBF3E9` |
| 卡片底色 | `#FFFDF9` |
| 按钮、选中态 | `#C96F3B` |
| 插画填充、高亮 | `#E8A87C` |
| 缺料、存放超一周提示 | `#F2C879` |
| 正文、插画线条 | `#4A3628` |
| 次要文字、输入提示 | `#9B8570` |
| 新鲜、同步成功状态点 | `#8A9A7B` |

分隔线和阴影采用上述颜色的透明版本。微信原生导航标题保留平台支持的黑色，页面正文使用暖深棕。首页烹饪插画采用暖深棕线条及少量杏色、琥珀黄，图标的 SVG 与 PNG 应同步更新。

<details>
<summary>首页插画配色参考提示词</summary>

仅调整烹饪插画配色，保留双手、锅铲、锅、食材、蒸汽和台面，不添加人物、围裙或文字；线条使用 `#4A3628`，少量 `#E8A87C` 和 `#F2C879` 填充，透明背景，适配 `#FBF3E9` 页面底色。

</details>

## 许可证与第三方资源

项目自有代码采用 [MIT License](LICENSE)。第三方 SDK、数据和素材的来源及授权边界见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。项目名称、图标及品牌视觉不自动作为可复用品牌授权；发布自己的应用请更换品牌并核对素材来源。

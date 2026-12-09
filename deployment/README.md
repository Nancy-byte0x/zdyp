# 部署与环境隔离

本文使用占位配置。真实 AppID、环境、登录凭证、管理员名单不进入仓库；不要从历史提交中复制原作者配置。

## 部署前确认版本

- `main` / `person` 维护个人版；`enterprise` 恢复广场、评论和在线分享，并保留内容审核。
- 分支切换不会切换被 Git 忽略的 `config.local.json` 等本地配置。企业版部署前必须核对 AppID、目标环境、身份凭证及回调配置，不能沿用个人版环境直接部署。
- 当前企业版只完成代码与本地验证，未部署。独立环境要求和验收清单见 [企业版说明](../docs/ENTERPRISE.md)。数据库、存储继续保持私有，不以放开权限恢复图片访问。

## 本地配置

1. 复制 `config.example.json` 为 `config.local.json`，填写 AppID、开发和正式环境。
2. `npm run setup` 创建忽略 Git 的配置文件；之后修改配置用 `npm run config:refresh`。
3. `project.config.json` 是本地生成文件；需要自定义开发者工具设置时复制为 `project.local.json` 后修改。AppID 仍以根配置为准。
4. 不同环境使用各自管理员名单，不能直接复制微信 OPENID 或独立 CloudBase 身份。

## 原生微信云开发

1. 创建并关联自己的环境，客户端选 `provider=wechat`、填写 cloudEnv、设置 ready=true。
2. 部署 `cloudfunctions/kitchen` 与 `cloudfunctions/community`，云端安装依赖，超时设为 60 秒。
3. 首次初始化涉及五个 `zdyp_` 业务集合；在允许用户上传前，将集合权限设为「所有用户不可读写」。不要将厨房设为公开集合。
4. 按产品流程验证云存储本人上传和读取，以及公开图片经云函数授权读取。不要为修复图片而把整个存储桶设为公开。
5. 创建 `recipe_comments` 对应的实际集合 `zdyp_recipe_comments` 索引：recipeId 升序、createdAt 降序。广场索引参考 `deployment/recipe-filter-indexes.json`。
6. 在 `cloudfunctions/kitchen/admins.local.json` 和 `cloudfunctions/community/admins.local.json` 填写自己微信 OPENID 的 SHA-256 摘要数组。可使用本地 Node crypto 计算，不要将原始身份发到公共 Issue。修改后部署对应函数。
7. WechatSI 需自行申请；使用 `node scripts/enable-voice.js <获准版本号>` 配置，并补齐微信隐私声明及内容安全 API 权限。

macOS 部署命令示例，其他平台使用安装目录内对应 CLI：

```sh
/path/to/wechat-cli cloud functions deploy --env YOUR_ENV_ID --names kitchen community --project "$PWD" --remote-npm-install
```

审核图片推送在原生环境使用 `event / wxa_media_check → security_callback`，无需 HTTP 回调地址和 Token/AESKey。接收函数校验平台可信来源，具体配置及验收边界见 [内容安全说明](../docs/CONTENT_SAFETY.md)。独立正式环境不能直接套用该订阅，需另行核实接收与分发。

## 独立 CloudBase 正式接入

适合原生小程序环境之外的独立 CloudBase。它额外需要自定义登录、微信身份关联和存储授权，不能只替换客户端环境 ID。

1. 在自己的独立环境开启自定义登录；下载的服务端签名凭证仅放在登录函数的 `tcb_custom_login.json`。该文件被 Git 忽略，绝不能放到 miniprogram。
2. 根配置填写 production 的 cloudEnv、HTTPS loginUrl、provider=cloudbase。`npm run config:refresh` 后运行 `npm run build:production`。
3. 部署 `zdyp_login`、`zdyp_kitchen`、`zdyp_community`。业务生成产物来自公共源码；`zdyp_login/index.js` 和 `runtime/` 是独立接入源码。
4. 服务端支持环境变量 `CLOUDBASE_ENV_ID`、`WX_APP_ID`；也支持构建生成的 `settings.local.json`。若部署工具排除忽略文件，必须配置环境变量，并确认登录签名凭证已通过受控方式上传。
5. 三个函数均配置 `WX_APP_SECRET`；它只能放服务端。签名凭证中的 env_id 必须与当前环境一致。
6. 为登录函数配置 POST HTTPS 服务路由，再将实际登录、SDK 请求、COS 上传及签名下载域名按微信后台要求加入对应合法域名。域名从自己环境实际响应获取，不复制示例域名。
7. 五个业务集合及 `zdyp_identities` 仅服务端访问；正式存储通过函数校验身份后签发上传、下载权限。
8. 在两个正式业务函数的 `admins.local.json` 分别填写本环境可信自定义身份的 SHA-256 摘要。该身份由登录函数生成，不是开发环境原始 OPENID 的摘要。
9. 先验证双账号隔离、公开图片、审核、分享及缺料扣减，再上传小程序正式包。

`ready=false` 时客户端不启用该配置。识别不到小程序版本时阻止访问，不回退开发环境。

## 数据维护与危险操作

- 食材日常维护使用「我的 → 食材管理」，前后端均限制管理员。
- 食材默认种子不覆盖已存在记录；重命名、图标和营养运营配置优先。
- 分类回填：`python3 scripts/backfill-recipe-classifications.py --help`，先不加 --apply 预览；执行前备份。
- 图片清理：`python3 scripts/cleanup-images.py candidates.json --env YOUR_ENV_ID`，默认仅扫描。
- 删除必须加 `--apply --maintenance --confirm-env YOUR_ENV_ID`，暂停写入、连续观察至少七天并再次核对引用。清单可能包含私有文件标识，只在本地保存。
- 维护集合迁移函数不是日常服务；不要开放给普通用户或自动部署到不明确的环境。

所有维护命令必须显式选择环境。测试和正式资源独立，不代表同一测试环境中的个人数据可以随意清空。

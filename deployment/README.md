# 中登有谱：开发与生产部署

## 环境

| 版本 | 环境 | 接入 |
| --- | --- | --- |
| develop / trial | zdyp-d3going40edb34a58 | 原生微信云开发，保留原数据 |
| release | zdyp-prod-d0gzusqfpcaf7777a | CloudBase 自定义登录 |

active-albatross-d2ea7hdac50fa59 仅保留为技术验证环境，不接业务版本。
正式环境未就绪或无法判断版本时阻止访问，不回退开发环境。production.ready 已开启；尚未上传正式版本或发布，待用户最后真机验收。
缓存含应用标识，生产另附环境 ID；不导入开发环境旧缓存。

## 已部署资源

- zdyp_login：微信 code 换取凭证；AppID 固定在服务端，AppSecret 仅存在云函数环境变量。
- zdyp_kitchen / zdyp_community：复用业务源码，经 runtime 适配 CloudBase SDK。
- 集合：zdyp_kitchens、zdyp_foods、zdyp_public_recipes、zdyp_recipe_comments、zdyp_recipe_tags、zdyp_identities。
- 数据库和存储权限均只允许管理员访问，客户端通过业务云函数访问。
- 44 项基础食材和筛选标签已初始化。
- 广场索引：status/publishedAt/_id；status/collectionCount/publishedAt/_id。
- 评论索引：recipeId/createdAt。
- 当前真实测试微信账号已配置为应用审核管理员。

登录地址：https://zdyp-prod-d0gzusqfpcaf7777a-1511411405.ap-shanghai.app.tcloudbase.com/zdyp/login
自定义身份：zdyp_ + Base64URL(SHA256(AppID:OpenID)) 前 27 位，总长 32 位。
私有身份映射存入 zdyp_identities，用于微信内容安全检测；客户端不可读写。

## 隔离机制

服务端从可信认证上下文取得自定义身份，拒绝匿名和其他应用身份；忽略请求内伪造的身份。
数据库适配只允许已知集合并加 zdyp_ 前缀，事务使用同一映射。
文件使用 zdyp/covers/<owner>/ 或 zdyp/avatars/<owner>/。
上传签名仅限本人目录；私有读取仅限本人，公开/已收藏图片按业务权限判断。
不同应用必须使用自己的函数、集合、文件前缀、固定 AppID 的登录入口及独立 AppSecret。
不得只靠客户端 appId 或目录前缀来做权限校验。

## 验证记录（2026-10-23）

- npm test 全套回归通过。
- test:production 覆盖环境选择、登录、数据库适配、身份隔离、文件权限及客户端路由。
- 真实云端 12 项双账号/跨应用隔离检查通过，包括读写越权、版本冲突、非管理员审核拒绝、跨账号上传拒绝。
- 真实云端 19 项发布/审核/收藏/评论/排序/删除流程通过；作者删除后收藏副本保留，改编禁止再发布。
- 六集合直接查询均返回 DATABASE_PERMISSION_DENIED，业务函数正常访问。
- 上传和授权下载 HTTP 200；无签名访问及客户端直接申请链接均被拒绝；文字和图片内容安全检测均通过。
- 完整小程序隔离验收构建已启动并登录正式环境，首次用户正常要求补全资料。
- 专用验收账号的数据、测试公开食谱、评论和收藏记录已清理。测试认证账号仅用于隔离检查，没有真实业务数据。
- 下载域名已配置并复测通过；验收图片已删除。真机录音、拍照及完整页面体验仍需用户最后确认。

## 域名

request：
- https://zdyp-prod-d0gzusqfpcaf7777a-1511411405.ap-shanghai.app.tcloudbase.com
- https://zdyp-prod-d0gzusqfpcaf7777a.ap-shanghai.tcb-api.tencentcloudapi.com
- https://7a64-zdyp-prod-d0gzusqfpcaf7777a-1511411405.cos.ap-shanghai.myqcloud.com

downloadFile：
- https://7a64-zdyp-prod-d0gzusqfpcaf7777a-1511411405.cos.ap-shanghai.myqcloud.com
- https://7a64-zdyp-prod-d0gzusqfpcaf7777a-1511411405.tcb.qcloud.la

## 后续维护

修改原业务函数后执行 node deployment/production/build.js，生成生产副本（保留独立 admins.json）。
先在开发/体验环境测试，再部署生产函数并上传小程序。不要直接覆盖生产 admins.json。
签名私钥仅在登录函数服务端使用，已忽略版本管理；不要复制进 miniprogram。
通过控制台管理 WX_APP_SECRET，不写入部署清单。
运行 npm run test:production 和 npm test 后，再做真实云端验收。


## 手机验收

使用 deployment/production-preview.png 的二维码预览正式环境验收构建。
构建位于 work/production-app-acceptance，专门将版本固定为 release 验证正式环境；不要用该临时工程上传正式版本。
正式发布仍使用 outputs/fan-you-zhuo-luo 主工程，它根据微信 envVersion 自动选择环境。
请验证首次头像昵称、录音输入、拍照封面与步骤图、冰箱增删、制作扣库存和撤销、发布收藏评论。
手机验收产生的是正式环境数据；请使用自己的账号，测试食谱可在验收后删除。

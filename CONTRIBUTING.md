# 参与开发

1. 阅读 README 和 AGENTS.md，使用自己的 AppID、环境与管理员配置。
2. 运行 npm run setup，再执行 npm test 和 npm run check；无需真实云服务的测试应保持离线。
3. 修改公共业务源码后执行 npm run build:production，同步检查生成差异。不要直接修改生成的业务副本。
4. 食材默认数据以 cloudfunctions/kitchen/foods.json 为源，执行 npm run sync:foods；数据库运营配置不会被种子覆盖。
5. 新增回归测试放到 tests/*.test.js，npm test 自动发现。
6. Pull Request 说明问题、最终行为、验证结果与兼容性。涉及云权限、身份、存储授权、迁移时说明测试范围。

请不要提交 config.local.json、管理员身份、签名凭证、AppSecret、真实用户数据、云存储私有链接或测试备份。不要在原作者的环境运行写入或清理测试。贡献前请确认代码与素材来源能够公开。

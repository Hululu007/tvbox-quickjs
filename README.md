# TVBox QuickJS 订阅

纯 JavaScript 订阅，配置不引用 `jar`、`dex` 或 `spider` 二进制。

## 当前实现

- 27 个影视、动漫、音乐、体育、直播站点
- 5 个直播清单
- 纯 QuickJS 站点不包含 `jar`、`dex` 或 Native 依赖

站点采用独立模块：

- `quickjs/sites/web-classic.js`
- `quickjs/sites/app-sites.js`
- `quickjs/sites/media-sites.js`
- `quickjs/sites/protocol-sites.js`

虎牙和斗鱼沿用原配置的公开 DrPy2 JavaScript 规则。

## TVBox 配置

在 FongMi TVBox / OK影视中订阅：

`https://cdn.jsdelivr.net/gh/lifengZero/tvbox-quickjs@ce8302e0/config.json`

脚本适用于支持 FongMi QuickJS `net.http`、`net.json`、`htmlQuery` 和 ES Module
的版本。

## 本地语法检查

```bash
for file in quickjs/sites/*.js; do
  cp "$file" "/tmp/$(basename "$file").mjs"
  node --check "/tmp/$(basename "$file").mjs"
done
python3 -m json.tool config.json >/dev/null
```

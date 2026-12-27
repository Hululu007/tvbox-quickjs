# TVBox QuickJS 订阅

纯 JavaScript 订阅，配置不引用 `jar`、`dex` 或 `spider` 二进制。

## 当前实现

- Anime1
- Dm84
- 6V 磁力
- 急救教学
- 5 个直播清单

## TVBox 配置

在 FongMi TVBox / OK影视中订阅：

`https://cdn.jsdelivr.net/gh/lifengZero/tvbox-quickjs@main/config.json`

脚本适用于支持 FongMi QuickJS `net.http`、`net.json`、`htmlQuery` 和 ES Module
的版本。

## 本地语法检查

```bash
node --check quickjs/spider.js
python3 -m json.tool config.json >/dev/null
```

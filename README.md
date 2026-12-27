# TVBox QuickJS 订阅

纯 JavaScript 订阅，配置不引用 `jar`、`dex` 或 `spider` 二进制。

## 当前实现

- 27 个影视、动漫、音乐、体育、直播站点
- 9 个阿里、夸克、UC、百度、网盘搜索与推送入口
- 5 个直播清单
- 纯 QuickJS 站点不包含 `jar`、`dex` 或 Native 依赖

站点采用独立模块：

- `quickjs/sites/web-classic.js`
- `quickjs/sites/app-sites.js`
- `quickjs/sites/media-sites.js`
- `quickjs/sites/protocol-sites.js`

虎牙和斗鱼沿用原配置的公开 DrPy2 JavaScript 规则。

## 网盘

订阅额外提供阿里、夸克、UC、百度个人网盘，以及玩偶/爱搜和推送聚合。
公开仓库不包含账号 Cookie 或 Token。请复制
`netdisk-config.example.json`，只在自己的 TVBox/FongMi 本地配置或私有 fork
中填写对应 `ext`，不要提交到公开仓库。

可填写的凭据包括 `token/open_token`、`quark_cookie/quark_token`、
`uc_cookie/uc_token`、`baidu_cookie/bduss/stoken`。缺少授权时脚本会明确提示，
不会返回伪成功播放地址。二维码、验证码和二次验证必须先在官方 App/网页中完成。

## TVBox 配置

在 FongMi TVBox / OK影视中订阅：

`https://cdn.jsdelivr.net/gh/lifengZero/tvbox-quickjs@12e568bd/config.json`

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

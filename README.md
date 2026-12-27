# TVBox QuickJS 订阅

纯 JavaScript 订阅，配置不引用 `jar`、`dex` 或 `spider` 二进制。

## 当前实现

- 25 个影视、动漫、音乐、体育、直播站点
- 10 个网盘扫码登录、阿里、夸克、UC、百度、搜索与推送入口
- 5 个直播清单
- 纯 QuickJS 站点不包含 `jar`、`dex` 或 Native 依赖

站点采用独立模块：

- `quickjs/sites/web-classic.js`
- `quickjs/sites/app-sites.js`
- `quickjs/sites/media-sites.js`
- `quickjs/sites/protocol-sites.js`

虎牙和斗鱼沿用原配置的公开 DrPy2 JavaScript 规则。

## 网盘

订阅额外提供网盘登录中心、阿里、夸克、UC、百度个人网盘，以及玩偶/爱搜和推送聚合。
公开仓库不包含账号 Cookie 或 Token。

使用方式：

1. 打开“网盘｜扫码登录”。
2. 阿里卡片显示官方二维码，使用阿里 App 扫码后点“阿里云盘｜确认/同步”。
3. 夸克、UC、百度会打开官方登录页，扫码完成并返回后点对应“确认/同步”。
4. 登录凭据仅保存在本机 WebView Cookie/QuickJS Local，其他网盘站点自动读取。

高级用户仍可复制 `netdisk-config.example.json`，在自己的 TVBox/FongMi
本地配置或私有 fork 中填写 `ext`；不要提交到公开仓库。

可填写的凭据包括 `token/open_token`、`quark_cookie/quark_token`、
`uc_cookie/uc_token`、`baidu_cookie/bduss/stoken`。缺少授权时脚本会明确提示，
不会返回伪成功播放地址。

## TVBox 配置

在 FongMi TVBox / OK影视中订阅：

`https://raw.githubusercontent.com/lifengZero/tvbox-quickjs/5096fa31/config.json`

脚本同时兼容：

- FongMi / OK影视：QuickJS `net.http` 或旧版 `req/request`、`htmlQuery`
- Yingxia / tvbox-silicon：同步 `req`、`pdfh/pdfa` 和 `ENV`

Yingxia 的网盘账号请在 **设置 › 云盘账号** 中扫码登录，然后允许此订阅读取
对应账号。脚本优先使用 `ENV.get('ali_token')`、`quark_cookie`、`uc_cookie`、
`uc_token`、`baidu_cookie`，凭据只保存在 Yingxia 本机 Keychain，不进入订阅。

FongMi / OK影视仍可使用“网盘｜扫码登录”站点，通过 WebView Cookie/QuickJS
Local 完成本地登录。

## 本地语法检查

```bash
for file in quickjs/sites/*.js; do
  cp "$file" "/tmp/$(basename "$file").mjs"
  node --check "/tmp/$(basename "$file").mjs"
done
python3 -m json.tool config.json >/dev/null
```

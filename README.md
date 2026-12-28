# TVBox QuickJS：JSM 订阅

纯 JavaScript 版 `qist/tvbox` `jsm.json`。

## 致谢

站点清单、原始规则、采集接口和 JS 规则来源于
[`qist/tvbox`](https://github.com/qist/tvbox)。感谢维护者和贡献者长期整理
TVBox 配置。本仓库保留公开站点能力，并将 Jar/Python/CSP 入口改写为兼容
QuickJS 的实现。

## 订阅地址

```text
https://raw.githubusercontent.com/lifengZero/tvbox-quickjs/06e7fee/jsm-quickjs.json
```

固定提交地址不受 CDN 缓存影响。配置包含 85 个唯一站点、5 个直播清单，
不包含 `spider`、`csp_`、Jar 或 Python 依赖。

## 网盘支持说明

当前 JSM 订阅不包含夸克、阿里、百度、UC、迅雷、光鸭、天翼、123
等网盘资源源或登录入口。QuickJS 只能返回网盘原始直链，无法实现原
`spider.jar` 使用的本地 5266 Go 多线程 Range 代理。iOS CoreMedia 直连
夸克 CDN 时可能在下载约 5 MB 后断流并返回 `NSURLErrorDomain -1008`
或 `CoreMediaErrorDomain -16845`，仅修改请求头或线程数量不能解决。

需要稳定播放网盘资源时，请使用支持本地 Go/Jar 代理的 TVBox 实现，
不要向本仓库或公开订阅提交 Cookie、BDUSS、STOKEN、refresh token 等凭据。

## 运行时

兼容 FongMi / OK影视和 Yingxia / tvbox-silicon：

- FongMi / OK：`net.http` 或旧版 `req/request`
- Yingxia：同步 `req`、`pdfh/pdfa`、`ENV`
- 网盘：当前 JSM 订阅不包含网盘源和登录入口

## Yingxia 速度

Jar 在 iOS/iPadOS/tvOS 的 Yingxia 中需要经过兼容解释或模拟运行层，启动和
调用开销通常高于原生 QuickJS。JSM 订阅已移除 Jar/Python 运行依赖，由
QuickJS 直接执行，因此脚本初始化、分类加载和播放解析通常更快。

脚本更轻不等于所有片源一定快：实际结果仍受源站网络、Cloudflare、地区限制
以及同时搜索的站点数量影响。

如果 Yingxia 全局搜索慢，建议：

1. 在“片源”中隐藏不常用站点，减少一次搜索并发请求。
2. 需要搜索结果时优先使用采集/聚合站点，不要让所有 85 个站点同时搜索。
3. 上游返回 403、502、超时或区域限制时，换备用站点；脚本无法绕过区域封禁。

## 测试

```bash
npm ci
npm run test:quickjs
```

GitHub Actions 位于 `.github/workflows/quickjs-test.yml`，执行：

1. 配置、唯一 key、无 `csp_`/Jar/Python 检查
2. QuickJS 模块语法检查
3. `init/home/homeVod/category/search`
4. 详情、第一集播放解析
5. M3U8 分片或 MP4/直链 Range 请求
6. 上传 `artifacts/quickjs-report.json`

默认测试仓库配置；只测试 JSM 可使用：

```bash
CONFIG_FILES=jsm-quickjs.json \
SITE_KEYS=懂片帝,飞宇影院,巴士动漫 \
CONCURRENCY=4 \
PER_SITE_MS=20000 \
DETAIL_LIMIT=1 \
PLAYBACK_LIMIT=1 \
npm run test:quickjs
```

## GitHub Actions 大陆代理测试

仓库不包含公共免费代理。若要测试瓜子、Jpys 等地区敏感源，请在 GitHub
仓库的 **Settings → Secrets and variables → Actions → New repository secret**
新增：

```text
CN_PROXY_URL=http://用户名:密码@大陆代理地址:端口
```

支持 `socks5://`、`http://` 或 `https://` 代理 URL。Workflow 只在内部读取
该 secret，报告不会输出代理地址、用户名或密码。未配置时使用 GitHub
Runner 默认出口。

测试状态包括 `ok`、`needs-auth`、`sniff-required`、`empty`、
`empty-detail`、`no-playback`、`timeout`、`upstream-error`、
`plugin-error` 和 `invalid`。

import qrcode from "../lib/qrcode.js";
import {
    compatGetCookie, compatHttp, compatLocalDelete, compatLocalGet,
    compatLocalSet, compatProxyUrl, compatSetCookie,
} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const TIMEOUT = 15000;
const PROVIDERS = {
    ali: {name: "阿里云盘", login: "https://www.aliyundrive.com/sign/in", cookie: "https://auth.aliyundrive.com/"},
    quark: {name: "夸克网盘", login: "https://pan.quark.cn/", cookie: "https://pan.quark.cn/"},
    uc: {name: "UC网盘", login: "https://drive.uc.cn/", cookie: "https://drive.uc.cn/"},
    baidu: {name: "百度网盘", login: "https://pan.baidu.com/", cookie: "https://pan.baidu.com/"},
};

export default function createSpider(site) {
    let ready = false;

    function init() {
        ready = true;
    }

    function home() {
        ensure();
        return {
            class: [{type_id: "login", type_name: "扫码登录中心", type_flag: "1"}],
            list: loginCards(),
        };
    }

    function homeVod() {
        return {list: loginCards()};
    }

    function category() {
        return {page: 1, pagecount: 1, list: loginCards()};
    }

    async function detail(id) {
        const action = strip(String(id));
        return action.startsWith("login-") || action.startsWith("check-") ?
            {list: [cardForAction(action)]} : {list: []};
    }

    async function search(keyword) {
        const value = String(keyword || "").trim();
        return {list: loginCards().filter((item) => item.vod_name.includes(value))};
    }

    async function action(value) {
        ensure();
        if (value === "login-ali") {
            await createAliQr();
            return {msg: "阿里二维码已生成，请返回网盘登录中心查看并扫码"};
        }
        const provider = Object.keys(PROVIDERS).find((key) =>
            value === "login-" + key || value === "check-" + key);
        if (!provider) throw new Error("网盘登录中心不支持此操作: " + value);
        if (value === "check-ali") return checkAli();
        if (value === "login-" + provider) {
            return {web: {
                url: PROVIDERS[provider].login,
                mode: "view",
            }};
        }
        return checkCookie(provider);
    }

    async function play(flag, id) {
        return action(strip(String(id)));
    }

    async function proxy(params) {
        if (String(params.op || "") !== "ali-qr") return [404, "text/plain", "not found", {}];
        const existing = readAliState();
        const state = existing && Date.now() - Number(existing.createdAt || 0) < 4 * 60 * 1000
            ? existing : await createAliQr();
        const qr = qrcode(0, "M");
        qr.addData(state.codeContent);
        qr.make();
        const svg = toSvg(qr, 320);
        return [200, "image/svg+xml; charset=utf-8", svg, {
            "Cache-Control": "no-store",
            "Access-Control-Allow-Origin": "*",
        }];
    }

    function loginCards() {
        if (typeof ENV !== "undefined") {
            return Object.keys(PROVIDERS).map((provider) => ({
                vod_id: "settings-" + provider,
                vod_name: PROVIDERS[provider].name + "｜原生账号",
                vod_remarks: "在 Yingxia 设置 › 云盘账号中扫码登录",
                vod_pic: "",
                style: {type: "list"},
            }));
        }
        return Object.keys(PROVIDERS).flatMap((provider) => {
            const name = PROVIDERS[provider].name;
            const picture = provider === "ali" ? compatProxyUrl({op: "ali-qr"}) : icon(provider);
            return [
                {
                    vod_id: "action/login-" + provider,
                    vod_name: name + "｜扫码登录",
                    vod_remarks: provider === "ali" ? "打开阿里二维码" : "打开官方二维码登录页",
                    vod_pic: picture,
                    action: "login-" + provider,
                    style: {type: "list"},
                },
                {
                    vod_id: "action/check-" + provider,
                    vod_name: name + "｜确认/同步",
                    vod_remarks: "扫码确认后点此保存到本机",
                    vod_pic: picture,
                    action: "check-" + provider,
                    style: {type: "list"},
                },
            ];
        });
    }

    function cardForAction(value) {
        return loginCards().find((item) => item.action === value) || {
            vod_id: value,
            vod_name: value,
            vod_remarks: "",
            action: value,
        };
    }

    function checkCookie(provider) {
        const cookie = compatGetCookie(PROVIDERS[provider].cookie);
        if (!hasLoginCookie(provider, cookie)) {
            throw new Error(PROVIDERS[provider].name + " 未检测到登录 Cookie；请先扫码并关闭登录页后重试");
        }
        compatLocalSet(provider + "_cookie", String(cookie));
        return {msg: PROVIDERS[provider].name + " 已同步登录状态到本机 WebView Cookie"};
    }

    async function checkAli() {
        const state = readAliState();
        if (!state) throw new Error("请先打开“阿里云盘｜扫码登录”生成二维码");
        const body = "t=" + encodeURIComponent(state.t) +
            "&ck=" + encodeURIComponent(state.ck) +
            "&appName=aliyun_drive&appEntrance=web&isMobile=false&lang=zh_CN" +
            "&returnUrl=&fromSite=52&bizParams=&navlanguage=zh-CN&navPlatform=Android";
        const response = await compatHttp(
            "https://passport.aliyundrive.com/newlogin/qrcode/query.do?appName=aliyun_drive&fromSite=52&_bx-v=2.0.31",
            {
                method: "POST",
                body,
                headers: {
                    "User-Agent": UA,
                    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                    "Cookie": "cookie2=" + state.ck,
                },
                timeout: TIMEOUT,
                callTimeout: TIMEOUT,
            });
        assertHttp(response, "阿里扫码状态");
        const data = JSON.parse(String(response.content || "{}")).content;
        const qr = data && data.data;
        if (!qr) throw new Error("阿里扫码状态返回格式错误");
        if (qr.qrCodeStatus !== "CONFIRMED") {
            const tips = {
                NEW: "请用阿里云盘 App 扫描二维码",
                SCANED: "已扫码，请在手机上确认",
                EXPIRED: "二维码已过期，请重新生成",
                CANCELED: "扫码已取消，请重新生成",
            };
            if (qr.qrCodeStatus === "EXPIRED" || qr.qrCodeStatus === "CANCELED") compatLocalDelete("ali.qr");
            return {msg: tips[qr.qrCodeStatus] || "正在等待扫码确认"};
        }
        const decoded = JSON.parse(decodeBase64(String(qr.bizExt || "")));
        const token = String(decoded.refreshToken || decoded.refresh_token ||
            decoded.bizExt && (decoded.bizExt.refreshToken || decoded.bizExt.refresh_token) || "");
        if (!token || token.length < 20) throw new Error("阿里扫码确认成功，但未返回 refresh token");
        compatSetCookie("https://auth.aliyundrive.com/",
            "tvbox_refresh_token=" + encodeURIComponent(token) + "; Path=/; Max-Age=31536000");
        compatLocalSet("ali_refresh_token", token);
        compatLocalDelete("ali.qr");
        return {msg: "阿里云盘已扫码登录，refresh token 已仅保存在本机"};
    }

    async function createAliQr() {
        const response = await compatHttp(
            "https://passport.aliyundrive.com/newlogin/qrcode/generate.do?appName=aliyun_drive&fromSite=52&appName=aliyun_drive&appEntrance=web&isMobile=false&lang=zh_CN&returnUrl=&bizParams=&_bx-v=2.0.31",
            {headers: {"User-Agent": UA}, timeout: TIMEOUT, callTimeout: TIMEOUT});
        assertHttp(response, "阿里二维码生成");
        const body = JSON.parse(String(response.content || "{}"));
        const data = body && body.content && body.content.data;
        if (!data || !data.codeContent || !data.ck || !data.t) {
            throw new Error("阿里二维码生成接口返回格式错误");
        }
        const state = {
            codeContent: String(data.codeContent),
            ck: String(data.ck),
            t: String(data.t),
            createdAt: Date.now(),
        };
        compatLocalSet("ali.qr", JSON.stringify(state));
        return state;
    }

    function readAliState() {
        const saved = compatLocalGet("ali.qr", "");
        if (!saved) return null;
        try { return typeof saved === "string" ? JSON.parse(saved) : saved; }
        catch (_) { return null; }
    }

    function ensure() {
        if (!ready) throw new Error("网盘登录中心未初始化");
    }

    return {init, home, homeVod, category, detail, search, play, action, proxy};
}

function hasLoginCookie(provider, cookie) {
    const required = {
        quark: ["__pus", "ck", "token"],
        uc: ["__pus", "uc_token", "token"],
        baidu: ["BDUSS", "STOKEN"],
    }[provider] || [];
    return required.some((name) => new RegExp("(?:^|;\\s*)" + name + "=[^;]+", "i").test(String(cookie || "")));
}

function icon(provider) {
    return "";
}

function strip(value) {
    return value.replace(/^action\//, "");
}

function assertHttp(response, label) {
    if (!response || response.error) throw new Error(label + " 请求失败: " + (response && response.error || "unknown"));
    const code = Number(response.code || 0);
    if (code && (code < 200 || code >= 300)) throw new Error(label + " HTTP " + code);
}

function decodeBase64(value) {
    const binary = atob(value);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return new TextDecoder("utf-8").decode(bytes);
}

function toSvg(qr, size) {
    const count = qr.getModuleCount();
    const quiet = 4;
    const total = count + quiet * 2;
    let path = "";
    for (let row = 0; row < count; row++) {
        for (let col = 0; col < count; col++) {
            if (qr.isDark(row, col)) path += `M${col + quiet} ${row + quiet}h1v1h-1z`;
        }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

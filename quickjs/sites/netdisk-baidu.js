import {compatEnvGet, compatEnvSet, compatGetCookie, compatHttp, compatJson} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; U; Android 12; zh-CN; netdisk;12.24.6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36";
const PAN = "https://pan.baidu.com/";
const OPEN_TOKEN = "https://openapi.baidu.com/oauth/2.0/token";
const TIMEOUT = 30000;
const APP_ID = "250528";

export default function createSpider(site) {
    const siteKey = lower(site && site.key);
    let options = {}, cookie = "", accessToken = "", shareCookies = {};

    function init(ext) {
        options = mergeOptions(parseExt(ext, site && site.ext));
        const provider = lower(options.provider || options.adapter);
        if (siteKey && siteKey !== "baidu" && provider !== "baidu")
            throw new Error("Site.key 或 Site.ext.provider 必须选择 baidu");
        if (!siteKey && provider !== "baidu")
            throw new Error("Site.ext.provider 必须为 baidu");

        const bduss = first(options.baidu_bduss, options.bduss);
        const stoken = first(options.baidu_stoken, options.stoken);
        const rawCookie = first(options.baidu_cookie, options.baiduCookie, options.cookie,
            compatEnvGet("baidu_cookie"), readWebCookie());
        cookie = normalizeCookie(rawCookie, bduss, stoken);
        accessToken = first(options.baidu_access_token, options.access_token, compatEnvGet("baidu_access_token"));
        return "";
    }

    async function home() {
        ensureInit();
        return {
            class: [
                {type_id: "own:/", type_name: "百度网盘"},
                {type_id: "search", type_name: "搜索百度分享"},
            ],
            filters: {},
            list: [{
                vod_id: "action/baidu-login",
                vod_name: "百度网盘｜扫码登录",
                vod_remarks: "授权失效时打开官方登录页",
                action: "baidu-login",
                style: {type: "list"},
            }],
        };
    }

    async function homeVod() {
        ensureInit();
        return listOwn("/", 1);
    }

    async function category(tid, pg, filter, extend) {
        ensureInit();
        tid = String(tid || "");
        const extra = extend || filter || {};
        if (tid === "search" || tid.startsWith("search:")) {
            const keyword = first(extra.keyword, extra.kw, tid.slice(7));
            if (!keyword) return {list: [{vod_id: "search:输入关键词", vod_name: "输入要搜索的百度分享", style: {type: "input"}}]};
            return search(keyword, false, pg);
        }
        if (tid.startsWith("owndir:")) return listOwn(decodeURIComponent(tid.slice(7)) || "/", pg);
        if (tid.startsWith("own:")) return listOwn(decodeURIComponent(tid.slice(4)) || "/", pg);
        throw new Error("不支持的百度网盘分类: " + tid);
    }

    async function detail(id) {
        ensureInit();
        const raw = String(Array.isArray(id) ? id[0] : id || "").trim();
        if (!raw) throw new Error("百度网盘 detail 缺少资源 ID");
        if (raw.startsWith("own:") || raw.startsWith("ownfile:")) {
            const value = raw.startsWith("ownfile:") ? raw.slice(8) : raw.slice(4);
            const item = value.startsWith("/") ? {path: decodeURIComponent(value)} : decodeId(value);
            await requireAuth();
            const file = await ownFile(item.path);
            return ownVod(file);
        }

        const source = parseShare(raw);
        const share = await openShare(source);
        const files = await collectShareFiles(share);
        const playable = files.filter(isPlayable);
        if (!playable.length) throw new Error("该百度分享中没有可播放的音视频文件");
        const episodes = playable.map((file) => `${file.server_filename}$${encodeId({
            kind: "share",
            shareid: String(share.shareid),
            uk: String(share.uk),
            sekey: share.sekey,
            fsid: String(file.fs_id),
            name: file.server_filename || file.path.split("/").pop(),
            path: file.path,
            password: source.password,
        })}`);
        return {list: [{
            vod_id: raw,
            vod_name: share.title || source.title || "百度网盘分享",
            vod_pic: playable[0].thumbs && playable[0].thumbs.url3 || "",
            vod_remarks: `${playable.length} 个文件`,
            type_name: "百度网盘",
            vod_content: source.url,
            vod_play_from: "百度网盘",
            vod_play_url: episodes.join("#"),
        }]};
    }

    async function search(keyword, quick, pg) {
        ensureInit();
        keyword = String(keyword || "").trim();
        if (!keyword) return {list: []};
        const page = pageNumber(pg);
        const body = await requestJson("https://www.melost.cn/v1/search/disk", {
            method: "POST",
            headers: {
                "User-Agent": UA,
                Referer: "https://www.melost.cn/film/" + encodeURIComponent(keyword),
                Origin: "https://www.melost.cn",
                "Content-Type": "application/json",
            },
            data: JSON.stringify({
                page,
                q: keyword,
                user: "",
                exact: true,
                distinct: true,
                format: [".mp4", ".mkv", ".flv", ".rmvb", ".wmv", ".mov", ".m3u8", ".avi", ".mpg", ".mpeg"],
                share_time: "",
                order: "create_desc",
                size: 15,
                type: "BDY",
                exclude_user: [],
                adv_params: {wechat_pwd: "", platform: "pc"},
            }),
        }, "百度分享搜索");
        if (!body || !body.data || !Array.isArray(body.data.list))
            throw new Error("百度分享搜索返回了无效数据");
        const rows = body.data.list.filter((item) => item && item.link && item.disk_name);
        return {list: rows.map((item) => ({
            vod_id: String(item.link),
            vod_name: clean(String(item.disk_name).replace(/<em>/g, "").replace(/<\/em>/g, "")),
            vod_pic: "",
            vod_remarks: item.shared_time || "",
            type_name: "百度网盘",
        }))};
    }

    async function play(flag, id) {
        ensureInit();
        if (String(id) === "action/baidu-login" || String(id) === "baidu-login") {
            return loginAction();
        }
        const item = decodeId(id);
        await requireAuth();
        let path;
        if (item.kind === "own") {
            path = item.path;
        } else if (item.kind === "share") {
            path = await transferShareFile(item);
        } else {
            throw new Error("不支持的百度网盘播放 ID");
        }
        if (!path) throw new Error("百度文件转存后未返回目标路径");
        const url = await resolveDlink(path);
        const headers = {
            "User-Agent": mediaUserAgent(),
            Referer: PAN,
            Origin: "https://pan.baidu.com",
        };
        if (cookie) headers.Cookie = cookie;
        return {parse: 0, jx: 0, url, header: headers};
    }

    async function listOwn(path, page) {
        await requireAuth();
        const pg = pageNumber(page);
        const params = {
            clienttype: "0", app_id: APP_ID, web: "1", dp_logid: logid(),
            order: "name", desc: "0", dir: path || "/", num: "100", page: String(pg),
        };
        const body = await apiJson(PAN + "api/list", params, {}, "百度网盘目录");
        const files = arrayOf(body.list);
        return {list: files.map((file) => ({
            vod_id: Number(file.isdir) === 1
                ? "owndir:" + encodeURIComponent(file.path)
                : "ownfile:" + encodeURIComponent(file.path),
            vod_name: file.server_filename || file.path.split("/").pop(),
            vod_pic: file.thumbs && file.thumbs.url3 || "",
            vod_remarks: Number(file.isdir) === 1 ? "目录" : formatSize(file.size),
            style: Number(file.isdir) === 1 ? {type: "list"} : undefined,
        }))};
    }

    async function action(value) {
        if (String(value) === "baidu-login") return loginAction();
        throw new Error("不支持的百度网盘操作: " + value);
    }

    function loginAction() {
        return {
            web: {
                url: "https://pan.baidu.com/",
                mode: "view",
            },
        };
    }

    async function ownFile(path) {
        const body = await apiJson(PAN + "api/list", {
            clienttype: "0", app_id: APP_ID, web: "1", dp_logid: logid(),
            order: "name", desc: "0", dir: parentPath(path), num: "100", page: "1",
        }, {}, "百度网盘文件");
        const file = arrayOf(body.list).find((row) => String(row.path) === String(path));
        if (!file) throw new Error("百度网盘中不存在文件: " + path);
        return file;
    }

    function ownVod(file) {
        if (Number(file.isdir) === 1) {
            throw new Error("目录不能直接播放；请从百度网盘分类进入该目录");
        }
        return {list: [{
            vod_id: "ownfile:" + encodeURIComponent(file.path),
            vod_name: file.server_filename || file.path.split("/").pop(),
            vod_pic: file.thumbs && file.thumbs.url3 || "",
            vod_remarks: formatSize(file.size),
            vod_play_from: "百度网盘",
            vod_play_url: (file.server_filename || "播放") + "$" + encodeId({kind: "own", path: file.path}),
        }]};
    }

    async function openShare(source) {
        if (source.password) {
            const verified = await postFormJson(PAN + "share/verify", {
                t: String(Date.now()), surl: source.surl, channel: "chunlei", web: "1",
                app_id: APP_ID, bdstoken: "", clienttype: "0",
            }, {pwd: source.password, vcode: "", vcode_str: ""}, {}, "百度分享提取码验证", false);
            assertBaidu(verified, "提取码验证");
            const bdclnd = first(verified.randsk, verified.data && verified.data.randsk);
            if (bdclnd) shareCookies.BDCLND = bdclnd;
        }
        const init = await requestJson(appendQuery(PAN + "share/init", {
            surl: source.surl,
            pwd: source.password,
        }), {
            headers: shareHeaders(source.url),
        }, "百度分享初始化");
        if (init && init.data && typeof init.data === "object")
            Object.assign(init, init.data);
        assertBaidu(init, "分享初始化");
        const sekey = first(init.seckey, init.sekey, init.data && init.data.seckey, init.data && init.data.sekey, init.randsk, shareCookies.BDCLND);
        if (!init.shareid || !init.uk || !sekey)
            throw new Error("百度分享初始化未返回 shareid/uk/sekey");
        return {surl: source.surl, shareid: init.shareid, uk: init.uk, sekey, title: init.title || ""};
    }

    async function collectShareFiles(share) {
        const results = [], queue = [{path: "/", depth: 0}], seenDirs = {};
        while (queue.length && Object.keys(seenDirs).length < 30) {
            const dir = queue.shift();
            if (dir.depth > 4 || seenDirs[dir.path]) continue;
            seenDirs[dir.path] = true;
            for (let page = 1; page <= 10; page++) {
                const params = dir.path === "/"
                    ? {
                        web: "5", desc: "1", showempty: "0", page: String(page), num: "100",
                        order: "time", shorturl: share.surl, root: "1", view_mode: "1",
                        channel: "chunlei", bdstoken: "", clienttype: "0",
                    }
                    : {
                        is_from_web: "true", sekey: share.sekey, uk: String(share.uk),
                        shareid: String(share.shareid), order: "name", desc: "0", showempty: "0",
                        view_mode: "1", web: "1", page: String(page), num: "100",
                        dir: "/sharelink" + share.uk + "-" + dir.path,
                        channel: "chunlei", app_id: APP_ID, bdstoken: "", clienttype: "0",
                    };
                const body = await apiJson(PAN + "share/list", params, shareHeaders(), "百度分享列表", true);
                assertBaidu(body, "分享列表");
                const rows = arrayOf(body.list);
                for (const file of rows) {
                    if (Number(file.isdir) === 1) queue.push({path: file.path, depth: dir.depth + 1});
                    else results.push(file);
                }
                if (rows.length < 100) break;
            }
        }
        return results;
    }

    async function transferShareFile(item) {
        await requireAuth();
        const savePath = normalizeSavePath(options.baidu_save_path || options.save_path);
        const template = await getTemplateToken();
        const params = {
            shareid: item.shareid, from: item.uk, sekey: item.sekey,
            ondup: "newcopy", async: "1", channel: "chunlei", web: "1",
            app_id: APP_ID, bdstoken: template, logid: logid(), clienttype: "0", dp_logid: logid(),
        };
        const body = await postFormJson(PAN + "share/transfer", params, {
            fsidlist: "[" + JSON.stringify(String(item.fsid)) + "]",
            path: savePath,
        }, authHeaders(PAN), "百度分享转存");
        assertBaidu(body, "分享转存");
        let result = body.extra && arrayOf(body.extra.list)[0] || arrayOf(body.list)[0];
        let target = result && first(result.to, result.path);
        if (!target && body.task_id) target = await waitTransfer(body.task_id);
        if (!target && Number(body.errno || 0) === 0) {
            target = await findTransferredPath(savePath, item.name);
        }
        if (!target) throw new Error("百度分享转存未返回文件路径（可能仍在后台或空间不足）");
        return target;
    }

    async function waitTransfer(taskId) {
        for (let attempt = 0; attempt < 15; attempt++) {
            if (attempt) await Promise.resolve();
            const body = await apiJson(PAN + "share/taskquery", {
                taskid: String(taskId), clienttype: "0", app_id: APP_ID, web: "1",
            }, authHeaders(PAN), "百度转存任务");
            const task = body.list ? arrayOf(body.list)[0] : body;
            const target = task && first(task.to, task.path, task.file_path);
            if (target) return target;
            const status = Number(task && (task.status != null ? task.status : task.task_status));
            if (status === 2 || status === 3 || Number(body.errno) < 0) return "";
        }
        return "";
    }

    async function findTransferredPath(dir, name) {
        const body = await apiJson(PAN + "api/list", {
            clienttype: "0", app_id: APP_ID, web: "1", dp_logid: logid(),
            order: "time", desc: "1", dir, num: "100", page: "1",
        }, {}, "百度转存结果");
        const file = arrayOf(body.list).find((row) => Number(row.isdir) !== 1 &&
            (String(row.server_filename) === name || String(row.server_filename).includes(name)));
        return file && file.path || "";
    }

    async function resolveDlink(path) {
        const params = {
            type: "M3U8_FLV_264_480", path, clienttype: "80",
            channel: "android_12_" + (options.baidu_device || "tvbox") + "_bd-netdisk_1042592e",
            origin: "dlna", check_blue: "1", app_id: APP_ID, devuid: "",
            network_type: "wifi", version: "12.11.9",
        };
        const media = await apiJson(PAN + "api/mediainfo", params, authHeaders(PAN), "百度播放地址");
        assertBaidu(media, "播放地址");
        const candidate = first(
            media.dlink, media.info && media.info.dlink,
            media.data && media.data.dlink, media.data && media.data.info && media.data.info.dlink
        );
        if (candidate) return addOrigin(String(candidate).split("---")[0]);
        throw new Error("百度未返回可用 dlink；账号可能需要会员、文件受限或触发安全验证");
    }

    async function getTemplateToken() {
        if (options.baidu_bdstoken || options.bdstoken)
            return first(options.baidu_bdstoken, options.bdstoken);
        const body = await apiJson(PAN + "api/gettemplatevariable",
            {fields: '["bdstoken"]'}, authHeaders(PAN), "百度安全令牌");
        const token = first(body.bdstoken, body.result && body.result.bdstoken,
            body.data && body.data.bdstoken, body.data && body.data.result && body.data.result.bdstoken);
        if (!token) throw new Error("无法取得百度 bdstoken；请重新登录并提供有效 BDUSS/STOKEN");
        return token;
    }

    async function requireAuth(forceRefresh) {
        const latest = first(
            compatEnvGet("baidu_cookie"),
            options.baidu_cookie,
            options.cookie,
            readWebCookie()
        );
        if (latest && (forceRefresh || !cookie || latest !== cookie)) {
            cookie = normalizeCookie(latest, options.bduss, options.stoken);
        }
        if (cookie) {
            const hasBduss = /(?:^|;\s*)BDUSS=[^;]+/i.test(cookie);
            const hasStoken = /(?:^|;\s*)STOKEN=[^;]+/i.test(cookie);
            if (hasBduss && hasStoken) return;
        }
        if (accessToken) return;
        const refreshToken = first(options.baidu_refresh_token, options.refresh_token);
        const clientId = first(options.baidu_client_id, options.client_id);
        const clientSecret = first(options.baidu_client_secret, options.client_secret);
        if (refreshToken) {
            if (!clientId || !clientSecret)
                throw new Error("使用百度 refresh token 必须同时提供 baidu_client_id 和 baidu_client_secret");
            const refreshed = await postFormJson(OPEN_TOKEN, {}, {
                grant_type: "refresh_token", refresh_token: refreshToken,
                client_id: clientId, client_secret: clientSecret,
            }, {"User-Agent": UA}, "百度 OAuth 刷新");
            accessToken = first(refreshed.access_token);
            if (!accessToken) throw new Error("百度 OAuth 刷新失败：" + oauthError(refreshed));
            return;
        }
        throw new Error("百度授权无效：请点击“百度网盘｜扫码登录”重新登录");
    }

    async function apiJson(url, query, headers, label, anonymous) {
        const params = Object.assign({}, query || {});
        if (accessToken) params.access_token = accessToken;
        return requestJson(appendQuery(url, params), {
            headers: Object.assign({}, headers || {}, anonymous ? shareHeaders() : authHeaders(url)),
        }, label);
    }

    async function postFormJson(url, query, form, headers, label, auth) {
        const params = Object.assign({}, query || {});
        if (accessToken && auth !== false) params.access_token = accessToken;
        return requestJson(appendQuery(url, params), {
            method: "POST",
            headers: Object.assign({"Content-Type": "application/x-www-form-urlencoded"}, headers || {}),
            data: formEncode(form),
        }, label);
    }

    async function requestJson(url, request, label) {
        const response = await compatHttp(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, request || {}));
        assertHttp(response, label || url);
        const text = String(response.content || "");
        if (!text) throw new Error((label || url) + " 返回空响应");
        if (/captcha|验证码|安全验证|人机验证/i.test(text))
            throw new Error("百度返回验证码/安全验证；请在浏览器完成登录验证并更新 baidu_cookie 后重试");
        captureCookie(response);
        let body;
        try { body = JSON.parse(text); }
        catch (_) { throw new Error((label || url) + " 返回的不是 JSON"); }
        return body;
    }

    function authHeaders(referer) {
        const latest = first(compatEnvGet("baidu_cookie"), readWebCookie());
        if (latest) cookie = normalizeCookie(latest, options.bduss, options.stoken);
        const headers = {"User-Agent": UA, Referer: referer || PAN};
        if (cookie) headers.Cookie = cookie;
        return headers;
    }

    function readWebCookie() {
        try { return compatGetCookie(PAN); }
        catch (_) { return ""; }
    }

    function shareHeaders(referer) {
        const headers = {"User-Agent": UA, Referer: referer || PAN};
        const values = Object.keys(shareCookies).map((key) => `${key}=${shareCookies[key]}`);
        if (values.length) headers.Cookie = values.join("; ");
        else if (cookie) headers.Cookie = cookie;
        return headers;
    }

    function captureCookie(response) {
        const headers = response.headers || {};
        let values = headers["set-cookie"] || headers["Set-Cookie"];
        if (!Array.isArray(values)) values = values == null ? [] : [values];
        for (const line of values) {
            for (const pair of String(line).split(/,(?=\s*[A-Za-z0-9_-]+=)/)) {
                const match = pair.match(/^\s*([^=;]+)=([^;]+)/);
                if (match && /^(BDCLND|PANPSC|STOKEN)$/i.test(match[1])) shareCookies[match[1]] = match[2];
            }
        }
        if (cookie && (shareCookies.STOKEN || shareCookies.BDCLND || shareCookies.PANPSC)) {
            cookie = normalizeCookie(
                cookie + "; " + Object.keys(shareCookies).map((key) =>
                    key + "=" + shareCookies[key]).join("; ")
            );
            compatEnvSet("baidu_cookie", cookie);
        }
    }

    function ensureInit() {
        if (!options) throw new Error("百度网盘爬虫未初始化");
    }

    return {init, home, homeVod, category, detail, search, play, action};
}

function parseShare(input) {
    let raw = String(input || "").trim().replace(/^bd-:/, PAN + "s/");
    let password = "";
    const passwordMatch = raw.match(/(?:[?&]pwd=|提取码[:：]\s*)([A-Za-z0-9]{4})/i);
    if (passwordMatch) password = passwordMatch[1];
    let surl = "", title = "";
    let match = raw.match(/pan\.baidu\.com\/s\/([^/?&#\s]+)/i);
    if (!match) match = raw.match(/[?&]surl=([^&#\s]+)/i);
    if (match) surl = decodeURIComponent(match[1]);
    if (!surl) {
        match = raw.match(/(?:^|\s)(1[A-Za-z0-9_-]{6,})(?:\s|$)/);
        if (match) surl = match[1].replace(/^1/, "");
    }
    if (!surl) throw new Error("无法从输入提取百度分享 surl/分享链接");
    if (surl.length > 1 && surl[0] === "1") surl = surl.slice(1);
    const titleMatch = raw.match(/^(.*?)https?:\/\//);
    if (titleMatch) title = clean(titleMatch[1]);
    return {
        surl, password, title,
        url: PAN + "s/1" + surl + (password ? "?pwd=" + encodeURIComponent(password) : ""),
    };
}

function parseExt(ext, siteExt) {
    let value = ext != null && ext !== "" ? ext : siteExt;
    if (value == null || value === "") return {};
    if (typeof value === "string") {
        value = value.trim();
        if (value.startsWith("{")) {
            const parsed = JSON.parse(value);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Site.ext 必须是对象");
            return parsed;
        }
        throw new Error("Baidu Site.ext 必须是对象或 JSON 对象");
    }
    if (typeof value !== "object" || Array.isArray(value)) throw new Error("Site.ext 必须是对象");
    return value;
}

function mergeOptions(ext) {
    const nested = {};
    if (ext.local && typeof ext.local === "object") Object.assign(nested, ext.local);
    if (ext.baidu && typeof ext.baidu === "object") Object.assign(nested, ext.baidu);
    return Object.assign({}, nested, ext);
}

function normalizeCookie(raw, bduss, stoken) {
    raw = String(raw || "").trim();
    if (raw && !/[=;]/.test(raw)) bduss = raw;
    if (raw) {
        try {
            if (raw.startsWith("{")) {
                const parsed = JSON.parse(raw);
                raw = first(parsed.baidu_cookie, parsed.cookie, parsed.bd_cookie);
                bduss = first(bduss, parsed.bduss);
                stoken = first(stoken, parsed.stoken);
            }
        } catch (_) {
            // A cookie string may happen to begin with "{", but it remains unusable as credentials.
        }
    }
    const pairs = {};
    for (const part of String(raw || "").split(";")) {
        const at = part.indexOf("=");
        if (at > 0) pairs[part.slice(0, at).trim()] = part.slice(at + 1).trim();
    }
    if (bduss) pairs.BDUSS = stripCookiePrefix(bduss, "BDUSS");
    if (stoken) pairs.STOKEN = stripCookiePrefix(stoken, "STOKEN");
    return Object.keys(pairs).map((key) => key + "=" + pairs[key]).filter((x) => !x.endsWith("=")).join("; ");
}

function stripCookiePrefix(value, name) {
    value = String(value || "").trim();
    const match = value.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)", "i"));
    return match ? match[1] : value;
}

function assertBaidu(body, label) {
    if (!body || typeof body !== "object") throw new Error(label + " 返回了空数据");
    const errno = Number(body.errno != null ? body.errno : 0);
    if (!errno) return;
    if (errno === -9) throw new Error("百度分享需要正确的提取码");
    if (errno === -12 || errno === -62) throw new Error("百度触发验证码/安全验证；请在浏览器完成验证并更新 cookie");
    if (errno === -6 || errno === 112 || errno === 2) throw new Error("百度授权已失效，请更新 BDUSS/STOKEN");
    if (errno === 12) throw new Error("百度网盘容量不足或目标目录不可用");
    throw new Error(label + " 失败（errno " + errno + "：" + first(body.errmsg, body.show_msg, body.message, "未知错误") + "）");
}

function assertHttp(response, label) {
    if (!response || response.error) throw new Error(label + " 请求失败: " + (response && response.error || "unknown"));
    const code = Number(response.code || 0);
    if (code && (code < 200 || code >= 400)) throw new Error(label + " HTTP " + code);
}

function isPlayable(file) {
    const name = lower(file.server_filename || file.path);
    const category = Number(file.category);
    return category === 1 || /\\.(mp4|mkv|flv|rmvb|wmv|mov|m3u8|avi|mpg|mpeg|ts|iso|mp3|flac|m4a|aac|wav)$/i.test(name);
}

function appendQuery(url, params) {
    const query = Object.keys(params || {}).filter((key) => params[key] != null && params[key] !== "")
        .map((key) => encodeURIComponent(key) + "=" + encodeURIComponent(String(params[key]))).join("&");
    return query ? url + (url.includes("?") ? "&" : "?") + query : url;
}

function formEncode(params) {
    return Object.keys(params || {}).map((key) =>
        encodeURIComponent(key) + "=" + encodeURIComponent(String(params[key] == null ? "" : params[key]))
    ).join("&");
}

function encodeId(value) {
    return "baidu:" + encodeURIComponent(JSON.stringify(value));
}

function decodeId(id) {
    const raw = String(id || "").replace(/^baidu:/, "");
    if (!raw.startsWith("{")) return JSON.parse(decodeURIComponent(raw));
    return JSON.parse(raw);
}

function normalizeSavePath(value) {
    value = "/" + String(value || "/TVBox").trim().replace(/^\/+|\/+$/g, "");
    return value === "/" ? "/TVBox" : value;
}

function addOrigin(url) { return url.includes("origin=") ? url : url + (url.includes("?") ? "&" : "?") + "origin=dlna"; }
function parentPath(path) { const i = String(path || "").lastIndexOf("/"); return i > 0 ? String(path).slice(0, i) : "/"; }
function logid() { return encodeURIComponent(String(Math.floor(Math.random() * 1e16))); }
function mediaUserAgent() { return "netdisk;12.24.6;" + (typeof QuickJS !== "undefined" && QuickJS.platform || "android-android") + ";12;JSbridge4.4.0;jointBridge;1.1.0"; }
function oauthError(body) { return first(body && body.error_description, body && body.error, "未知错误"); }
function lower(value) { return String(value || "").trim().toLowerCase(); }
function first() { for (const value of arguments) if (value != null && String(value).trim()) return String(value); return ""; }
function pageNumber(value) { return Math.max(1, Number(value) || 1); }
function arrayOf(value) { return Array.isArray(value) ? value : []; }
function clean(value) { return String(value || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim(); }
function formatSize(value) { const n = Number(value) || 0; return n > 1073741824 ? (n / 1073741824).toFixed(1) + " GB" : n > 1048576 ? (n / 1048576).toFixed(0) + " MB" : n ? Math.ceil(n / 1024) + " KB" : ""; }
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

import {
    compatEnvGet, compatEnvSet, compatGetCookie, compatHttp, compatJson,
    compatLocalGet, compatLocalSet, compatSleep,
} from "../lib/runtime.js";

const NETDISK_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
const NETDISK_TIMEOUT = 15000;
const QUARK_API = "https://drive-pc.quark.cn/";
const QUARK_SHARE_API = "https://drive.quark.cn/";
const UC_API = "https://pc-api.uc.cn/";
const MELost_API = "https://www.melost.cn/v1/search/disk";

export default function createSpider(site) {
    let state;

    function init(ext) {
        const parsed = parseNetdiskExt(ext, site);
        const siteKey = String(site && site.key || "").toLowerCase();
        const requested = ["quark", "uc", "pushquark", "pushuc"].includes(parsed.provider || parsed.adapter)
            ? String(parsed.provider || parsed.adapter).toLowerCase()
            : ["quark", "uc", "pushquark", "pushuc"].includes(siteKey)
            ? siteKey
            : String(parsed.provider || parsed.adapter || parsed.key || siteKey).toLowerCase();
        const provider = normalizeProvider(requested);
        state = createNetdiskAdapter(provider, parsed);
    }

    function ensure() {
        if (!state) throw new Error("网盘爬虫未初始化");
        return state;
    }

    return {
        init,
        async home() {
            return ensure().home();
        },
        async homeVod() {
            return {list: []};
        },
        async category(tid, pg, filter, extend) {
            return ensure().category(String(tid || ""), pageNumber(pg), extend || filter || {});
        },
        async detail(id) {
            return ensure().detail(Array.isArray(id) ? id[0] : id);
        },
        async search(keyword, quick, pg) {
            return ensure().search(String(keyword || ""), pageNumber(pg));
        },
        async play(flag, id) {
            return ensure().play(String(flag || ""), String(id || ""));
        },
    };
}

function createNetdiskAdapter(provider, ext) {
    const isQuark = provider === "quark";
    const providerName = isQuark ? "Quark" : "UC";
    const cookieKey = isQuark ? "quark_cookie" : "uc_cookie";
    const tokenKey = isQuark ? "quark_token" : "uc_token";
    let cookie = firstValue(ext[cookieKey], compatEnvGet(cookieKey), readLocal(cookieKey), readWebCookie(provider));
    let token = firstDefined(ext[tokenKey], compatEnvGet(tokenKey, ""), readLocal(tokenKey));
    const st = firstValue(ext[isQuark ? "quark_st" : "uc_st"], readLocal(isQuark ? "quark_st" : "uc_st"));
    const threadLimit = positiveInt(firstValue(
        ext[isQuark ? "quark_thread_limit" : "uc_thread_limit"],
        readLocal(isQuark ? "quark_thread_limit" : "uc_thread_limit")
    ), 1);
    const vipThreadLimit = positiveInt(firstValue(
        ext[isQuark ? "quark_vip_thread_limit" : "uc_vip_thread_limit"],
        readLocal(isQuark ? "quark_vip_thread_limit" : "uc_vip_thread_limit")
    ), threadLimit);
    const flags = String(firstValue(
        ext[isQuark ? "quark_flags" : "uc_flags"],
        readLocal(isQuark ? "quark_flags" : "uc_flags"),
        "4kz|auto"
    )).split("|").filter(Boolean);
    const referer = isQuark ? "https://pan.quark.cn/" : "https://drive.uc.cn/";
    const api = trimSlash(firstValue(ext[isQuark ? "quark_api" : "uc_api"], readLocal(isQuark ? "quark_api" : "uc_api"), isQuark ? QUARK_API : UC_API)) + "/";
    const shareApi = isQuark ? QUARK_SHARE_API : api;
    const saveFolder = String(firstValue(
        ext[isQuark ? "quark_save_folder_id" : "uc_save_folder_id"],
        readLocal(isQuark ? "quark_save_folder_id" : "uc_save_folder_id"),
        "0"
    ));
    const searchType = String(firstValue(ext.pan_search_type, isQuark ? "QUARK" : "UC"));
    const searchApi = String(firstValue(ext.pan_search_url, readLocal("pan_search_url"), MELost_API));
    const episodeValues = Object.create(null);

    token = normalizeToken(token);

    async function home() {
        return {
            class: [
                {type_id: "search", type_name: providerName + " 网盘搜索"},
                {type_id: "push", type_name: providerName + " 分享链接"},
            ],
            list: [{
                vod_id: "input:" + provider,
                vod_name: "粘贴 " + providerName + " 分享链接",
                vod_pic: "",
                vod_remarks: "仅支持已有 Cookie，验证码/扫码/2FA 不支持",
                style: {type: "input"},
            }],
            filters: {},
        };
    }

    async function category(tid, pg, extend) {
        const value = String(extend.kw || extend.keyword || "").trim();
        if (tid === "push" || tid.startsWith("input:")) {
            return value ? detailFromShare(value) : {list: [], folder: true};
        }
        if (isShareLink(value)) {
            return value ? detailFromShare(value) : {list: [], folder: true};
        }
        return value ? search(value, pg) : {list: [], folder: true};
    }

    async function detail(id) {
        if (String(id || "").startsWith("input:")) return {
            list: [{
                vod_id: id, vod_name: "粘贴 " + providerName + " 分享链接", vod_tag: "folder",
                style: {type: "input"}, vod_play_from: "", vod_play_url: "",
            }],
        };
        const input = extractShare(String(id || ""));
        return detailFromShare(input);
    }

    async function detailFromShare(input) {
        await ensureUcToken();
        const share = parseShare(input, provider);
        const session = await getShareSession(share);
        const files = await enumerate(session, share.pdir, 1, []);
        const playable = files.filter(isPlayable);
        if (!playable.length) throw new Error(providerName + " 分享中没有可播放的视频文件");
        const title = session.title || share.id;
        const episodes = playable.map((file) => {
            const name = cleanEpisodeName(file.file_name);
            const encoded = encodeEpisode(provider, {
                share: share.id,
                pdir: share.pdir || "",
                passcode: share.passcode || "",
                stoken: session.stoken,
                fid: file.fid,
                token: file.share_fid_token || file.shareFidToken || "",
                parent: file.pdir_fid || share.pdir || "0",
                name: file.file_name,
            });
            episodeValues[name] = encoded;
            episodeValues[String(file.file_name || "")] = encoded;
            return name + "$" + encoded;
        });
        const picture = String(playable.find((x) => x.big_thumbnail) && playable.find((x) => x.big_thumbnail).big_thumbnail || "");
        return {
            list: [{
                vod_id: input,
                vod_name: title,
                vod_pic: picture,
                vod_remarks: providerName + " 分享",
                vod_content: "文件数 " + playable.length,
                vod_play_from: providerName + (flags.length ? " " + flags.join(" / ") : ""),
                vod_play_url: episodes.join("#"),
            }],
        };
    }

    async function search(keyword, pg) {
        if (!keyword.trim()) return {list: []};
        await ensureUcToken();
        const request = {
            page: pg,
            q: keyword,
            user: "",
            exact: true,
            distinct: true,
            share_time: "",
            order: "create_desc",
            size: 15,
            type: searchType,
            exclude_user: [],
            format: [".mp4", ".mkv", ".flv", ".rmvb", ".wmv", ".mov", ".m3u8", ".avi", ".mpg", ".mpeg"],
            adv_params: {wechat_pwd: "", platform: "pc"},
        };
        const response = await netdiskHttp(searchApi, {
            method: "POST",
            data: JSON.stringify(request),
            postType: "json",
            headers: {
                "User-Agent": NETDISK_UA,
                Referer: "https://www.melost.cn/film/" + encodeURIComponent(keyword),
                Origin: "https://www.melost.cn",
                Cookie: cookie,
            },
        }, "网盘搜索");
        const body = parseNetdiskJson(response.content, "网盘搜索");
        const rows = arrayValue(body.data && body.data.list || body.list);
        return {
            page: pg,
            pagecount: body.data && body.data.total ? Math.ceil(Number(body.data.total) / 15) : pg,
            limit: 15,
            list: rows.map((row) => ({
                vod_id: String(row.link || row.url || ""),
                vod_name: cleanText(row.disk_name || row.title || row.name),
                vod_pic: String(row.pic || row.cover || ""),
                vod_remarks: String(row.shared_time || row.share_time || ""),
            })).filter((row) => row.vod_id && matchesProvider(row.vod_id, provider)),
        };
    }

    async function play(flag, encoded) {
        const raw = String(encoded || "").trim();
        if (!raw.startsWith("nd:")) {
            encoded = episodeValues[raw] || episodeValues[raw.split("|").pop().trim()] || "";
            if (!encoded) {
                throw new Error(`无法从播放值解析 Quark/UC 文件 ID: ${raw}`);
            }
        }
        const file = decodeEpisode(encoded);
        if (file.provider && normalizeProvider(file.provider) !== provider) {
            throw new Error("播放值与当前网盘 provider 不一致");
        }
        const session = await getShareSession({
            id: file.share,
            pdir: file.pdir || "",
            passcode: file.passcode || "",
        }, file.stoken);
        let url = await sharedDownload(file, session);
        if (!url) {
            const saved = await saveAndResolve(file, session);
            url = await ownDownload(saved);
        }
        if (!url) throw new Error(providerName + " 视频 URL 获取失败");
        await ensureUcToken();
        return {
            parse: 0,
            jx: 0,
            url: url,
            header: {
                "User-Agent": isQuark
                    ? "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
                    : NETDISK_UA,
                Referer: referer,
                ...(isQuark ? {"Accept-Encoding": "identity"} : {
                    Origin: referer.replace(/\/$/, ""),
                    Cookie: cookie,
                }),
            },
            threads: isQuark ? 1 : Math.max(threadLimit, vipThreadLimit),
        };
    }

    async function sharedDownload(file, session) {
        const path = isQuark
            ? api + "1/clouddrive/file/download?pr=ucpro&fr=pc&uc_param_str="
            : api + "1/clouddrive/file/download?entry=ft&fr=wechat&pr=UCBrowser";
        const payload = isQuark
            ? {fids: [file.fid], pwd_id: file.share, stoken: session.stoken, fids_token: [file.token]}
            : {fids: [file.fid], pwd_id: file.share, stoken: session.stoken, fids_token: [file.token]};
        try {
            const body = await requestJson(path, payload, "分享直链");
            const url = extractDownloadUrl(body);
            return url;
        } catch (error) {
            if (isAuthorizationError(error)) throw error;
            return "";
        }
    }

    async function saveAndResolve(file, session) {
        const path = isQuark
            ? shareApi + "1/clouddrive/share/sharepage/save?pr=ucpro&fr=pc&uc_param_str=&__dt=&__t="
            : api + "1/clouddrive/share/sharepage/save?pr=UCBrowser&fr=pc&uc_param_str=&__dt=&__t=";
        const body = await requestJson(path, {
            fid_list: [file.fid],
            fid_token_list: [file.token],
            to_pdir_fid: saveFolder,
            pwd_id: file.share,
            stoken: session.stoken,
            pdir_fid: file.parent || "0",
        }, providerName + " 转存");
        const data = body.data || body;
        const task = data.task_resp && data.task_resp.data || data;
        let taskId = String(data.task_id || task.task_id || "");
        let savedFid = firstArrayValue(task.save_as && task.save_as.save_as_top_fids ||
            data.save_as && data.save_as.save_as_top_fids);
        if (!savedFid && taskId) {
            for (let attempt = 0; attempt < 3 && !savedFid; attempt++) {
                if (attempt) await compatSleep(700);
                const taskUrl = api + "1/clouddrive/task?pr=" +
                    (isQuark ? "ucpro" : "UCBrowser") + "&fr=pc&uc_param_str=&task_id=" +
                    encodeURIComponent(taskId) + "&retry_index=0&__dt=&__t=";
                const taskBody = await requestGetJson(taskUrl, "转存任务");
                const taskData = taskBody.data || taskBody;
                const save = taskData.save_as || taskData.task_resp && taskData.task_resp.data &&
                    taskData.task_resp.data.save_as;
                savedFid = firstArrayValue(save && save.save_as_top_fids);
                taskId = String(taskId || taskData.task_id || "");
            }
        }
        if (!savedFid) throw new Error(providerName + " 转存未返回新 fid；可能空间不足或分享禁止转存");
        return savedFid;
    }

    async function ownDownload(fid) {
        const body = await requestJson(
            api + "1/clouddrive/file/download?pr=" +
                (isQuark ? "ucpro" : "UCBrowser") + "&fr=pc&uc_param_str=",
            {fids: [fid]},
            providerName + " 下载地址"
        );
        return extractDownloadUrl(body);
    }

    async function getShareSession(share, existingToken) {
        let stoken = String(existingToken || "");
        if (!stoken) {
            const body = await requestJson(
                shareApi + "1/clouddrive/share/sharepage/token?pr=" +
                    (isQuark ? "ucpro" : "UCBrowser") + "&fr=pc&uc_param_str=&__dt=&__t=",
                {
                    pwd_id: share.id,
                    passcode: share.passcode || "",
                    support_visit_limit_private_share: true,
                },
                providerName + " 分享 token"
            );
            const data = body.data || body;
            stoken = String(data.stoken || data.share_token || data.token || "");
        }
        if (!stoken) throw new Error(providerName + " 分享 token 获取失败或分享已失效");
        return Object.assign({}, share, {stoken});
    }

    async function enumerate(session, pdir, pg, output, refreshed) {
        const pageSize = 100;
        const path = shareApi + "1/clouddrive/share/sharepage/detail?pr=" +
            (isQuark ? "ucpro" : "UCBrowser") + "&fr=pc&uc_param_str=&pwd_id=" +
            encodeURIComponent(session.id) + "&stoken=" + encodeURIComponent(session.stoken) +
            (pdir ? "&pdir_fid=" + encodeURIComponent(pdir) : "&pdir_fid=") +
            "&force=0&_page=" + pg + "&_size=" + pageSize +
            "&_fetch_banner=0&_fetch_share=0&_fetch_total=1&_sort=file_type:asc,file_name:asc";
        let body;
        try {
            body = await requestGetJson(path, providerName + " 目录");
        } catch (error) {
            if (!/stoken|share.*token|分享.*token|过期/i.test(String(error && error.message || error))) throw error;
            if (refreshed) throw new Error(providerName + " 分享 token 刷新后仍失效");
            session.stoken = (await getShareSession({
                id: session.id, pdir: pdir, passcode: session.passcode || "",
            })).stoken;
            return enumerate(session, pdir, pg, output, true);
        }
        const data = body.data || {};
        const rows = arrayValue(data.list || data.files || body.list);
        const metadata = body.metadata || data.metadata || {};
        for (const row of rows) {
            if (Number(row.category) === 0 || !String(row.fid || "")) {
                const child = await enumerate(session, String(row.fid || ""), 1, output, refreshed);
                if (!child) continue;
            } else {
                output.push(row);
            }
        }
        const total = Number(metadata._total || data.total || 0);
        if (total > pg * pageSize && rows.length) await enumerate(session, pdir, pg + 1, output, refreshed);
        return output;
    }

    async function requestJson(url, payload, label) {
        requireCookie();
        const response = await netdiskHttp(url, {
            method: "POST",
            data: JSON.stringify(payload),
            postType: "json",
            headers: netdiskHeaders(),
        }, label);
        return parseNetdiskJson(response.content, label);
    }

    async function requestGetJson(url, label) {
        requireCookie();
        const response = await netdiskHttp(url, {headers: netdiskHeaders()}, label);
        return parseNetdiskJson(response.content, label);
    }

    function netdiskHeaders() {
        if (!cookie) cookie = readWebCookie(provider);
        const headers = {
            "User-Agent": isQuark
                ? "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 quark-cloud-drive/2.5.20"
                : "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 UCBrowser/15.5.8.1238 Mobile Safari/537.36",
            Referer: referer,
            Origin: referer.replace(/\/$/, ""),
            Cookie: cookie,
            Accept: "application/json, text/plain, */*",
            "Content-Type": "application/json",
        };
        if (st) headers["x-clouddrive-st"] = st;
        if (!isQuark && token && token.access_token) headers.Authorization = "Bearer " + token.access_token;
        return headers;
    }

    async function netdiskHttp(url, options, label) {
        const response = await compatHttp(url, Object.assign({
            timeout: NETDISK_TIMEOUT,
            callTimeout: NETDISK_TIMEOUT,
        }, options || {}));
        const setCookie = getResponseHeader(response.headers, "set-cookie");
        if (setCookie) {
            cookie = mergeCookies(cookie, setCookie);
            writeLocal(cookieKey, cookie);
            compatEnvSet(cookieKey, cookie);
        }
        if (!response || response.error) throw new Error(label + " 请求失败: " + (response && response.error || "network"));
        const code = Number(response.code || 200);
        if (code < 200 || code >= 300) {
            const message = String(response.content || "");
            assertNotCaptcha(message, providerName);
            if (code === 401 || code === 403 || /unauthor|expired|invalid.*token|登录|授权/i.test(message)) {
                throw new Error(providerName + " 授权已失效，请更新 ext/local." + cookieKey);
            }
            throw new Error(label + " HTTP " + code + ": " + message.slice(0, 160));
        }
        return response;
    }

    async function ensureUcToken() {
        if (isQuark || !token) return;
        if (!token.expired && (!token.expires_at || Number(token.expires_at) > Date.now())) return;
        const refreshUrl = firstValue(
            ext.uc_token_refresh_url,
            ext.oauth_refresh_url,
            readLocal("uc_token_refresh_url"),
            readLocal("oauth_refresh_url")
        );
        if (!refreshUrl || !token.refresh_token) {
            throw new Error("UC OAuth token 已过期且缺少 ext/local.uc_token_refresh_url 与 refresh_token；扫码/2FA 不受支持");
        }
        const response = await compatHttp(refreshUrl, {
            method: "POST",
            data: JSON.stringify({
                grant_type: "refresh_token",
                refresh_token: token.refresh_token,
                client_id: firstValue(ext.oauth_client_id, readLocal("oauth_client_id")),
                client_secret: firstValue(ext.oauth_client_secret, readLocal("oauth_client_secret")),
            }),
            postType: "json",
            headers: {"User-Agent": NETDISK_UA, "Content-Type": "application/json"},
            timeout: NETDISK_TIMEOUT,
            callTimeout: NETDISK_TIMEOUT,
        });
        assertNetdiskHttp(response, "UC OAuth token refresh");
        const value = parseNetdiskJson(response.content, "UC OAuth token refresh");
        const refreshed = normalizeToken(value.data || value);
        if (!refreshed.access_token) throw new Error("UC OAuth token refresh 未返回 access_token");
        token = Object.assign({}, token, refreshed);
        writeLocal(tokenKey, token);
    }

    function requireCookie() {
        const latest = firstValue(compatEnvGet(cookieKey), readWebCookie(provider));
        if (latest) cookie = latest;
        if (!cookie) {
            throw new Error(providerName + " 尚未登录：打开“网盘登录中心”扫码登录后再同步；也可填写 ext." + cookieKey);
        }
    }

    return {home, category, detail, search, play};
}

function normalizeProvider(value) {
    const key = String(value || "").toLowerCase();
    if (["quark", "pushquark", "q-"].includes(key)) return "quark";
    if (["uc", "pushuc", "u-"].includes(key)) return "uc";
    throw new Error("网盘 adapter 不支持 Site.key/provider: " + key + "；仅支持 quark,uc,pushquark,pushuc");
}

function parseNetdiskExt(ext, site) {
    let value = ext == null || ext === "" ? site && site.ext : ext;
    if (value == null || value === "") return {};
    if (typeof value === "string") {
        value = JSON.parse(value);
        if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Site.ext 必须是 JSON 对象");
    }
    if (typeof value !== "object" || Array.isArray(value)) throw new Error("Site.ext 必须是对象或 JSON 对象");
    return value;
}

function parseShare(value, provider) {
    let input = String(value || "").trim().replace(/^q-:/i, "https://pan.quark.cn/s/").replace(/^u-:/i, "https://drive.uc.cn/s/");
    const outsidePassword = (input.match(/(?:提取码|访问码|密码|pwd|passcode|password)\s*[:：=]?\s*([A-Za-z0-9_-]{4,12})/i) || [])[1] || "";
    const url = (input.match(/https?:\/\/(?:pan|drive|drive-pc|cloud)\.(?:quark|uc)\.cn\/s\/[^\s"'<>）)]+/i) || [])[0] || "";
    if (url) input = url;
    input = input.replace("?entry=funletu", "").replace("?public=1", "");
    let match = input.match(/(?:pan\.quark\.cn|drive-pc\.quark\.cn|drive\.quark\.cn)\/s\/([^/?#]+)/i);
    if (match && provider === "uc") throw new Error("Quark 分享链接不能用于 UC provider");
    if (!match) match = input.match(/(?:drive|cloud)\.uc\.cn\/s\/([^/?#]+)/i);
    if (match && /uc\.cn/i.test(input) && provider === "quark") throw new Error("UC 分享链接不能用于 Quark provider");
    if (!match) {
        const bare = input.match(/^([A-Za-z0-9_-]{6,})(?:[#?,]?\s*(?:提取码|访问码|密码|pwd|passcode|password)?\s*[:：=]?\s*([A-Za-z0-9_-]{4,12}))?$/i);
        if (bare) return {id: bare[1], passcode: bare[2] || outsidePassword, pdir: ""};
    }
    if (!match) throw new Error("无法从链接解析 Quark/UC 分享 ID");
    const q = input.indexOf("?");
    const query = q >= 0 ? input.slice(q + 1).split("#")[0] : "";
    const params = parseQueryPairs(query);
    const pdir = (input.match(/#\/list\/share\/([^/?#]+)/) || input.match(/[?&]pdir_fid=([^&#]+)/) || [])[1] || "";
    return {
        id: String(match[1]).trim(),
        passcode: String(params.pwd || params.passcode || params.password || outsidePassword),
        pdir: decodeURIComponent(pdir),
    };
}

function isShareLink(value) {
    return /(?:pan\.quark\.cn|drive\.uc\.cn|drive-pc\.quark\.cn)\/s\/|^[qu]-:/i.test(String(value || ""));
}

function extractShare(value) {
    return String(value || "").trim();
}

function matchesProvider(url, provider) {
    return provider === "quark" ? /quark\.cn\/s\//i.test(url) : /uc\.cn\/s\//i.test(url);
}

function isPlayable(file) {
    if (/folder/i.test(file.file_type || file.obj_category || "") || Number(file.category) === 0) return false;
    const category = String(file.obj_category || file.category_name || "").toLowerCase();
    if (category === "video" || category === "audio") return true;
    return /\.(mp4|mkv|avi|mov|flv|wmv|rmvb|ts|m2ts|mpg|mpeg|m3u8|iso|wav|flac|mp3|aac)$/i.test(String(file.file_name || ""));
}

function extractDownloadUrl(body) {
    const rows = body.data || body;
    const item = Array.isArray(rows) ? rows[0] : rows && rows[0] || rows;
    const value = item && (item.download_url || item.url) || body.download_url || body.url || "";
    return String(value || "");
}

function encodeEpisode(provider, value) {
    value.provider = provider;
    return "nd:" + encodeURIComponent(JSON.stringify(value));
}

function decodeEpisode(value) {
    if (!String(value || "").startsWith("nd:")) throw new Error("无效的网盘播放值");
    try {
        return JSON.parse(decodeURIComponent(String(value).slice(3)));
    } catch (_) {
        throw new Error("网盘播放值解析失败");
    }
}

function normalizeToken(value) {
    if (typeof value === "string") {
        if (!value.trim()) return null;
        if (value[0] === "{") value = JSON.parse(value);
        else return {access_token: value};
    }
    return value && typeof value === "object" ? value : null;
}

function readLocal(key) {
    return compatLocalGet(key, "");
}

function readWebCookie(provider) {
    const url = provider === "quark" ? "https://pan.quark.cn/" : "https://drive.uc.cn/";
    try { return compatGetCookie(url); }
    catch (_) { return ""; }
}

function writeLocal(key, value) {
    compatLocalSet(key, value);
}

function firstValue() {
    for (let index = 0; index < arguments.length; index++) {
        const value = arguments[index];
        if (value != null && String(value).trim() !== "") return String(value);
    }
    return "";
}

function firstDefined() {
    for (let index = 0; index < arguments.length; index++) {
        const value = arguments[index];
        if (value != null && value !== "" && !(typeof value === "string" && !value.trim())) return value;
    }
    return null;
}

function parseQueryPairs(value) {
    const output = {};
    String(value || "").split("&").forEach((pair) => {
        const index = pair.indexOf("=");
        if (index < 0) return;
        const key = decodeComponent(pair.slice(0, index));
        output[key] = decodeComponent(pair.slice(index + 1));
    });
    return output;
}

function decodeComponent(value) {
    try {
        return decodeURIComponent(String(value || "").replace(/\+/g, " "));
    } catch (_) {
        return String(value || "");
    }
}

function mergeCookies(original, incoming) {
    const pairs = {};
    String(original || "").split(";").forEach((part) => putCookiePair(pairs, part));
    const values = Array.isArray(incoming) ? incoming : [incoming];
    values.forEach((line) => String(line || "").split(/,(?=[^;,]+=)/).forEach((item) =>
        putCookiePair(pairs, item.split(";")[0])));
    return Object.keys(pairs).map((key) => key + "=" + pairs[key]).join("; ");
}

function putCookiePair(out, part) {
    const index = String(part || "").indexOf("=");
    if (index > 0) out[String(part).slice(0, index).trim()] = String(part).slice(index + 1).trim();
}

function getResponseHeader(headers, wanted) {
    if (!headers) return "";
    const key = String(wanted).toLowerCase();
    for (const name of Object.keys(headers)) {
        if (name.toLowerCase() === key) {
            const value = headers[name];
            return Array.isArray(value) ? value : String(value || "");
        }
    }
    return "";
}

function parseNetdiskJson(value, label) {
    let body;
    try {
        body = value && typeof value === "object" ? value : JSON.parse(String(value || "{}"));
    } catch (_) {
        assertNotCaptcha(String(value || ""), label);
        throw new Error(label + " 返回的不是 JSON");
    }
    const message = String(body.message || body.error || body.msg || "");
    assertNotCaptcha(message, label);
    if (Number(body.status || body.code || 0) >= 400 ||
        /stoken过期|分享.*过期|unauthor|invalid.*token/i.test(message)) {
        throw new Error(label + ": " + (message || "token 失效"));
    }
    return body;
}

function assertNotCaptcha(message, label) {
    const value = String(message || "").toLowerCase();
    if (/captcha|verifycode|verification code|二次验证|验证码|人机验证|扫码|qrcode|2fa|two.factor/.test(value)) {
        throw new Error(label + " 触发 captcha/验证码/扫码/2FA；pure QuickJS adapter 不支持，请在外部完成授权后更新 Cookie");
    }
}

function assertNetdiskHttp(response, label) {
    if (!response || response.error) throw new Error(label + " 请求失败: " + (response && response.error || "network"));
    if (Number(response.code || 200) < 200 || Number(response.code || 200) >= 300) {
        throw new Error(label + " HTTP " + Number(response.code || 0));
    }
}

function isAuthorizationError(error) {
    return /授权|unauthor|captcha|验证码|扫码|2fa|cookie/i.test(String(error && error.message || error));
}

function firstArrayValue(value) {
    const rows = arrayValue(value);
    return rows.length ? String(rows[0] || "") : "";
}

function arrayValue(value) {
    return Array.isArray(value) ? value : value ? [value] : [];
}

function cleanEpisodeName(value) {
    return cleanText(value).replace(/[$#]+/g, " ");
}

function cleanText(value) {
    return String(value || "").replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/<em>|<\/em>/g, "").trim();
}

function positiveInt(value, fallback) {
    const number = Number(value);
    return number > 0 ? Math.floor(number) : fallback;
}

function trimSlash(value) {
    return String(value || "").replace(/\/+$/, "");
}

function pageNumber(value) {
    return Math.max(1, Number(value) || 1);
}

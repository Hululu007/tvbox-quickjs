import {compatEnvGet, compatGetCookie, compatHttp, compatJson} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const TIMEOUT = 20000;
const API = "https://api.aliyundrive.com/";
const OPEN_API = "https://open.aliyundrive.com/adrive/v1.0/";

export default function createSpider(site) {
    let options = {};
    let ready = false;
    let refreshToken = "";
    let accessToken = "";
    let tokenType = "Bearer";
    let deviceId = "";
    let driveId = "";
    let resourceDriveId = "";
    let backupDriveId = "";
    let shareTokens = {};
    let mode = "ali";

    function init(ext) {
        options = parseExt(ext);
        mode = selectMode(String(options.provider || options.adapter || site && site.key || ""), options);
        loadLocal(options);
        const oldToken = normalizeToken(options.token ||
            compatEnvGet("ali_token") || readAliWebToken());
        const openToken = normalizeToken(options.open_token || compatEnvGet("ali_open_token"));
        const common = oldToken.access_token || oldToken.refresh_token ? oldToken : openToken;
        refreshToken = String(common.refresh_token || common.refreshToken || "");
        accessToken = String(common.access_token || common.accessToken || "");
        tokenType = String(common.token_type || common.tokenType || "Bearer");
        deviceId = String(common.device_id || options.device_id || options.deviceId || "");
        driveId = String(options.drive_id || options.driveId || common["my-driveId"] || common.default_drive_id || common.resource_drive_id || "");
        resourceDriveId = String(options.resource_drive_id || common.resource_drive_id || "");
        backupDriveId = String(options.backup_drive_id || common.backup_drive_id || "");
        ready = true;
    }

    async function home() {
        ensure();
        if (mode === "melost" || mode === "mipanso") {
            return {class: [{type_id: "1", type_name: "网盘搜索（仅搜索）"}], filters: {}, list: []};
        }
        return {
            class: [
                {type_id: "drive:root", type_name: "我的阿里云盘"},
                {type_id: "share", type_name: "阿里分享链接"},
            ],
            filters: {},
            list: [],
        };
    }

    async function homeVod() {
        ensure();
        return {list: (await home()).list || []};
    }

    async function category(tid, pg, filter, extend) {
        ensure();
        const page = Number(pg) || 1;
        if (tid === "share") throw new Error("阿里分享目录没有默认分类；请通过 detail/search 传入 /s/ 分享链接");
        if (!tid) throw new Error("阿里云盘 category 缺少 tid");
        const encoded = decodeId(tid);
        if (encoded.kind === "share") {
            return {page, pagecount: 1, limit: 100, total: 100, list: await shareList(encoded)};
        }
        if (encoded.kind === "drive" || String(tid).startsWith("drive:")) {
            await requireDrive();
            const parent = encoded.file_id || String(tid).slice(6) || "root";
            return {page, pagecount: 1, limit: 100, total: 100,
                list: await driveList(parent, extend && extend.marker || "")};
        }
        throw new Error(`阿里云盘 category 标识不受支持: ${tid}`);
    }

    async function detail(id) {
        ensure();
        const first = Array.isArray(id) ? id[0] : String(id || "").split("$$$")[0];
        const parsedLink = parseAliLink(first);
        const descriptor = parsedLink || decodeId(first);
        if (descriptor.kind === "share") return shareDetail(descriptor);
        if (descriptor.kind === "drive") return driveDetail(descriptor);
        throw new Error("阿里云盘 detail 需要 Ali 分享链接或本站生成的文件标识");
    }

    async function search(keyword, quick, pg) {
        ensure();
        const page = Number(pg) || 1;
        if (mode === "melost") return searchMelost(keyword, page, Boolean(quick));
        if (mode === "mipanso") return searchMiPanSo(keyword, page);
        syncEnvCredential();
        if (!hasAuth() && options.search_url) return searchExternal(keyword, page);
        if (!hasAuth()) throw new Error("请先在 Yingxia 设置中登录阿里云盘并允许此订阅；OK影视可在网盘登录中心扫码");
        await requireDrive();
        const body = {
            drive_id: driveId,
            query: `name match "${escapeQuery(keyword)}"`,
            limit: 100,
            order_by: "updated_at",
            order_direction: "DESC",
        };
        const result = await oldRequest("adrive/v3/file/search", body, true);
        return {list: driveCards(result.items || [])};
    }

    async function play(flag, id) {
        ensure();
        const item = decodeId(String(id || ""));
        if (/^https?:\/\//i.test(item.url || id) && !item.kind) {
            return directPlay(item.url || id);
        }
        if (!item.file_id) throw new Error("阿里云盘播放标识缺少 file_id");

        if (item.kind === "share" && item.saved_file_id) {
            item.file_id = item.saved_file_id;
            item.drive_id = item.saved_drive_id || driveId;
            item.kind = "drive";
        }
        if (item.kind === "share" && shouldSave(options)) {
            const saved = await copyShareFile(item);
            item.file_id = saved.file_id;
            item.drive_id = saved.drive_id;
            item.kind = "drive";
        }
        if (item.kind === "share") {
            const proxy = String(options.aliproxy_url || options.aliproxy || "");
            if (!proxy) throw new Error("分享播放需要已配置 aliproxy/aliproxy_url，或设置 token 且启用 save/transfer");
            return proxyPlay(proxy, item, flag);
        }
        await requireDrive();
        item.drive_id = item.drive_id || driveId;
        const preview = await videoPreview(item);
        const url = pickPreviewUrl(preview);
        if (!url) throw new Error("阿里云盘预览接口未返回可播放 URL");
        return {parse: 0, jx: 0, url, header: playbackHeaders()};
    }

    async function shareDetail(input) {
        const listed = await shareTree(input);
        const videos = listed.filter((row) => row.vod_play_url);
        const folders = listed.filter((row) => !row.vod_play_url);
        const rows = videos.concat(folders);
        const from = "阿里云盘";
        const names = rows.map((row) => row.vod_name + "$" + row.vod_id);
        return {list: [{
            vod_id: canonicalLink(input),
            vod_name: input.name || "阿里云盘分享",
            vod_pic: firstPicture(listed),
            vod_content: "Aliyun Drive 分享目录",
            vod_play_from: from,
            vod_play_url: names.join("#"),
        }]};
    }

    async function shareTree(input) {
        const queue = [Object.assign({}, input)];
        const found = [];
        let folders = 0;
        while (queue.length && folders < 50 && found.length < 1000) {
            const current = queue.shift();
            const rows = await shareList(current);
            for (const row of rows) {
                const descriptor = decodeId(row.vod_id);
                if (descriptor.type === "folder") {
                    queue.push(Object.assign({}, descriptor));
                    folders++;
                } else if (isPlayableDescriptor(descriptor)) {
                    found.push(row);
                }
            }
        }
        return found;
    }

    async function shareList(input) {
        const link = Object.assign({}, input);
        link.password = String(link.password || "");
        const token = await getShareToken(link.share_id, link.password);
        const fileInfos = await anonymousShareInfo(link);
        let parent = link.folder_id || rootFromFileInfos(fileInfos);
        let marker = "";
        const result = [];
        do {
            const body = {
                share_id: link.share_id,
                parent_file_id: parent || "root",
                limit: 200,
                order_by: "name",
                order_direction: "ASC",
            };
            if (marker) body.marker = marker;
            const data = await requestJson(API + "adrive/v3/file/list", {
                method: "POST", data: JSON.stringify(body), postType: "json",
                headers: publicHeaders(token),
            });
            for (const file of data.items || []) {
                const descriptor = {
                    kind: "share", share_id: link.share_id, password: link.password,
                    share_token: token, drive_id: file.drive_id || "", file_id: file.file_id,
                    parent_file_id: file.parent_file_id || parent, folder_id: file.file_id,
                    name: file.name || "", type: file.type || "", category: file.category || "",
                    size: Number(file.size) || 0, thumbnail: file.thumbnail || "",
                };
                result.push(cardFor(descriptor, file.type === "folder"));
            }
            marker = String(data.next_marker || "");
        } while (marker);
        return result;
    }

    async function getShareToken(shareId, password) {
        const cacheKey = shareId + "|" + password;
        if (shareTokens[cacheKey] && shareTokens[cacheKey].expires > Date.now()) return shareTokens[cacheKey].token;
        if (!shareId) throw new Error("Ali 分享链接缺少 share_id");
        const data = await requestJson(API + "v2/share_link/get_share_token", {
            method: "POST", data: JSON.stringify({share_id: shareId, share_pwd: password || ""}),
            postType: "json", headers: baseHeaders(),
        });
        if (!data.share_token) throw new Error(data.message || "Ali 分享口令错误或分享已失效");
        shareTokens[cacheKey] = {token: String(data.share_token), expires: Date.now() + 25 * 60 * 1000};
        return shareTokens[cacheKey].token;
    }

    async function anonymousShareInfo(link) {
        return requestJson(API + "adrive/v3/share_link/get_share_by_anonymous", {
            method: "POST", data: JSON.stringify({share_id: link.share_id}), postType: "json",
            headers: baseHeaders(),
        });
    }

    async function driveDetail(input) {
        const item = input.type || input.name ? input : await driveFile(input.file_id, input.drive_id);
        if (item.type === "folder") {
            const list = await driveList(item.file_id, "");
            return {list: [{
                vod_id: encodeId(input),
                vod_name: item.name || "文件夹",
                vod_pic: item.thumbnail || "",
                vod_play_from: "阿里云盘",
                vod_play_url: list.map((row) => row.vod_name + "$" + row.vod_id).join("#"),
            }]};
        }
        return {list: [{
            vod_id: encodeId(input),
            vod_name: item.name || input.name || "阿里云盘",
            vod_pic: item.thumbnail || "",
            vod_play_from: "阿里云盘",
            vod_play_url: (item.name || "播放") + "$" + encodeId({
                kind: "drive", drive_id: item.drive_id || input.drive_id || driveId,
                file_id: item.file_id || input.file_id, name: item.name || "",
            }),
        }]};
    }

    async function driveList(parent, marker) {
        const data = await oldRequest("adrive/v3/file/list", {
            drive_id: driveId, parent_file_id: parent || "root", limit: 200,
            order_by: "name", order_direction: "ASC", marker: marker || "",
        }, true);
        return driveCards(data.items || []);
    }

    function driveCards(items) {
        return (items || []).map((file) => cardFor({
            kind: "drive", drive_id: file.drive_id || driveId, file_id: file.file_id,
            parent_file_id: file.parent_file_id || "", name: file.name || "",
            category: file.category || "", type: file.type || "", size: Number(file.size) || 0,
            thumbnail: file.thumbnail || "",
        }, file.type === "folder"));
    }

    async function driveFile(fileId, candidateDrive) {
        await requireDrive();
        if (options.open_token || options.open_api_url) {
            return authRequest(trimSlash(options.open_api_url || OPEN_API) + "/openFile/get", {
                drive_id: candidateDrive || driveId, file_id: fileId,
            });
        }
        return oldRequest("v2/file/get", {
            drive_id: candidateDrive || driveId, file_id: fileId,
        }, true);
    }

    function cardFor(item, folder) {
        const value = folder ? Object.assign({}, item, {file_id: item.file_id}) : item;
        return {
            vod_id: encodeId(Object.assign({}, value, {folder_id: folder ? item.file_id : ""})),
            vod_name: item.name || "未命名",
            vod_pic: item.thumbnail || "",
            vod_remarks: folder ? "文件夹" : humanSize(item.size),
            vod_play_url: folder ? "" : encodeId(item),
        };
    }

    async function copyShareFile(item) {
        await requireDrive();
        const targetDrive = String(options.save_drive_id || options.drive_id || driveId);
        const targetParent = String(options.save_parent_file_id || options.save_folder_id || "root");
        const shareToken = item.share_token || await getShareToken(item.share_id, item.password || "");
        const body = {
            requests: [{
                body: {
                    file_id: item.file_id, share_id: item.share_id, auto_rename: true,
                    to_parent_file_id: targetParent, to_drive_id: targetDrive,
                },
                headers: {"Content-Type": "application/json"},
                id: "0", method: "POST", url: "/file/copy",
            }],
            resource: "file",
        };
        const result = await oldRequest("adrive/v2/batch", body, true, {"x-share-token": shareToken});
        const response = result.responses && result.responses[0] || {};
        const copied = response.body || {};
        if (!copied.file_id) throw new Error(copied.message || response.status && `Ali 转存失败 HTTP ${response.status}` || "Ali 转存未返回 file_id");
        return {file_id: copied.file_id, drive_id: copied.drive_id || targetDrive};
    }

    async function videoPreview(item) {
        const body = {
            drive_id: item.drive_id || driveId, file_id: item.file_id,
            category: "live_transcoding", get_subtitle_info: true, url_expire_sec: 14400,
        };
        if (options.open_token || options.open_api_url || accessToken && resourceDriveId && !refreshToken) {
            const url = trimSlash(options.open_api_url || OPEN_API) + "/openFile/getVideoPreviewPlayInfo";
            const result = await authRequest(url, body);
            return result.video_preview_play_info || result;
        }
        const result = await oldRequest("v2/file/get_video_preview_play_info", body, true);
        return result.video_preview_play_info || result;
    }

    function pickPreviewUrl(preview) {
        const tasks = preview.live_transcoding_task_list || preview.video_preview_play_info &&
            preview.video_preview_play_info.live_transcoding_task_list || [];
        if (!tasks.length) return String(preview.url || preview.download_url || "");
        const preferred = tasks.filter((task) => task.url && !task.status || task.status === "finished");
        const auto = preferred.find((task) => /4k|1080|1080p|fhd/i.test(String(task.template_id || task.template_name || "")));
        return String((auto || preferred[0] || tasks.find((task) => task.url) || {}).url || "");
    }

    async function requireDrive() {
        syncEnvCredential();
        if (!hasAuth()) throw new Error("阿里云盘缺少认证：请在 ext.token 或 ext.open_token 提供凭据（也可从 local storage 读取）");
        if (tokenExpired() || !accessToken) await refreshAccess();
        if (driveId) return;
        const user = await requestJson("https://user.aliyundrive.com/v2/user/get", {
            method: "POST", data: "{}", postType: "json", headers: authHeaders(),
        });
        driveId = String(options.drive_id || user.resource_drive_id || user.default_drive_id || user.backup_drive_id || "");
        resourceDriveId = String(user.resource_drive_id || resourceDriveId);
        backupDriveId = String(user.backup_drive_id || backupDriveId);
        if (!driveId) throw new Error("阿里用户接口未返回可用 drive_id");
    }

    async function refreshAccess() {
        if (!refreshToken) {
            if (accessToken) return;
            throw new Error("阿里云盘 access token 缺失且没有 refresh_token 可刷新");
        }
        const data = await requestJson("https://auth.aliyundrive.com/v2/account/token", {
            method: "POST", data: JSON.stringify({refresh_token: refreshToken, grant_type: "refresh_token"}),
            postType: "json", headers: baseHeaders(),
        });
        if (!data.access_token) throw new Error(data.message || "阿里 refresh_token 无效或已过期");
        accessToken = String(data.access_token);
        refreshToken = String(data.refresh_token || refreshToken);
        tokenType = String(data.token_type || tokenType);
        driveId = String(data.default_drive_id || driveId);
        resourceDriveId = String(data.resource_drive_id || resourceDriveId);
        backupDriveId = String(data.backup_drive_id || backupDriveId);
        saveLocal({access_token: accessToken, refresh_token: refreshToken, token_type: tokenType,
            device_id: deviceId, default_drive_id: driveId, resource_drive_id: resourceDriveId,
            backup_drive_id: backupDriveId});
    }

    async function oldRequest(path, body, auth, extraHeaders) {
        return requestWithRetry(API + path, body, auth, extraHeaders);
    }

    async function requestWithRetry(url, body, auth, extraHeaders) {
        if (auth) await requireDrive();
        try {
            return await requestJson(url, {
                method: "POST", data: JSON.stringify(body), postType: "json",
                headers: Object.assign(auth ? authHeaders() : baseHeaders(), extraHeaders || {}),
            });
        } catch (error) {
            if (auth && /HTTP 401|HTTP 400/.test(String(error.message || "")) && refreshToken) {
                accessToken = "";
                await refreshAccess();
                return requestJson(url, {
                    method: "POST", data: JSON.stringify(body), postType: "json",
                    headers: Object.assign(authHeaders(), extraHeaders || {}),
                });
            }
            throw error;
        }
    }

    async function authRequest(url, body) {
        await requireDrive();
        return requestJson(url, {method: "POST", data: JSON.stringify(body), postType: "json", headers: authHeaders()});
    }

    async function proxyPlay(proxy, item, flag) {
        const map = {
            url: canonicalLink(item), share_id: item.share_id, share_pwd: item.password || "",
            file_id: item.file_id, drive_id: item.drive_id || "", share_token: item.share_token || "",
            flag: flag || "阿里云盘",
        };
        const templated = /[{\[]/.test(proxy);
        let endpoint = proxy;
        if (templated) {
            for (const key of Object.keys(map)) endpoint = endpoint.replace(new RegExp("\\{" + key + "\\}", "g"), encodeURIComponent(map[key]));
        } else {
            endpoint = appendQuery(endpoint, map);
        }
        const response = await http(endpoint, {method: "GET", headers: baseHeaders()});
        assertHttp(response, "Ali proxy");
        let value = String(response.content || "").trim();
        let parsed = null;
        try { parsed = JSON.parse(value); } catch (ignored) {}
        if (parsed) value = String(parsed.url || parsed.data && parsed.data.url || parsed.play_url || parsed);
        if (!/^https?:\/\//i.test(value)) throw new Error("Ali proxy 未返回绝对媒体 URL");
        return {parse: 0, jx: 0, url: value, header: parsed && parsed.header || {}};
    }

    async function searchMelost(keyword, page, quick) {
        const body = JSON.stringify({
            page, q: keyword, user: "", exact: true, distinct: true, format: [".mp4", ".mkv", ".flv", ".rmvb", ".wmv", ".mov", ".m3u8", ".avi", ".mpg", ".mpeg"],
            share_time: "", order: "create_desc", size: 15, type: "QUARK", exclude_user: [],
            adv_params: {wechat_pwd: "", platform: "pc"},
        });
        return searchAdapter("https://www.melost.cn/v1/search/disk", body,
            "https://www.melost.cn/film/" + encodeURIComponent(keyword), "https://www.melost.cn", quick, keyword);
    }

    async function searchMiPanSo(keyword, page) {
        const body = JSON.stringify({
            page, q: " " + keyword, user: "", exact: true, format: [], share_time: "",
            size: 50, type: "", exclude_user: [], adv_params: {wechat_pwd: "", platform: "pc"},
        });
        return searchAdapter("https://misoso.shop/v1/search/disk", body, "https://misoso.shop", null, false, keyword);
    }

    async function searchAdapter(url, body, referer, origin, quick, keyword) {
        const headers = baseHeaders();
        headers.Referer = referer;
        if (origin) headers.Origin = origin;
        const result = await requestJson(url, {method: "POST", data: body, postType: "json", headers});
        const rows = result.data && result.data.list || [];
        return {list: rows.filter((row) => parseAliLink(String(row.link || ""))).map((row) => ({
            vod_id: row.link, vod_name: clean(String(row.disk_name || "").replace(/<em>|<\/em>/g, "")),
            vod_pic: String(row.cover || row.pic || ""), vod_remarks: String(row.shared_time || ""),
            vod_content: String(row.disk_name || "").includes(keyword) || quick ? keyword : "",
        }))};
    }

    async function searchExternal(keyword, page) {
        const url = appendQuery(String(options.search_url), {q: keyword, wd: keyword, page, pg: page});
        const result = await requestJson(url, {headers: baseHeaders()});
        const rows = Array.isArray(result) ? result : result.list || result.data && result.data.list || [];
        return {list: rows.filter((row) => parseAliLink(String(row.link || row.url || row.vod_id || ""))).map((row) => ({
            vod_id: row.link || row.url || row.vod_id,
            vod_name: clean(row.disk_name || row.name || row.vod_name || ""),
            vod_pic: row.pic || row.vod_pic || "", vod_remarks: row.shared_time || row.vod_remarks || "",
        }))};
    }

    function parseAliLink(value) {
        const decoded = safeDecode(value);
        const match = decoded.match(/(?:https?:\/\/)?(?:www\.)?(?:aliyundrive\.com|alipan\.com)\/s\/([^/?#\s]+)(?:\/folder\/([^/?#\s]+))?/i);
        if (!match) return null;
        const pwd = decoded.match(/[?&]pwd=([^&#]+)/i);
        const password = decoded.match(/[?&](?:password|share_pwd)=([^&#]+)/i);
        return {kind: "share", share_id: match[1], folder_id: match[2] || "",
            password: safeDecode((pwd || password || [])[1] || "")};
    }

    function canonicalLink(item) {
        return "https://www.alipan.com/s/" + item.share_id +
            (item.folder_id ? "/folder/" + item.folder_id : "") +
            (item.password ? "?pwd=" + encodeURIComponent(item.password) : "");
    }

    function rootFromFileInfos(data) {
        const infos = data.file_infos || data.items || [];
        const selected = infos.find((item) => item.file_id && item.type !== "folder") ||
            infos.find((item) => item.file_id);
        if (selected && selected.type === "folder") return selected.file_id;
        return selected && selected.parent_file_id || "root";
    }

    function decodeId(value) {
        const link = parseAliLink(value);
        if (link) return link;
        const raw = String(value || "").replace(/^ali:\/\//, "");
        try { return JSON.parse(safeDecode(raw)); }
        catch (error) {
            if (String(value || "").startsWith("drive:")) return {kind: "drive", file_id: String(value).slice(6)};
            return {};
        }
    }

    function encodeId(value) {
        return "ali://" + encodeURIComponent(JSON.stringify(value));
    }

    function firstPicture(rows) {
        const found = (rows || []).find((row) => row.vod_pic);
        return found && found.vod_pic || "";
    }

    function hasAuth() {
        return Boolean(accessToken || refreshToken);
    }

    function syncEnvCredential() {
        if (accessToken || refreshToken) return;
        const token = normalizeToken(compatEnvGet("ali_token"));
        if (token.refresh_token || token.access_token) {
            refreshToken = String(token.refresh_token || refreshToken);
            accessToken = String(token.access_token || accessToken);
            tokenType = String(token.token_type || tokenType);
        }
    }

    function tokenExpired() {
        return !accessToken;
    }

    function shouldSave(ext) {
        return Boolean(ext.save || ext.auto_save || ext.transfer || ext.save_to_drive);
    }

    function normalizeToken(value) {
        if (!value) return {};
        if (typeof value === "object") return value;
        const text = String(value).trim();
        if (!text) return {};
        try {
            const parsed = JSON.parse(text);
            if (parsed && typeof parsed === "object") return parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
        } catch (ignored) {}
        return text.length === 32 ? {refresh_token: text} : {access_token: text};
    }

    function loadLocal(ext) {
        if (!globalThis.localStorage || typeof globalThis.localStorage.getItem !== "function") return;
        for (const key of ["token", "open_token", "open_api_url", "aliproxy", "aliproxy_url", "cookie"]) {
            if (ext[key] == null || ext[key] === "") {
                try {
                    const value = globalThis.localStorage.getItem("netdisk-ali." + key) ||
                        globalThis.localStorage.getItem(key);
                    if (value) ext[key] = value;
                } catch (ignored) {}
            }
        }
        if (ext.token && ext.token[0] === "{") {
            const parsed = normalizeToken(ext.token);
            if (parsed && parsed.access_token) ext.token = parsed;
        }
    }

    function saveLocal(value) {
        if (!globalThis.localStorage || typeof globalThis.localStorage.setItem !== "function") return;
        try { globalThis.localStorage.setItem("netdisk-ali.token", JSON.stringify(value)); } catch (ignored) {}
    }

    function selectMode(key, ext) {
        const adapter = String(ext.adapter || ext.provider || key).toLowerCase();
        if (adapter.includes("ypanso") || adapter.includes("melost")) return "melost";
        if (adapter.includes("mipanso") || adapter.includes("misoso")) return "mipanso";
        return "ali";
    }

    function readAliWebToken() {
        try {
            const cookie = compatGetCookie("https://auth.aliyundrive.com/");
            const match = cookie.match(/(?:^|;\s*)tvbox_refresh_token=([^;]+)/);
            return match ? decodeURIComponent(match[1]) : "";
        } catch (_) {
            return "";
        }
    }

    function authHeaders() {
        const headers = baseHeaders();
        if (accessToken) headers.authorization = tokenType + " " + accessToken;
        if (deviceId) headers["x-device-id"] = deviceId;
        headers["X-Canary"] = "client=Android,app=adrive,version=v4.1.4";
        return headers;
    }

    function publicHeaders(token) {
        const headers = baseHeaders();
        headers["X-Canary"] = "client=Android,app=adrive,version=v4.1.4";
        if (token) headers["x-share-token"] = token;
        return headers;
    }

    function baseHeaders() {
        const headers = {"User-Agent": UA, "Content-Type": "application/json"};
        if (options.cookie) headers.Cookie = String(options.cookie);
        return headers;
    }

    function ensure() {
        if (!ready) throw new Error("爬虫未初始化");
    }

    return {init, home, homeVod, category, detail, search, play};
}

async function requestJson(url, options) {
    const response = await http(url, options);
    assertHttp(response, url);
    return parseJson(response.content, url);
}

async function http(url, options) {
    return compatHttp(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options || {}));
}

function assertHttp(response, label) {
    if (!response || response.error) throw new Error(`${label} 请求失败: ${response && response.error || "unknown"}`);
    const code = Number(response.code || 0);
    if (code && (code < 200 || code >= 400)) throw new Error(`${label} HTTP ${code}`);
}

function parseJson(value, label) {
    if (value && typeof value === "object") return value;
    try { return JSON.parse(String(value || "")); }
    catch (error) { throw new Error(`${label} JSON 解析失败`); }
}

function parseExt(value) {
    if (value == null || value === "") return {};
    if (typeof value === "object") return Object.assign({}, value);
    try {
        const parsed = JSON.parse(safeDecode(String(value)));
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) {
        throw new Error("netdisk-ali init ext 不是有效 JSON");
    }
}

function appendQuery(url, params) {
    const parts = [];
    for (const key of Object.keys(params || {})) {
        if (params[key] !== undefined && params[key] !== null && params[key] !== "") {
            parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(params[key])));
        }
    }
    return url + (url.includes("?") ? "&" : "?") + parts.join("&");
}

function trimSlash(value) {
    return String(value || "").replace(/\/+$/, "");
}

function safeDecode(value) {
    try { return decodeURIComponent(String(value || "")); }
    catch (ignored) { return String(value || ""); }
}

function escapeQuery(value) {
    return String(value || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function clean(value) {
    return String(value || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
}

function humanSize(value) {
    let size = Number(value) || 0;
    if (size < 1024) return size ? size + " B" : "";
    const units = ["KB", "MB", "GB", "TB"];
    let unit = -1;
    while (size >= 1024 && unit < units.length - 1) {
        size /= 1024;
        unit++;
    }
    return size.toFixed(size >= 10 ? 1 : 2) + " " + units[unit];
}

function isPlayableDescriptor(item) {
    return /^(?:video|audio)$/i.test(String(item.category || item.type || "")) ||
        /(?:[.]mp4|[.]mkv|[.]avi|[.]mov|[.]flv|[.]rmvb|[.]wmv|[.]mpg|[.]mpeg|[.]m3u8|[.]ts)$/i.test(String(item.name || ""));
}

function directPlay(url) {
    return {parse: 0, jx: 0, url, header: {"User-Agent": UA}};
}

function playbackHeaders() {
    return {"User-Agent": UA, "Referer": "https://www.aliyundrive.com/"};
}

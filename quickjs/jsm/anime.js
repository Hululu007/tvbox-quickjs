import {compatHttp} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const TIMEOUT = 20000;

export default function createSpider(site) {
    let adapter;
    let options = {};

    function init(ext) {
        options = parseExt(ext, site);
        const key = normalizeKey(options.adapter || options.provider || options.key || site && site.key);
        const factory = adapters[key];
        if (!factory) throw new Error(`anime.js: 不支持的 Site.ext.adapter "${key}"`);
        adapter = factory(options);
        if (adapter.init) adapter.init(options);
        return "";
    }
    return {
        init,
        async home(filter) { ensure(); return adapter.home(Boolean(filter)); },
        async homeVod() { ensure(); return adapter.homeVod ? adapter.homeVod() : {list: []}; },
        async category(tid, pg, filter, extend) {
            ensure();
            return adapter.category(String(tid || ""), page(pg), extend || filter || {});
        },
        async detail(id) {
            ensure();
            const values = Array.isArray(id) ? id.map(String) : [String(id || "")];
            return adapter.detail(values);
        },
        async search(keyword, quick, pg) {
            ensure();
            const value = String(keyword || "").trim();
            if (!value) throw new Error("搜索关键词不能为空");
            return adapter.search(value, page(pg));
        },
        async play(flag, id, vipFlags) {
            ensure();
            return adapter.play(String(flag || ""), String(id || ""), vipFlags || []);
        },
    };
    function ensure() {
        if (!adapter) throw new Error("anime.js: 请先调用 init(ext)");
    }
}

const adapters = {
    acfun: createACFun,
    animebashi: createAnimeBashi,
    bashi: createAnimeBashi,
    animegiri: createAnimeGiri,
    giri: createAnimeGiri,
    animehuazi: createAnimeHuazi,
    huazi: createAnimeHuazi,
};

function createACFun(options) {
    const host = trimHost(options.url || options.host || "https://www.acfun.cn");
    const headers = {"User-Agent": UA, Referer: host + "/"};
    function home() {
        return requestJson(host + "/rest/pc-direct/page/queryNavigators", headers).then((body) => {
            if (Number(body.code) !== 200) throw new Error("ACFun 分类接口失败: " + (body.message || body.code));
            const rows = [];
            const append = (item, parent = "") => {
                for (const child of array(item.children)) append(child, clean(item.navName));
                if (Number(item.cid) > 0 && !array(item.children).length) {
                    rows.push({type_id: String(item.cid), type_name: parent ? parent + "·" + item.navName : item.navName});
                }
            };
            array(body.data).forEach((item) => append(item));
            return {class: rows, filters: {}, list: []};
        });
    }
    async function homeVod() {
        const body = await requestJson(host + "/rest/pc-direct/rank/channel?channelId=&subChannelId=&rankLimit=30&rankPeriod=DAY", headers);
        if (Number(body.result) !== 0) throw new Error("ACFun 首页接口失败");
        return {list: array(body.rankList).map(acfunRankCard)};
    }
    async function category(tid, pg) {
        const body = await requestJson(host + "/rest/pc-direct/channel/resource/query/match?sortField=rankScore&channelId=" +
            encodeURIComponent(tid) + "&page=" + pg, headers);
        if (Number(body.result) !== 0) {
            const ranked = await requestJson(host + "/rest/pc-direct/rank/channel?channelId=" +
                encodeURIComponent(tid) + "&subChannelId=&rankLimit=30&rankPeriod=DAY", headers);
            if (Number(ranked.result) !== 0) return {page: pg, list: []};
            return {page: pg, list: array(ranked.rankList).map(acfunRankCard)};
        }
        return {page: pg, list: array(body.feed).map(acfunFeedCard)};
    }
    function acfunRankCard(row) {
        return {
            vod_id: textValue(row.dougaId), vod_name: row.contentTitle || "", vod_pic: row.coverUrl || "",
            vod_remarks: row.user ? "播放：" + textValue(row.user.fanCount) : "",
        };
    }
    function acfunFeedCard(row) {
        return {
            vod_id: textValue(row.dougaId), vod_name: row.title || "", vod_pic: row.coverUrl || "",
            vod_remarks: row.user ? "播放：" + textValue(row.user.fanCount) : "",
        };
    }
    async function detail(ids) {
        const id = ids[0];
        if (!/^\d+$/.test(id.replace(/^ac/, ""))) throw new Error("ACFun 详情 ID 无效");
        const aid = id.replace(/^ac/, "");
        const html = await requestText(host + "/v/ac" + aid, headers);
        const raw = extractAssignedObject(html, "window.videoInfo");
        if (!raw) throw new Error("ACFun 详情页缺少 videoInfo，可能需要登录或页面规则已变更");
        const info = JSON.parse(raw);
        if (!info.title) throw new Error("ACFun 详情数据不完整");
        const videoId = textValue(info.currentVideoId);
        return {list: [{
            vod_id: aid, vod_name: info.title, vod_pic: info.coverUrl || "",
            vod_year: info.createTimeMillis ? String(new Date(Number(info.createTimeMillis)).getUTCFullYear()) : "",
            vod_actor: info.user && info.user.name || "", vod_area: info.user && info.user.ipLocation || "",
            type_name: info.channel && info.channel.name || "", vod_content: nullableString(info.description),
            vod_play_from: "ACFun", vod_play_url: safeName(info.title) + "$" + aid + "|" + videoId,
        }]};
    }
    async function play(flag, raw) {
        const parts = raw.split("|");
        const resourceId = parts[0].replace(/^ac/, "");
        if (!/^\d+$/.test(resourceId)) throw new Error("ACFun 播放 ID 无效");
        const body = await requestJson(withQuery(host + "/rest/pc-direct/play/playInfo/ksPlayJson", {
            resourceId, resourceType: "2",
        }), headers);
        if (Number(body.result) !== 0) throw new Error("ACFun 播放接口失败");
        let playInfo;
        try { playInfo = JSON.parse(body.playInfo && body.playInfo.ksPlayJson || "{}"); }
        catch (_) { throw new Error("ACFun ksPlayJson 格式错误"); }
        const adaptation = array(playInfo.adaptationSet)[0] || {};
        const urls = [];
        for (const row of array(adaptation.representation)) {
            const url = array(row.backupUrl)[0] || row.url;
            if (row.qualityType && url) urls.push(row.qualityType, url);
        }
        if (!urls.length) throw new Error("ACFun 未返回可播放媒体地址");
        const values = [];
        for (let i = 0; i + 1 < urls.length; i += 2) values.push({n: urls[i], v: urls[i + 1]});
        return {parse: 0, jx: 0, url: values[0].v, quality: {values, position: 0}, header: headers};
    }
    return {home, homeVod, category, detail, search: async () => ({list: []}), play};
}

function createAnimeBashi(options) {
    const host = trimHost(options.url || options.host || "https://www.dongman84.com");
    const headers = {"User-Agent": UA, Referer: host + "/"};
    const classes = [["28", "国漫"], ["30", "日漫"], ["31", "欧美动漫"], ["33", "动漫电影"]];
    async function listPage(url) {
        const html = await requestText(url, headers);
        const parsed = query(html, {rows: {selector: "ul.v_list li div.item", all: true, fields: {
            href: {selector: "a.title", attribute: "href"}, title: {selector: "a.title", attribute: "title"},
            text: {selector: "a.title"}, pic: {selector: "a.cover", attribute: "data-bg"},
            remark: {selector: "span.desc"},
        }}});
        return array(parsed.rows).filter((x) => x.href && (x.title || x.text)).map((x) => ({
            vod_id: absolute(host, x.href), vod_name: clean(x.title || x.text),
            vod_pic: absolute(host, x.pic), vod_remarks: clean(x.remark),
        }));
    }
    function home() { return {class: classes.map((x) => ({type_id: x[0], type_name: x[1]})), filters: {}, list: []}; }
    async function category(tid, pg) { return {page: pg, list: await listPage(host + "/list-" + encodeURIComponent(tid) + "-" + pg + ".html")}; }
    async function search(keyword) {
        const routes = ["/s--------------.html", "/s----------.html"];
        for (const route of routes) {
            try {
                const list = await listPage(host + route + "?wd=" + encodeURIComponent(keyword));
                if (list.length) return {list};
            } catch (error) {
                if (String(error && error.message || error).includes("404")) continue;
                throw error;
            }
        }
        return {list: []};
    }
    async function detail(ids) {
        const url = absolute(host, ids[0]);
        const html = await requestText(url, headers);
        const parsed = query(html, {
            title: {selector: "h1.v_title a"}, pic: {selector: "div.cover img", attribute: "src"},
            remark: {selector: "p.v_desc span.desc"}, intro: {selector: "div#intro p", all: true},
            lines: {selector: "div#play_list ul.play_list", all: true, fields: {
                episodes: {selector: "li a", all: true, fields: {name: {}, href: {attribute: "href"}}},
            }},
        });
        const from = [], play = [];
        array(parsed.lines).forEach((line, index) => {
            const episodes = array(line.episodes).slice().reverse().filter((x) => x.href);
            if (!episodes.length) return;
            from.push("线路" + (index + 1));
            play.push(episodes.map((x) => safeName(clean(x.name)) + "$" + absolute(host, x.href)).join("#"));
        });
        if (!from.length) {
            const tabs = [...html.matchAll(/<ul[^>]+class=["'][^"']*\bplay_list\b[^"']*["'][^>]*>([\s\S]*?)<\/ul>/gi)];
            tabs.forEach((group, index) => {
                const episodes = [...group[1].matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
                    .filter(x => x[1]).map(x => safeName(clean(x[2])) + "$" + absolute(host, x[1]));
                if (episodes.length) {
                    from.push("线路" + (index + 1));
                    play.push(episodes.join("#"));
                }
            });
        }
        if (!from.length) throw new Error("AnimeBashi 详情页未找到播放列表");
        const intro = array(parsed.intro).map(clean);
        return {list: [{
            vod_id: url, vod_name: clean(parsed.title), vod_pic: absolute(host, parsed.pic),
            vod_remarks: clean(parsed.remark), vod_content: metadata(intro, "剧情："),
            vod_director: metadata(intro, "导演："), vod_actor: metadata(intro, "主演："),
            vod_play_from: from.join("$$$"), vod_play_url: play.join("$$$"),
        }]};
    }
    async function play(flag, id) {
        const html = await requestText(absolute(host, id), headers);
        const iframe = match(html, /<iframe\b[^>]*\bsrc=["']([^"']+)/i);
        if (!iframe) throw new Error("AnimeBashi 播放页缺少 iframe");
        const embedded = iframe.match(/[?&]url=([^&]+)/i);
        if (embedded) {
            let directUrl = embedded[1];
            try { directUrl = decodeURIComponent(directUrl); } catch (_) {}
            directUrl = directUrl.replace(/\\\//g, "/");
            if (/^https?:\/\//i.test(directUrl)) return player(directUrl, headers);
        }
        const source = await requestText(absolute(host, iframe), headers);
        const encodedUrl = match(source, /"url"\s*:\s*"([^"]+)"/);
        const timestamp = match(source, /"t"\s*:\s*(\d+)/) || "0";
        const key = match(source, /"key"\s*:\s*"([^"]+)"/);
        if (!encodedUrl || !key) throw new Error("AnimeBashi HH 播放参数缺失，规则可能已变更");
        const response = await requestJson("https://hhjx.hhplayer.com/api/parse", Object.assign({}, headers, {
            "Content-Type": "application/json", Origin: "https://hhjx.hhplayer.com",
        }), {url: encodedUrl, t: Number(timestamp), key, client_fallback: false});
        const url = textValue(response.url).replace(/^http:/, "https:");
        if (!url) throw new Error("AnimeBashi 解析接口未返回媒体地址");
        return player(url, headers);
    }
    return {home, homeVod: () => ({list: []}), category, detail, search, play};
}

function createAnimeGiri(options) {
    const host = trimHost(options.url || options.host || "https://m3u8.girigirilove.com");
    const headers = {
        "User-Agent": UA, Accept: "application/json, text/plain, */*", "Accept-Language": "zh-CN,zh;q=0.9",
        "Content-Type": "application/json;charset=UTF-8", Referer: "https://girigirilove.com/",
    };
    function home() {
        return {class: [["2", "日番"], ["3", "美番"], ["20", "真人番剧"], ["21", "剧场版"], ["24", "BD副音轨"], ["26", "演唱会及其他"]]
            .map((x) => ({type_id: x[0], type_name: x[1]})), list: []};
    }
    async function category(tid, pg) {
        const body = await giriGet("/api.php/Vod/get_list?type_id=" + encodeURIComponent(tid) + "&offset=" + (pg - 1) * 20 + "&limit=20");
        const info = body.info || {};
        const limit = Number(info.limit) || 20, total = Number(info.total) || 0;
        return {page: pg, pagecount: Math.max(1, Math.ceil(total / limit)), limit, total, list: array(info.rows).map(giriCard)};
    }
    async function homeVod() { return {list: array((await giriGet("/api.php/App2/likeList")).info).map(giriCard)}; }
    async function detail(ids) {
        const body = await giriGet("/api.php/Vod/get_detail?vod_id=" + encodeURIComponent(ids[0]));
        const row = body.info;
        if (!row || typeof row !== "object") throw new Error("AnimeGiri 未找到详情");
        return {list: [Object.assign(giriCard(row), {
            vod_id: textValue(row.vod_id), vod_pic: absolute(host, row.vod_pic), type_name: row.vod_class || "",
            vod_year: row.vod_year || "", vod_area: row.vod_area || "", vod_actor: row.vod_actor || "",
            vod_director: row.vod_director || "", vod_content: row.vod_content || "",
            vod_play_from: row.vod_play_from || "", vod_play_url: row.vod_play_url || "",
        })]};
    }
    async function search(keyword) {
        const body = await giriGet("/api.php/Vod/get_list?offset=0&limit=24&vod_name=" + encodeURIComponent(keyword));
        return {list: array(body.info && body.info.rows).map(giriCard)};
    }
    async function giriGet(path) {
        const body = await requestJson(host + path, headers);
        if (Number(body.code) !== 1) throw new Error("AnimeGiri 接口失败: " + (body.msg || body.code));
        return body;
    }
    function giriCard(row) {
        return {vod_id: textValue(row.vod_id), vod_name: row.vod_name || "", vod_pic: absolute(host, row.vod_pic), vod_remarks: row.vod_remarks || ""};
    }
    function play(flag, id) {
        if (!/^https?:\/\//i.test(id)) throw new Error("AnimeGiri 播放地址无效");
        return player(id, headers);
    }
    return {home, homeVod, category, detail, search, play};
}

function createAnimeHuazi(options) {
    const host = trimHost(options.url || options.host || "https://www.huazidm.com");
    const headers = {
        "User-Agent": UA, Accept: "application/json, text/plain, */*", "Accept-Language": "zh-CN,zh;q=0.9",
        "Content-Type": "application/json;charset=UTF-8", Referer: host + "/",
    };
    function home() {
        return {class: [["1", "TV动画"], ["2", "剧场"], ["3", "美漫"], ["4", "特摄"], ["20", "连载动画"]]
            .map((x) => ({type_id: x[0], type_name: x[1]})), list: []};
    }
    async function category(tid, pg) {
        const body = await requestJson(host + "/api/videos?page=" + pg + "&pageSize=24&typeId=" + encodeURIComponent(tid) + "&sort=time", headers);
        const size = Number(body.pageSize) || 24, total = Number(body.total) || 0;
        return {page: pg, pagecount: Math.max(1, Math.ceil(total / size)), limit: size, total, list: array(body.list).map(huaziCard)};
    }
    async function homeVod() {
        const body = await requestJson(host + "/api/videos?page=1&pageSize=10&sort=week", headers);
        return {list: array(body.list).map(huaziCard)};
    }
    async function detail(ids) {
        const response = await requestJson(host + "/api/videos/" + encodeURIComponent(ids[0]), headers);
        const row = response.data;
        if (!row) throw new Error("AnimeHuazi 未找到详情");
        const from = [], plays = [];
        array(row.playSources).forEach((source) => {
            const episodes = array(source.episodes).map((x, index) => {
                const token = "huazi:" + base64UrlEncode(JSON.stringify({
                    vodId: row.vodId, sourceCode: source.sourceCode, ep: index + 1, url: x && x.url || "",
                }));
                return safeName(x && x.name) + "$" + token;
            });
            if (!episodes.length) return;
            from.push(source.sourceName || source.sourceCode || "播放");
            plays.push(episodes.join("#"));
        });
        return {list: [Object.assign(huaziCard(row), {
            vod_id: textValue(row.vodId), type_name: row.vodClass || "", vod_year: row.vodYear || "",
            vod_area: row.vodArea || "", vod_actor: row.vodActor || "", vod_director: row.vodDirector || "",
            vod_content: row.vodContent || "", vod_play_from: from.join("$$$"), vod_play_url: plays.join("$$$"),
            vod_tag: from.length ? "file" : "folder",
        })]};
    }
    async function search(keyword) {
        const body = await requestJson(host + "/api/search?q=" + encodeURIComponent(keyword) + "&page=1&pageSize=24", headers);
        if (Number(body.code) === 4001) return {list: []};
        return {list: array(body.list).map(huaziCard)};
    }
    async function play(flag, id) {
        if (id.startsWith("huazi:")) {
            let token;
            try { token = JSON.parse(utf8String(base64UrlBytes(id.slice(6)))); }
            catch (_) { throw new Error("AnimeHuazi 播放 ID 无效，请重新打开详情"); }
            const body = token.url ? {url: token.url, sourceCode: token.sourceCode} :
                {vodId: Number(token.vodId), sourceCode: token.sourceCode, ep: Number(token.ep)};
            const headersWithDevice = Object.assign({}, headers, {
                "X-Device-Id": "tvbox-" + md5(textValue(token.vodId || token.url)).slice(0, 16),
                "X-Platform": "web",
                "X-Device-Brand": "Web",
                "X-Device-Model": "TVBox",
            });
            const response = await requestJson(host + "/api/play/resolve", headersWithDevice, body);
            if (!response.playUrl) throw new Error("AnimeHuazi 解析接口未返回 playUrl" +
                (response.message ? "：" + response.message : ""));
            return player(response.playUrl, Object.assign({}, headers, response.headers || {}));
        }
        const at = id.indexOf("|");
        if (at <= 0 || at === id.length - 1) throw new Error("AnimeHuazi 播放 ID 缺少 sourceCode 或 url");
        const response = await requestJson(host + "/api/play/resolve", headers, {
            sourceCode: id.slice(0, at), url: id.slice(at + 1),
        });
        if (!response.playUrl) throw new Error("AnimeHuazi 解析接口未返回 playUrl");
        return player(response.playUrl, headers);
    }
    function huaziCard(row) {
        return {vod_id: textValue(row.vodId), vod_name: row.vodName || "", vod_pic: row.vodPic || "", vod_remarks: row.vodRemarks || ""};
    }
    return {home, homeVod, category, detail, search, play};
}

function parseExt(ext, site) {
    let value = ext == null || ext === "" ? site && site.ext : ext;
    if (value == null || value === "") return {};
    if (typeof value === "string") {
        if (/^https?:/i.test(value.trim())) return {url: value.trim()};
        value = JSON.parse(value);
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Site.ext 必须是对象或 JSON 对象");
    return value;
}
function normalizeKey(value) { return String(value || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
function page(value) { return Math.max(1, Number(value) || 1); }
function array(value) { return Array.isArray(value) ? value : []; }
function textValue(value) { return value == null ? "" : String(value); }
function nullableString(value) { return value == null ? "" : textValue(value); }
function trimHost(value) { return String(value || "").replace(/\/+$/, ""); }
function safeName(value) { return clean(value).replace(/[$#]/g, " ").trim() || "播放"; }
function clean(value) { return textValue(value).replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(); }
function absolute(host, value) {
    value = textValue(value);
    if (!value) return "";
    if (/^(?:https?:|magnet:)/i.test(value)) return value;
    if (value.startsWith("//")) return "https:" + value;
    return host.replace(/\/+$/, "") + (value.startsWith("/") ? value : "/" + value);
}
function player(url, header) { return {parse: 0, jx: 0, url, header: header || {}}; }
function query(html, plan) {
    if (typeof globalThis.htmlQuery !== "function") throw new Error("QuickJS 运行时缺少 htmlQuery/pdfa/pdfh HTML 查询能力");
    return globalThis.htmlQuery(String(html || ""), {queries: plan});
}
function match(source, expression, group = 1, decode = false) {
    const found = textValue(source).match(expression);
    const value = found ? found[group] || "" : "";
    return decode && value ? decodeURIComponent(value) : value;
}
function metadata(rows, prefix) {
    const row = rows.find((x) => x.startsWith(prefix));
    return row ? row.slice(prefix.length).trim() : "";
}
function withQuery(url, data) {
    const value = Object.keys(data).map((key) => encodeURIComponent(key) + "=" + encodeURIComponent(textValue(data[key]))).join("&");
    return url + (url.includes("?") ? "&" : "?") + value;
}
async function requestText(url, headers, body) {
    const response = await request(url, headers, body);
    return textValue(response.content);
}
async function requestJson(url, headers, body) {
    const response = await request(url, headers, body);
    if (response.content && typeof response.content === "object" && !(response.content instanceof ArrayBuffer)) {
        return response.content;
    }
    const raw = response.content instanceof ArrayBuffer
        ? utf8String(new Uint8Array(response.content)).trim()
        : textValue(response.content).trim();
    try { return JSON.parse(raw); }
    catch (_) { throw new Error(url + " 返回的不是 JSON"); }
}
async function request(url, headers, body) {
    const options = {headers: headers || {}, timeout: TIMEOUT, callTimeout: TIMEOUT};
    if (body !== undefined) {
        options.method = "POST"; options.data = body; options.postType = "json";
    }
    const response = await compatHttp(url, options);
    if (!response || response.error) throw new Error(url + " 请求失败: " + (response && response.error || "unknown"));
    const code = Number(response.code || 200);
    if (code < 200 || code >= 400) throw new Error(url + " HTTP " + code);
    return response;
}
function extractAssignedObject(source, name) {
    const at = source.indexOf(name);
    if (at < 0) return "";
    return balancedObject(source, source.indexOf("{", at));
}
function balancedObject(source, start) {
    if (start < 0) return "";
    let depth = 0, quote = false, escape = false;
    for (let i = start; i < source.length; i++) {
        const c = source[i];
        if (quote) {
            if (escape) escape = false;
            else if (c === "\\") escape = true;
            else if (c === "\"") quote = false;
            continue;
        }
        if (c === "\"") quote = true;
        else if (c === "{") depth++;
        else if (c === "}" && --depth === 0) return source.slice(start, i + 1);
    }
    return "";
}
function base64UrlEncode(value) {
    return base64Encode(utf8(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function base64UrlBytes(value) { return base64Bytes(String(value).replace(/-/g, "+").replace(/_/g, "/")); }

function utf8(value) {
    const text = String(value), out = [];
    for (let i = 0; i < text.length; i++) {
        let code = text.charCodeAt(i);
        if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
            const low = text.charCodeAt(++i);
            code = 0x10000 + ((code - 0xd800) << 10) + low - 0xdc00;
        }
        if (code < 0x80) out.push(code);
        else if (code < 0x800) out.push(0xc0 | code >> 6, 0x80 | code & 63);
        else if (code < 0x10000) out.push(0xe0 | code >> 12, 0x80 | code >> 6 & 63, 0x80 | code & 63);
        else out.push(0xf0 | code >> 18, 0x80 | code >> 12 & 63, 0x80 | code >> 6 & 63, 0x80 | code & 63);
    }
    return Uint8Array.from(out);
}
function utf8String(value) {
    if (typeof TextDecoder === "function") return new TextDecoder("utf-8").decode(value);
    let out = "";
    for (let i = 0; i < value.length;) {
        let code = value[i++];
        if (code >= 192 && code < 224) code = ((code & 31) << 6) | (value[i++] & 63);
        else if (code >= 224 && code < 240) code = ((code & 15) << 12) | ((value[i++] & 63) << 6) | (value[i++] & 63);
        else if (code >= 240) {
            code = ((code & 7) << 18) | ((value[i++] & 63) << 12) | ((value[i++] & 63) << 6) | (value[i++] & 63);
            code -= 0x10000;
            out += String.fromCharCode(0xd800 | code >> 10, 0xdc00 | code & 1023);
            continue;
        }
        out += String.fromCharCode(code);
    }
    return out;
}
function base64Bytes(value) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const text = String(value).replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
    let bits = 0, count = 0;
    const out = [];
    for (let i = 0; i < text.length; i++) {
        const code = alphabet.indexOf(text[i]);
        if (code < 0) throw new Error("无效 Base64 数据");
        bits = bits << 6 | code; count += 6;
        if (count >= 8) { count -= 8; out.push(bits >>> count & 255); }
    }
    return Uint8Array.from(out);
}
function base64Encode(bytes) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let out = "", bits = 0, count = 0;
    for (const value of bytes) {
        bits = bits << 8 | value; count += 8;
        while (count >= 6) { count -= 6; out += alphabet[bits >>> count & 63]; }
    }
    if (count) out += alphabet[bits << (6 - count) & 63];
    while (out.length % 4) out += "=";
    return out;
}
function md5(value) {
    const bytes = utf8(value), length = bytes.length;
    const padded = new Uint8Array(((length + 9 + 63) >> 6) << 6);
    padded.set(bytes); padded[length] = 0x80;
    const view = new DataView(padded.buffer), bit = length * 8;
    view.setUint32(padded.length - 8, bit >>> 0, true);
    view.setUint32(padded.length - 4, Math.floor(bit / 0x100000000), true);
    const h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
    const shifts = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    const k = Array.from({length: 64}, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000));
    for (let offset = 0; offset < padded.length; offset += 64) {
        const m = Array.from({length: 16}, (_, i) => view.getUint32(offset + i * 4, true));
        let [a, b, c, d] = h;
        for (let i = 0; i < 64; i++) {
            let f, g;
            if (i < 16) { f = (b & c) | (~b & d); g = i; }
            else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
            else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
            else { f = c ^ (b | ~d); g = 7 * i % 16; }
            const oldD = d; d = c; c = b;
            const sum = (a + f + k[i] + m[g]) | 0;
            b = (b + ((sum << shifts[i]) | (sum >>> (32 - shifts[i])))) | 0;
            a = oldD;
        }
        h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0;
        h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    }
    return h.flatMap((word) => [word & 255, word >>> 8 & 255, word >>> 16 & 255, word >>> 24 & 255])
        .map((x) => x.toString(16).padStart(2, "0")).join("");
}

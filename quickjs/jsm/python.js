import {compatHttp, compatJson, compatLocalGet, compatLocalSet} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
const adapters = {
    华数: createWass,
    TVB云播: createTvb,
    红果短剧: createHongguo,
    jsdb: createJsdb,
    懂片帝: createDongpian,
    Ncat: createNcat,
};

export default function createSpider(site) {
    let adapter;
    async function init(ext) {
        const options = parseObject(ext);
        const key = String(options.adapter || options.provider || site && site.key || "");
        const factory = adapters[key];
        if (!factory) throw new Error(`python.js: 不支持的 Site.ext.adapter: ${key || "(空)"}`);
        adapter = factory(options);
        await adapter.init(options);
    }
    const call = (name, args) => {
        if (!adapter) throw new Error("python.js: 尚未初始化，请配置 ext.adapter");
        return adapter[name](...args);
    };
    return {
        init,
        home: (filter) => call("home", [Boolean(filter)]),
        homeVod: () => call("homeVod", []),
        category: (tid, pg, filter, extend) => call("category", [String(tid), pageNumber(pg), Boolean(filter), parseObject(extend)]),
        detail: (id) => call("detail", [String(Array.isArray(id) ? id[0] || "" : id || "")]),
        search: (keyword, quick, pg) => call("search", [String(keyword || ""), Boolean(quick), pageNumber(pg)]),
        play: (flag, id) => call("play", [String(flag || ""), String(id || "")]),
        localProxy: (param) => adapter && adapter.localProxy ? adapter.localProxy(param) : undefined,
        isVideoFormat: (url) => {
            if (adapter && adapter.isVideoFormat) return adapter.isVideoFormat(String(url || ""));
            return /\.(m3u8|mp4|flv|mkv|ts)(?:\?|$)/i.test(String(url || ""));
        },
        manualVideoCheck: () => false,
        destroy: () => adapter && adapter.destroy ? adapter.destroy() : undefined,
    };
}

async function httpText(url, options = {}) {
    const response = await compatHttp(url, options);
    if (response.error) throw new Error(response.error);
    if (Number(response.code || 200) >= 400) throw new Error(`HTTP ${response.code}: ${url}`);
    return response.content instanceof Uint8Array ? decode(response.content) : String(response.content ?? "");
}
async function httpJson(url, options = {}) {
    try {
        return await compatJson(url, options);
    } catch (error) {
        const text = await httpText(url, options);
        try {
            return JSON.parse(text);
        } catch (_) {
            const json = matchOptional(text, /(\{[\s\S]*\})/);
            if (!json) throw error;
            return JSON.parse(json);
        }
    }
}
async function getJson(url, headers) {
    return httpJson(url, {headers});
}
function query(url, params) {
    const parts = [];
    for (const key of Object.keys(params || {})) {
        if (params[key] == null || params[key] === "") continue;
        parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(params[key])));
    }
    return url + (parts.length ? (url.includes("?") ? "&" : "?") + parts.join("&") : "");
}
function form(params) {
    return Object.keys(params || {}).map((key) =>
        encodeURIComponent(key) + "=" + encodeURIComponent(String(params[key] == null ? "" : params[key]))).join("&");
}
function parseObject(value) {
    if (!value) return {};
    if (typeof value === "object") return value;
    try {
        const parsed = JSON.parse(String(value));
        return parsed && typeof parsed === "object" ? parsed : {url: String(value)};
    } catch (_) {
        return {url: String(value)};
    }
}
function pageNumber(value) {
    const number = Number.parseInt(value, 10);
    return Number.isFinite(number) && number > 0 ? number : 1;
}
function textHtml(value) {
    return String(value || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'")
        .replace(/&#x([0-9a-f]+);/gi, (_, x) => String.fromCodePoint(Number.parseInt(x, 16)))
        .replace(/&#(\d+);/g, (_, x) => String.fromCodePoint(Number(x))).replace(/\s+/g, " ").trim();
}
function matchOptional(value, expression, group = 1) {
    const result = String(value || "").match(expression);
    return result ? result[group] : "";
}
function rawDecode(text, at) {
    let depth = 0, quoted = false, escaped = false, start = -1;
    for (let i = at; i < text.length; i++) {
        const ch = text[i];
        if (start < 0 && (ch === "{" || ch === "[")) start = i;
        if (start < 0) continue;
        if (quoted) {
            if (escaped) escaped = false;
            else if (ch === "\\") escaped = true;
            else if (ch === "\"") quoted = false;
        } else if (ch === "\"") quoted = true;
        else if (ch === "{" || ch === "[") depth++;
        else if ((ch === "}" || ch === "]") && --depth === 0) return JSON.parse(text.slice(start, i + 1));
    }
    return {};
}
function randomHex(length) {
    let out = "";
    for (let i = 0; i < length; i++) out += "0123456789abcdef"[Math.floor(Math.random() * 16)];
    return out;
}
function uuid() {
    return randomHex(8) + "-" + randomHex(4) + "-4" + randomHex(3) + "-" +
        "89ab"[Math.floor(Math.random() * 4)] + randomHex(3) + "-" + randomHex(12);
}
function dedupe(rows, key = (row) => String(row.vod_id || "")) {
    const seen = new Set();
    return rows.filter((row) => {
        const value = key(row);
        if (!value || seen.has(value)) return false;
        seen.add(value);
        return true;
    });
}

function emptyPage(page, limit = 0) { return {list: [], page, pagecount: page, limit, total: 0}; }

function createWass() {
    const host = "https://www.wasu.cn";
    const suggest = "https://ups.5g.wasu.tv/rmp-user-suggest/1000101/hzhs/searchServlet";
    const app = "https://mcspapp.5g.wasu.tv/bvradio_app/hzhs/newsServlet";
    const browser = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
        Origin: host, Referer: host, Accept: "application/json, text/plain, */*", "launchchannel": "web_channel",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8", "siteid": "1000101", "sec-fetch-site": "cross-site",
    };
    const classes = [["961", "电影"], ["962", "剧集"], ["963", "少儿"], ["965", "栏目"], ["966", "新闻"]];
    let secret = "", secretAt = 0;
    async function key() {
        if (secret && Date.now() - secretAt < 600000) return secret;
        const homeHtml = await httpText(host, {headers: {"User-Agent": browser["User-Agent"]}});
        const jsPath = matchOptional(homeHtml, /src="(\/[\d.]+\/assets\/js\/index-[\w.-]+\.js)"/);
        if (!jsPath) throw new Error("华数: 首页未找到 index.js");
        const source = await httpText(host + jsPath, {headers: {"User-Agent": browser["User-Agent"]}});
        const found = source.match(/const \w+="([^"]+)",\w+="([^"]+)",\w+="([^"]+)";/);
        if (!found) throw new Error("华数: 未找到签名密钥");
        secret = found[2]; base64Bytes(secret); secretAt = Date.now();
        return secret;
    }
    async function signed(payload = "{}") {
        const k = base64Bytes(await key());
        return Object.assign({}, browser, {"x-sign": base64Encode(hmacSha256(k, encode(payload)))});
    }
    function filter(key, name, values) {
        return {key, name, value: [{n: "全部", v: ""}, ...values.map((x) => ({n: x, v: x}))]};
    }
    const years = Array.from({length: 16}, (_, i) => String(2025 - i));
    const filters = {
        "961": [filter("地区", "地区", ["内地", "港台", "欧美", "日韩", "泰国", "其他"]), filter("类型", "类型", ["动作", "科幻", "惊悚", "冒险", "剧情", "励志", "爱情", "喜剧", "家庭", "历史", "魔幻", "恐怖", "战争", "武侠"]), filter("年代", "年代", years)],
        "962": [filter("地区", "地区", ["内地", "港台", "日韩", "欧美", "泰国", "其他"]), filter("类型", "类型", ["都市", "爱情", "战争", "家庭", "悬疑", "古装", "短剧", "谍战", "喜剧", "农村", "刑侦", "武侠", "历史"]), filter("年代", "年代", years)],
        "963": [filter("地区", "地区", ["内地", "日韩", "欧美", "港台", "其他"]), filter("类型", "类型", ["动作", "冒险", "益智", "亲子", "热血", "剧情", "魔幻", "励志", "机战", "搞笑", "科幻", "治愈", "儿歌", "教育", "校园", "童话", "推理", "怀旧", "宠物", "舞蹈"]), filter("年代", "年代", years)],
        "965": [filter("地区", "地区", ["内地", "欧美"]), filter("类型", "类型", ["文化", "纪实", "访谈", "历史", "美食", "旅游", "时尚", "情感", "生活", "真人秀"]), filter("年代", "年代", years)],
        "966": [filter("类型", "类型", ["国内视野", "国际纵览", "军事话题", "社会百态", "央视频"])],
    };
    function item(row) {
        return {vod_id: `${row.nodeId}@${row.newsId}`, vod_name: row.title || "", vod_pic: row.hPic || "",
            vod_year: row.pubTime || "暂无日期", vod_remarks: row.episodeDesc || "暂无备注"};
    }
    async function list(path, params, payload = "{}") {
        return httpJson(query(path, params), {headers: await signed(payload)});
    }
    async function category(tid, pg, filterValue, extend) {
        const data = await list(suggest, {
            functionName: "getNewsSearchedByCondition", nodeId: tid, nodeTag: extend["类型"] || "全部",
            yearTag: extend["年代"] || "全部", countryTag: extend["地区"] || "全部",
            orderType: 0, pageSize: 40, page: pg, keyword: "", siteId: "1000101",
        });
        return {list: (data.data || []).map(item), page: pg, pagecount: 9999, limit: 40, total: 999999};
    }
    async function detail(id) {
        const parts = id.split("@");
        const data = await list(app, {siteId: "1000101", functionName: "getCurrentNews", nodeId: parts[0], newsId: parts[1], platform: "web"});
        const row = data.data || {};
        const plays = (row.vodList || []).map((vod) => {
            const files = vod.fileList || [], target = files.length > 1 ? files[1] : files[0];
            return target && target.playUrl ? `${vod.title || "播放"}$${target.playUrl}` : "";
        }).filter(Boolean);
        return {list: [{
            vod_id: id, vod_name: row.title || row.newsTitle || "", vod_pic: row.hPic || "", vod_director: row.director || "",
            vod_actor: row.actor || "", vod_remarks: row.episodeDesc || "", vod_year: row.pubTime || "", vod_area: row.countryTag || "",
            vod_content: "介绍剧情📢" + (row.newsAbstract || ""), vod_play_from: "华数专线", vod_play_url: plays.join("#"),
        }]};
    }
    async function search(keyword, quick, pg) {
        const data = await list(suggest, {functionName: "getNewsSearched", searchNewsType: "3,4,5", keyword, pageSize: 10, page: pg, siteId: 1000101});
        return {list: (data.data || []).map(item), page: pg, pagecount: 9999, limit: 90, total: 999999};
    }
    async function play(flag, id) {
        const normalized = id.replace(".mp4", "/playlist.m3u8"), payload = JSON.stringify({playUrl: normalized, platform: "web"});
        const response = await httpJson("https://mcspapp.5g.wasu.tv/thirdApiFile/file/getPlayUrl", {
            method: "POST", data: payload, postType: "json", headers: await signed(payload),
        });
        return {parse: 0, playUrl: "", url: String((response.data || {}).playUrl || ""), header: browser};
    }
    return {
        init: async () => {}, home: (filter) => ({class: classes.map(([type_id, type_name]) => ({type_id, type_name})), filters, list: []}),
        homeVod: async () => ({list: []}), category, detail, search, play,
    };
}

function createNcat() {
    let host = "https://www.ncat25.com", token = "", resource = "";
    const hosts = ["https://www.ncat25.com", "https://www.ncat1.app"];
    const headers = {"User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9"};
    let cookies = {};
    async function request(url, extra = {}) {
        const merged = Object.assign({}, headers, extra.headers || {}, cookiesFor(url));
        return httpText(url, Object.assign({}, extra, {headers: merged}));
    }
    function cookiesFor(url) {
        const list = Object.keys(cookies).filter((domain) => url.includes(domain)).map((domain) => cookies[domain]);
        return list.length ? {Cookie: list.join("; ")} : {};
    }
    async function crack(candidate) {
        const page = await request(candidate + "/", {redirect: false});
        const challenge = matchOptional(page, /a0_0x2a54=\['([0-9A-F]{40})'/);
        if (!challenge) return true;
        const first = Number.parseInt(challenge[0], 16);
        for (let i = 0; i <= 20000000; i++) {
            const digest = sha1Bytes(encode(challenge + i));
            if (digest[first] === 0xb0 && digest[first + 1] === 0x0b) {
                cookies[new URL(candidate).host] = "cdndefend_js_cookie=" + challenge + i;
                const verified = await request(candidate + "/");
                return !/cdndefend|a0_0x2a54/.test(verified);
            }
        }
        return false;
    }
    async function ensureHost() {
        for (const candidate of hosts) {
            host = candidate; headers.Referer = candidate + "/";
            try { if (await crack(candidate)) return; } catch (_) {}
        }
    }
    async function resourceBase() {
        if (resource) return resource;
        let candidates = [];
        try {
            const script = await request("https://vf.esadj.com/vod_pc_static_ncat/js/rdul.js");
            const body = matchOptional(script, /RDUL\s*=\s*\[([\s\S]*?)\]/);
            candidates = [...body.matchAll(/"(https?:\/\/[^"]+)"/g)].map((m) => m[1]);
        } catch (_) {}
        if (!candidates.length) candidates = ["https://vres.cyscyy.com", "https://vres.enbymae.com", "https://vres.zyxpedu.com"];
        resource = candidates[0];
        return resource;
    }
    async function pic(value) { return !value || /^https?:/.test(value) ? String(value || "") : (await resourceBase()) + value; }
    async function cards(html) {
        const output = [], seen = new Set();
        const regex = /<div class="module-item">\s*<a href="\/detail\/(\d+)\.html"[^>]*>[\s\S]*?<div class="v-item-bottom">\s*<span>\s*([^<]*?)\s*<\/span>[\s\S]*?<div class="v-item-title">([^<]*)<\/div>/g;
        for (const found of html.matchAll(regex)) {
            if (seen.has(found[1])) continue;
            seen.add(found[1]);
            const source = found[0], pictures = [...source.matchAll(/data-original="([^"]+)"/g)].map((m) => m[1]);
            const image = pictures.find((x) => !/logo_placeholder|vod_pc_static_ncat/.test(x)) || "";
            output.push({vod_id: found[1], vod_name: textHtml(found[3]), vod_pic: await pic(image), vod_remarks: textHtml(found[2])});
        }
        if (!output.length) {
            for (const found of html.matchAll(/<a href="\/detail\/(\d+)\.html" class="search-result-item">[\s\S]*?<img[^>]+data-original="([^"]+)"[^>]*>/g)) {
                if (seen.has(found[1])) continue;
                seen.add(found[1]);
                output.push({vod_id: found[1], vod_name: matchOptional(found[0], /<img[^>]+alt="([^"]+)"/), vod_pic: await pic(found[2]), vod_remarks: ""});
            }
        }
        return output;
    }
    async function home() {
        const list = await cards(await request(host + "/"));
        return {class: [["1", "电影"], ["2", "连续剧"], ["3", "动漫"], ["4", "综艺纪录"], ["6", "短剧"]].map(([type_id, type_name]) => ({type_id, type_name})), list: list.slice(0, 30)};
    }
    async function category(tid, pg) {
        const list = pg === 1 ? await cards(await request(`${host}/channel/${tid}.html`)) : [];
        return {list, page: pg, pagecount: 1, limit: list.length, total: list.length};
    }
    async function detail(id) {
        const html = await request(`${host}/detail/${id}.html`), title = matchOptional(html, /class="detail-title[^"]*"[^>]*>([\s\S]*?)<\/div>/);
        const name = [...title.matchAll(/<strong[^>]*>([^<]{2,60})<\/strong>/g)].map((x) => textHtml(x[1]))
            .find((x) => !/[a-z0-9]{2,}\./i.test(x) && !/[\u{1D400}-\u{1D7FF}]/u.test(x)) || "";
        const info = {};
        for (const found of html.matchAll(/class="detail-info-row-side">([^<]*)<\/div>\s*<div class="detail-info-row-main">([\s\S]*?)<\/div>/g)) {
            const key = textHtml(found[1]).replace(/[：:]$/, "");
            if (["导演", "演员", "首映", "备注"].includes(key)) info[key] = textHtml(found[2]);
        }
        const cover = await pic(matchOptional(html, /data-original="(\/vod1\/vod\/cover\/[^"]+)"/));
        const labels = [...html.matchAll(/<span class="source-item-label">([^<]*)<\/span>/g)].map((x) => textHtml(x[1]));
        const box = matchOptional(html, /<div class="episode-list-box-main[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/);
        const lists = [...box.matchAll(/<div class="episode-list[^"]*"[^>]*>([\s\S]*?)<\/div>/g)].map((x) => x[1]);
        const froms = [], plays = [];
        labels.forEach((label, index) => {
            const episodes = [...(lists[index] || "").matchAll(/href="(\/play\/[^"]+)"[^>]*class="episode-item"[^>]*>\s*<span>([^<]*)<\/span>/g)]
                .map((x) => `${textHtml(x[2])}$${host}${x[1]}`);
            if (episodes.length) { froms.push(label); plays.push(episodes.join("#")); }
        });
        if (!plays.length) return {list: []};
        return {list: [{vod_id: id, vod_name: name, vod_pic: cover, vod_remarks: info["备注"] || "",
            vod_year: (info["首映"] || "").slice(0, 4), vod_director: info["导演"] || "", vod_actor: info["演员"] || "",
            vod_play_from: froms.join("$$$"), vod_play_url: plays.join("$$$")}]};
    }
    async function search(keyword) {
        if (!token) token = matchOptional(await request(host + "/"), /name="t" value="([^"]+)"/);
        const html = await request(query(host + "/search", {k: keyword, t: token}), {headers: {Referer: host + "/"}});
        return {list: await cards(html)};
    }
    async function play(flag, id) {
        const html = await request(id, {headers: {Referer: id}});
        const url = matchOptional(html, /playSource\s*=\s*\{\s*src:\s*"([^"]+)"/);
        return /^https?:/.test(url) ? {parse: 0, url, header: {"User-Agent": UA, Referer: host + "/"}, playUrl: ""} :
            {parse: 1, url: id, header: {"User-Agent": UA, Referer: host + "/"}, playUrl: ""};
    }
    return {init: ensureHost, home, homeVod: async () => ({list: (await home()).list}), category, detail, search, play};
}

function createJsdb(options) {
    const contentHost = "http://slave-jscnshijietv.baron.com.cn";
    const vodHost = "https://jsrh-dispatcher-vod-jscnshijietv.baron.com.cn";
    const authUrl = "https://auth-user.hbcatv.cn/v1/getAppToken";
    const payload = '{"partnerCode":"HBCN","timestamp":"1775566152"}';
    const checksum = "1ccb711b767a29c6b823d66c19d9ad64";
    const guest = "R6AF902C1U309C8015K0IFFFFFFFFPD2DCM2FAF49CV20A34Z4E265W18E811D69F8356EA";
    const headers = {"User-Agent": "Dalvik/2.1.0 (Linux; U; Android 12; 25129SU68C Build/c47db82.0) TVMiddleware/v2.0.0-20250507163214 (smarttv2ProxyAp_jscn)", Charset: "UTF-8"};
    const classes = [["2026", "电影"], ["2105", "电视剧"], ["1517", "综艺"], ["5549", "儿童"], ["1516", "动漫"]];
    const filters = {
        "2026": ["2026", "2099", "2093", "2096", "2100", "2097", "2092", "2094", "2095", "2102", "2101", "5430", "2103", "2098", "2091"],
        "2105": ["2105", "5326", "5494", "3265", "5618", "5619", "3266", "3267", "3268", "3269", "3270", "3639", "3272", "2136", "3273"],
        "1517": ["1517", "5730", "5731", "5732", "5733", "5765", "5678", "5734", "2056", "2027", "5069", "5070", "5072", "5073"],
        "5549": ["5549", "5551", "5552", "5553", "5554", "5555", "5556", "5557", "5558", "5559", "5560"],
        "1516": ["1516", "5588", "5074", "5589", "5134", "2109", "5590", "2112", "5591", "2110", "5592"],
    };
    const modeNames = {2026: "电影", 2105: "电视剧", 1517: "综艺", 5549: "儿童", 1516: "动漫"};
    let auth = {token: String(options.token || ""), access: String(options.accesstoken || guest), mac: String(options.mac || randomMac()), period: 7200, time: 0};
    async function login(force = false) {
        if (!force && auth.token && Date.now() - auth.time < Math.max(60, auth.period - 300) * 1000) return auth;
        try {
            const response = await httpJson(authUrl, {method: "POST", data: payload, postType: "json", headers: {checksum, "Content-Type": "application/json"}});
            const data = response.data || {};
            if (data.token) auth = Object.assign(auth, {token: String(data.token), period: Number(data.period || 7200), time: Date.now()});
        } catch (_) {}
        return auth;
    }
    async function json(url) { return getJson(url, headers); }
    async function fetchList(label, pg, size = 15) {
        await login();
        return json(query(contentHost + "/homed/program/get_list", {
            postersize: "240x300", pageidx: pg, additive_sort: 2, isdesc: 0, pagenum: size,
            templatekey: "list_15", label, accesstoken: auth.access || guest,
        }));
    }
    function item(row) {
        const poster = row.poster && typeof row.poster === "object" ? row.poster.default : "";
        return {vod_id: String(row.series_id || row.id || ""), vod_name: row.name || "", vod_pic: String(poster || ""),
            vod_remarks: String(row.country || "") + String(row.year || "")};
    }
    async function home(filter) {
        const data = await fetchList("2026", 1, 20);
        const result = {class: classes.map(([type_id, type_name]) => ({type_id, type_name})), list: (data.list || []).map(item).filter((x) => x.vod_id)};
        if (filter) result.filters = Object.fromEntries(classes.map(([key]) => [key, [{
            key: "mode", name: "分类", value: filters[key].map((id, i) => ({n: modeNames[key] && i === 0 ? "全部" : id, v: id})),
        }]]));
        return result;
    }
    async function category(tid, pg, filter, extend) {
        const data = await fetchList(extend.mode || tid, pg, 15), rows = dedupe((data.list || []).map(item).filter((x) => x.vod_id && x.vod_name));
        const total = Number(data.total || 0);
        return {list: rows, page: pg, pagecount: total ? Math.ceil(total / 15) : 999, limit: rows.length, total};
    }
    async function detail(id) {
        await login();
        const data = await json(query(contentHost + "/media/series/get_info", {
            pageidx: 1, isdesc: 2, pagenum: 1000, seriesid: id, accesstoken: auth.access || guest,
        }));
        if (!data.series_name) return {list: []};
        let pic = (data.poster || {}).default || "";
        if (!pic) pic = `${contentHost}/poster/movie/${String(data.str_series_id || id).slice(-9)}/320x400_1.jpg`;
        const episodes = data.video_list || [], plays = episodes.map((ep, index) => {
            let path = "";
            try { const extended = JSON.parse(ep.extend_content || "{}"); path = ((extended.videos || [])[0] || {}).url || extended.url || ""; } catch (_) {}
            return `${episodes.length > 1 ? "第" + (ep.series_idx || index + 1) + "集" : "正片"}$${path}`;
        }).filter((x) => !x.endsWith("$"));
        const score = Number(data.score || 0);
        return {list: [{vod_id: id, vod_name: data.series_name, type_name: data.content_type_name || "", vod_actor: data.actors || "",
            vod_director: data.director || "", vod_year: String(data.year || ""), vod_content: data.series_desc || data.abstract || "",
            vod_remarks: score >= 10 ? (score / 10).toFixed(1) + "分" : String(score || ""), vod_pic: pic,
            vod_play_from: "金陵点播", vod_play_url: plays.join("#")}]};
    }
    async function resolve(path, force = false) {
        if (/^https?:/.test(path)) return path;
        await login(force);
        const encoded = base64Encode(encode(path)), params = `?token=${encodeURIComponent(auth.token)}&roProductDevice=25129SU68C&platform=VOD&gAreaId=CHN` +
            `&gAppChannel=JSRHYW&partnerCode=JSRH&gSoftTermId=SDK&gManufacturer=Xiaomi&gModel=25129SU68C&gMac=${encodeURIComponent(auth.mac)}` +
            `&gStbId=DEFAULT&gOsType=android&gOsVersion=12&gApiLevel=32&gAppVersionCode=1255&gAppVersionName=1.2.55&gDowngrade=NONEMERGENCY&area=0`;
        const result = await json(vodHost + "/gitv_vod/" + encoded + params);
        if (result.code === "A000000") return String(((result.data || {}).playinfo || {}).playurl || "");
        return force ? "" : resolve(path, true);
    }
    async function search(keyword, quick, pg) {
        await login();
        const data = await json(query(contentHost + "/search/search_by_keyword", {
            pageidx: pg, label: 439, listtype: 0, pagenum: 20, keyword, matchingtype: 2, templatekey: "search_4", accesstoken: auth.access || guest,
        }));
        return {list: dedupe((data.list || []).map(item)), page: pg};
    }
    return {init: () => login(), home, homeVod: async () => ({list: (await home(false)).list}), category, detail, search,
        play: async (flag, id) => ({parse: 0, playUrl: "", url: await resolve(id), header: headers})};
}
function randomMac() { return Array.from({length: 6}, () => String(16 + Math.floor(Math.random() * 240)).padStart(2, "0").toUpperCase()).join(":"); }

function isPlayableMediaUrl(value) {
    const url = String(value || "");
    return /^https?:\/\//i.test(url) &&
        (/\.(?:m3u8|mp4|mkv|flv|mov|avi|ts)(?:[?#]|$)/i.test(url) ||
            /(?:format|mime|content-type)=.*(?:mpegurl|mp4|octet-stream)/i.test(url));
}

function createDongpian(options) {
    let host = "https://dongpian9.com";
    let cookie = String(compatLocalGet("dongpian-cookie") || ""), guestReady = Boolean(cookie),
        anonymousId = String(compatLocalGet("dongpian-anonymous-id") || "web_" + uuid());
    if (!compatLocalGet("dongpian-anonymous-id")) compatLocalSet("dongpian-anonymous-id", anonymousId);
    const signKey = encode("8b9a908a05eac640e1ee06f52acaa741bfe4ba9e004eeffdbeb635e532e06666");
    const classes = [["movie", "电影"], ["series", "电视剧"], ["anime", "动漫"], ["variety", "综艺"], ["short_drama", "短剧"]];
    const headers = {"User-Agent": UA, Accept: "application/json", "Accept-Language": "zh-CN,zh;q=0.9"};
    function signed(method, fullPath) {
        const ts = String(Date.now()), nonce = randomHex(32), hostname = new URL(host).host;
        const signature = bytesHex(hmacSha256(signKey, encode(`${method}\n${fullPath}\n${ts}\n${nonce}`)));
        return {"X-AI-Movie-Site-Host": hostname, "x-ai-movie-timestamp": ts, "x-ai-movie-nonce": nonce, "x-ai-movie-signature": signature,
            "x-ai-movie-client-name": "movie-search-frontend", "x-ai-movie-client-version": "1.0.0",
            "x-ai-movie-build-version": "dongpiandi-v2026.10.04.1-episode-resume-efd9a7f2e87e-web",
            "x-ai-movie-protocol-version": "2026-07-05.library-v2.playback-v1",
            ...headers, Origin: host, Referer: host + "/"};
    }
    function fullPath(path, params) {
        const pairs = Object.keys(params || {}).filter((key) => params[key] != null && params[key] !== "").map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(params[key]))}`);
        return path + (pairs.length ? "?" + pairs.join("&") : "");
    }
    async function signedGet(path, params) {
        const target = fullPath(path, params);
        return withFreshGuest("GET", target);
    }
    async function signedPost(path, body) {
        return withFreshGuest("POST", path, body);
    }
    async function withFreshGuest(method, path, body, retried = false) {
        if (path.includes("/playback/resolve")) await ensureGuest();
        const request = () => httpJson(host + path, {
            ...(method === "POST" ? {method, data: JSON.stringify(body || {}), postType: "json"} : {}),
            jar: "dongpian-session",
            headers: Object.assign(requestHeaders(method, path),
                method === "POST" ? {"Content-Type": "application/json"} : {}),
        });
        try {
            return await request();
        } catch (error) {
            if (retried || !/401|会话|登录|session/i.test(String(error && error.message || error))) throw error;
            anonymousId = "web_" + uuid();
            compatLocalSet("dongpian-anonymous-id", anonymousId);
            await ensureGuest(true);
            return withFreshGuest(method, path, body, true);
        }
    }
    function requestHeaders(method, path) {
        const result = signed(method, path);
        if (cookie) result.Cookie = cookie;
        return result;
    }
    async function ensureGuest(force = false) {
        if (guestReady && !force) return;
        if (force) {
            guestReady = false; cookie = "";
            compatLocalSet("dongpian-cookie", "");
        }
        const path = "/v1/users/anonymous";
        const response = await compatHttp(host + path, {
            method: "POST", body: JSON.stringify({anonymous_id: anonymousId}), jar: "dongpian-session",
            headers: Object.assign(requestHeaders("POST", path), {"Content-Type": "application/json"}),
        });
        const code = Number(response && response.code || 0);
        if (code < 200 || code >= 400) throw new Error(`懂片帝匿名播放会话创建失败 HTTP ${code}`);
        const raw = response.headers && (response.headers["set-cookie"] || response.headers["Set-Cookie"]) || "";
        const values = Array.isArray(raw) ? raw : [String(raw)];
        const session = values.flatMap((line) =>
            Array.from(String(line).matchAll(/ai_movie_session=([^;]+)/g))
                .map((match) => match[1])
                .filter(Boolean)
                .map((value) => "ai_movie_session=" + value));
        if (session.length) {
            cookie = session[session.length - 1];
            compatLocalSet("dongpian-cookie", cookie);
        }
        guestReady = true;
    }
    function card(row) {
        const id = row.id || row.variant_id, name = row.title || row.name;
        return id && name ? {vod_id: String(id), vod_name: name, vod_pic: row.poster_url || row.poster || "", vod_remarks: row.remarks || ""} : null;
    }
    function cards(data) { return (data.cards || []).map(card).filter(Boolean); }
    function pages(data, pg) {
        const p = data.pagination || {}, total = Number(p.total || 0), limit = Math.max(1, Number(p.limit || 24));
        return [Math.max(pg, total ? Math.ceil(total / limit) : (p.has_more ? pg + 1 : pg)), limit, total];
    }
    async function episodes(id) {
        const output = [], seen = new Set(); let offset = 0;
        for (let round = 0; round < 30; round++) {
            const data = await signedGet(`/v1/catalog/${encodeURIComponent(id)}/episodes`, {limit: 48, offset, fallback: "default"});
            for (const ep of data.episodes || []) {
                const key = ep.token || ep.id;
                if (key && !seen.has(key)) { seen.add(key); output.push(ep); }
            }
            const pagination = data.episode_pagination || {};
            if (!pagination.has_more) break;
            const next = Number(pagination.next_offset == null ? offset + (data.episodes || []).length : pagination.next_offset);
            if (next <= offset || !(data.episodes || []).length) break;
            offset = next;
        }
        return output;
    }
    function official(data) {
        return (data.line_options || []).filter((row) =>
            row.url_kind === "resolve_ticket" || String(row.url || "").startsWith("resolve://") || isPlayableMediaUrl(row.url));
    }
    function lineName(value, used) {
        const base = String(value || "").replace(/[$#|~]/g, " ").trim() || "官方"; let name = base, index = 2;
        while (used.has(name)) name = `${base}(${index++})`;
        used.add(name); return name;
    }
    async function detail(id) {
        const data = await signedGet(`/v1/catalog/${encodeURIComponent(id)}/detail`), eps = await episodes(id);
        const play = eps.map((ep, i) => ({name: ep.title || ep.display_name || ep.key || `第${i + 1}集`, token: ep.token || ep.id})).filter((x) => x.token);
        let from = "懂片帝", playUrl = play.map((x) => `${x.name}$${x.token}`).join("#");
        if (play.length) {
            await ensureGuest();
            const first = await signedGet(`/v1/playback/resolve/${encodeURIComponent(play[0].token)}`, {view: "compact"});
            const options = official(first), used = new Set(), names = [];
            for (const row of options) if (String(row.url || "").replace(/^resolve:\/\//, "")) names.push(lineName(row.label || row.display_label || row.provider_id, used));
            if (names.length) {
                from = names.join("$$$"); playUrl = names.map((_, index) => play.map((x) => `${x.name}$${index}~${x.token}`).join("#")).join("$$$");
            }
        }
        return {list: [{vod_id: id, vod_name: data.title || "", vod_pic: data.poster_url || "", type_name: ({movie: "电影", series: "电视剧", anime: "动漫", variety: "综艺", short_drama: "短剧"})[data.content_kind] || (data.genres || [])[0] || data.content_kind || "",
            vod_year: String(data.year || ""), vod_area: data.area || "", vod_actor: (data.actors || []).slice(0, 8).join(" / "),
            vod_director: (data.directors || []).join(" / "), vod_content: data.description || "", vod_remarks: data.remarks || data.episode_progress_text || "",
            vod_play_from: from, vod_play_url: playUrl}]};
    }
    async function resolveTicket(ticket) {
        const data = await signedPost("/v1/playback/resolve-line", {ticket}), url = ((data || {}).line || {}).url || "";
        return isPlayableMediaUrl(url) ? url : "";
    }
    async function play(flag, raw) {
        await ensureGuest();
        const headersOut = {"User-Agent": headers["User-Agent"], Referer: host + "/"};
        if (isPlayableMediaUrl(raw)) return {parse: 0, url: raw, header: headersOut, playUrl: ""};
        let index = null, token = raw;
        if (raw.includes("~")) { const [prefix, rest] = raw.split("~", 2); if (/^\d+$/.test(prefix)) { index = Number(prefix); token = rest; } }
        async function resolveChoices() {
            const data = await signedGet(`/v1/playback/resolve/${encodeURIComponent(token)}`, {view: "compact"});
            return [official(data), data];
        }
        async function resolveUrl(choices, data) {
            const ordered = index != null && index < choices.length ? [choices[index], ...choices.filter((_, i) => i !== index)] : choices;
            let result = "";
            for (const choice of ordered) {
                result = isPlayableMediaUrl(choice.url) ? choice.url :
                    await resolveTicket(String(choice.url || "").replace(/^resolve:\/\//, ""));
                if (result) break;
            }
            if (!result) result = Object.values(((data.current_episode || {}).urls || {})).find((x) => isPlayableMediaUrl(x)) || "";
            return result;
        }
        let [choices, data] = await resolveChoices(), url = "";
        try { url = await resolveUrl(choices, data); }
        catch (error) {
            if (!/401|会话|登录/i.test(String(error && error.message || error))) throw error;
            anonymousId = "web_" + uuid();
            compatLocalSet("dongpian-anonymous-id", anonymousId);
            await ensureGuest(true);
            [choices, data] = await resolveChoices();
            url = await resolveUrl(choices, data);
        }
        if (!url) {
            const direct = (data.line_options || []).filter((row) => isPlayableMediaUrl(row.url));
            url = ((direct.find((x) => x.selected) || direct[0] || {}).url || "");
        }
        if (!isPlayableMediaUrl(url)) throw new Error("懂片帝未返回可播放媒体地址");
        return {parse: 0, url, header: headersOut, playUrl: ""};
    }
    async function category(tid, pg) {
        const data = await signedGet("/v1/browse/catalog", {kind: tid, page: pg, limit: 24}), list = cards(data), [pagecount, limit, total] = pages(data, pg);
        return {list, page: pg, pagecount, limit, total: total || list.length};
    }
    async function search(keyword, quick, pg) {
        const data = await signedGet("/v1/browse/catalog", {q: keyword, page: pg, limit: 24}), list = cards(data), [pagecount, limit, total] = pages(data, pg);
        return {list, page: pg, pagecount, limit, total: total || list.length};
    }
    return {init: async (o) => { if (/^https?:/.test(o.url || o.host || "")) host = String(o.url || o.host).replace(/\/+$/, ""); },
        home: async () => ({class: classes.map(([type_id, type_name]) => ({type_id, type_name})), list: cards(await signedGet("/v1/browse/catalog", {kind: "movie", page: 1, limit: 24}))}),
        homeVod: async () => ({list: cards(await signedGet("/v1/browse/catalog", {kind: "movie", page: 1, limit: 24}))}),
        category, detail, search, play};
}

function createTvb(options) {
    let host = "http://app.tuxianimg.com";
    const headers = {"App-Device-Id": "2c84565e46955353d875e3d964d87e1c6", "App-Os-Type": "android", "App-Ui-Mode": "light",
        "App-Version-Code": "100", "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", Connection: "Keep-Alive", "Accept-Encoding": "gzip", "User-Agent": "okhttp/3.14.9"};
    const playHeader = {"User-Agent": "Dalvik/2.1.0 (Linux; U; Android 15; ZXV10S100V7 Build/b5cc949.1)", "accept-encoding": "gzip", allowcrossprotocolredirects: "true", connection: "Keep-Alive"};
    let classes = [], typeExtend = {};
    async function api(endpoint, params = {}) {
        const response = await httpJson(`${host}/api/vod/${endpoint}`, {method: "POST", data: form(params), postType: "form", headers});
        const plain = await decryptTvb(response.data || "");
        return plain ? JSON.parse(plain) : null;
    }
    function card(row) {
        return {vod_id: String(row.vod_id || ""), vod_name: row.vod_name || "", vod_pic: row.vod_pic || row.vod_pic_slide || "", vod_remarks: row.vod_remarks || ""};
    }
    function filterRows(id) {
        const values = typeExtend[id], label = {class: "类型", area: "地区", lang: "语言", year: "年份", sort: "排序", star: "明星", director: "导演", state: "状态", version: "版本"};
        const rows = [];
        for (const key of Object.keys(label)) if (values && values[key]) rows.push({key, name: label[key], value: [{n: "全部", v: ""}, ...String(values[key]).split(",").map((v) => v.trim()).filter(Boolean).map((v) => ({n: v, v}))]});
        return rows.length ? rows : [
            {key: "class", name: "类型", value: ["", "动作", "喜剧", "爱情", "科幻", "剧情", "犯罪", "奇幻"].map((v) => ({n: v || "全部", v}))},
            {key: "area", name: "地区", value: ["", "大陆", "香港", "台湾", "美国", "日本", "韩国"].map((v) => ({n: v || "全部", v}))},
            {key: "year", name: "年份", value: ["", "2026", "2025", "2024", "2023"].map((v) => ({n: v || "全部", v}))},
        ];
    }
    async function home(filter) {
        const data = await api("init") || {}; classes = []; typeExtend = {};
        for (const row of data.type_list || []) {
            const id = String(row.type_id || ""), name = row.type_name || "";
            if (!id || !name || (id === "0" && name === "全部")) continue;
            classes.push([id, name]);
            try { typeExtend[id] = JSON.parse(row.type_extend || ""); } catch (_) {}
        }
        const out = {class: classes.map(([type_id, type_name]) => ({type_id, type_name})), list: (data.recommend_list || []).map(card).filter((x) => x.vod_id && x.vod_name)};
        if (filter) out.filters = Object.fromEntries(classes.map(([id]) => [id, filterRows(id)]));
        return out;
    }
    async function category(tid, pg, filter, extend) {
        const params = {type_id: tid, page: pg};
        for (const key of ["class", "area", "lang", "year", "sort"]) if (extend[key]) params[key] = extend[key];
        const data = await api("typeFilterVodList", params) || {}, list = dedupe((data.recommend_list || []).map(card));
        return {list, page: pg, pagecount: Number(data.page_count || data.pagecount || 999), limit: list.length, total: Number(data.total || list.length)};
    }
    async function detail(id) {
        const data = await api("vodDetail", {vod_id: id}), row = (data || {}).vod;
        if (!row) return {list: []};
        const fromList = (data.vod_play_from_list || []), urls = (data.vod_play_url_list || []), codeMap = {};
        for (const source of data.player_source_list || []) if (source.player_code) codeMap[source.player_code] = source.id;
        const names = [], groups = [], lines = {mp4: "MP4 高清", YYNB: "优优牛播", wsym3u8: "微视云 M3U8", bfzym3u8: "暴风影视 M3U8", lzm3u8: "量子 M3U8", hkm3u8: "港剧 M3U8", "1080zyk": "1080 自愈库"};
        fromList.forEach((source, index) => {
            names.push(lines[source] || source);
            groups.push(((urls[index] || {}).urls || []).map((ep) => `${ep.name || ""}$${codeMap[source] || ""}@${ep.episode_index ?? ""}@${id}`).join("#"));
        });
        return {list: [{vod_id: String(row.vod_id || id), vod_name: row.vod_name || "", vod_pic: row.vod_pic || row.vod_pic_slide || "",
            vod_remarks: row.vod_remarks || "", vod_year: row.vod_year || "", vod_area: row.vod_area || "", vod_actor: row.vod_actor || "",
            vod_director: row.vod_director || "", vod_content: row.vod_content || "", vod_play_from: names.join("$$$"), vod_play_url: groups.join("$$$")}]};
    }
    async function search(_keyword, _quick, pg) {
        return {list: [], page: pg || 1, pagecount: 1};
    }
    async function play(flag, id) {
        const [source, episode, vid] = id.split("@");
        if (!source || !episode && episode !== "0" || !vid) return {parse: 0, url: "", header: {}, playUrl: ""};
        const data = await api("vodParse", {vod_id: vid, player_source_id: source, episode_index: episode}) || {};
        const url = String(data.play_url || "");
        return {parse: /^https?:/.test(url) ? 1 : 0, url, header: playHeader, playUrl: ""};
    }
    return {init: async (o) => { host = String(o.url || o.host || host).replace(/\/+$/, ""); }, home, homeVod: async () => ({list: (await home(false)).list}),
        category, detail, search, play, isVideoFormat: (url) => /\.(mp4|m3u8|flv)(?:\?|$)/i.test(url)};
}
async function decryptTvb(value) {
    try {
        const plain = aesCbcDecrypt(base64Bytes(value), encode("MickwrKuMickwrKu"), encode("MickwrKuMickwrKu"));
        if (!isGzip(plain)) return decode(plain);
        try { return decode(gunzipSync(plain)); }
        catch (_) {
            if (typeof globalThis.DecompressionStream === "function") {
                const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream("gzip"));
                return decode(await new Response(stream).arrayBuffer());
            }
            throw _;
        }
    } catch (_) { return ""; }
}

function createHongguo() {
    const site = "https://hongguoduanju.com";
    const types = [["real-drama", "真人剧"], ["comic-drama", "漫剧"], ["ai-drama", "AI剧"]];
    const qualities = [["2160", "原画"], ["1440", "蓝光"], ["1080", "超清"], ["720", "高清"], ["540", "标准"], ["480", "流畅"], ["360", "极速"]];
    const genres = {
        "real-drama": ["爱情", "年代", "逆袭", "传奇", "成长", "家庭", "家族", "萌宝", "悬疑", "惊悚", "恐怖", "志怪", "古装", "玄幻", "奇幻", "都市", "青春", "喜剧", "科幻", "灾难", "战争", "综艺", "剧情", "动作", "冒险"],
        "comic-drama": ["玄幻", "剧情", "奇幻", "科幻", "冒险", "动作", "综艺", "爱情", "年代", "传奇", "成长", "家庭", "家族", "萌宝", "悬疑", "惊悚", "恐怖", "志怪", "古装", "都市", "青春", "喜剧", "灾难", "战争", "魔幻", "脑洞", "末世", "豪门"],
        "ai-drama": ["玄幻", "剧情", "奇幻", "科幻", "冒险", "综艺", "动作", "爱情", "年代", "传奇", "成长", "家庭", "家族", "萌宝", "悬疑", "惊悚", "恐怖", "志怪", "古装", "都市", "青春", "喜剧", "灾难", "战争", "魔幻"],
    };
    const headers = {"User-Agent": UA, Referer: site + "/", Accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8", "Accept-Language": "zh-CN,zh;q=0.9"};
    async function router(url) {
        const html = await httpText(url, {headers});
        const marker = html.match(/(?:window\.)?_ROUTER_DATA\s*=\s*/);
        if (!marker) throw new Error("红果: 页面没有路由数据");
        return rawDecode(html, marker.index + marker[0].length);
    }
    function card(row) {
        row = row || {}; const video = row.video_data && typeof row.video_data === "object" ? row.video_data : row;
        const id = String(video.series_id || row.series_id || row.keyword || video.keyword || "");
        return {vod_id: id, vod_name: String(video.series_title || video.series_name || row.series_name || row.name || "未命名"),
            vod_pic: String(video.series_cover || row.series_cover || ""), vod_remarks: (video.episode_cnt || row.episode_cnt) ? `全${video.episode_cnt || row.episode_cnt}集` : "",
            vod_content: String(video.series_intro || row.series_intro || "")};
    }
    async function seriesDetail(id) {
        const data = await router(query(site + "/detail", {series_id: id})), page = (((data.loaderData || {}).detail_page || {}).seriesDetail || {});
        return page;
    }
    async function home() {
        let list = [];
        try {
            const data = await router(site + "/"), sections = (((data.loaderData || {}).page || {}).homeSections || []);
            const seen = new Set();
            for (const section of sections) for (const row of section.video_list || []) {
                const value = card(row);
                if (/^\d+$/.test(value.vod_id) && !seen.has(value.vod_id)) { seen.add(value.vod_id); list.push(value); }
            }
        } catch (_) {}
        const filters = {};
        for (const [id] of types) filters[id] = [{key: "cat", name: "分类", value: [{n: "全部", v: ""}, ...genres[id].map((name) => ({n: name, v: name}))]}];
        return {class: types.map(([type_id, type_name]) => ({type_id, type_name})), filters, list};
    }
    async function category(tid, pg, filter, extend) {
        const path = `/category/${tid || "real-drama"}${extend.cat ? "/" + encodeURIComponent(extend.cat) : ""}`;
        try {
            const data = await router(query(site + path, {page: pg})), page = (((data.loaderData || {}).category_$ || {}));
            const rows = (page.recommendList || []).map(card), pagination = page.pagination || {};
            return {list: rows, page: pg, pagecount: Number(pagination.totalPages || 1), limit: rows.length, total: Number(pagination.total || rows.length)};
        } catch (_) { return emptyPage(pg, 18); }
    }
    async function search(keyword, quick, pg) {
        try {
            const data = await httpJson(query(site + "/api/search/result/", {aid: "8662", query: keyword, page: pg}), {headers: {Accept: "application/json, text/plain, */*", ...headers}});
            const rows = (data.searchList || []).map(card).filter((x) => x.vod_id);
            return {list: rows, page: pg, pagecount: Number(data.totalPages || 1), limit: rows.length, total: Number(data.totalCount || rows.length)};
        } catch (_) {
            try {
                const data = await httpJson(query(site + "/api/search/suggestion/", {query: keyword}), {headers});
                return {list: (data.suggestionList || []).map(card).filter((x) => /^\d+$/.test(x.vod_id)), page: 1, pagecount: 1};
            } catch (_) { return {list: [], page: pg, pagecount: pg}; }
        }
    }
    async function detail(id) {
        let data = {};
        try { data = await seriesDetail(id); } catch (_) {}
        const vids = (data.vid_list || []).map(String).filter(Boolean);
        if (!vids.length && (data.video_detail_list || []).length) {
            vids.push(...data.video_detail_list.map((x) => String(x.vid || x.video_id || x.series_id || "")).filter(Boolean));
        }
        const froms = [], plays = [];
        for (const [quality, name] of qualities) {
            froms.push(name); plays.push(vids.map((vid, index) => `第${index + 1}集$hg-episode-v1:${quality}:${vid}`).join("#"));
        }
        return {list: [{vod_id: id, vod_name: data.series_name || "", vod_pic: data.series_cover || "", vod_content: data.series_intro || "",
            vod_remarks: data.episode_right_text || "", vod_actor: (data.celebrities || []).map((x) => x.nickname || "").filter(Boolean).join(","),
            vod_play_from: froms.join("$$$"), vod_play_url: plays.join("$$$")}]};
    }
    async function play(flag, id) {
        // CENC model retrieval is intentionally not faked: it requires the upstream
        // App's evolving x-helios/medusa signature. Return the official player URL
        // for WebView sniffing rather than spawning Python or decrypting into a file.
        const video = String(id || "").replace(/^hg-episode-v1:(?:\d+:)?/, "");
        return {parse: 1, url: site + "/player?vid=" + encodeURIComponent(video), header: headers, playUrl: ""};
    }
    return {init: async () => {}, home, homeVod: async () => ({list: (await home()).list}), category, detail, search, play,
        isVideoFormat: (url) => /\.(mp4|m3u8)|video_mp4|qznovelvod/i.test(url)};
}

function encode(value) { return new TextEncoder().encode(String(value)); }
function decode(value) { return new TextDecoder("utf-8", {fatal: false}).decode(value instanceof Uint8Array ? value : new Uint8Array(value)); }
function base64Bytes(value) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let text = String(value).replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
    let bits = 0, count = 0; const out = [];
    for (const character of text) {
        const code = alphabet.indexOf(character);
        if (code < 0) continue;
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
function bytesHex(bytes) { return Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join(""); }
function bytesOf(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return encode(value == null ? "" : value);
}
function isGzip(bytes) { return bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b; }

const AES_SBOX = Uint8Array.from([
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16,
]);
const AES_INV_SBOX = (() => { const out = new Uint8Array(256); for (let i = 0; i < 256; i++) out[AES_SBOX[i]] = i; return out; })();
function aesMul(a, b) {
    let result = 0;
    while (b) { if (b & 1) result ^= a; a = (a << 1) ^ ((a & 0x80) ? 0x11b : 0); b >>= 1; }
    return result;
}
function aesExpand(key) {
    if (![16, 24, 32].includes(key.length)) throw new Error("AES key length invalid");
    const words = key.length / 4, rounds = words + 6, out = new Uint8Array((rounds + 1) * 16); out.set(key);
    let made = key.length, rcon = 1;
    while (made < out.length) {
        const temp = Array.from(out.slice(made - 4, made));
        if (made % key.length === 0) {
            temp.push(temp.shift());
            for (let i = 0; i < 4; i++) temp[i] = AES_SBOX[temp[i]];
            temp[0] ^= rcon; rcon = aesMul(rcon, 2);
        } else if (key.length === 32 && made % key.length === 16) {
            for (let i = 0; i < 4; i++) temp[i] = AES_SBOX[temp[i]];
        }
        for (let i = 0; i < 4; i++) { out[made] = out[made - key.length] ^ temp[i]; made++; }
    }
    return out;
}
function aesAddRound(state, keys, round) { for (let i = 0; i < 16; i++) state[i] ^= keys[round * 16 + i]; }
function aesShift(state, inverse) {
    const old = state.slice();
    for (let row = 1; row < 4; row++) for (let col = 0; col < 4; col++) state[row + col * 4] = old[row + ((col + (inverse ? -row : row) + 4) % 4) * 4];
}
function aesMix(state, inverse) {
    const old = state.slice();
    for (let col = 0; col < 4; col++) {
        const at = col * 4, block = old.slice(at, at + 4), matrix = inverse ? [14, 11, 13, 9] : [2, 3, 1, 1];
        for (let row = 0; row < 4; row++) state[at + row] = matrix.reduce((sum, factor, index) => sum ^ aesMul(block[(row + index) % 4], factor), 0);
    }
}
function aesBlock(input, key, decrypt) {
    const state = input.slice(), keys = aesExpand(key), rounds = key.length / 4 + 6;
    if (!decrypt) {
        aesAddRound(state, keys, 0);
        for (let round = 1; round <= rounds; round++) {
            for (let i = 0; i < 16; i++) state[i] = AES_SBOX[state[i]];
            aesShift(state, false); if (round < rounds) aesMix(state, false); aesAddRound(state, keys, round);
        }
    } else {
        aesAddRound(state, keys, rounds);
        for (let round = rounds - 1; round >= 0; round--) {
            aesShift(state, true); for (let i = 0; i < 16; i++) state[i] = AES_INV_SBOX[state[i]];
            aesAddRound(state, keys, round); if (round) aesMix(state, true);
        }
    }
    return state;
}
function aesCbcDecrypt(input, key, iv, padding = true) {
    if (!input.length || input.length % 16) throw new Error("AES ciphertext length invalid");
    const out = new Uint8Array(input.length); let previous = iv.slice();
    for (let at = 0; at < input.length; at += 16) {
        const current = input.slice(at, at + 16), block = aesBlock(current, key, true);
        for (let i = 0; i < 16; i++) block[i] ^= previous[i];
        out.set(block, at); previous = current;
    }
    if (!padding) return out;
    const pad = out[out.length - 1];
    if (pad < 1 || pad > 16 || out.slice(out.length - pad).some((x) => x !== pad)) throw new Error("AES padding invalid");
    return out.slice(0, out.length - pad);
}
function sha1Bytes(input) {
    const bytes = bytesOf(input), bits = bytes.length * 8, padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
    padded.set(bytes); padded[bytes.length] = 0x80;
    const view = new DataView(padded.buffer); view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000)); view.setUint32(padded.length - 4, bits >>> 0);
    const state = [0x67452301,0xefcdab89,0x98badcfe,0x10325476,0xc3d2e1f0], rol = (x, n) => (x << n) | (x >>> (32 - n));
    for (let offset = 0; offset < padded.length; offset += 64) {
        const words = new Array(80);
        for (let i = 0; i < 16; i++) words[i] = view.getUint32(offset + i * 4);
        for (let i = 16; i < 80; i++) words[i] = rol(words[i - 3] ^ words[i - 8] ^ words[i - 14] ^ words[i - 16], 1);
        let [a,b,c,d,e] = state;
        for (let i = 0; i < 80; i++) {
            let f, k; if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
            else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
            else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
            else { f = b ^ c ^ d; k = 0xca62c1d6; }
            const temp = (rol(a, 5) + f + e + k + words[i]) | 0; e = d; d = c; c = rol(b, 30); b = a; a = temp;
        }
        state[0] = (state[0] + a) | 0; state[1] = (state[1] + b) | 0; state[2] = (state[2] + c) | 0; state[3] = (state[3] + d) | 0; state[4] = (state[4] + e) | 0;
    }
    const result = new Uint8Array(20), output = new DataView(result.buffer);
    state.forEach((word, index) => output.setUint32(index * 4, word)); return result;
}
function rotr(value, count) { return (value >>> count) | (value << (32 - count)); }
function sha256(input) {
    const bytes = bytesOf(input), bits = bytes.length * 8, padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
    padded.set(bytes); padded[bytes.length] = 0x80; const view = new DataView(padded.buffer);
    view.setUint32(padded.length - 8, Math.floor(bits / 0x100000000)); view.setUint32(padded.length - 4, bits >>> 0);
    const h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const k = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    for (let offset = 0; offset < padded.length; offset += 64) {
        const w = new Array(64);
        for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
        for (let i = 16; i < 64; i++) {
            const a = w[i - 15], b = w[i - 2]; w[i] = (w[i - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[i - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) | 0;
        }
        let [a,b,c,d,e,f,g,hh] = h;
        for (let i = 0; i < 64; i++) {
            const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), choice = (e & f) ^ (~e & g), t1 = (hh + s1 + choice + k[i] + w[i]) | 0;
            const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), majority = (a & b) ^ (a & c) ^ (b & c), t2 = (s0 + majority) | 0;
            hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        for (let i = 0; i < 8; i++) h[i] = (h[i] + [a,b,c,d,e,f,g,hh][i]) | 0;
    }
    const output = new Uint8Array(32), writer = new DataView(output.buffer); h.forEach((word, index) => writer.setUint32(index * 4, word));
    return output;
}
function hmacSha256(keyValue, messageValue) {
    let key = bytesOf(keyValue);
    if (key.length > 64) key = sha256(key);
    const block = new Uint8Array(64); block.set(key);
    const message = bytesOf(messageValue), inner = new Uint8Array(64 + message.length), outer = new Uint8Array(96);
    for (let i = 0; i < 64; i++) { inner[i] = block[i] ^ 0x36; outer[i] = block[i] ^ 0x5c; }
    inner.set(message, 64); outer.set(sha256(inner), 64); return sha256(outer);
}

class BitReader {
    constructor(bytes) { this.bytes = bytesOf(bytes); this.at = 0; }
    read(count) {
        let value = 0;
        for (let i = 0; i < count; i++) { if (this.at >= this.bytes.length * 8) throw new Error("deflate truncated"); value |= ((this.bytes[this.at >> 3] >>> (this.at & 7)) & 1) << i; this.at++; }
        return value;
    }
    align() { this.at = (this.at + 7) & ~7; }
    byte() { return this.bytes[this.at >> 3] || 0; }
}
function inflateHuffman(reader, literalReader, distanceReader, output) {
    const lengthBase = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
    const lengthExtra = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
    const distanceBase = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
    const distanceExtra = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
    while (true) {
        const symbol = literalReader();
        if (symbol < 256) { output.push(symbol); continue; }
        if (symbol === 256) return;
        if (symbol > 285) throw new Error("invalid deflate length");
        const lengthIndex = symbol - 257, distance = distanceReader();
        if (distance > 29) throw new Error("invalid deflate distance");
        const length = lengthBase[lengthIndex] + reader.read(lengthExtra[lengthIndex]), delta = distanceBase[distance] + reader.read(distanceExtra[distance]);
        if (delta > output.length) throw new Error("invalid deflate back-reference");
        for (let i = 0; i < length; i++) output.push(output[output.length - delta]);
    }
}
function fixedTree(reader, output) {
    const literal = Array(288).fill(0); for (let i = 0; i < 144; i++) literal[i] = 8; for (let i = 144; i < 256; i++) literal[i] = 9;
    for (let i = 256; i < 280; i++) literal[i] = 7; for (let i = 280; i < 288; i++) literal[i] = 8;
    const distance = Array(32).fill(5);
    const lread = canonicalDecoder(reader, literal), dread = canonicalDecoder(reader, distance);
    inflateHuffman(reader, lread, dread, output);
}
function canonicalDecoder(reader, lengths) {
    const max = Math.max(...lengths), count = Array(max + 1).fill(0), next = Array(max + 1).fill(0);
    for (const length of lengths) if (length) count[length]++;
    let code = 0;
    for (let bits = 1; bits <= max; bits++) { code = (code + count[bits - 1]) << 1; next[bits] = code; }
    const values = {};
    for (let symbol = 0; symbol < lengths.length; symbol++) {
        const length = lengths[symbol]; if (!length) continue;
        let value = next[length]++;
        let reversed = 0; for (let i = 0; i < length; i++) reversed |= (value >>> i & 1) << (length - i - 1);
        values[length + ":" + reversed] = symbol;
    }
    return () => {
        let codeValue = 0;
        for (let length = 1; length <= max; length++) {
            codeValue |= reader.read(1) << (length - 1);
            const found = values[length + ":" + codeValue];
            if (found != null) return found;
        }
        throw new Error("invalid deflate tree");
    };
}
function dynamicTree(reader, output) {
    const hlit = reader.read(5) + 257, hdist = reader.read(5) + 1, hclen = reader.read(4) + 4;
    const order = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
    const codeLengths = Array(19).fill(0); for (let i = 0; i < hclen; i++) codeLengths[order[i]] = reader.read(3);
    const codeReader = canonicalDecoder(reader, codeLengths), literalLengths = [], distanceLengths = [];
    while (literalLengths.length + distanceLengths.length < hlit + hdist) {
        const symbol = codeReader(), target = literalLengths.length < hlit ? literalLengths : distanceLengths;
        if (symbol <= 15) target.push(symbol);
        else if (symbol === 16) {
            const previous = target[target.length - 1] || 0, repeat = reader.read(2) + 3;
            for (let i = 0; i < repeat; i++) target.push(previous);
        } else if (symbol === 17) for (let i = 0, repeat = reader.read(3) + 3; i < repeat; i++) target.push(0);
        else if (symbol === 18) for (let i = 0, repeat = reader.read(7) + 11; i < repeat; i++) target.push(0);
    }
    inflateHuffman(reader, canonicalDecoder(reader, literalLengths), canonicalDecoder(reader, distanceLengths), output);
}
function inflateRaw(value) {
    const reader = new BitReader(value), output = [];
    while (true) {
        const final = reader.read(1), type = reader.read(2);
        if (type === 0) {
            reader.align(); const start = reader.at >> 3, len = value[start] | value[start + 1] << 8;
            for (let i = 0; i < len; i++) output.push(value[start + 4 + i]); reader.at = (start + 4 + len) * 8;
        } else if (type === 1) fixedTree(reader, output);
        else if (type === 2) dynamicTree(reader, output);
        else throw new Error("invalid deflate block");
        if (final) return Uint8Array.from(output);
    }
}
function gunzipSync(value) {
    const bytes = bytesOf(value); if (!isGzip(bytes)) return bytes;
    let at = 10, flags = bytes[3];
    if (flags & 4) at += 2 + bytes[at] + (bytes[at + 1] << 8);
    if (flags & 8) while (at < bytes.length && bytes[at++]) {}
    if (flags & 16) while (at < bytes.length && bytes[at++]) {}
    if (flags & 2) at += 2;
    return inflateRaw(bytes.slice(at, bytes.length - 8));
}

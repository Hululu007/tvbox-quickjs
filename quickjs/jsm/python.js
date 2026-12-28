import {compatHttp, compatJson, compatLocalGet, compatLocalSet} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
const adapters = {
    ITalkBBTV: createITalkBBTV,
    OleLive: createOleLive,
    华数: createWass,
    华谊影视: createHuayi,
    Didahd: createDidahd,
    TVB云播: createTvb,
    红果短剧: createHongguo,
    jsdb: createJsdb,
    懂片帝: createDongpian,
    ikanpp: createIkanpp,
    咕噜: createGulu,
    世界听书: createTingshu,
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
function absolute(base, url) {
    if (!url) return "";
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith("//")) return "https:" + url;
    if (url.startsWith("/")) return base.replace(/\/+$/, "") + url;
    return base.replace(/\/+$/, "") + "/" + url;
}
function matchOptional(value, expression, group = 1) {
    const result = String(value || "").match(expression);
    return result ? result[group] : "";
}
function balancedObject(text, marker) {
    const at = text.indexOf(marker);
    if (at < 0) return "";
    const start = text.indexOf("{", at);
    if (start < 0) return "";
    let depth = 0, quoted = false, escaped = false;
    for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (quoted) {
            if (escaped) escaped = false;
            else if (ch === "\\") escaped = true;
            else if (ch === "\"") quoted = false;
        } else if (ch === "\"") quoted = true;
        else if (ch === "{") depth++;
        else if (ch === "}" && --depth === 0) return text.slice(start, i + 1);
    }
    return "";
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
function jsonClone(value, fallback) {
    try { return JSON.parse(JSON.stringify(value)); } catch (_) { return fallback; }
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

function createITalkBBTV() {
    const host = "https://www.italkbbtv.com";
    const apiBase = "https://api.italkbbtv.com/classictv";
    const headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/136.0.0.0 Safari/537.36",
        Referer: host + "/", Origin: host,
    };
    const cats = {
        drama: ["62ac4df64beefe53586474ff", "62c670dc1dca2d424404499c"],
        movie: ["62ac4e644beefe535864785c", "62ac4ef36e0b5a13ed291544"],
        variety: ["62ac4e1f4beefe5358647642", "62ce7417c7daaa4a5d3fea14"],
        cartoon: ["62ac4e6a4beefe53586478a5", "62ac4e6e4beefe53586478ca"],
        shorts: ["66a9e3e49f7e8378f2152312", "66b1d25cf2dde82c215f9b59"],
    };
    const classes = [["drama", "电视剧"], ["movie", "电影"], ["variety", "综艺"], ["cartoon", "动画"], ["shorts", "短剧"], ["live", "直播频道"]];
    let token = "", expires = 0, deviceId = uuid();
    async function login(force = false) {
        if (!force && token && Date.now() < expires - 60000) return;
        const data = {
            login_type: "password", grant_type: "tv_login_in", device_id: deviceId,
            login_name: `${deviceId}@web.visitor.italkbb.com`, password: "visitor_secret",
            device_type: "web", device_model: "Chrome148", app_version: "305013",
        };
        try {
            const result = await httpJson("https://api.italkbbtv.com/auth/v1/token", {
                method: "POST", data, postType: "form", headers,
            });
            const access = result.access || {};
            token = String(access.token || "");
            expires = Number(access.expire_time || 0);
            if (token) headers.Authorization = "Bearer " + token;
        } catch (_) {}
    }
    async function api(path, params) {
        await login();
        return getJson(query(apiURL(path), params), headers);
    }
    function apiURL(path) { return apiBase + path; }
    function vod(row) {
        const images = row.images || {}, count = Number(row.episode_count || 0);
        return {
            vod_id: String(row.id || ""), vod_name: row.name || "",
            vod_pic: firstValue(images.poster) || firstValue(images.landscape),
            vod_remarks: count > 1 ? (row.latest_episode_shortname ? "更新至" + row.latest_episode_shortname : count + "集") :
                count === 1 ? "全1集" : row.latest_episode_shortname || row.latest_episode_name || "",
        };
    }
    async function home() {
        const data = await api("/vod/v1/series", {root_id: cats.drama[0], category_id: cats.drama[1], page: 1, size: 24, hl: "zh_CN"});
        return {class: classes.map(([type_id, type_name]) => ({type_id, type_name})), list: (data.series || []).map(vod)};
    }
    async function category(tid, pg) {
        if (tid === "live") {
            const data = await api("/live/v1/lives", {root_id: "62ac4e2e4beefe535864769d", category_id: "62ac4e314beefe53586476c2", page: 1, size: 100, hl: "zh_CN"});
            const list = (data.lives || []).map((row) => ({vod_id: "live@" + row.id, vod_name: row.name || "", vod_pic: firstValue((row.images || {}).icon), vod_remarks: "直播"}));
            return {list, page: 1, pagecount: 1, limit: list.length, total: list.length};
        }
        const selected = cats[tid];
        if (!selected) return emptyPage(pg, 24);
        const data = await api("/vod/v1/series", {root_id: selected[0], category_id: selected[1], page: pg, size: 24, hl: "zh_CN"});
        const total = Number(data.total || 0);
        return {list: (data.series || []).map(vod), page: pg, pagecount: Math.ceil(total / 24) || pg, limit: 24, total};
    }
    async function detail(id) {
        if (id.startsWith("live@")) {
            const channel = id.slice(5), stream = await live(channel);
            return {list: [{vod_id: id, vod_name: channel, vod_play_from: "ITalkBB直播", vod_play_url: stream ? "直播$" + stream : ""}]};
        }
        const [series, episodes] = await Promise.all([
            api(`/vod/v1/series/${id}`, {hl: "zh_CN"}),
            api(`/vod/v1/series/${id}/episodes`, {hl: "zh_CN"}),
        ]);
        const data = series.series || {};
        const eps = Array.isArray(episodes) ? episodes : episodes.episodes || [];
        const plays = eps.map((ep) => `${ep.shortname || ep.name || String(ep.id || "").slice(-4)}$play@${id}@${ep.id || ""}`);
        return {list: [Object.assign(vod(data), {
            vod_content: data.description || "",
            vod_actor: ((data.stars || {}).actor || []).slice(0, 5).map((x) => x.name || "").filter(Boolean).join("/"),
            vod_director: ((data.stars || {}).director || []).map((x) => x.name || "").filter(Boolean).join("/"),
            vod_play_from: "ITalkBB", vod_play_url: (plays.length ? plays : [`播放$play@${id}@`]).join("#"),
        })]};
    }
    async function live(id) {
        await login();
        const data = await getJson(query("https://api.italkbbtv.com/playauth/v1/live", {series_id: id, hl: "zh_CN"}), headers);
        return String(data.manifest || "");
    }
    async function search(keyword) {
        const output = [];
        for (const key of Object.keys(cats)) {
            const selected = cats[key];
            const data = await api("/vod/v1/series", {root_id: selected[0], category_id: selected[1], page: 1, size: 50, hl: "zh_CN"});
            output.push(...(data.series || []).filter((row) => String(row.name || "").includes(keyword)).map(vod));
        }
        return {list: dedupe(output)};
    }
    async function play(flag, id) {
        const browser = {"User-Agent": headers["User-Agent"]};
        if (id.startsWith("live@")) {
            const target = id.slice(5);
            const url = /^https?:/.test(target) ? target : await live(target);
            return {parse: 0, url, header: browser, playUrl: ""};
        }
        if (/^https?:/.test(id)) return {parse: 0, url: id, header: browser, playUrl: ""};
        const [, sid, eid] = id.split("@");
        return {parse: 1, url: `${host}/play/${sid || ""}${eid ? "?ep=" + encodeURIComponent(eid) : ""}`, header: headers, playUrl: ""};
    }
    return {init: async (o) => { deviceId = String(o.deviceId || deviceId); await login(); }, home, homeVod: async () => ({list: (await home()).list}), category, detail, search, play};
}
function firstValue(value) { return Array.isArray(value) ? String(value[0] || "") : String(value || ""); }
function emptyPage(page, limit = 0) { return {list: [], page, pagecount: page, limit, total: 0}; }

function createOleLive(options) {
    const api = "https://api.olelive.com", imageBase = "https://static.olelive.com";
    const headers = {"User-Agent": UA, Referer: "https://olelive.com/", Origin: "https://olelive.com"};
    let types = [];
    function signature() {
        const stamp = String(Math.floor(Date.now() / 1000)), rows = [[], [], [], []];
        for (const ch of stamp) {
            const binary = ch.charCodeAt(0).toString(2);
            rows[0].push(binary.slice(2, 3)); rows[1].push(binary.slice(3, 4));
            rows[2].push(binary.slice(4, 5)); rows[3].push(binary.slice(5));
        }
        const chunks = rows.map((row) => Number.parseInt(row.join("") || "0", 2).toString(16).padStart(3, "0"));
        const hash = md5(stamp);
        return hash.slice(0, 3) + chunks[0] + hash.slice(6, 11) + chunks[1] +
            hash.slice(14, 19) + chunks[2] + hash.slice(22, 27) + chunks[3] + hash.slice(30);
    }
    async function apiGet(path, params = {}) {
        const result = await getJson(query(api + path, Object.assign({}, params, {_vv: signature()})), headers);
        if (Number(result.code) !== 0) return null;
        let data = result.data;
        if (typeof data === "string") {
            try { data = JSON.parse(data); }
            catch (_) {
                const date = new Date();
                const yyyy = date.getFullYear(), mm = String(date.getMonth() + 1).padStart(2, "0"), dd = String(date.getDate()).padStart(2, "0");
                const key = md5(`${yyyy}-${mm}-${dd}`).slice(8, 24);
                try {
                    let plain = aesCbcDecrypt(base64Bytes(data), encode(key), encode(key), false);
                    while (plain.length && plain[plain.length - 1] === 0) plain = plain.slice(0, -1);
                    data = JSON.parse(decode(plain));
                } catch (_) {}
            }
        }
        return data;
    }
    function card(row) {
        const pic = String(row.picThumb || row.pic || "");
        return {vod_id: String(row.id || ""), vod_name: row.name || "", vod_pic: absolute(imageBase, pic), vod_remarks: row.remarks || ""};
    }
    async function loadTypes() {
        if (types.length) return;
        const data = await apiGet("/v1/pub/vod/list/type") || [];
        types = data.filter((row) => row.typeEn !== "chengren" && !/直播|live/i.test(row.typeName || "") && !/live/i.test(row.typeEn || "")).map((row) => ({
            type_id: String(row.typeId), type_name: row.typeName || "", children: (row.children || []).filter((x) => !/直播|live/i.test(x.typeName || "") && !/live/i.test(x.typeEn || "")),
            area: row.area || [], year: row.year || [],
        }));
    }
    async function home(filter) {
        await loadTypes();
        const data = await apiGet("/v1/pub/index/vod/data/2") || {};
        const result = {class: types.map(({type_id, type_name}) => ({type_id, type_name})), list: (data.list || []).map(card)};
        if (filter) {
            result.filters = {};
            for (const row of types) {
                const values = [{key: "class", name: "类型", source: row.children, value: (row.children || []).map((x) => ({n: x.typeName, v: String(x.typeId)}))},
                    {key: "area", name: "地区", source: row.area, value: (row.area || []).map((x) => ({n: x, v: x}))},
                    {key: "year", name: "年代", source: row.year, value: (row.year || []).map((x) => ({n: String(x), v: String(x)}))}];
                result.filters[row.type_id] = values.filter((x) => x.value.length).map((x) => ({key: x.key, name: x.name, value: [{n: "全部", v: ""}, ...x.value]}));
            }
        }
        return result;
    }
    async function category(tid, pg, filter, extend) {
        const data = await apiGet(`/v1/pub/vod/list/1/3/0/${encodeURIComponent(extend.area || "0")}/${encodeURIComponent(tid)}/${encodeURIComponent(extend.class || "0")}/${encodeURIComponent(extend.year || "0")}/update/${pg}/24`) || {};
        const total = Number(data.total || 0);
        return {list: (data.list || []).map(card), page: pg, pagecount: Math.ceil(total / 24) || pg, limit: 24, total};
    }
    async function detail(id) {
        const data = await apiGet(`/v1/pub/vod/detail/${encodeURIComponent(id)}/1`);
        if (!data) return {list: []};
        const hd = [], uhd = [];
        for (const row of data.urls || []) {
            const name = row.title || `第${row.index || ""}集`;
            if (row.url) hd.push(`${name}$${row.url}`);
            const vip = (row.vip_urls || [])[0];
            if (vip && vip.url) uhd.push(`${name}$${vip.url}`);
        }
        if (!hd.length) return {list: []};
        return {list: [Object.assign(card(data), {
            vod_year: String(data.year || ""), vod_area: data.area || "", type_name: data.typeId1Name || "",
            vod_actor: data.actor || "", vod_director: data.director || "", vod_content: data.content || data.blurb || "",
            vod_play_from: ["欧乐高清", ...(uhd.length ? ["欧乐超清"] : [])].join("$$$"),
            vod_play_url: [hd.join("#"), ...(uhd.length ? [uhd.join("#")] : [])].join("$$$"),
        })]};
    }
    async function search(keyword, quick, pg) {
        const data = await apiGet(`/v1/pub/index/search/${encodeURIComponent(keyword)}/vod/0/${pg}/24`) || {};
        const list = [];
        for (const group of data.data || []) if (group.type === "vod") list.push(...(group.list || []).map(card));
        return {list, page: pg};
    }
    return {init: async () => {}, home, homeVod: async () => ({list: (await home(false)).list}), category, detail, search,
        play: async (flag, id) => ({parse: 0, url: id, header: {"User-Agent": UA, Referer: "https://olelive.com/"}, playUrl: ""})};
}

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

function createDidahd() {
    const host = "https://www.didahd.xyz";
    const headers = {"User-Agent": UA, Referer: host + "/", "Accept-Language": "zh-CN,zh;q=0.9"};
    function cards(html) {
        const output = [], seen = new Set();
        const block = matchOptional(html, /<ul class="myui-vodlist[^"]*"[^>]*>([\s\S]*?)<\/ul>/);
        for (const part of block.match(/<li[^>]*>[\s\S]*?<\/li>/gi) || []) {
            const found = part.match(/<a[^>]+href="(\/detail\/\d+\.html)"[^>]*title="([^"]*)"/i);
            if (!found || !found[2] || seen.has(found[1])) continue;
            seen.add(found[1]);
            output.push({vod_id: found[1].replace(/\.html$/, "").split("/").pop(), vod_name: textHtml(found[2]),
                vod_pic: matchOptional(part, /data-original="([^"]+)"/), vod_remarks: textHtml(matchOptional(part, /class="pic-text[^"]*"[^>]*>([^<]*)/))});
        }
        return output;
    }
    async function home() {
        const html = await httpText(host + "/", {headers});
        return {class: [["1", "电影"], ["2", "电视剧"], ["3", "纪录片"], ["4", "动漫"], ["5", "综艺"]].map(([type_id, type_name]) => ({type_id, type_name})), list: cards(html).slice(0, 30)};
    }
    async function category(tid, pg) {
        const html = await httpText(`${host}/type/${tid}-${pg}.html`, {headers}), list = cards(html);
        const nums = [...html.matchAll(new RegExp(`/type/${tid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+)\\.html`, "g"))].map((x) => Number(x[1]));
        const pagecount = nums.length ? Math.max(...nums) : 999;
        return {list, page: pg, pagecount, limit: list.length, total: list.length * pagecount};
    }
    async function detail(id) {
        const html = await httpText(`${host}/detail/${id}.html`, {headers});
        const name = textHtml(matchOptional(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i));
        const thumb = matchOptional(html, /class="myui-content__thumb[^"]*"[^>]*>[\s\S]*?<img[^>]+data-original="([^"]+)"/i) ||
            matchOptional(html, /class="myui-content__thumb[^"]*"[^>]*>[\s\S]*?<img[^>]+src="([^"]+)"/i);
        const info = {};
        for (const data of html.matchAll(/<p class="data"[^>]*>([\s\S]*?)<\/p>/gi)) {
            const parts = data[1].split(/<span class="text-muted[^"]*">([^<]*)<\/span>/i);
            for (let i = 1; i + 1 < parts.length; i += 2) {
                const label = textHtml(parts[i]).replace(/[：:]$/, "");
                if (["分类", "地区", "年份", "主演", "导演"].includes(label)) info[label] = [...parts[i + 1].matchAll(/<(?:a|span)[^>]*>([^<]{1,60})<\/(?:a|span)>/g)].map((m) => textHtml(m[1])).join(" ");
            }
        }
        const froms = [], plays = [];
        for (const tab of html.matchAll(/href="#(playlist\d+)"[^>]*>([^<]*)<\/a>/g)) {
            const box = matchOptional(html, new RegExp(`id="${tab[1]}"[^>]*>([\\s\\S]*?)<\\/div>`));
            const eps = [];
            for (const episode of box.matchAll(/<a[^>]+href="(\/play\/[^"]+)"[^>]*>([^<]*)<\/a>/g)) eps.push(`${textHtml(episode[2])}$${host}${episode[1]}`);
            if (eps.length) { froms.push(textHtml(tab[2])); plays.push(eps.join("#")); }
        }
        if (!plays.length) return {list: []};
        return {list: [{vod_id: id, vod_name: name, vod_pic: absolute(host, thumb), type_name: info["分类"] || "",
            vod_year: info["年份"] || "", vod_area: info["地区"] || "", vod_actor: info["主演"] || "", vod_director: info["导演"] || "",
            vod_content: textHtml(matchOptional(html, /class="detail-content[^"]*"[^>]*>([\s\S]*?)<\//)),
            vod_play_from: froms.join("$$$"), vod_play_url: plays.join("$$$")}]};
    }
    async function play(flag, id) {
        const fallback = {parse: 1, url: id, header: headers, playUrl: ""};
        if (/^https?:/.test(id) && !/\/play\//.test(id)) return {parse: 0, url: id, header: {"User-Agent": UA, Referer: host + "/"}, playUrl: ""};
        try {
            const html = await httpText(id, {headers: {Referer: host + "/", "User-Agent": UA}});
            const player = JSON.parse(balancedObject(html, "player_aaaa="));
            const encoded = player.url || "";
            if (!encoded) return fallback;
            const artUrl = `${host}/static/player/artplayer/?url=${encoded}`;
            const art = await httpText(artUrl, {headers: {Referer: id, "User-Agent": UA}});
            const vkey = matchOptional(art, /const playPageUrl\s*=\s*"([^"]+)"/);
            const code = matchOptional(art, /const secretKeySeed\s*=\s*"([^"]+)"/);
            const stamp = matchOptional(art, /const timestamp\s*=\s*"([^"]+)"/);
            if (!vkey || !code || !stamp) return fallback;
            const t = Math.floor(Date.now() / 1000);
            const result = await httpJson("https://hd.ticktockwow.com/smartplay-cache/api/webvideo_ty.php", {
                method: "POST", data: {vkey, code, t, signature: md5(String(t))}, postType: "json",
                headers: {Referer: artUrl, Origin: host, "Content-Type": "application/json"},
            });
            const seed = md5(stamp + "RY7e48naFXPsLJC");
            const url = decode(aesCbcDecrypt(base64Bytes(result.url || ""), encode(seed.slice(16, 32)), encode(seed.slice(0, 16))));
            return /^https?:/.test(url) ? {parse: 0, url, header: {"User-Agent": UA, Referer: host + "/"}, playUrl: ""} : fallback;
        } catch (_) { return fallback; }
    }
    async function search(keyword) {
        const html = await httpText(`${host}/search/${encodeURIComponent(keyword)}-------------.html`, {headers});
        return {list: cards(html)};
    }
    return {init: async () => {}, home, homeVod: async () => ({list: (await home()).list}), category, detail, search, play};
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

function createIkanpp(options) {
    let host = "https://www.ikanpp.com";
    const headers = {"User-Agent": UA, Accept: "*/*", "Accept-Language": "zh-CN,zh;q=0.9"};
    function setHost(value) {
        if (String(value || "").startsWith("http")) host = String(value).replace(/\/+$/, "");
        headers.Origin = host; headers.Referer = host + "/";
    }
    async function api(path, params, extra = {}) { return httpJson(query(host + path, params), {headers: Object.assign({}, headers, extra)}); }
    function card(row) {
        const id = row.id || row.variant_id, name = row.title || row.name;
        return id && name ? {vod_id: String(id), vod_name: name, vod_pic: row.cover || row.poster || row.poster_url || "",
            vod_remarks: row.remarks || row.status || (row.rate || row.score ? "评分 " + (row.rate || row.score) : "")} : null;
    }
    async function browse(type, pg) {
        const data = await api("/api/library/browse", {type, page: pg, limit: 24, sort: "time_added"}) || {};
        return {list: (data.list || []).map(card).filter(Boolean), page: pg, pagecount: Number(data.pagecount || pg),
            limit: Number(data.limit || 24), total: Number(data.total || (data.list || []).length)};
    }
    async function search(keyword, quick, pg) {
        if (pg > 1) return emptyPage(pg, 30);
        const data = await api("/api/suggest", {q: keyword, limit: 30}) || {};
        const rows = [];
        for (const row of data.items || []) if (String(row.href || "").startsWith("/title/")) {
            const item = card(row);
            if (item) {
                if (!item.vod_remarks) item.vod_remarks = [row.typeLabel || row.type || "", row.year || ""].filter(Boolean).join(" ");
                rows.push(item);
            }
        }
        return {list: rows, page: pg, pagecount: pg, limit: rows.length, total: rows.length};
    }
    function titleId(raw) {
        const found = raw.match(/\/title\/([^/?#]+)/);
        return found ? found[1].split("-")[0] : raw;
    }
    async function detail(raw) {
        const id = titleId(raw), pageUrl = `${host}/title/${id}`;
        const html = await httpText(pageUrl, {headers: Object.assign({}, headers, {Accept: "text/html,application/xhtml+xml"})});
        const rsc = (html.match(/self\.__next_f\.push\(\[1,([\s\S]*?)\]\)/g) || []).map((part) => {
            try { const array = JSON.parse(part.slice(part.indexOf("[") , -1)); return typeof array[1] === "string" ? array[1] : ""; } catch (_) { return ""; }
        }).join("");
        const title = textHtml(matchOptional(html, /<h1[^>]*>([\s\S]*?)<\/h1>/));
        const poster = matchOptional(rsc, /"poster":"([^"]+)"/) || matchOptional(html, /<meta property="og:image" content="([^"]+)"/);
        const overview = jsonString(matchOptional(rsc, /"overview":"((?:[^"\\]|\\.)*)"/));
        let lines = {};
        try { lines = await api("/api/lines", {title: id}, {Referer: pageUrl}) || {}; } catch (_) {
            return {list: [{vod_id: raw, vod_name: title || raw, vod_pic: poster, vod_content: overview,
                vod_play_from: "iKan网页", vod_play_url: "播放$" + pageUrl}]};
        }
        let seasons = (lines.seasons || []).map((x) => x.number).filter(Boolean);
        const calls = [];
        if (seasons.length > 1) for (const season of seasons) calls.push([season, await api("/api/lines", {title: id, s: season}, {Referer: pageUrl}) || {}]);
        else calls.push(["", lines]);
        const froms = [], plays = [], used = new Set();
        for (const [season, data] of calls) for (const line of data.lines || []) {
            if (!(line.episodes || []).length) continue;
            let name = String(line.sourceName || line.sourceId || "线路");
            if (season) name = `第${season}季·${name}`;
            const base = name; let n = 2;
            while (used.has(name)) name = `${base}(${n++})`;
            used.add(name);
            const entries = [];
            (line.episodes || []).forEach((ep, index) => {
                const value = String(ep.url || "");
                const encoded = /^https?:/.test(value) ? value : value.startsWith("/api/play") ?
                    `line|${id}|${line.sourceId || ""}|${matchOptional(value, /[?&]ep=(\d+)/) || index + 1}|${season}` : "";
                if (encoded) entries.push(`${ep.name || "第" + (index + 1) + "集"}$${encoded}`);
            });
            if (entries.length) { froms.push(name); plays.push(entries.join("#")); }
        }
        return {list: [{vod_id: raw, vod_name: title || raw, vod_pic: poster, vod_content: overview, vod_play_from: froms.join("$$$"), vod_play_url: plays.join("$$$")}]};
    }
    async function play(flag, raw) {
        const output = {parse: 0, url: raw.startsWith("http") ? raw : "", header: {"User-Agent": UA, Referer: host + "/"}, playUrl: ""};
        if (output.url || !raw.startsWith("line|")) return output;
        const parts = raw.split("|"), params = {title: parts[1], play: 1, wline: parts[2], wep: parts[3]};
        if (parts[4]) params.ws = parts[4];
        const data = await api("/api/lines", params, {Referer: `${host}/title/${parts[1]}`});
        output.url = String(((data || {}).stream || {}).url || "");
        return output;
    }
    return {init: async (o) => setHost(o.url || o.host), home: async () => ({class: [["movie", "电影"], ["tv", "电视剧"], ["anime", "动漫"], ["variety", "综艺"], ["documentary", "纪录片"]].map(([type_id, type_name]) => ({type_id, type_name})), list: (await browse("movie", 1)).list}),
        homeVod: async () => ({list: (await browse("movie", 1)).list}), category: (tid, pg) => browse(tid, pg), detail, search, play};
}
function jsonString(raw) {
    if (!raw) return "";
    try { return JSON.parse('"' + raw + '"'); } catch (_) { return raw.replace(/\\"/g, "\"").replace(/\\n/g, "\n").replace(/\\\\/g, "\\"); }
}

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

function createHuayi(options) {
    const config = {
        appName: "华谊", publicKey: "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCr8SzZhjYy+rsya1K09t8d2K50pWFoBkgUqMpKOiW+3IEVKd4eTdvg9RSOjQ82kypL6R9BnsmrS1V8s4PVDwjQbUtYhTPPC9Hz16qY7rpD6m0d2vr09/UpWQ5uOy9PR0QTrsioveZ+DIe9jc3C+zBCu/kZSY/R8stwJoiitki3gwIDAQAB",
        dataKey: "V04XQZNYRWN6T0JODZFIAG5CTZB3PT0=", dataIv: "OC1A06E197EF10CF3F6058CA7A803B5E",
        pkg: "com.lxf.sncgtzxyx", version: "6.0.0.1", decrypt: "0",
        site: ["https://1851089669.cdn.123clouddisk.com/1851089669/44107727", "https://az1-1358827124.cos.ap-shanghai.myqcloud.com/az1.txt", "https://vip.123pan.cn/1851089669/oss/az4.txt"],
    };
    let settings = Object.assign({}, config, options), host = String(settings.host || ""), zoneKey = "";
    const aesKey = encode("ed5fdsgucxumegqa");
    function randomString(length) {
        const chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
        return Array.from({length: length - 1}, () => chars[Math.floor(Math.random() * chars.length)]).join("") + "=";
    }
    function device() {
        const id = uuid().replace(/-/g, "").toUpperCase(), version = settings.version.replace(/\./g, "");
        return {country: "CN", vName: settings.version, cpuId: "MT6893Z%2FCZA", young: 0, facturer: "Xiaomi", pkg: settings.pkg,
            uuid: id, resolution: "1080x2272", mac: "02%3A00%3A00%3A00%3A00%3A00", abid: "397", model: "M2012K11AC",
            plat: "android", udid: id, dpi: "440", net: "1", lang: "zh", brand: "Xiaomi", density: "2.75", appName: settings.appName,
            cpu: "arm64-v8a", chid: "10000", carrier: "%E8%81%94%E9%80%9A", _vOsCode: 33, vOs: "13", v: 1, tenantId: "", vApp: version,
            device: 0, androidID: "a1b2c3d4e5f67890"};
    }
    function protoHeaders() {
        const info = device(), timestamp = Date.now(), random = randomString(16), version = info.vApp;
        info.sig = rsaPublicEncryptBase64(`${timestamp}${random}${version}`, settings.publicKey);
        const encrypted = aesEcbEncrypt(encode(`${timestamp}${random}`), encode(settings.dataIv));
        info.random_str = random; info.timestamp = timestamp; info.sig2 = encrypted.slice(0, 8); info.sig3 = encrypted.slice(8);
        const payload = bytesHex(aesCbcEncrypt(encode(JSON.stringify(info)), aesKey, aesKey));
        return {"User-Agent": "okhttp/3.12.1", Accept: "application/x-protobuf", "Content-Type": "application/x-protobuf",
            publicParams: JSON.stringify({paramsData: payload})};
    }
    function jsonHeaders() {
        const payload = bytesHex(aesCbcEncrypt(encode(JSON.stringify(device())), aesKey, aesKey));
        return {"User-Agent": "okhttp/3.12.1", Accept: "application/json", "Content-Type": "application/json; charset=utf-8",
            publicParams: JSON.stringify({paramsData: payload})};
    }
    async function init() {
        if (!host) {
            const sites = Array.isArray(settings.site) ? settings.site : [settings.site];
            for (const site of sites) {
                if (!site) continue;
                try { host = String((await getJson(site, {"User-Agent": "okhttp/3.12.1"})).domain || ""); if (host) break; } catch (_) {}
            }
        }
        if (!host) host = "http://43.240.158.154:18004";
        host = host.replace(/\/+$/, "");
        for (let attempt = 0; attempt < 2 && !zoneKey; attempt++) {
            try {
                const timestamp = Date.now(), random = randomString(16), fake1 = randomString(16), fake2 = randomString(16);
                const sign = rsaPublicEncryptBase64(timestamp + random, settings.publicKey);
                const body = encodeProto([fieldVarint(1, timestamp), fieldBytes(2, encode(sign)), fieldBytes(3, encode(fake1)), fieldBytes(4, encode(random)), fieldBytes(5, encode(fake2))]);
                const response = await compatHttp(host + "/api/v5/find/app/zone", {method: "POST", data: bytesToBody(body), headers: protoHeaders()});
                const parts = decodeProto(bytesOf(response.content)), data = fieldValue(parts, 3), code = fieldValue(parts, 1, 0);
                if (Number(code) === 200 && data) {
                    const fields = decodeProto(data);
                    zoneKey = [2, 3, 4, 5].map((n) => pbText(fieldValue(fields, n))).join("");
                    if (zoneKey) settings.publicKey = zoneKey;
                }
            } catch (_) {}
        }
    }
    function requestBody(params) {
        const stamp = Date.now(), random = randomString(8), fake = randomString(20);
        const query = Object.keys(params).filter((key) => params[key] != null && String(params[key])).map((key) => `${key}=${params[key]}`).join("&");
        const encrypted = aesEcbEncrypt(encode(query + stamp), encode(settings.dataKey)), combined = random + encrypted;
        return encodeProto([fieldBytes(1, encode(combined.slice(0, 20))), fieldBytes(2, encode(combined.slice(20))), fieldBytes(3, encode(fake)),
            fieldVarint(4, stamp), fieldBytes(5, encode(random))]);
    }
    async function postProto(path, params) {
        const response = await compatHttp(host + path, {method: "POST", data: bytesToBody(requestBody(params)), headers: protoHeaders()});
        const fields = decodeProto(bytesOf(response.content));
        const code = Number(fieldValue(fields, 1, 0)), message = pbText(fieldValue(fields, 2));
        if (code !== 200 && code !== 0) throw new Error("华谊接口失败（code " + code + (message ? "：" + message : "") + "）");
        return fieldValue(fields, 3) || new Uint8Array();
    }
    function jsonData(path) {
        return httpJson(host + path, {headers: jsonHeaders()}).then((result) => {
            let value = result.data;
            if (typeof value === "string" && value && String(settings.decrypt) !== "0") {
                value = decode(aesEcbDecrypt(base64Bytes(value), encode(settings.dataKey)));
                value = decode(aesEcbDecrypt(base64Bytes(value), encode(settings.dataIv)));
            }
            return value;
        });
    }
    function cover(bytes) {
        const fields = decodeProto(bytes || new Uint8Array()), get = (n) => pbText(fieldValue(fields, n));
        return {path: get(1), thumbnail_path: get(2)};
    }
    function drama(bytes) {
        const fields = decodeProto(bytes), get = (n) => fieldValue(fields, n);
        return {area: pbText(get(1)), cover_image: cover(get(2)), id: Number(get(3) || 0), brief: pbText(get(4)),
            name: pbText(get(5)), director: pbText(get(7)), remark: pbText(get(13)), year: Number(get(14) || 0)};
    }
    function dramas(bytes) { return decodeProto(bytes).filter((x) => x.field === 1 && x.wire === 2).map((x) => drama(x.value)); }
    function video(bytes) {
        const f = decodeProto(bytes), get = (n) => fieldValue(f, n);
        return {title: pbText(get(2)), path: pbText(get(4)), source: pbText(get(9)), source_cn: pbText(get(10)), source_old: pbText(get(11))};
    }
    function detailData(bytes) {
        const f = decodeProto(bytes), get = (n) => fieldValue(f, n);
        return {area: pbText(get(1)), cover_image: cover(get(2)), id: Number(get(4) || 0), intro: pbText(get(6)), brief: pbText(get(7)),
            name: pbText(get(9)), director: pbText(get(12)), tag: pbText(get(13)), year: Number(get(18) || 0), actor: pbText(get(25)),
            remark: pbText(get(26)), videos: f.filter((x) => x.field === 29 && x.wire === 2).map((x) => video(x.value))};
    }
    async function home(filter) {
        let categories = [];
        try {
            const value = await jsonData("/api/v3/drama/getCategory?orderBy=type_id");
            categories = typeof value === "string" ? JSON.parse(value) : value || [];
        } catch (_) {}
        const classes = [], filters = {};
        for (const row of categories) {
            if (row.name === "公告") continue;
            const id = String(row.id || ""); classes.push({type_id: id, type_name: row.name || ""});
            try {
                const data = JSON.parse(row.converUrl || "{}"), rows = [];
                for (const [key, label] of Object.entries({class: "类型", lang: "语言", area: "地区", year: "年份", extend_sort: "排序"})) {
                    if (data[key]) rows.push({key, name: label, value: String(data[key]).split(",").map((v) => ({n: v, v}))});
                }
                if (rows.length) filters[id] = rows;
            } catch (_) {}
        }
        return {class: classes, filters};
    }
    async function category(tid, pg, filter, extend) {
        const rows = dramas(await postProto("/api/proto/v5/drama/category", {pagesize: "21", typeId1: tid, page: pg,
            vodOrderBy: extend.extend_sort || "最新", vodArea: extend.area || "", vodLang: extend.lang || "", vodClass: extend.class || "", vodYear: extend.year || ""}));
        return {list: rows.map((row) => ({vod_id: String(row.id), vod_name: row.name, vod_pic: row.cover_image.thumbnail_path || row.cover_image.path, vod_remarks: row.remark})),
            page: pg, pagecount: 999, limit: 21, total: 999};
    }
    async function detail(id) {
        const raw = await postProto("/api/proto/v5/drama/getDetail", {id});
        const data = detailData(raw);
        const groups = new Map();
        for (const row of data.videos) {
            const name = row.source_cn || "橘汁", path = row.path;
            const encoded = /\.(mp4|m3u8|flv|mkv|avi|ts|mov|mpd|m4a|wmv)(?:\?|$)/i.test(path) ? path :
                base64Encode(encode(JSON.stringify({vodPlayFrom: row.source || row.source_old || "", playUrl: path})));
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(`${row.title || "播放"}$${encoded}`);
        }
        const sorted = [...groups.keys()].sort((a, b) => sourcePriority(a) - sourcePriority(b));
        return {list: [{vod_id: String(data.id), vod_name: data.name, vod_pic: data.cover_image.path, vod_actor: data.actor,
            vod_director: data.director, vod_area: data.area, vod_year: String(data.year || ""), vod_remarks: data.remark,
            vod_tag: sorted.length ? data.tag : "folder", vod_content: data.intro || data.brief, vod_play_from: sorted.join("$$$"), vod_play_url: sorted.map((key) => groups.get(key).join("#")).join("$$$")}]};
    }
    async function search(keyword, quick, pg) {
        const rows = dramas(await postProto("/api/proto/v5/drama/search", {searchKeys: keyword, page: String(pg), pagesize: "21"}));
        return {list: rows.map((row) => ({vod_id: String(row.id), vod_name: row.name, vod_pic: row.cover_image.thumbnail_path || row.cover_image.path, vod_remarks: row.remark})),
            page: pg, pagecount: rows.length >= 21 ? pg + 1 : pg, limit: Math.max(21, rows.length), total: rows.length};
    }
    async function play(flag, id) {
        if (/\.(mp4|m3u8|flv|mkv|avi|ts|mov|mpd|m4a|wmv)(?:\?|$)/i.test(id)) return {parse: 0, url: id, header: {}};
        try {
            const info = JSON.parse(decode(base64Bytes(id)));
            const bytes = await postProto("/api/proto/v5/videoUsableUrl", info), fields = decodeProto(bytes), url = pbText(fieldValue(fields, 1)),
                message = pbText(fieldValue(fields, 9)), direct = Number(fieldValue(fields, 5) || 0), headersOut = {};
            for (const row of fields) if (row.field === 6 && row.wire === 2) {
                const pair = decodeProto(row.value), key = pbText(fieldValue(pair, 1)), value = pbText(fieldValue(pair, 2));
                if (key) headersOut[key] = value;
            }
            const webpage = /(youku\.com|v\.qq\.com|bilibili\.com|iqiyi\.com|mgtv\.com|sohu\.com|le\.com)/i.test(url);
            if (url && webpage && direct !== 1) return {parse: 1, url, header: {}};
            if (url && !message) return {parse: 0, url, header: headersOut};
            return {parse: 1, url: info.playUrl || "", header: {}};
        } catch (_) { return {parse: 0, url: id, header: {}}; }
    }
    return {init, home, homeVod: async () => {
        try {
            let value = await jsonData("/api/ex/v3/security/tag/list"); if (typeof value === "string") value = JSON.parse(value);
            const list = [];
            for (const tag of value || []) for (const section of tag.sections || []) for (const vod of section.vodList || []) list.push({
                vod_id: String(vod.id || ""), vod_name: vod.name || "", vod_pic: (vod.coverImage || {}).path || "", vod_remarks: vod.remark || "",
            });
            return {list};
        } catch (_) { return {list: []}; }
    }, category, detail, search, play};
}
function sourcePriority(value) {
    value = String(value || "").toUpperCase();
    if (value.includes("4K")) return 0; if (value.includes("2K")) return 1; if (/超清|超高清/.test(value)) return 2;
    if (value.includes("蓝光")) return 3; if (value.includes("臻彩")) return 4; return 5;
}

function createTingshu(options) {
    const ua = "TingShiJie/1.8.8 (m.i275.com)", appUa = "okhttp/4.9.3";
    const browserUa = "Mozilla/5.0 (Linux; Android 13; M2102K1C) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36";
    const api = "https://api.365ting.com", ty = api + "/tingyou-app";
    const classes = [["6", "玄幻奇幻"], ["7", "都市言情"], ["8", "宫斗女频"], ["9", "官场商战"], ["10", "武侠仙侠"],
        ["11", "刑侦推理"], ["12", "探险科幻"], ["13", "重生穿越"], ["14", "恐怖惊悚"], ["15", "文学历史"], ["49", "两性情感"]];
    let base = "https://app.365ting.com/listen/Apitzg2025/", deviceId = options.device_id || "tvbox-tingshijie-" + randomHex(12), uid = "", albumMap = new Map(), platformMap = new Map(),
        metadata = new Map(), bookCache = new Map(), chapterCache = new Map(), tyMiss = new Set();
    async function api275(path, extra = {}) {
        return httpJson(base + path, {headers: {"User-Agent": ua}, timeout: extra.timeout || 15000});
    }
    async function json(method, url, params, body, timeout = 15000, extraHeaders = {}) {
        const target = method === "GET" && params ? query(url, params) : url;
        return httpJson(target, {method, ...(body == null ? {} : {data: body, postType: "json"}),
            headers: Object.assign({"User-Agent": appUa, "Content-Type": "application/json"}, extraHeaders), timeout});
    }
    async function boot() {
        if (uid) return;
        try {
            const probe = await api275("appHomeByCategory?categoryId=6&page=1&size=1", {timeout: 5000});
            if (Number(probe.status) !== 0) throw new Error();
        } catch (_) {
            try {
                const candidates = String(await httpText("http://101.43.48.231:8090/config/tingchina2025.txt")).trim().match(/^https?:\/\/[^\s"'<>]+/);
                if (candidates) {
                    const candidate = candidates[0].replace(/\/?$/, "/");
                    const status = await httpJson(candidate + "appHomeByCategory?categoryId=6&page=1&size=1", {headers: {"User-Agent": ua}});
                    if (Number(status.status) === 0) base = candidate;
                }
            } catch (_) {}
        }
    }
    async function getUid() {
        if (!uid) {
            const data = await json("POST", api + "/api/auth/device-login", null, {device_id: deviceId});
            uid = String((data.data || {}).user_id || "");
            if (!uid) throw new Error("听书设备登录失败");
        }
        return uid;
    }
    function item(row) {
        return {vod_id: "275_" + String(row.id || ""), vod_name: row.bookTitle || "", vod_pic: row.bookImage || "", vod_remarks: row.bookAnchor || ""};
    }
    async function listByCategory(tid, pg, size = 120) {
        const data = await api275(`appHomeByCategory?categoryId=${encodeURIComponent(tid)}&page=${pg}&size=${size}`);
        return (data.data || []).map(item);
    }
    async function tySearch(keyword) {
        const result = await json("GET", ty + "/search", {keyword}), rows = ((result.data || {}).items || []);
        for (const row of rows) if (row.id) metadata.set(String(row.id), row);
        return rows;
    }
    function normalized(value) { return String(value || "").replace(/\s+/g, ""); }
    async function match(title, teller) {
        const rows = await tySearch(title), plain = normalized(title);
        if (!plain || !rows.length) return null;
        const ok = (row) => normalized(row.title).startsWith(plain) || normalized(row.title).includes(plain) || plain.includes(normalized(row.title));
        return rows.find((row) => ok(row) && teller && String(row.teller || "").includes(teller)) ||
            rows.find(ok) || null;
    }
    async function albumMeta(user, id) {
        try {
            const result = await json("GET", `${api}/api/users/${user}/albums`), rows = result.data || [];
            return rows.find((row) => String(row.external_id) === String(id)) || {};
        } catch (_) { return {}; }
    }
    async function importAlbum(user, id) {
        for (let round = 0; round < 2; round++) {
            const created = await json("POST", ty + "/import", null, {user_id: user, album_id: id}, 30000);
            const task = (created.data || {}).task_id;
            if (!task) continue;
            const deadline = Date.now() + 20000;
            while (Date.now() < deadline) {
                const status = ((await json("GET", ty + "/import/status", {task_id: task}, null, 10000)).data || {});
                if (status.status === "done") return status.album_id;
                if (status.status === "failed") break;
                await sleep(500);
            }
            await sleep(1000);
        }
        return "";
    }
    async function tracks(platform, user) {
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                let value = ((await json("GET", `${api}/api/albums/${platform}/tracks`, {user_id: user}, null, 20000)).data || []);
                if (!Array.isArray(value)) value = value.tracks || value.list || [];
                if (value.length) return value;
            } catch (_) {}
            await sleep(800);
        }
        return [];
    }
    async function ensureAlbum(id, retry = false) {
        id = String(id);
        const user = await getUid(); let meta = {}, platform = platformMap.get(id);
        if (!platform) {
            meta = await albumMeta(user, id); platform = meta.id;
        }
        if (!platform) {
            platform = await importAlbum(user, id);
            if (!platform) throw new Error("听书专辑提取失败");
            platformMap.set(id, String(platform));
        }
        if (!Object.keys(meta).length && !metadata.has(id)) meta = await albumMeta(user, id);
        let rows = await tracks(platform, user);
        if (!rows.length && !retry) { platformMap.delete(id); return ensureAlbum(id, true); }
        const cached = metadata.get(id) || {};
        return {ty_id: id, platform_id: platform, title: meta.title || cached.title || "", cover: meta.cover_url || cached.cover_url || "",
            desc: meta.description || cached.description || "", teller: cached.teller || "", count: Number(meta.count || cached.count || 0), tracks: rows};
    }
    async function bookData(id) {
        if (bookCache.has(id)) return bookCache.get(id);
        const value = (((await api275("book?bookId=" + encodeURIComponent(id), {timeout: 15000})).data || {}).bookData || {});
        if (Object.keys(value).length) bookCache.set(id, value);
        return value;
    }
    async function chapters(id) {
        if (chapterCache.has(id)) return chapterCache.get(id);
        const output = []; let page = 1, total = 0;
        while (page <= 8) {
            const data = (await api275(`chapter?size=1000&page=${page}&sort=asc&bookId=${encodeURIComponent(id)}`, {timeout: 20000})).data || {};
            const rows = data.list || []; output.push(...rows); total = Number(data.count || 0);
            if (!rows.length || output.length >= total || rows.length < 1000) break;
            page++;
        }
        const result = [output, total]; chapterCache.set(id, result);
        return result;
    }
    async function nativeInfo(id, book) {
        const [rows, total] = await chapters(id);
        if (!rows.length) return null;
        return {native: true, bid: id, title: book.bookTitle || "", cover: book.bookImage || "", desc: book.bookDesc || "",
            teller: book.bookAnchor || "", count: total || rows.length, chapters: rows};
    }
    async function bookToAlbum(id) {
        const book = await bookData(id);
        const native = await nativeInfo(id, book);
        if (native) return native;
        let info = null, hit = null;
        if (albumMap.has(id)) {
            try { info = await ensureAlbum(albumMap.get(id)); } catch (_) {}
        } else if (book.bookTitle && !tyMiss.has(id)) {
            try { hit = await match(book.bookTitle, book.bookAnchor || ""); } catch (_) {}
            if (hit) {
                albumMap.set(id, String(hit.id));
                try { info = await ensureAlbum(String(hit.id)); } catch (_) {}
            } else tyMiss.add(id);
        }
        if (info && info.tracks && info.tracks.length) {
            info.title = book.bookTitle || info.title; info.cover = book.bookImage || info.cover; info.desc = book.bookDesc || info.desc; info.teller = book.bookAnchor || info.teller;
            return info;
        }
        return info;
    }
    function buildVod(raw, info) {
        let episodes = [], flag = "拾音盘";
        if (info.native) {
            flag = "275听书";
            episodes = (info.chapters || []).map((chapter, i) => {
                const id = chapter.chapterId || chapter.url;
                return id ? `${String(chapter.title || "第" + (i + 1) + "集").replace(/[#\\$]/g, " ")}$275|${info.bid}|${id}` : "";
            }).filter(Boolean);
        } else {
            const rows = info.tracks || [];
            episodes = rows.length ? rows.map((row, i) => `${String(row.title || "第" + (row.track_no || i + 1) + "集").replace(/[#\\$]/g, " ")}$${info.ty_id}|${row.track_no || i + 1}`) :
                Array.from({length: Number(info.count || 0)}, (_, i) => `第${i + 1}集$${info.ty_id}|${i + 1}`);
        }
        return episodes.length ? {vod_id: raw, vod_name: info.title || "", vod_pic: info.cover || "", vod_remarks: info.teller || "",
            vod_content: info.desc || "", vod_play_from: flag, vod_play_url: episodes.join("#")} : null;
    }
    async function detail(raw) {
        await boot();
        for (let attempt = 0; attempt < 2; attempt++) {
            try {
                const info = raw.startsWith("ty_") ? await ensureAlbum(raw.slice(3)) : await bookToAlbum(raw.replace(/^275_/, ""));
                const vod = info && buildVod(raw, info);
                if (vod) return {list: [vod]};
            } catch (_) {}
            await sleep(800);
        }
        return {list: []};
    }
    async function search(keyword) {
        await boot();
        const rows = [], seen = new Set();
        try {
            for (const value of await tySearch(keyword)) {
                const normalizedName = normalized(value.title);
                seen.add(normalizedName);
                rows.push({vod_id: "ty_" + String(value.id || ""), vod_name: value.title || "", vod_pic: value.cover_url || "",
                    vod_remarks: `${value.teller || value.author || ""}·${value.count || "?"}集`});
            }
        } catch (_) {}
        try {
            const data = await httpJson(query(base + "appSearch", {client: "babala-android", search: keyword, app_token: "abcSEARCH-2025"}), {headers: {"User-Agent": ua}});
            for (const row of (data.data || {}).bookData || []) {
                const plain = normalized(row.bookTitle);
                if (!plain || seen.has(plain)) continue;
                seen.add(plain); rows.push(item(row));
            }
        } catch (_) {}
        return {list: rows, page: 1, pagecount: 1, limit: 20, total: rows.length};
    }
    async function nativeSource(book, chapter) {
        const salt = "J9gSpfUlzYxE8Hn5IXiGaD2jVMrwAm0K";
        for (let round = 0; round < 3; round++) for (const path of ["AppGetChapterUrl", "AppGetChapterUrl2023"]) {
            const stamp = String(Date.now()), sign = md5(md5(stamp + salt) + salt);
            const data = await httpJson(query(base + path, {timeStamp: stamp, uid: "", chapterId: chapter, addItParapet: sign, bookId: book}), {headers: {"User-Agent": appUa}});
            if (data.src) return data.src;
        }
        return "";
    }
    async function play(flag, id) {
        const parts = id.split("|"), output = {parse: 0, jx: 0, playUrl: "", url: "", header: {"User-Agent": appUa}};
        if (parts.length === 3 && parts[0] === "275") output.url = await nativeSource(parts[1], parts[2]);
        else if (parts.length === 2 && /^\d+$/.test(parts[1])) {
            output.url = `${api}/tingyou/stream?album=${encodeURIComponent(parts[0])}&idx=${encodeURIComponent(parts[1])}`;
            output.header["User-Agent"] = browserUa;
        }
        return output;
    }
    return {init: async (o) => { if (o.device_id) deviceId = String(o.device_id); if (o.base) base = String(o.base).replace(/\/?$/, "/"); },
        home: async () => ({class: classes.map(([type_id, type_name]) => ({type_id, type_name})), list: await listByCategory("6", 1, 12)}),
        homeVod: async () => ({list: await listByCategory("6", 1, 12)}),
        category: async (tid, pg) => { const list = await listByCategory(tid, pg), pagecount = list.length >= 120 ? pg + 1 : pg; return {list, page: pg, pagecount, limit: 120, total: pagecount * 120}; },
        detail, search, play, localProxy: () => 0, isVideoFormat: () => false};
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

function createGulu() {
    const classes = [["movie", "电影"], ["tv", "电视剧"], ["variety", "综艺"], ["anime", "动漫"], ["short", "短剧"], ["doc", "纪录片"],
        ["cn", "大陆剧"], ["hk", "港剧"], ["tw", "台剧"], ["us", "美剧"], ["kr", "韩剧"], ["jp", "日剧"]];
    const fallbackParsers = {
        "CO4K_": "https://co4k.1ljx.com:32010/api/?key=6db7285d-c228-4cee-918e-67a01ef7c3f8&url=",
        "rose_": "https://co4k.1ljx.com:32010/api/?key=6db7285d-c228-4cee-918e-67a01ef7c3f8&url=",
        "NBY-": "https://api.nbyjson.top:7788/api/?key=8LJohkjTZHC2F9ct48&url=",
        "qsvip-": "https://jf.hxx2023.cc/api?key=Uw5rZokFSAywqcLN&url=",
        "qingshan-": "https://jf.hxx2023.cc/api?key=Uw5rZokFSAywqcLN&url=",
        "JP-": "http://111.170.58.215:4470/api.php?id=",
    };
    function filters() {
        const years = [{n: "全部", v: ""}, ...Array.from({length: 17}, (_, i) => ({n: String(2026 - i), v: String(2026 - i)})), {n: "更早", v: "2009"}];
        return Object.fromEntries(classes.map(([key]) => [key, [
            {key: "year", name: "年份", init: "", value: years},
            {key: "sort", name: "排序", init: "vod_hits_week", value: [{n: "最热", v: "vod_hits_week"}, {n: "最新", v: "vod_time"}, {n: "评分", v: "vod_score"}]},
        ]]));
    }
    async function fallbackPlay(id) {
        if (/^https?:/.test(id)) return id;
        for (const prefix of Object.keys(fallbackParsers)) if (id.startsWith(prefix)) {
            try {
                const data = await httpJson(fallbackParsers[prefix] + encodeURIComponent(id));
                const url = String(data.url || data.main_url || "");
                if (/^https?:/.test(url)) return url.replace(/\\\//g, "/");
            } catch (_) {}
        }
        return "";
    }
    // The upstream catalogue is an ECDH-P256 + AES-GCM protobuf service. Pure
    // QuickJS runners expose neither elliptic-curve arithmetic nor AES-GCM in
    // the standard runtime, so discovery is deliberately unavailable instead of
    // being delegated to a Python child process.
    return {init: async () => {}, home: () => ({class: classes.map(([type_id, type_name]) => ({type_id, type_name})), filters: filters(), list: []}),
        homeVod: async () => ({list: []}), category: async (tid, pg) => emptyPage(pg, 12),
        detail: async () => ({list: []}), search: async (keyword, quick, pg) => emptyPage(pg, 12),
        play: async (flag, id) => { const value = await fallbackPlay(id.includes("~") ? id.split("~", 2)[1] : id); return {parse: /m3u8|\.mp4/.test(value) ? 0 : 1, url: value, header: {"User-Agent": "Dalvik/2.1.0 (Linux; U; Android 11; Pixel 4)"}, playUrl: ""}; }};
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
function hexBytes(text) {
    const clean = String(text).replace(/\s/g, "");
    return Uint8Array.from(clean.match(/../g) || [], (part) => Number.parseInt(part, 16));
}
function concatBytes(...parts) {
    const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0)); let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
}
function bytesOf(value) {
    if (value instanceof Uint8Array) return value;
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    return encode(value == null ? "" : value);
}
function bytesToBody(value) {
    // The Android runtime accepts Uint8Array directly; Node's fetch adapter needs
    // an ArrayBuffer/ArrayBufferView. Keeping the binary object avoids UTF-8 loss.
    return value;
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
function aesCbcEncrypt(input, key, iv, padding = true) {
    const pad = 16 - input.length % 16, source = padding ? concatBytes(input, Uint8Array.from({length: pad}, () => pad)) : input;
    if (!padding && source.length % 16) throw new Error("AES block length invalid");
    const out = new Uint8Array(source.length); let previous = iv.slice();
    for (let at = 0; at < source.length; at += 16) {
        const block = source.slice(at, at + 16); for (let i = 0; i < 16; i++) block[i] ^= previous[i];
        previous = aesBlock(block, key, false); out.set(previous, at);
    }
    return out;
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
function aesEcbEncrypt(input, key) {
    const pad = 16 - input.length % 16, source = concatBytes(input, Uint8Array.from({length: pad}, () => pad)), out = new Uint8Array(source.length);
    for (let at = 0; at < source.length; at += 16) out.set(aesBlock(source.slice(at, at + 16), key, false), at);
    return base64Encode(out);
}
function aesEcbDecrypt(input, key) {
    if (input.length % 16) throw new Error("AES ciphertext length invalid");
    const out = new Uint8Array(input.length);
    for (let at = 0; at < input.length; at += 16) out.set(aesBlock(input.slice(at, at + 16), key, true), at);
    const pad = out[out.length - 1];
    if (pad < 1 || pad > 16 || out.slice(out.length - pad).some((x) => x !== pad)) throw new Error("AES padding invalid");
    return out.slice(0, out.length - pad);
}

function md5(value) {
    const bytes = typeof value === "string" ? encode(value) : bytesOf(value), length = bytes.length;
    const padded = new Uint8Array(((length + 9 + 63) >> 6) << 6); padded.set(bytes); padded[length] = 0x80;
    const bits = length * 8, view = new DataView(padded.buffer);
    view.setUint32(padded.length - 8, bits >>> 0, true); view.setUint32(padded.length - 4, Math.floor(bits / 0x100000000), true);
    const shifts = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    const constants = Array.from({length: 64}, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000)), state = [0x67452301,0xefcdab89,0x98badcfe,0x10325476];
    for (let offset = 0; offset < padded.length; offset += 64) {
        const words = Array.from({length: 16}, (_, i) => view.getUint32(offset + i * 4, true)); let [a,b,c,d] = state;
        for (let i = 0; i < 64; i++) {
            let f, g;
            if (i < 16) { f = (b & c) | (~b & d); g = i; }
            else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
            else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
            else { f = c ^ (b | ~d); g = 7 * i % 16; }
            const old = d; d = c; c = b; const sum = (a + f + constants[i] + words[g]) | 0;
            b = (b + ((sum << shifts[i]) | (sum >>> (32 - shifts[i])))) | 0; a = old;
        }
        state[0] = (state[0] + a) | 0; state[1] = (state[1] + b) | 0; state[2] = (state[2] + c) | 0; state[3] = (state[3] + d) | 0;
    }
    return state.flatMap((word) => [word & 255, word >>> 8 & 255, word >>> 16 & 255, word >>> 24 & 255]).map((x) => x.toString(16).padStart(2, "0")).join("");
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

function derLength(bytes, at) {
    let first = bytes[at++]; if (first < 128) return {length: first, next: at};
    const count = first & 127; let length = 0; for (let i = 0; i < count; i++) length = length * 256 + bytes[at++];
    return {length, next: at};
}
function derRead(bytes, at) {
    const tag = bytes[at++], size = derLength(bytes, at), end = size.next + size.length;
    if (end > bytes.length) throw new Error("DER data truncated");
    return {tag, value: bytes.slice(size.next, end), next: end};
}
function derChildren(bytes) {
    const out = []; let at = 0;
    while (at < bytes.length) { const value = derRead(bytes, at); out.push(value.value); at = value.next; }
    return out;
}
function bigintBytes(bytes) { let value = 0n; for (const byte of bytes) value = value << 8n | BigInt(byte); return value; }
function bigintToBytes(value, length) {
    const out = new Uint8Array(length); for (let i = length - 1; i >= 0; i--) { out[i] = Number(value & 255n); value >>= 8n; } return out;
}
function modPow(base, exponent, modulus) {
    let out = 1n; base %= modulus;
    while (exponent) { if (exponent & 1n) out = out * base % modulus; exponent >>= 1n; base = base * base % modulus; }
    return out;
}
function rsaParts(encoded) {
    const decoded = base64Bytes(encoded);
    let root = derRead(decoded, 0), fields = derChildren(root.value);
    let integers;
    if (fields.length >= 2) integers = derChildren(derRead(fields[1].slice(1), 0).value);
    else integers = derChildren(root.value);
    if (integers.length < 2) throw new Error("RSA public key invalid");
    return {n: bigintBytes(integers[0]), e: bigintBytes(integers[1])};
}
function rsaPublicEncrypt(input, encoded) {
    const {n, e} = rsaParts(encoded), data = bytesOf(input), length = Math.ceil(n.toString(2).length / 8);
    if (data.length > length - 11) throw new Error("RSA data too long");
    const block = new Uint8Array(length); block[1] = 2;
    for (let i = 2; i < length - data.length - 1; i++) block[i] = 1 + Math.floor(Math.random() * 255);
    block.set(data, length - data.length);
    return bigintToBytes(modPow(bigintBytes(block), e, n), length);
}
function rsaPublicEncryptBase64(value, key) { return base64Encode(rsaPublicEncrypt(bytesOf(value), key)); }

function varint(value) {
    let number = BigInt(value), out = [];
    if (number < 0n) number += 1n << 64n;
    do { let part = Number(number & 127n); number >>= 7n; if (number) part |= 128; out.push(part); } while (number);
    return Uint8Array.from(out);
}
function fieldVarint(field, value) { return concatBytes(varint(BigInt(field) << 3n), varint(value)); }
function fieldBytes(field, value) {
    const bytes = typeof value === "string" ? encode(value) : bytesOf(value);
    return concatBytes(varint((BigInt(field) << 3n) | 2n), varint(bytes.length), bytes);
}
function encodeProto(parts) { return concatBytes(...parts); }
function readVarint(bytes, at) {
    let value = 0n, shift = 0n, start = at;
    while (at < bytes.length) { const byte = bytes[at++]; value |= BigInt(byte & 127) << shift; if (!(byte & 128)) return [value, at]; shift += 7n; if (shift > 70n) break; }
    throw new Error("protobuf varint truncated at " + start);
}
function decodeProto(bytesValue) {
    const bytes = bytesOf(bytesValue), fields = []; let at = 0;
    while (at < bytes.length) {
        const tagResult = readVarint(bytes, at); let tag = tagResult[0]; at = tagResult[1];
        const field = Number(tag >> 3n), wire = Number(tag & 7n);
        if (wire === 0) { const result = readVarint(bytes, at); fields.push({field, wire, value: result[0]}); at = result[1]; }
        else if (wire === 2) {
            const result = readVarint(bytes, at), size = Number(result[0]); at = result[1]; fields.push({field, wire, value: bytes.slice(at, at + size)}); at += size;
        } else if (wire === 1) { fields.push({field, wire, value: bytes.slice(at, at + 8)}); at += 8; }
        else if (wire === 5) { fields.push({field, wire, value: bytes.slice(at, at + 4)}); at += 4; }
        else break;
    }
    return fields;
}
function fieldValue(fields, number, fallback = new Uint8Array()) {
    const row = fields.find((entry) => entry.field === number);
    return row ? row.value : fallback;
}
function pbText(value) { return value instanceof Uint8Array ? decode(value) : value == null ? "" : String(value); }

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
function inflateCodes(reader, lengths, output) {
    const max = Math.max(0, ...lengths), counts = Array(max + 1).fill(0), next = Array(max + 1).fill(0), symbols = Array(lengths.length);
    for (const length of lengths) if (length) counts[length]++;
    let code = 0, total = 0;
    for (let bits = 1; bits <= max; bits++) { code = (code + counts[bits - 1]) << 1; next[bits] = code; total += counts[bits]; }
    for (let symbol = 0; symbol < lengths.length; symbol++) {
        const length = lengths[symbol]; if (length) symbols[next[length]++] = {length, symbol};
    }
    const table = Array.from({length: max + 1}, (_, length) => symbols.filter((x) => x && x.length === length).map((x) => x));
    const read = () => {
        let codeValue = 0;
        for (let length = 1; length <= max; length++) {
            codeValue |= reader.read(1) << (length - 1);
            for (const row of table[length]) {
                let reversed = 0; for (let i = 0; i < length; i++) reversed = reversed << 1 | (codeValue >>> i & 1);
                if (reversed === nextCode(row, symbols, length)) return row.symbol;
            }
        }
        throw new Error("invalid deflate code");
    };
    function nextCode(row) {
        // Recover its canonical code by recomputing once, avoiding a second table.
        let position = symbols.indexOf(row), sum = 0; for (let i = 0; i < position; i++) if (symbols[i] && symbols[i].length < row.length) sum++;
        let canonical = 0, first = 0, at = 0;
        for (let bits = 1; bits <= row.length; bits++) {
            canonical += counts[bits - 1]; first += counts[bits - 1] << (row.length - bits);
            canonical <<= 1;
        }
        let start = 0, current = 0;
        for (let bits = 1; bits < row.length; bits++) current = (current + counts[bits]) << 1;
        start = current;
        for (const candidate of table[row.length]) if (candidate === row) break; else start++;
        return start;
    }
    return read;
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
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms))); }

import createNetdiskAli from "../sites/netdisk-ali.js";
import createNetdiskBaidu from "../sites/netdisk-baidu.js";
import createNetdiskCenter from "../sites/netdisk-center.js";
import createNetdiskQuarkUc from "../sites/netdisk-quark-uc.js";
import createNetdiskSearch from "../sites/netdisk-search.js";
import createWebClassic from "../sites/web-classic.js";
import createAppSites from "../sites/app-sites.js";
import createMediaSites from "../sites/media-sites.js";
import createProtocolSites from "../sites/protocol-sites.js";
import {
    compatEnvGet,
    compatEnvSet,
    compatHttp,
    compatJson,
    compatLocalDelete,
    compatLocalGet,
    compatLocalSet,
} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const ACCOUNT_PREFIX = "tvbox_util_account_";

/*
 * These are the sixteen module paths normally seen as jsm entries in old
 * configurations.  Aliases are deliberately routed to their public ESM
 * factories instead of vendoring/copying a script body.
 */
export const JSM_PATHS = Object.freeze({
    ali: createNetdiskAli,
    "netdisk-ali": createNetdiskAli,
    baidu: createNetdiskBaidu,
    "netdisk-baidu": createNetdiskBaidu,
    "netdisk-center": createNetdiskCenter,
    quark: createNetdiskQuarkUc,
    uc: createNetdiskQuarkUc,
    "netdisk-quark-uc": createNetdiskQuarkUc,
    "netdisk-search": createNetdiskSearch,
    "web-classic": createWebClassic,
    "app-sites": createAppSites,
    "media-sites": createMediaSites,
    "protocol-sites": createProtocolSites,
    "push-agent": createNetdiskSearch,
    "esou-baidu": createNetdiskSearch,
    "esou-quark": createNetdiskSearch,
});

export const DIRECT_API_KEYS = Object.freeze([
    "maccms", "maccms0", "maccms1", "config", "local", "cloud",
    "tuxiaobei", "beilehu", "apply", "web1905", "push",
    "web-classic", "app-sites", "media-sites", "protocol-sites",
    "netdisk-search", "drpy",
]);

export default function createSpider(site) {
    let impl;
    let selected = "";
    let initValue;

    async function init(ext) {
        initValue = ext == null || ext === "" ? site && site.ext : ext;
        const options = parseExt(initValue);
        selected = normalizeKey(options.adapter || options.key || options.provider || site && site.key || site && site.api);
        impl = await selectAdapter(selected, options, site, initValue);
        if (impl && typeof impl.init === "function") {
            const value = impl.init(initValue);
            if (value && typeof value.then === "function") await value;
        }
    }

    return {
        init,
        async home(filter) {
            return ensureMethod("home", "homeContent")(filter);
        },
        async homeVod() {
            return ensureMethod("homeVod", "homeVideoContent")();
        },
        async category(tid, pg, filter, extend) {
            return ensureMethod("category", "categoryContent")(tid, pg, filter, extend);
        },
        async detail(id) {
            return ensureMethod("detail", "detailContent")(id);
        },
        async search(key, quick, pg) {
            return ensureMethod("search", "searchContent")(key, quick, pg);
        },
        async play(flag, id, vipFlags) {
            return ensureMethod("play", "playerContent")(flag, id, vipFlags);
        },
    };

    function ensureMethod(...names) {
        if (!impl) throw new Error(`util: ${selected || "adapter"} 尚未初始化`);
        for (const name of names) {
            const fn = impl[name];
            if (typeof fn === "function") return fn.bind(impl);
        }
        if (names.includes("homeVod")) {
            return async () => ({list: listOf(await ensureMethod("home")({}))});
        }
        return async (...args) => {
            if (names.includes("play")) {
                const [, id] = args;
                return {parse: 0, jx: 0, url: String(id || ""), header: {}};
            }
            return cloneEmpty();
        };
    }
}

async function selectAdapter(key, options, site, rawExt) {
    const direct = DIRECT_ADAPTERS[key];
    if (direct) return direct(options, site);
    const factory = JSM_PATHS[key] || nativeFactory(key) || factoryForPath(options.path || options.script || options.js || options.api);
    if (factory) return factory(site || {});
    const explicitPath = options.path || options.script || options.js || options.drpy || options.rule;
    const siteApi = site && site.api;
    const path = explicitPath || (key === "drpy" || !/\/util\.m?js(?:[?#]|$)/i.test(String(siteApi || ""))
        ? siteApi
        : "");
    if (path && (looksLikeJavaScriptPath(path) || options.transform || key === "drpy")) {
        return loadExternalAdapter(path, options, site, rawExt);
    }
    if (/^https?:\/\//.test(String(options.url || options.siteUrl || ""))) {
        return createMacCms(options, Number(options.macType || options.type || options.apiType || 0));
    }
    throw new Error(`util: 不支持的 Site.ext.adapter "${key || "(空)"}"`);
}

function normalizeKey(value) {
    const key = String(value || "").trim().toLowerCase();
    if (/\/([^/]+?)\.js(?:[?#].*)?$/.test(key)) return key.match(/\/([^/]+?)\.js(?:[?#].*)?$/)[1];
    return key.replace(/^csp_/, "").replace(/_/g, "-");
}

function factoryForPath(value) {
    const file = normalizeKey(value);
    if (JSM_PATHS[file]) return JSM_PATHS[file];
    const aliases = {
        "ali": "ali", "baidu": "baidu", "quark": "quark", "uc": "uc",
        "wogg": "netdisk-search", "esou-baidu": "netdisk-search",
        "esou-quark": "netdisk-search", "esou-uc": "netdisk-search",
        "push": "netdisk-search", "push-agent": "netdisk-search",
    };
    return JSM_PATHS[aliases[file] || file];
}

function nativeFactory(key) {
    if (["wencai", "changzhang", "bttwoo", "nmys", "libvio"].includes(key)) return createWebClassic;
    if (["guazi", "huasheng", "jianpian", "pidan", "fengyun", "yuemi", "hanju"].includes(key)) return createAppSites;
    if (["alllive", "doudou", "music", "mtv", "k9580", "doubao", "livegz", "yueting"].includes(key)) return createMediaSites;
    if (["t4cheese", "t4light", "rebang", "sixv-current", "dm84-current", "xpath"].includes(key)) return createProtocolSites;
    if (key === "ali") return createNetdiskAli;
    if (key === "baidu") return createNetdiskBaidu;
    if (key === "quark" || key === "uc") return createNetdiskQuarkUc;
    if (key === "netdisk-center") return createNetdiskCenter;
    if (["wogg", "esou-baidu", "esou-quark", "esou-uc", "push-agent"].includes(key)) return createNetdiskSearch;
    return null;
}

function looksLikeJavaScriptPath(value) {
    return /\.m?js(?:[?#]|$)/i.test(String(value || "")) || String(value || "").startsWith("file:");
}

async function loadExternalAdapter(path, options, site, rawExt) {
    const factory = factoryForPath(path);
    if (factory) return factory(site || {});
    const source = await fetchText(path, options.headers);
    const module = await importExternalModule(source, path);
    if (module) {
        const exported = module.createSpider || module.default;
        if (typeof exported === "function") {
            return exported(site || {});
        }
    }
    const rule = loadGlobalRule(source);
    if (!rule) throw new Error("util: JS 文件既没有 ESM createSpider/default，也没有 DrPy rule");
    const engine = options.drpyEngine || globalThis.drpyEngine || globalThis.createDrpySpider || globalThis.DRPY;
    if (typeof engine === "function") {
        const value = engine(rule, options, site || {});
        return value && typeof value.then === "function" ? await value : value;
    }
    return createDrpyRuleAdapter(rule, options, site, rawExt);
}

async function importExternalModule(source, path) {
    if (!/\bexport\s+(?:default|function|const|let|var)\b/.test(source)) return null;
    try {
        if (typeof Function === "function" && source.length < 500000) {
            const url = `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`;
            return await import(url);
        }
    } catch (error) {
        const reason = String(error && error.message || error);
        throw new Error(`util: 无法导入 ESM ${path}: ${reason}`);
    }
    return null;
}

function loadGlobalRule(source) {
    try {
        if (typeof Function !== "function") return null;
        const getRule = new Function(
            "req", "request", "jsp", "pdfh", "pdfa", "pd", "fy", "log",
            source + "\n;return typeof rule !== 'undefined' ? rule : globalThis.rule;",
        );
        return getRule(
            globalThis.req || globalThis.request, globalThis.request || globalThis.req,
            globalThis.jsp, globalThis.pdfh, globalThis.pdfa, globalThis.pd, globalThis.fy,
            globalThis.log || function () {},
        );
    } catch (_) {
        return null;
    }
}

/*
 * DrPy rules rely on preprocessing of templates, selectors, input/host state
 * and helpers supplied by drpy2.min.js.  We only execute ordinary function
 * callbacks here.  A rule that is declarative (一级/二级/搜索 strings, etc.)
 * is handed to a configured host engine instead of being misinterpreted.
 */
function createDrpyRuleAdapter(rule, options, site) {
    let initialized = false;
    const state = {host: rule.host || "", headers: rule.headers || options.headers || {}};
    const run = async (name, args, fallback) => {
        const callback = rule[name];
        if (typeof callback === "function") {
            return normalizeDrpy(await callback.apply(state, args));
        }
        const value = rule[name];
        if (typeof value === "string" && value) {
            const engine = globalThis.createDrpySpider || globalThis.drpyEngine || globalThis.DRPY;
            throw new Error(engine
                ? `DrPy engine rejected ${name}`
                : `util: DrPy ${name} 是声明式规则；需要 drpy2/drpy engine`);
        }
        return fallback();
    };
    return {
        async init() {
            if (typeof rule.init === "function") await rule.init(state);
            initialized = true;
        },
        async home() {
            requireInit();
            const result = await run("class", [], () => null);
            const classes = Array.isArray(rule.class_parse || result) ? (result || rule.class_parse) : [];
            const list = await run("推荐", [rule.host], () => []);
            return {class: normalizeClasses(classes), filters: rule.filter || {}, list: listOf(list)};
        },
        async homeVod() {
            requireInit();
            return {list: listOf(await run("推荐", [rule.host], () => []))};
        },
        async category(tid, pg, filter, extend) {
            requireInit();
            return normalizeDrpy(await run("一级", [tid, pg, extend || filter || {}], () => []));
        },
        async detail(id) {
            requireInit();
            const value = Array.isArray(id) ? id : [String(id || "")];
            return normalizeDrpy(await run("二级", [value[0], value], () => []));
        },
        async search(key, quick, pg) {
            requireInit();
            return normalizeDrpy(await run("搜索", [String(key || ""), pg || 1, Boolean(quick)], () => []));
        },
        async play(flag, id) {
            requireInit();
            const value = await run("播放", [String(flag || ""), String(id || "")], () => String(id || ""));
            if (value && typeof value === "object") return value;
            return {parse: 0, jx: 0, url: String(value || id || ""), header: state.headers || {}};
        },
    };

    function requireInit() {
        if (!initialized) throw new Error(`util: DrPy adapter ${site && site.key || ""} 未初始化`);
    }
}

const DIRECT_ADAPTERS = {
    maccms: (o) => createMacCms(o, o.macType == null ? 0 : Number(o.macType)),
    maccms0: (o) => createMacCms(o, 0),
    maccms1: (o) => createMacCms(o, 1),
    config: (o, s) => createAccountUtility("config", o, s),
    local: (o, s) => createAccountUtility("local", o, s),
    cloud: (o, s) => createAccountUtility("cloud", o, s),
    tuxiaobei: () => createTuXiaoBei(),
    "tu-xiao-bei": () => createTuXiaoBei(),
    beilehu: () => createBeiLeHu(),
    "bei-le-hu": () => createBeiLeHu(),
    apply: () => createAppLy(),
    applyh: () => createAppLy(),
    "app-ly": () => createAppLy(),
    web1905: () => createWeb1905(),
    push: (o, s) => createPush(o, s),
    drpy: (o, s) => createDeferredExternal(o, s),
    "web-classic": (o, s) => createWebClassic(s),
    "app-sites": (o, s) => createAppSites(s),
    "media-sites": (o, s) => createMediaSites(s),
    "protocol-sites": (o, s) => createProtocolSites(s),
    "netdisk-search": (o, s) => createNetdiskSearch(s),
};

function createDeferredExternal(options, site) {
    return {
        init: async (ext) => {
            const loaded = await loadExternalAdapter(options.script || options.js || options.path || options.url, options, site, ext);
            if (typeof loaded.init === "function") await loaded.init(ext);
            Object.assign(this, loaded);
        },
    };
}

function createMacCms(options, mode) {
    let base = trimSlash(options.url || options.api || options.siteUrl || options.host || "");
    let headers = {"User-Agent": options.userAgent || UA, ...object(options.headers)};
    let categories = [];
    let initialized = false;
    return {
        async init() {
            if (!/^https?:\/\//.test(base)) throw new Error("MacCMS adapter 缺少 url/api");
            initialized = true;
        },
        async home() {
            ready();
            const body = await requestMac({ac: "list"});
            categories = array(body.class || body.classList || body.type || categories);
            return {class: categories.map(macClass), filters: {}, list: []};
        },
        async homeVod() {
            ready();
            const body = await requestMac({ac: "detail", h: options.homeHours || 24});
            return {list: macList(body)};
        },
        async category(tid, pg, filter, extend) {
            ready();
            const body = await requestMac({ac: "detail", t: tid, pg, ...object(extend || filter)});
            return {list: macList(body), page: number(pg, 1), pagecount: number(body.pagecount || body.totalPage, 1), total: number(body.total, 0)};
        },
        async detail(id) {
            ready();
            const value = Array.isArray(id) ? id.join(",") : String(id || "").split("$$$")[0];
            const body = await requestMac({ac: "detail", ids: value});
            return {list: macList(body)};
        },
        async search(key, quick, pg) {
            ready();
            try {
                const body = await requestMac({ac: "detail", wd: key, pg});
                return {list: macList(body), page: number(pg, 1), pagecount: number(body.pagecount, 1)};
            } catch (error) {
                const message = String(error && error.message || error);
                if (/暂不支持搜索|接口返回的不是 JSON/.test(message)) return {list: [], page: number(pg, 1), pagecount: 1};
                throw error;
            }
        },
        async play(flag, id) {
            const value = String(id || "");
            return {parse: /\bparse\b|\bvip\b/i.test(flag) ? 1 : 0, jx: 0, url: value, header: headers};
        },
    };
    function ready() {
        if (!initialized) throw new Error("MacCMS adapter 未初始化");
    }
    async function requestMac(query) {
        const endpoint = mode === 1 ? "/api.php/provide/vod" : "/provide/vod";
        const params = new URLSearchParams();
        params.set("at", "json");
        for (const [key, value] of Object.entries(query)) {
            if (value != null && value !== "") params.set(key, String(value));
        }
        const completeEndpoint = /\/(?:api(?:\.php)?\/)?provide\/vod\/?$/i.test(base);
        const url = (base.includes("?") ? base + "&" : base + (completeEndpoint ? "" : endpoint) + "?") + params;
        const response = await compatHttp(url, {headers, timeout: number(options.timeout, 15000)});
        if (response.error || Number(response.code || 200) >= 400)
            throw new Error(`MacCMS 请求失败: HTTP ${Number(response.code || 0)} ${response.error || ""}`.trim());
        const raw = String(response.content || "");
        return JSON.parse(raw.replace(/"vod_id"\s*:\s*(\d{16,})(?=\s*[,}])/g, '"vod_id":"$1"'));
    }
    function macClass(row) {
        return {type_id: String(row.type_id ?? row.typeId ?? row.id ?? ""), type_name: String(row.type_name ?? row.typeName ?? row.name ?? "")};
    }
    function macList(body) {
        return array(body.list || body.data || []).map(row => ({
            vod_id: String(row.vod_id ?? row.id ?? ""),
            vod_name: String(row.vod_name ?? row.name ?? ""),
            vod_pic: absolute(base, String(row.vod_pic ?? row.pic ?? "")),
            vod_remarks: String(row.vod_remarks ?? row.remarks ?? row.note ?? ""),
            type_name: String(row.type_name ?? row.type ?? ""),
            vod_year: String(row.vod_year ?? row.year ?? ""),
            vod_area: String(row.vod_area ?? row.area ?? ""),
            vod_actor: String(row.vod_actor ?? row.actor ?? ""),
            vod_director: String(row.vod_director ?? row.director ?? ""),
            vod_content: clean(String(row.vod_content ?? row.content ?? row.des ?? "")),
            vod_play_from: String(row.vod_play_from || ""),
            vod_play_url: String(row.vod_play_url || ""),
        }));
    }
}

function createTuXiaoBei() {
    const base = "https://bd.tuxiaobei.com/";
    const headers = {"User-Agent": UA, Referer: base};
    const major = [["2", "儿歌"], ["3", "故事"], ["4", "国学"], ["25", "启蒙"]];
    return {
        async home() {
            return {class: major.map(([id, name]) => ({type_id: "api_" + id, type_name: name})), list: []};
        },
        async homeVod() { return {list: []}; },
        async category(tid, pg) {
            if (!String(tid).startsWith("api_")) return {list: []};
            const text = await fetchText(base + "list/mip-data?typeId=" + encodeURIComponent(String(tid).slice(4)) + "&page=" + number(pg, 1) + "&callback=jsonp", headers);
            const json = JSON.parse(text.replace(/^\s*jsonp\(([\s\S]*)\);?\s*$/, "$1"));
            return {list: array(json && json.data && json.data.items).map(row => ({
                vod_id: String(row.video_id || ""), vod_name: String(row.name || ""),
                vod_pic: absolute(base, String(row.image || "")),
                vod_remarks: String(row.duration_string || row.play_num || ""),
            })).filter(row => row.vod_id), page: number(pg, 1)};
        },
        async detail(id) {
            const raw = String(firstId(id)).split("|||")[0];
            const page = await fetchText(base + "play/" + encodeURIComponent(raw), headers);
            const title = firstMatch(page, /<h1[^>]*>([^<]+)/i, /<title>([^<]+)/i);
            const pic = firstMatch(page, /poster="([^"]+)"/i);
            const url = firstMatch(page, /video-src="(https?:\/\/[^"]+\.mp4)"/i,
                /https:\/\/resource-cdn\.tuxiaobei\.com\/[^"' \t\r\n]+\.mp4/i);
            return {list: [{vod_id: raw, vod_name: clean(title), vod_pic: pic, vod_play_from: "兔小贝", vod_play_url: "播放$" + url}]};
        },
        async search(key) {
            const html = await fetchText(base + "search/index?key=" + encodeURIComponent(key), headers);
            return {list: parseTuXiaoCards(html)};
        },
        async play(flag, id) {
            const raw = String(id);
            const url = raw.startsWith("http") ? raw : (await this.detail(raw)).list[0]?.vod_play_url.split("$").slice(1).join("$");
            return {parse: 0, url: url || raw, header: headers};
        },
    };
}

function parseTuXiaoCards(html) {
    const rows = [];
    const re = /href="\/play\/(\d+)"[\s\S]*?mip-img[^>]+src="([^"]+)"[\s\S]*?class="title">([^<]+)[\s\S]*?class="time">([^<]+)/gi;
    let match;
    while ((match = re.exec(html))) rows.push({
        vod_id: match[1], vod_name: clean(match[3]), vod_pic: absolute("https://bd.tuxiaobei.com/", match[2]),
        vod_remarks: clean(match[4]),
    });
    return rows;
}

function createBeiLeHu() {
    const url = "https://vd.ubestkid.com/api/v1/bv/video";
    const headers = {"User-Agent": UA, "Content-Type": "application/json"};
    const categories = [["56", "儿歌"], ["63", "故事"], ["62", "少儿"], ["61", "古诗"], ["64", "认知"], ["65", "习惯"]];
    async function items(page, type) {
        const data = await compatJson(url, {
            method: "POST", headers,
            postType: "json",
            data: {age: 1, appver: "6.1.9", egvip_status: 0, svip_status: 0, vps: 60, subcateId: number(type, 1), p: number(page, 1)},
        });
        return array(data && data.result && data.result.items);
    }
    const card = row => {
        const play = String(row.url || "");
        const id = [play, row.title || "贝乐虎", row.image || ""].join("@@");
        return {vod_id: id, vod_name: String(row.title || "贝乐虎"), vod_pic: String(row.image || ""), vod_remarks: String(row.brand || "")};
    };
    return {
        async home() { return {class: categories.map(([id, name]) => ({type_id: id, type_name: name})), list: (await items(1, 1)).slice(0, 20).map(card)}; },
        async homeVod() { return this.home(); },
        async category(tid, pg) { return {list: (await items(pg, tid)).map(card), page: number(pg, 1)}; },
        async detail(id) {
            const [url, title, pic] = String(firstId(id)).split("@@");
            return {list: [{vod_id: firstId(id), vod_name: title || "贝乐虎", vod_pic: pic || "", type_name: "少儿", vod_play_from: "贝乐虎", vod_play_url: "播放$" + url}]};
        },
        async search() { return {list: []}; },
        async play(flag, id) { return {parse: 0, url: String(id).replace(/^播放\$/, "").split("$").pop(), header: {"User-Agent": UA}}; },
    };
}

function createAppLy() {
    const base = "https://fly.daoran.tv";
    const headers = {"Content-Type": "application/json;charset=utf-8", "User-Agent": "okhttp/3.9.1", md5: "SkvyrWqK9QHTdCT12Rhxunjx+WwMTe9y4KwgeASFDhbYabRSPskR0Q=="};
    const post = async (path, data) => compatJson(base + path, {method: "POST", headers, postType: "json", data});
    return {
        async home() {
            const data = await post("/API_ROP/page/setinf/get", {leastNum: "0", memberId: "yszyz", project: "lyhxcx", userId: "yszyz"});
            return {class: array(data.sects).map(row => ({type_id: String(row.code || ""), type_name: String(row.name || "")})), list: []};
        },
        async homeVod() { return {list: []}; },
        async category(tid, pg) {
            const data = await post("/API_ROP/search/album/list", {cur: String(pg), free: "0", item: "o5", pageSize: "20", sect: [tid]});
            const pb = data.pb || {};
            return {list: array(pb.dataList).map(row => ({
                vod_id: String(row.code || ""), vod_name: String(row.name || ""),
                vod_pic: "https://ottphoto.daoran.tv/HD/" + String(row.img || ""),
                vod_remarks: String(row.publishTime || ""),
            })), page: number(pg, 1), pagecount: number(pb.totalPage, 1), total: number(pb.totalCount, 0)};
        },
        async detail(id) {
            const data = await post("/API_ROP/album/res/list", {albumCode: firstId(id), cur: "1", project: "lyhxcx", pageSize: "2147483647", selectFlag: "0", userId: "yszyz"});
            const album = data.album || {}, rows = array(data.pb && data.pb.dataList);
            return {list: [{vod_id: firstId(id), vod_name: String(album.name || ""), vod_pic: "https://ottphoto.daoran.tv/HD/" + String(album.img || ""), type_name: String(album.sect || ""), vod_content: String(album.des || ""), vod_actor: String(album.artistName || ""), vod_year: String(album.publishTime || ""), vod_play_from: "在线播放", vod_play_url: rows.map(row => String(row.name || "") + "$" + String(row.code || "")).join("#")}]};
        },
        async search() { return {list: []}; },
        async play(flag, id) {
            const data = await post("/API_ROP/play/get/playurl", {item: "y9", nodeCode: "001000", project: "lyhxcx", px: "2", resCode: String(id), userId: "92315ec6e58a45ba7f47fd143b3d7956"});
            return {parse: 0, url: String(data && data.playres && data.playres.playurl || ""), header: {}};
        },
    };
}

function createWeb1905() {
    const host = "https://www.1905.com";
    const headers = {"User-Agent": UA, Referer: host + "/", Accept: "application/json, text/plain, */*"};
    const classes = [["", "电影"], ["922", "微电影"], ["927", "记录片"], ["586", "晚会"], ["178", "独家"], ["1024", "综艺"]];
    return {
        async home() { return {class: classes.map(([id, name]) => ({type_id: id, type_name: name})), list: []}; },
        async homeVod() { return {list: []}; },
        async category(tid, pg) {
            const data = await compatJson(`${host}/m/api/loadpage/vodlist/?o=3&catid=${encodeURIComponent(tid)}&order=3&page=${number(pg, 1)}`, {headers});
            return {list: array(data.list).map(web1905Card), page: number(pg, 1)};
        },
        async detail(id) {
            const value = firstId(id);
            let data = await compatJson(`${host}/api/content/?m=Vod&a=getVodSidebar&id=${encodeURIComponent(value)}&fomat=json`, {headers});
            if (!data || !data.title) {
                const source = await fetchText(`${host}/vod/play/${encodeURIComponent(value)}.shtml`, headers);
                data = {
                    title: clean((source.match(/<title>([^<]+)/i) || [])[1]).replace(/[-—].*$/, ""),
                    thumb: (source.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i) || [])[1] || "",
                    description: (source.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i) || [])[1] || "",
                    info: {},
                };
            }
            const episodes = [{title: data.title, contentid: value}, ...array(data && data.info && data.info.series_data)];
            return {list: [{vod_id: value, vod_name: String(data.title || ""), vod_pic: String(data.thumb || ""), vod_content: String(data.description || ""), vod_actor: String(data.starring || ""), vod_director: String(data.direct || ""), vod_play_from: "1905", vod_play_url: episodes.map(row => String(row.title || "播放") + "$" + String(row.contentid || "")).join("#")}]};
        },
        async search(key) {
            const html = await fetchText(`${host}/search/index-p-type-all-q-${encodeURIComponent(key)}.html`, headers);
            const list = [];
            const re = /<div[^>]+movie_box[\s\S]*?href="([^"]*\/play\/([^"]+?)\.sh[^"]*)"[\s\S]*?<img[^>]+(?:alt|title)="([^"]*)"[^>]+src="([^"]+)"/gi;
            let match;
            while ((match = re.exec(html))) list.push({vod_id: match[2], vod_name: clean(match[3]), vod_pic: absolute(host, match[4]), vod_remarks: ""});
            return {list};
        },
        async play(flag, id) {
            const now = Math.floor(Date.now() / 1000), expiry = now + 600;
            const uuid = makeUuid(), player = uuid.replace(/-/g, "").slice(5, 20);
            const page = `https://www.1905.com/vod/play/${id}.shtml`;
            const signature = md5(`cid=${id}&expiretime=${expiry}&nonce=${now}&page=${encodeURIComponent(page)}&playerid=${player}&type=hls&uuid=${uuid}.dde3d61a0411511d`);
            const url = `https://profile.m1905.com/mvod/getVideoinfo.php?nonce=${now}&expiretime=${expiry}&cid=${encodeURIComponent(id)}&uuid=${uuid}&playerid=${player}&page=${encodeURIComponent(page)}&type=hls&signature=${signature}&callback=`;
            const text = await fetchText(url, headers);
            const data = JSON.parse(text.replace(/^[^(]*\(/, "").replace(/\)\s*$/, "")).data || {};
            const kind = ["uhd", "hd", "sd"].find(name => data.sign && data.sign[name]);
            const play = kind ? String(data.quality?.[kind]?.host || "") + String(data.sign[kind].sign || "") + String(data.path?.[kind]?.path || "") : "";
            return play ? {parse: 0, url: play, header: headers} :
                {parse: 1, jx: 0, url: page, header: headers, playUrl: ""};
        },
    };
}

function web1905Card(row) {
    return {vod_id: String(row.contentid || ""), vod_name: String(row.title || ""), vod_pic: String(row.thumb || ""), vod_remarks: String(row.score || "")};
}

function createPush(options, site) {
    let adapter;
    return {
        async init(ext) {
            adapter = createNetdiskSearch(site || {});
            await adapter.init({...parseExt(ext), key: "push-agent", adapter: "push-agent"});
        },
        home() { return {class: [{type_id: "push", type_name: "推送"}], list: [{
            vod_id: "input:push", vod_name: "粘贴分享链接或直链", vod_tag: "folder",
            style: {type: "input"}, vod_play_from: "", vod_play_url: "",
        }]}; },
        homeVod() { return {list: []}; },
        category(_tid, _pg, _filter, extend) {
            const extra = extend || {};
            const value = String(extra.kw || extra.keyword || extra.url || "").trim();
            return value ? this.detail(value) : {list: []};
        },
        async search(key) { return adapter.search(key, false, 1); },
        async detail(id) { return adapter.detail(id); },
        async play(flag, id, vipFlags) {
            if (adapter) return adapter.play(flag, id, vipFlags);
            return {parse: 0, url: String(id || ""), header: {}};
        },
    };
}

function createAccountUtility(kind, options) {
    const providers = ["ali", "quark", "uc", "baidu"];
    const aliases = {ali: ["ali_token", "open_token", "ali"], quark: ["quark_cookie", "quark_token"], uc: ["uc_cookie", "uc_token"], baidu: ["baidu_cookie", "bduss", "stoken"]};
    const source = String(options.accountSource || kind);
    return {
        init() {
            if (!options.saveAccount && !options.persist) return;
            for (const provider of providers) for (const key of aliases[provider]) {
                if (options[key]) compatLocalSet(ACCOUNT_PREFIX + provider + ":" + key, String(options[key]));
            }
        },
        home() {
            return {class: [{type_id: "accounts", type_name: "云盘账号"}], list: providers.map(provider => {
                const value = readAccount(provider);
                return {vod_id: "account:" + provider, vod_name: provider.toUpperCase() + (value ? "（已设置）" : "（未登录）"), vod_pic: "", vod_remarks: value ? "已保存本机凭据" : "请在 ext 或宿主账号设置", vod_tag: "folder", style: {type: "list"}};
            })};
        },
        homeVod() { return {list: []}; },
        category() { return {list: []}; },
        detail(id) {
            const provider = String(firstId(id)).replace(/^account:/, "");
            if (!aliases[provider]) return {list: []};
            return {list: [{vod_id: id, vod_name: provider.toUpperCase() + " 账号", vod_tag: "folder", style: {type: "list"}, vod_content: readAccount(provider) ? "已在本机保存账号；为保护隐私不回显凭据。" : "未设置。可通过站点 ext 或宿主 ENV/local 提供凭据。"}]};
        },
        search() { return {list: []}; },
        play(flag, id) {
            const provider = String(id).replace(/^account:(?:clear:)?/, "");
            if (String(id).includes("clear:")) deleteAccount(provider);
            return {parse: 0, url: "account:" + provider, header: {}};
        },
    };
    function readAccount(provider) {
        for (const key of aliases[provider] || []) {
            const env = compatEnvGet(key, "");
            if (env) return String(env);
            const local = compatLocalGet(ACCOUNT_PREFIX + provider + ":" + key, "");
            if (local) return String(local);
            if (options[key]) return String(options[key]);
        }
        if (source === "cloud" && options.cloud && object(options.cloud)[provider]) return String(object(options.cloud)[provider]);
        return "";
    }
    function deleteAccount(provider) {
        for (const key of aliases[provider] || []) {
            compatLocalDelete(ACCOUNT_PREFIX + provider + ":" + key);
            if (source === "local") compatEnvSet(key, "");
        }
    }
}

function parseExt(value) {
    if (!value) return {};
    if (typeof value === "object" && !Array.isArray(value)) return value;
    try {
        const parsed = JSON.parse(String(value));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch (_) {}
    if (/^(?:https?|file):/i.test(String(value))) return {url: String(value)};
    return {};
}

function normalizeDrpy(value) {
    if (Array.isArray(value)) return {list: value};
    if (value && typeof value === "object") return value;
    if (typeof value === "string") {
        try { return normalizeDrpy(JSON.parse(value)); } catch (_) {}
        return {list: [], url: value};
    }
    return cloneEmpty();
}

function normalizeClasses(value) {
    if (Array.isArray(value)) return value.map(row => {
        if (Array.isArray(row)) return {type_id: String(row[0] || ""), type_name: String(row[1] || "")};
        if (row && typeof row === "object") return row;
        return {type_id: String(row || ""), type_name: String(row || "")};
    });
    return [];
}

async function fetchText(url, headers) {
    const response = await compatHttp(url, {headers: headers || {"User-Agent": UA}, timeout: 15000});
    if (response.error) throw new Error(response.error);
    if (number(response.code, 200) >= 400) throw new Error("HTTP " + response.code);
    return String(response.content ?? "");
}

function listOf(value) {
    if (Array.isArray(value)) return value;
    return value && Array.isArray(value.list) ? value.list : [];
}

function firstId(value) {
    return String(Array.isArray(value) ? value[0] : value || "").split("$$$")[0];
}

function firstMatch(text, ...patterns) {
    for (const pattern of patterns) {
        const match = String(text || "").match(pattern);
        if (match) return match[1] || match[0];
    }
    return "";
}

function clean(value) {
    return String(value || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

function absolute(base, value) {
    if (!value) return "";
    if (/^https?:\/\//.test(value)) return value;
    if (/^\/\//.test(value)) return "https:" + value;
    try { return new URL(value, base).toString(); } catch (_) { return value; }
}

function trimSlash(value) { return String(value || "").replace(/\/+$/, ""); }
function number(value, fallback) { const result = Number(value); return Number.isFinite(result) ? result : fallback; }
function array(value) { return Array.isArray(value) ? value : []; }
function object(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
function cloneEmpty() { return {class: [], filters: {}, list: []}; }

function makeUuid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, char => {
        const value = Math.random() * 16 | 0;
        return (char === "x" ? value : (value & 3) | 8).toString(16);
    });
}

function md5(input) {
    const add = (x, y) => (x + y) >>> 0;
    const rotate = (value, bits) => (value << bits) | (value >>> (32 - bits));
    const bytes = unescape(encodeURIComponent(String(input)));
    let h1 = 0x67452301, h2 = 0xefcdab89, h3 = 0x98badcfe, h4 = 0x10325476;
    const words = [];
    for (let i = 0; i < bytes.length; i++) words[i >> 2] |= bytes.charCodeAt(i) << ((i % 4) * 8);
    words[bytes.length >> 2] |= 0x80 << ((bytes.length % 4) * 8);
    const length = (((bytes.length + 8) >> 6) + 1) * 16;
    words[length - 2] = (bytes.length << 3) >>> 0;
    const shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    const constants = [];
    for (let i = 0; i < 64; i++) constants[i] = (Math.abs(Math.sin(i + 1)) * 0x100000000) | 0;
    for (let i = 0; i < length; i += 16) {
        let a = h1, b = h2, c = h3, d = h4;
        for (let j = 0; j < 64; j++) {
            let f, g;
            if (j < 16) { f = (b & c) | (~b & d); g = j; }
            else if (j < 32) { f = (d & b) | (~d & c); g = (5 * j + 1) % 16; }
            else if (j < 48) { f = b ^ c ^ d; g = (3 * j + 5) % 16; }
            else { f = c ^ (b | ~d); g = (7 * j) % 16; }
            const next = d;
            d = c;
            c = b;
            b = add(b, rotate(add(add(a, f), add(words[i + g] | 0, constants[j])), shifts[(j >> 4) * 4 + (j % 4)]));
            a = next;
        }
        h1 = add(h1, a); h2 = add(h2, b); h3 = add(h3, c); h4 = add(h4, d);
    }
    const hex = value => {
        let out = "";
        for (let i = 0; i < 4; i++) out += ((value >>> (i * 8)) & 255).toString(16).padStart(2, "0");
        return out;
    };
    return hex(h1) + hex(h2) + hex(h3) + hex(h4);
}

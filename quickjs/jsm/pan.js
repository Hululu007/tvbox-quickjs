import createAliSpider from "../sites/netdisk-ali.js";
import createBaiduSpider from "../sites/netdisk-baidu.js";
import createQuarkSpider from "../sites/netdisk-quark-uc.js";
import {compatEnvGet, compatHttp} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const TIMEOUT = 30000;
const FOLDER_ICON = "https://images.cnblogs.com/cnblogs_com/blogs/815326/galleries/2404886/o_240619005852_f.png";
const VIDEO_ICON = "https://images.cnblogs.com/cnblogs_com/blogs/815326/galleries/2404886/o_240619005852_v.png";
const CLOUD_ICONS = {
    aliyun: "https://img.51shazhu.com/autoupload/gE6Y0Af2tjXBCNig6CtNDI12_FRYNb81z6UPhMWD8iI/20260503/8Yr6/1200X800/aliyun.jpg/webp",
    quark: "https://img.51shazhu.com/autoupload/g1b6f/20260807/bsds/1200X800/quark.jpg/webp",
    uc: "https://img.51shazhu.com/autoupload/gE6Y0Af2tjXBCNig6CtNDI12_FRYNb81z6UPhMWD8iI/20260503/kbEn/1200X800/uc.jpg/webp",
    baidu: "https://img.51shazhu.com/autoupload/g1b6f/20260806/V6JN/1200X800/baidu.jpg/webp",
    xunlei: "https://img.51shazhu.com/autoupload/gE6Y0Af2tjXBCNig6CtNDI12_FRYNb81z6UPhMWD8iI/20260623/4oPO/1200X800/xunlei.jpg/webp",
    guangya: "https://img.51shazhu.com/autoupload/gE6Y0Af2tjXBCNig6CtNDI12_FRYNb81z6UPhMWD8iI/20260625/kqrL/1200X800/guangya.jpg/webp",
    tianyi: "https://img.51shazhu.com/autoupload/g1b6f/20260807/kltE/1200X800/189.jpg/webp",
    "123": "https://img.51shazhu.com/autoupload/g1b6f/20260806/bp2h/1200X800/123.jpg/webp",
    mobile: "https://img.51shazhu.com/autoupload/gE6Y0Af2tjXBCNig6CtNDI12_FRYNb81z6UPhMWD8iI/20260503/D9nT/1200X800/139.jpg/webp",
};
const DEFAULT_SITES = {
    Wogg: ["https://www.wogg.live", "https://woggpan.888484.xyz", "https://wogg.xxooo.cf", "https://woggpan.xxooo.cf"],
    PanWebShare: ["http://xsayang.fun", "http://38.76.197.172:12521"],
    PanWebShareHJ: ["https://www.hjzhencai.top", "https://www.huanjuanwp.shop"],
    SeedHub: ["https://seedog.cc", "https://seeduck.cc", "https://hubdog.cc"],
};
const WEB_CLASSES = {
    Wogg: [["44", "臻彩视觉"], ["1", "玩偶电影"], ["2", "玩偶剧集"], ["3", "动漫"], ["4", "综艺"], ["5", "音乐"], ["6", "短剧"]],
    PanWebShare: [["1", "电影"], ["2", "电视剧"], ["3", "动漫"], ["4", "综艺"], ["5", "音乐"], ["26", "精选"]],
    PanWebShareHJ: [["1", "电影"], ["2", "电视剧"], ["3", "动漫"], ["4", "综艺"], ["5", "音乐"], ["26", "精选"]],
    SeedHub: [["1", "电影"], ["3", "剧集"], ["2", "动漫"]],
    ShuangXing: [["dj", "短剧"], ["ju", "国剧"], ["zy", "综艺"], ["mv", "电影"], ["rh", "韩日"], ["ym", "英美"], ["wj", "外剧"], ["dm", "动漫"]],
    AiPan: [["top250=1", "TOP250"], ["sort=latest", "最新发布"], ["imdbMin=8&sort=latest", "高分精选"]],
    Yidong4K: [["1", "电影"], ["2", "电视剧"], ["3", "动漫"]],
    KKPan: [["quark", "夸克网盘"], ["baidu", "百度网盘"], ["guangya", "光鸭云盘"], ["xunlei", "迅雷云盘"], ["uc", "UC网盘"]],
};
const ADAPTERS = {
    panali: "PanAli", ali: "PanAli",
    panquark: "PanQuark", quark: "PanQuark",
    panuc: "PanUC", uc: "PanUC",
    panbaidu: "PanBaidu", baidu: "PanBaidu",
    panxunlei: "PanXunlei", xunlei: "PanXunlei",
    panguangya: "PanGuangya", guangya: "PanGuangya",
    pantianyi: "PanTianyi", tianyi: "PanTianyi", pan189: "PanTianyi",
    pan123: "Pan123", "123": "Pan123",
    mipan: "MiPan", pansou: "PanSou", kule: "KuLe", baiku: "Baiku",
    qupanso: "QuPanSo", guigui: "GuiGui", wogg: "Wogg",
    panwebshare: "PanWebShare", panwebsharehj: "PanWebShareHJ",
    seedhub: "SeedHub", aipan: "AiPan", kkpan: "KKPan",
    shuangxing: "ShuangXing", yidong4k: "Yidong4K", push: "Push",
    jike: "Jike", qiwei: "PanWebShare",
};

export default function createSpider() {
    let settings = {};
    let adapter = "";
    let child = null;
    let fingerprint = "";
    let cache = Object.create(null);

    async function init(ext) {
        settings = await parseExt(ext);
        CURRENT_SETTINGS = settings;
        const requested = lower(settings.adapter || settings.provider || settings.key);
        adapter = ADAPTERS[requested.replace(/^csp_/, "")];
        if (!adapter) throw new Error("pan.js: ext.adapter 不能为空或不受支持: " + (requested || "(空)"));
        fingerprint = String(settings.fingerprint || settings.fprint || randomFingerprint());
        child = null;
        cache = Object.create(null);
        const delegated = delegatedFactory();
        if (delegated) {
            child = delegated.factory({key: delegated.key, ext: settings});
            await child.init(Object.assign({}, settings, {provider: delegated.key, adapter: delegated.key}));
        }
    }

    async function home() {
        ensure();
        if (child) {
            const value = await child.home();
            if (isPersonalAdapter()) {
                const provider = adapterProvider(adapter);
                const input = {
                    type_id: "input:" + provider,
                    type_name: "粘贴" + providerLabel(provider) + "分享链接",
                };
                value.class = [input, ...(value.class || []).filter((row) => row.type_id !== input.type_id)];
                value.list = [{
                    vod_id: input.type_id,
                    vod_name: input.type_name,
                    vod_remarks: "仅在输入链接后解析，不自动访问个人网盘",
                    vod_tag: "folder",
                    style: {type: "input"},
                }];
            }
            return value;
        }
        if (WEB_CLASSES[adapter]) {
            return {class: WEB_CLASSES[adapter].map(([type_id, type_name]) => ({type_id, type_name})), list: []};
        }
        if (isPersonalAdapter()) {
            const provider = adapterProvider(adapter);
            return {
                class: [
                    {type_id: "input:" + provider, type_name: "粘贴" + providerLabel(provider) + "分享链接"},
                    {type_id: ownRoot(adapter), type_name: "我的" + providerLabel(adapter)},
                ],
                list: [{
                    vod_id: "input:" + provider,
                    vod_name: "粘贴" + providerLabel(provider) + "分享链接",
                    vod_remarks: "仅在输入链接后解析，不自动访问个人网盘",
                    vod_tag: "folder",
                    style: {type: "input"},
                }],
            };
        }
        if (isSearchAdapter()) {
            return {class: [{type_id: "search", type_name: adapter + " 搜索"}], list: []};
        }
        if (adapter === "Push") {
            return {
                class: [{type_id: "push", type_name: "网盘推送"}],
                list: [{vod_id: "push", vod_name: "粘贴分享链接或直链", vod_remarks: "支持云盘分享、HTTP、magnet", style: {type: "input"}}],
            };
        }
        return {
            class: [{type_id: ownRoot(adapter), type_name: "我的" + providerLabel(adapter)}],
            list: [],
        };
    }

    async function homeVod() {
        if (isPersonalAdapter()) return {list: []};
        if (child) return child.homeVod();
        if (adapter === "AiPan") return aipHome();
        if (isWebAdapter()) return category(firstClass(adapter), 1, {}, {});
        return {list: []};
    }

    async function category(tid, pg, filter, extend) {
        ensure();
        const page = pageNumber(pg);
        const extra = Object.assign({}, filter || {}, extend || {});
        if (String(tid || "").startsWith("input:")) {
            const value = firstValue(extra.kw, extra.keyword, extra.url, extra.search);
            return value ? detail(value) : {list: [], page, pagecount: 1, folder: true};
        }
        if (child) return child.category(tid, pg, filter, extend);
        if (adapter === "MiPan" || adapter === "PanSou" || adapter === "Jike") return categorySearchCache(tid, page);
        if (adapter === "AiPan") return aipList(tid, page);
        if (adapter === "Yidong4K") return yidongList(tid, page);
        if (adapter === "KKPan") return kkList(tid, page);
        if (adapter === "ShuangXing") return webStarCategory(tid, page);
        if (adapter === "Wogg") return webShareCategory("Wogg", tid, page, extra);
        if (adapter === "PanWebShare") return webShareCategory("PanWebShare", tid, page, extra);
        if (adapter === "PanWebShareHJ") return webShareCategory("PanWebShareHJ", tid, page, extra);
        if (adapter === "SeedHub") return seedCategory(tid, page, extra);
        if (adapter === "Pan123") return own123(tid || "0", page);
        if (adapter === "PanTianyi") return ownTianyi(tid || "-11", page);
        if (adapter === "PanXunlei") return ownXunlei(tid || "", page);
        if (adapter === "PanGuangya") return ownGuangya(tid || "", page);
        if (isSearchAdapter()) {
            const word = firstValue(extra.kw, extra.keyword, extra.search);
            return word ? search(word, false, page) : {list: [], page, pagecount: 1};
        }
        if (adapter === "Push") {
            const value = firstValue(extra.kw, extra.url, extra.keyword);
            return value ? detail(value) : {list: [], page: 1, pagecount: 1};
        }
        return {list: [], page, pagecount: 1};
    }

    async function search(keyword, quick, pg) {
        ensure();
        if (child) return child.search(keyword, quick, pg);
        const word = String(keyword || "").trim();
        const page = pageNumber(pg);
        if (!word) return {list: [], page, pagecount: 1};
        if (adapter === "Push") return isPushable(word) ? {list: [directCard(word)]} : {list: []};
        if (adapter === "Jike") return jikeSearch(word, page);
        if (adapter === "MiPan") return mipanSearch(word, page);
        if (adapter === "PanSou") return pansouSearch(word, page);
        if (adapter === "KuLe") return kuleSearch(word, "action", page);
        if (adapter === "Baiku") return kuleSearch(word, "bddj", page);
        if (adapter === "QuPanSo") return qupansoSearch(word, page);
        if (adapter === "GuiGui") return guiguiSearch(word, page);
        if (adapter === "AiPan") return aipSearch(word, page);
        if (adapter === "Yidong4K") return yidongSearch(word, page);
        if (adapter === "KKPan") return kkSearch(word, page);
        if (adapter === "ShuangXing") return starSearch(word);
        if (isWebAdapter()) return webSearch(adapter, word, page);
        return {list: [], page, pagecount: 1};
    }

    async function detail(id) {
        ensure();
        const value = firstId(id);
        if (!value) return {list: []};
        if (value.startsWith("input:")) return inputDetail(value);
        if (child) return child.detail(value);
        if (adapter === "AiPan") return aipDetail(value);
        if (adapter === "Yidong4K") return yidongDetail(value);
        if (adapter === "ShuangXing") return starDetail(value);
        if (isWebAdapter()) return webDetail(adapter, value);
        if (adapter === "Push" && !providerFromUrl(value)) return directDetail(value);
        const provider = providerFromUrl(value) || adapterProvider(adapter);
        if (provider === "123" && isHttp(value)) return detail123Share(value);
        if (provider === "tianyi" && isHttp(value)) return detail189Share(value);
        if (provider === "xunlei" && isHttp(value)) return detailXunleiShare(value);
        if (provider === "guangya" && isHttp(value)) return detailGuangyaShare(value);
        if (provider === "ali" || provider === "quark" || provider === "uc" || provider === "baidu") {
            return delegatedDetail(provider, value);
        }
        if (adapter === "Pan123") return own123Detail(value);
        if (adapter === "PanTianyi") return ownTianyiDetail(value);
        if (adapter === "PanXunlei") return ownXunleiDetail(value);
        if (adapter === "PanGuangya") return ownGuangyaDetail(value);
        if (isPushable(value)) return shareDetail(value);
        return {list: []};
    }

    async function play(flag, id) {
        ensure();
        const value = stripPrefix(firstId(id));
        if (!value) throw new Error(adapter + ": 播放 ID 为空");
        if (value.startsWith("p123:")) return play123(value);
        if (value.startsWith("p189:")) return play189(value);
        if (value.startsWith("pxl:")) return playXunlei(value);
        if (value.startsWith("pgy:")) return playGuangya(value);
        if (value.startsWith("own123:")) return playOwn123(value);
        if (value.startsWith("own189:")) return playOwn189(value);
        if (value.startsWith("ownxl:")) return playOwnXunlei(value);
        if (value.startsWith("owngy:")) return playOwnGuangya(value);
        const provider = providerFromUrl(value);
        if (provider === "ali" || provider === "quark" || provider === "uc" || provider === "baidu") {
            return delegatedPlay(provider, value);
        }
        if (adapter === "Push" || isHttp(value) || /^magnet:|^cili:|^file:/.test(value)) {
            if (String(flag).includes("嗅探") || String(flag).includes("解析")) {
                return {parse: String(flag).includes("解析") ? 2 : 1, jx: 0, url: value, header: {}};
            }
            if (isHttp(value) && !/\.(?:m3u8|mp4|mkv|flv|avi|mov|wmv|ts|mpd)(?:[?#]|$)/i.test(value)) {
                return {parse: 1, jx: 0, url: value, header: {}};
            }
            return {parse: 0, jx: 0, url: value, header: {}};
        }
        throw new Error(adapter + ": 该播放标识无法识别");
    }

    function delegatedFactory() {
        if (adapter === "PanAli") return {factory: createAliSpider, key: "ali"};
        if (adapter === "PanQuark") return {factory: createQuarkSpider, key: "quark"};
        if (adapter === "PanUC") return {factory: createQuarkSpider, key: "uc"};
        if (adapter === "PanBaidu") return {factory: createBaiduSpider, key: "baidu"};
        return null;
    }

    function isPersonalAdapter() {
        return ["PanAli", "PanQuark", "PanUC", "PanBaidu", "PanXunlei", "PanGuangya", "PanTianyi", "Pan123"].includes(adapter);
    }

    function inputDetail(id) {
        const provider = adapterProvider(adapter) || String(id).slice(6);
        return {list: [{
            vod_id: id,
            vod_name: "粘贴" + providerLabel(provider) + "分享链接",
            vod_tag: "folder",
            style: {type: "input"},
            vod_play_from: "",
            vod_play_url: "",
        }]};
    }

    async function delegatedDetail(provider, value) {
        const spider = makeDelegated(provider);
        return spider.detail(value);
    }

    async function delegatedPlay(provider, value) {
        const spider = makeDelegated(provider);
        const result = await spider.detail(value);
        const vod = result && result.list && result.list[0];
        if (!vod || !vod.vod_play_url) throw new Error(providerLabel(adapterProvider(provider)) + " 分享中没有可播放文件");
        const from = String(vod.vod_play_from || providerLabel(provider)).split("$$$")[0];
        const episode = String(vod.vod_play_url).split("$$$")[0].split("#")[0];
        const at = episode.indexOf("$");
        return spider.play(from, at < 0 ? episode : episode.slice(at + 1), []);
    }

    function makeDelegated(provider) {
        const definitions = {
            ali: [createAliSpider, "ali"],
            quark: [createQuarkSpider, "quark"],
            uc: [createQuarkSpider, "uc"],
            baidu: [createBaiduSpider, "baidu"],
        };
        const def = definitions[provider];
        if (!def) throw new Error("不支持的网盘类型: " + provider);
        const spider = def[0]({key: def[1], ext: settings});
        spider.init(Object.assign({}, settings, {provider: def[1], adapter: def[1]}));
        return spider;
    }

    async function mipanSearch(word, pg) {
        if (pg > 1) return {list: [], page: pg, pagecount: 1};
        const headers = {"User-Agent": UA, "Content-Type": "application/json"};
        const token = credential("mipan_token", "MIPAN_TOKEN") || (await json("https://www.mipan.so/api/token", {headers})).token;
        if (token) headers["x-mipan-token"] = token;
        const body = await json("https://www.mipan.so/api/search", {
            method: "POST", body: JSON.stringify({kw: word}), headers,
        });
        assertCode(body, "MiPan 搜索");
        const grouped = valueAt(body, "data", "merged_by_type") || {};
        cache.mipan = grouped;
        return {list: groupedCards(grouped), page: 1, pagecount: 1};
    }

    async function pansouSearch(word, pg) {
        if (pg > 1) return {list: [], page: pg, pagecount: 1};
        const base = trimSlash(firstValue(settings.pansouUrl, settings.pansou_url, credential("pansou_url", "PANSOU_URL")));
        if (!base) return jikeSearch(word, pg);
        const url = base + "/api/search?kw=" + encodeURIComponent(word) +
            "&cloud_types=aliyun,quark,uc,baidu,tianyi,123,xunlei,guangya,mobile";
        const body = await json(url, {headers: {"User-Agent": UA}});
        assertCode(body, "PanSou 搜索");
        const grouped = valueAt(body, "data", "merged_by_type") || {};
        cache.pansou = grouped;
        return {list: groupedCards(grouped), page: 1, pagecount: 1};
    }

    function categorySearchCache(tid, pg) {
        if (pg > 1) return {list: [], page: pg, pagecount: 1};
        const grouped = adapter === "MiPan" ? cache.mipan : cache.pansou;
        const rows = grouped && grouped[tid] || [];
        return {list: rows.map(row => searchRow(row, tid)), page: 1, pagecount: 1};
    }

    function groupedCards(grouped) {
        const result = [];
        for (const type of Object.keys(grouped || {})) {
            if (["115", "other", "others", "pikpak"].includes(type)) continue;
            const rows = Array.isArray(grouped[type]) ? grouped[type] : [];
            if (!rows.length) continue;
            result.push({
                vod_id: type, vod_name: providerName(type) + " (" + rows.length + "个)",
                vod_pic: CLOUD_ICONS[type] || "", vod_tag: "folder", style: {type: "list"},
            });
        }
        return result;
    }

    async function kuleSearch(word, kind, pg) {
        const url = "https://api.kuleu.com/api/" + kind + "?text=" + encodeURIComponent(word);
        const body = await json(url, {headers: {"User-Agent": UA}});
        const rows = Array.isArray(body.data) ? body.data : [];
        return {list: rows.map(row => ({
            vod_id: String(row.viewlink || ""), vod_name: clean(row.name), vod_pic: CLOUD_ICONS[kind === "bddj" ? "baidu" : "quark"],
            vod_remarks: clean(row.addtime), vod_content: String(row.viewlink || ""),
        })), page: pg, pagecount: 1};
    }

    async function qupansoSearch(word, pg) {
        const body = await json("https://b.funletu.com/search", {
            method: "POST", headers: {
                "Content-Type": "application/json", Origin: "https://b.funletu.com",
                Referer: "https://b.funletu.com/search", "User-Agent": UA,
            },
            body: JSON.stringify({keyword: word, categoryid: 0, filetypeid: 1, courseid: 1,
                page: pg, pageSize: 15, sortBy: "sort", order: "desc", offset: 0}),
        });
        assertCode(body, "趣盘搜搜索");
        const rows = valueAt(body, "data", "list") || [];
        return {list: rows.map(row => {
            const url = String(row.url || "");
            return {vod_id: url, vod_name: clean(row.title).replace(/<\/?em>/g, ""),
                vod_pic: CLOUD_ICONS[providerFromUrl(url)] || "", vod_remarks: clean(row.updatetime)};
        }), page: pg, pagecount: pg};
    }

    async function guiguiSearch(word, pg) {
        if (pg > 1) return {list: [], page: pg, pagecount: 1};
        const body = await json("https://api.guiguiya.com/api/video/duanju?act=search&name=" + encodeURIComponent(word),
            {headers: {"User-Agent": UA}});
        const rows = String(body.code) === "200" && Array.isArray(body.data) ? body.data : [];
        return {list: rows.filter(row => String(row.name || "").includes(word)).map(row => ({
            vod_id: String(row.url || ""), vod_name: clean(row.name), vod_pic: clean(row.cover),
            vod_remarks: "共" + String(row.episodes || "") + "集",
        })), page: 1, pagecount: 1};
    }

    async function aipHome() {
        const body = await json("https://www.aipan.me/api/movies/home", {headers: aipHeaders()});
        return {list: (body.hero || []).map(aipCard)};
    }

    async function aipList(query, pg) {
        const body = await json("https://www.aipan.me/api/movies/list?" + (query || "sort=latest") +
            "&page=" + pg + "&pageSize=30", {headers: aipHeaders()});
        return pagedRows((body.movies || []).map(aipCard), Number(body.page || pg), Number(body.pageSize || 30), Number(body.total || 0));
    }

    async function aipSearch(word, pg) {
        const body = await json("https://www.aipan.me/api/movies/search?q=" + encodeURIComponent(word), {headers: aipHeaders()});
        return {list: (body.movies || []).map(aipCard), page: pg, pagecount: 1};
    }

    async function aipDetail(id) {
        const body = await json("https://www.aipan.me/api/movies/detail/" + encodeURIComponent(id), {headers: aipHeaders()});
        const links = (body.panLinks || []).map(item => item && item.url).filter(Boolean);
        return linksDetail(id, body.title, body.cover, links, {
            vod_year: body.year, vod_content: body.synopsis, vod_area: body.region,
            vod_director: (body.directors || []).join(","), vod_actor: (body.actors || []).join(","),
            vod_remarks: "评分：" + String(body.imdbRating || "0"),
        });
    }

    function aipCard(row) {
        const id = String(row.id || row.aipanId || row.url || "").split("/").filter(Boolean).pop();
        return {vod_id: id, vod_name: clean(row.title), vod_pic: String(row.cover || ""),
            vod_remarks: "评分：" + String(row.rate || "0")};
    }

    async function kkList(platform, pg) {
        return kkResult("/api/resources/public?page=" + pg + "&limit=24&platform=" +
            encodeURIComponent(platform || "quark") + "&sort=hot");
    }

    async function kkSearch(word) {
        return kkResult("/api/resources/public?page=1&limit=24&search=" + encodeURIComponent(word) + "&sort=featured");
    }

    async function kkResult(path) {
        const body = await json("https://www.kkpans.com" + path, {headers: {
            "User-Agent": UA, Referer: "https://www.kkpans.com/", Accept: "application/json, text/plain, */*",
        }});
        const rows = (body.data || []).filter(row => row.file_type === "video").map(row => ({
            vod_id: String(row.share_link || ""), vod_name: clean(row.file_name),
            vod_pic: CLOUD_ICONS[row.target_platform] || "", vod_remarks: clean(row.updated_at),
        }));
        return pagedRows(rows, Number(body.page || 1), Number(body.limit || 24), Number(body.total || rows.length));
    }

    async function yidongList(column, pg) {
        return yidongQuery({columnId: Number(column || 0), cateIdList: [0, 0, 0], pageIndex: pg, pageSize: 9});
    }

    async function yidongSearch(word, pg) {
        return yidongQuery({columnId: 0, cateIdList: [0, 0, 0], pageIndex: pg, pageSize: 9, searchKey: word});
    }

    async function yidongQuery(payload) {
        const body = await json("https://vidsite.cloudseekr.com/vidsite/vs/qryPageColumnVideo", {
            method: "POST", body: JSON.stringify(payload), headers: yidongHeaders(),
        });
        assertNativeCode(body, "Yidong4K");
        const data = body.data || {};
        const rows = (data.list || []).map(row => ({
            vod_id: String(row.id), vod_name: clean(row.title), vod_pic: String(row.appCoverUrl || ""), vod_remarks: "",
        }));
        return {list: rows, page: payload.pageIndex, pagecount: Number(data.pages || 1),
            limit: payload.pageSize, total: Number(data.total || rows.length)};
    }

    async function yidongDetail(id) {
        await json("https://vidsite.cloudseekr.com/vidsite/vs/addAccessRecord", {
            method: "POST", body: JSON.stringify({videoId: Number(id), fprint: fingerprint}), headers: yidongHeaders(),
        });
        const body = await json("https://vidsite.cloudseekr.com/vidsite/vs/qryVideoDetail", {
            method: "POST", body: JSON.stringify({videoId: Number(id), fprint: fingerprint}), headers: yidongHeaders(),
        });
        assertNativeCode(body, "Yidong4K 详情");
        const data = body.data || {};
        return linksDetail(String(data.id || id), data.title, data.appCoverUrl,
            [data.resUrl].filter(Boolean), {vod_content: data.remark, type_name: (data.cateNameList || []).join(",")});
    }

    async function webShareCategory(kind, tid, pg, extra) {
        if (kind === "Wogg") {
            return webHtmlCards(await fetchSite(kind, "/vodshow/" + encodeURIComponent(
                firstValue(extra.cateId, tid) || "") + "-" + encodeURIComponent(extra.area || "") + "-" +
                encodeURIComponent(extra.by || "") + "-" + encodeURIComponent(extra.class || "") +
                "-----" + pg + "---" + encodeURIComponent(extra.year || "") + ".html"), kind);
        }
        let path = "/index.php/vod/show/id/" + encodeURIComponent(firstValue(extra.cateId, tid) || "1") +
            "/page/" + pg;
        for (const key of ["class", "area", "lang", "year", "by"]) {
            if (extra[key] != null && extra[key] !== "") path += "/" + key + "/" + encodeURIComponent(extra[key]);
        }
        return webHtmlCards(await fetchSite(kind, path + ".html"), kind);
    }

    async function seedCategory(tid, pg, extra) {
        if (!WEB_CLASSES.SeedHub.some(([id]) => id === String(tid))) return {list: cachedCards(tid), page: pg, pagecount: 1};
        const tags = String(extra.tags || "");
        return webHtmlCovers(await fetchSite("SeedHub", "/categories/" + tid + tags + "/movies/?page=" + pg), "SeedHub");
    }

    async function webStarCategory(tid, pg) {
        const fetched = await fetchSite("ShuangXing", "/" + encodeURIComponent(tid) + "_" + pg);
        return starRows(fetched.html || fetched, pg);
    }

    async function webSearch(kind, word, pg) {
        const paths = {
            Wogg: "/index.php/vodsearch/" + encodeURIComponent(word) + "----------" + pg + "---.html",
            PanWebShare: "/index.php/vod/search/wd/" + encodeURIComponent(word) + ".html",
            PanWebShareHJ: "/index.php/vod/search/wd/" + encodeURIComponent(word) + ".html",
            SeedHub: "/s/" + encodeURIComponent(word) + "/?page=" + pg,
        }[kind];
        return kind === "SeedHub" ? webHtmlCovers(await fetchSite(kind, paths), kind) :
            webHtmlCards(await fetchSite(kind, paths), kind);
    }

    async function starSearch(word) {
        const fetched = await fetchSite("ShuangXing", "/search/?keyword=" + encodeURIComponent(word));
        return starRows(fetched.html || fetched, 1);
    }

    async function webDetail(kind, id) {
        if (kind === "ShuangXing") return starDetail(id);
        const fetched = await fetchSite(kind, /^https?:/.test(id) ? id : id);
        const html = fetched.html;
        const base = fetched.base;
        const links = extractShareLinks(html);
        const title = clean(firstMatch(html, [
            /<h1[^>]*>([\s\S]*?)<\/h1>/i, /class=["'][^"']*page-title[^"']*["'][^>]*>([\s\S]*?)</i,
            /<title[^>]*>([\s\S]*?)<\/title>/i,
        ]));
        const pic = absolute(base, firstMatch(html, [
            /class=["'][^"']*module-item-pic[^"']*["'][^>]*>[\s\S]*?<img[^>]+(?:data-original|data-src|src)=["']([^"']+)/i,
            /class=["'][^"']*cover-container[^"']*["'][^>]*>[\s\S]*?<img[^>]+src=["']([^"']+)/i,
            /<img[^>]+(?:data-original|data-src|src)=["']([^"']+)["']/i,
        ]));
        const content = clean(firstMatch(html, [
            /class=["'][^"']*sqjj_a[^"']*["'][^>]*>([\s\S]*?)</i,
            /class=["'][^"']*module-info-introduction-content[^"']*["'][^>]*>([\s\S]*?)<\/div>/i,
            /id=["']description["'][^>]*>([\s\S]*?)<\//i,
        ]));
        if (links.length) return linksDetail(id, title, pic, links, {vod_content: content});
        return linksDetailFromEpisodes(id, title, pic, "网页嗅探", [String(title || "网页资源") + "$" + id],
            {vod_content: content});
    }

    async function starDetail(id) {
        const fetched = await fetchSite("ShuangXing", id);
        const hrefs = [];
        const re = /dlipp-dl-btn[^>]*href=["']([^"']+)/gi;
        let match;
        while ((match = re.exec(fetched.html))) hrefs.push(decodeEntities(match[1]));
        const title = clean(firstMatch(fetched.html, [/<h1[^>]*>([\s\S]*?)<\/h1>/i]));
        const links = extractShareLinks(fetched.html).concat(hrefs);
        if (links.length) return linksDetail(id, title || "双星资源", "", links);
        return linksDetailFromEpisodes(id, title || "双星资源", "", "网页嗅探",
            ["双星资源$" + id], {vod_content: clean(fetched.html)});
    }

    function starRows(html, pg) {
        const rows = [];
        const blocks = html.match(/<li\b[^>]*class=["'][^"']*\bitem\b[^"']*["'][^>]*>[\s\S]*?<\/li>/gi) || [];
        for (const block of blocks) {
            const href = firstMatch(block, [/<a\b[^>]*href=["']([^"']+)["']/i]);
            const title = clean(firstMatch(block, [/<a\b[^>]*href=["'][^"']+["'][^>]*>([\s\S]*?)<\/a>/i]))
                .replace(/【[^】]*】/g, "").trim();
            if (!href || !title) continue;
            rows.push({vod_id: href, vod_name: title, vod_pic: "",
                vod_remarks: clean(firstMatch(block, [/class=["'][^"']*\btime\b[^"']*["'][^>]*>([\s\S]*?)</i]))});
        }
        return {list: rows, page: pg, pagecount: Math.max(1, Number(pg) + 99), limit: 20, total: 0};
    }

    async function fetchSite(kind, pathOrUrl) {
        const defaults = kind === "ShuangXing" ? ["https://1.star2.cn"] : DEFAULT_SITES[kind] || [];
        const configured = arrayValue(settings.site || settings.url || settings.host || settings.sites).map(trimSlash);
        const sites = unique(configured.concat(defaults));
        if (settings.siteUrl) sites.unshift(trimSlash(settings.siteUrl));
        if (!sites.length) throw new Error(adapter + " 缺少 ext.site/host");
        if (/^https?:/.test(pathOrUrl)) {
            const response = await text(pathOrUrl, siteHeaders(pathOrUrl), adapter + " 页面");
            return {html: response, base: originOf(pathOrUrl)};
        }
        let last = null;
        for (const base of sites) {
            const url = trimSlash(base) + (String(pathOrUrl).startsWith("/") ? pathOrUrl : "/" + pathOrUrl);
            try {
                const html = await text(url, siteHeaders(base), adapter + " 页面");
                if (html) return {html, base: trimSlash(base)};
            } catch (error) { last = error; }
        }
        throw new Error(adapter + " 所有镜像均不可用: " + messageOf(last));
    }

    function webHtmlCards(fetched, kind) {
        const html = fetched.html || fetched;
        const base = fetched.base || "";
        const rows = [];
        const blocks = html.match(/<(?:div|a)\b[^>]*class=["'][^"']*\bmodule-(?:search-item|item|card-item|poster-item)\b[^"']*["'][^>]*>[\s\S]*?(?=<(?:div|a)\b[^>]*class=["'][^"']*\bmodule-(?:search-item|item|card-item|poster-item)\b|$)/gi) || [];
        for (const block of blocks) {
            const href = firstMatch(block, [
                /<a\b[^>]*class=["'][^"']*video-serial[^"']*["'][^>]*href=["']([^"']+)/i,
                /<a\b[^>]*href=["']([^"']*(?:vod\/|voddetail|detail)[^"']*)["']/i,
                /href=["']([^"']+)["']/i,
            ]);
            const name = clean(firstMatch(block, [
                /<a\b[^>]*(?:title|alt)=["']([^"']+)["']/i,
                /class=["'][^"']*module-card-item-title[^"']*["'][^>]*>([\s\S]*?)</i,
                /class=["'][^"']*module-item-titlebox[^"']*["'][^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i,
            ]));
            if (!href || !name || name === "臻彩") continue;
            rows.push({vod_id: absolute(base, href), vod_name: name,
                vod_pic: absolute(base, firstMatch(block, [/<img\b[^>]+(?:data-original|data-src|src)=["']([^"']+)["']/i])),
                vod_remarks: clean(firstMatch(block, [/(?:module-item-text|video-serial|module-item-note)[^>]*>([\s\S]*?)</i]))});
        }
        const direct = extractShareLinks(html).map(directCard);
        return {list: uniqueCards(rows.concat(direct)), page: 1, pagecount: 1, limit: rows.length};
    }

    function webHtmlCovers(fetched) {
        const rows = [];
        const blocks = fetched.html.match(/class=["'][^"']*\bcover\b[^"']*["'][^>]*>[\s\S]*?(?=class=["'][^"']*\bcover\b|$)/gi) || [];
        for (const block of blocks) {
            const href = firstMatch(block, [/<a\b[^>]*href=["']([^"']+)/i]);
            const pic = firstMatch(block, [/<img\b[^>]*(?:src|data-src)=["']([^"']+)/i]);
            const name = clean(firstMatch(block, [/<img\b[^>]*alt=["']([^"']+)/i, /<a\b[^>]*>([\s\S]*?)<\/a>/i]));
            if (href && name) rows.push({vod_id: absolute(fetched.base, href), vod_name: name,
                vod_pic: absolute(fetched.base, pic), vod_remarks: ""});
        }
        return {list: rows, page: 1, pagecount: 1};
    }

    async function detail123Share(url) {
        const link = parseShare(url);
        const rows = [];
        await list123Share(link.id, link.password, "0", rows);
        if (!rows.length) throw new Error("123云盘分享为空、访问码错误或已失效");
        const episodes = rows.filter(isVideoFile).map(row =>
            clean(row.FileName || row.fileName) + "$p123:" + encodeData({
                FileID: row.FileId || row.FileID || row.fileId, FileName: row.FileName || row.fileName,
                Etag: row.Etag || row.etag || "", S3KeyFlag: row.S3KeyFlag || row.S3keyFlag || row.s3KeyFlag || "",
                Size: Number(row.Size || row.size || 0), DownloadUrl: row.DownloadUrl || row.downloadUrl || "",
                ShareKey: link.id,
            }));
        return linksDetailFromEpisodes(link.raw, "123云盘分享", CLOUD_ICONS["123"], "123云盘", episodes);
    }

    async function list123Share(key, password, parent, output) {
        const url = "https://www.123pan.cn/b/api/share/get?limit=100&Page=1&next=-1&orderBy=file_name&orderDirection=asc&parentFileId=" +
            encodeURIComponent(parent) + "&shareKey=" + encodeURIComponent(key) + "&SharePwd=" + encodeURIComponent(password);
        const body = await json(url, {headers: pan123Headers(false)});
        const rows = valueAt(body, "data", "InfoList") || valueAt(body, "data", "list") || [];
        for (const row of rows) {
            if (Number(row.Type) === 1 || row.isFolder === true || row.type === 1) {
                await list123Share(key, password, String(row.FileId || row.fileId || row.id), output);
            } else output.push(row);
        }
    }

    async function detail189Share(url) {
        const link = parseShare(url);
        const headers = tianyiHeaders(false);
        const info = await json("https://cloud.189.cn/api/open/share/getShareInfoByCodeV2.action?shareCode=" +
            encodeURIComponent(link.id), {headers});
        if (Number(info.res_code) !== 0) throw new Error("天翼分享无效: " + (info.res_message || ""));
        const checked = await json("https://cloud.189.cn/api/open/share/checkAccessCode.action?shareCode=" +
            encodeURIComponent(link.id) + "&accessCode=" + encodeURIComponent(link.password), {headers});
        if (Number(checked.res_code) !== 0 || !checked.shareId) throw new Error("天翼分享访问码错误");
        const files = [];
        await list189Share({
            fileId: info.fileId, isFolder: info.isFolder, shareId: checked.shareId, shareMode: info.shareMode,
            accessCode: link.password, headers,
        }, files);
        const episodes = files.filter(item => isVideoName(item.name || item.fileName)).map(item =>
            clean(item.name || item.fileName) + "$p189:" + encodeData({fileId: item.id, shareId: checked.shareId,
                name: item.name || item.fileName}));
        return linksDetailFromEpisodes(link.raw, String(info.fileName || "天翼云盘分享"), CLOUD_ICONS.tianyi, "天翼云盘", episodes);
    }

    async function list189Share(ctx, output) {
        const url = "https://cloud.189.cn/api/open/share/listShareDir.action?pageNum=1&pageSize=100" +
            "&fileId=" + encodeURIComponent(ctx.fileId) + "&shareDirFileId=" + encodeURIComponent(ctx.fileId) +
            "&isFolder=" + Boolean(ctx.isFolder) + "&shareId=" + encodeURIComponent(ctx.shareId) +
            "&shareMode=" + encodeURIComponent(ctx.shareMode) + "&iconOption=5&orderBy=lastOpTime&descending=true" +
            "&accessCode=" + encodeURIComponent(ctx.accessCode);
        const body = await json(url, {headers: ctx.headers});
        const rows = valueAt(body, "fileListAO", "fileList") || body.fileList || [];
        for (const row of rows) {
            if (row.isFolder || row.isFolder === true || row.type === "folder") {
                await list189Share(Object.assign({}, ctx, {
                    fileId: row.id || row.fileId, isFolder: true,
                }), output);
            } else output.push(row);
        }
    }

    async function detailXunleiShare(url) {
        const link = parseShare(url);
        const headers = xunleiHeaders();
        const token = xunleiCaptcha();
        if (token) headers["x-captcha-token"] = token;
        const first = await json("https://api-pan.xunlei.com/drive/v1/share?limit=200&thumbnail_size=SIZE_LARGE" +
            "&share_id=" + encodeURIComponent(link.id) + "&parent_id=&page_token=&pass_code=" +
            encodeURIComponent(link.password), {headers});
        if (first.error || !first.pass_code_token) {
            throw new Error("迅雷分享校验失败；若接口要求验证码，请设置 ENV.XUNLEI_CAPTCHA_TOKEN: " +
                (first.message || first.error && first.error.code || "无口令/分享失效"));
        }
        const rows = [];
        await listXunleiShare(link.id, first.pass_code_token, "", "", rows, headers);
        const episodes = rows.filter(row => isVideoName(row.name)).map(row =>
            clean(row.name) + "$pxl:" + encodeData({shareId: link.id, fileId: row.id, passCode: link.password,
                passToken: first.pass_code_token, name: row.name}));
        return linksDetailFromEpisodes(link.raw, "迅雷云盘分享", CLOUD_ICONS.xunlei, "迅雷云盘", episodes);
    }

    async function listXunleiShare(shareId, passToken, parent, pageToken, output, headers) {
        const path = "https://api-pan.xunlei.com/drive/v1/share/detail?limit=200&thumbnail_size=SIZE_LARGE" +
            "&share_id=" + encodeURIComponent(shareId) + "&parent_id=" + encodeURIComponent(parent) +
            "&page_token=" + encodeURIComponent(pageToken) + "&pass_code_token=" + encodeURIComponent(passToken);
        const body = await json(path, {headers});
        if (body.error) throw new Error("迅雷分享读取失败: " + errorText(body));
        const rows = body.files || [];
        for (const row of rows) {
            if (String(row.kind || "").includes("folder")) {
                await listXunleiShare(shareId, passToken, row.id, "", output, headers);
            } else output.push(row);
        }
        if (body.next_page_token) await listXunleiShare(shareId, passToken, parent, body.next_page_token, output, headers);
    }

    async function detailGuangyaShare(url) {
        const link = parseShare(url);
        const headers = guangyaHeaders();
        const access = await json("https://api.guangyapan.com/userres/v1/get_share_access_token", {
            method: "POST", body: JSON.stringify({shareId: link.id, code: link.password}), headers,
        });
        if (lower(access.msg) !== "success" || !valueAt(access, "data", "accessToken")) {
            throw new Error("光鸭分享访问码错误或分享已失效");
        }
        const rows = [];
        await listGuangyaShare(access.data.accessToken, "", 0, rows, headers);
        const episodes = rows.filter(row => isVideoName(row.fileName)).map(row =>
            clean(row.fileName) + "$pgy:" + encodeData({fileId: row.fileId, gcid: row.gcid || "",
                accessToken: access.data.accessToken, name: row.fileName}));
        return linksDetailFromEpisodes(link.raw, "光鸭云盘分享", CLOUD_ICONS.guangya, "光鸭云盘", episodes);
    }

    async function listGuangyaShare(token, parent, page, output, headers) {
        const body = await json("https://api.guangyapan.com/userres/v1/get_share_page_files_list", {
            method: "POST", headers,
            body: JSON.stringify({accessToken: token, cursor: page, orderBy: 0, pageSize: 50,
                parentId: parent, sortType: 0}),
        });
        if (lower(body.msg) !== "success") throw new Error("光鸭分享读取失败: " + errorText(body));
        const rows = valueAt(body, "data", "list") || [];
        for (const row of rows) {
            if (Number(row.resType) === 2) await listGuangyaShare(token, row.fileId, 0, output, headers);
            else output.push(row);
        }
        if (valueAt(body, "data", "hasMore")) await listGuangyaShare(token, parent, page + 50, output, headers);
    }

    async function own123(tid, pg) {
        requireAuth(pan123Token(), "123云盘", "123_token/pan123_token/123_cookie");
        const url = "https://www.123pan.cn/b/api/file/list/new?driveId=0&limit=100&next=0&orderBy=file_name" +
            "&orderDirection=asc&parentFileId=" + encodeURIComponent(tid) + "&trashed=false&SearchData=&Page=" + pg +
            "&OnlyLookAbnormalFile=0";
        const body = await json(url, {headers: pan123Headers(true)});
        const rows = valueAt(body, "data", "InfoList") || [];
        return fileRows(rows, tid, "123");
    }

    async function own123Detail(id) {
        const decoded = decodeOwn(id, "own123");
        const result = await own123(decoded.parent || "0", 1);
        const rows = result.list.filter(row => row.vod_tag === "file");
        return genericOwnDetail(id, "123云盘文件夹", rows);
    }

    async function ownTianyi(tid, pg) {
        requireAuth(tianyiCookie(), "天翼云盘", "tianyi_cookie");
        const url = "https://cloud.189.cn/api/open/file/listFiles.action?folderId=" + encodeURIComponent(tid) +
            "&fileType=0&mediaType=0&iconOption=5&orderBy=filename&descending=false&pageNum=" + pg + "&pageSize=100";
        const body = await json(url, {headers: tianyiHeaders(true)});
        const data = body.fileListAO || {};
        const folders = (data.folderList || []).map(row => ({
            vod_id: String(row.id), vod_name: clean(row.name), vod_pic: FOLDER_ICON, vod_tag: "folder",
            vod_remarks: "", style: {type: "list"},
        }));
        const files = (data.fileList || []).filter(row => isVideoName(row.name)).map(row => ({
            vod_id: "own189:" + encodeData({parent: tid, fileId: row.id, name: row.name}),
            vod_name: clean(row.name), vod_pic: VIDEO_ICON, vod_tag: "file", vod_remarks: sizeText(row.size),
        }));
        return {list: folders.concat(files), page: pg, pagecount: folders.concat(files).length >= 100 ? pg + 1 : pg};
    }

    async function ownTianyiDetail(id) {
        const value = decodeOwn(id, "own189");
        return fileDetail(id, value.name || "天翼云盘", "own189:" + encodeData(value), "天翼原画");
    }

    async function ownXunlei(tid, pg) {
        requireAuth(xunleiCredential(), "迅雷云盘", "xunlei_token/xunlei_cookie");
        const token = xunleiCaptcha();
        const headers = xunleiHeaders();
        if (token) headers["x-captcha-token"] = token;
        const url = "https://api-pan.xunlei.com/drive/v1/files?space=&thumbnail_size=SIZE_LARGE&limit=200&parent_id=" +
            encodeURIComponent(tid) + "&filters=" + encodeURIComponent(JSON.stringify({trashed: {eq: false}}));
        const body = await json(url, {headers});
        if (body.error) throw new Error("迅雷云盘读取失败: " + errorText(body) +
            "；若提示 captcha 请设置 ENV.XUNLEI_CAPTCHA_TOKEN");
        const folders = [], files = [];
        for (const row of body.files || []) {
            if (String(row.kind || "").includes("folder")) folders.push({
                vod_id: String(row.id), vod_name: clean(row.name), vod_pic: FOLDER_ICON, vod_tag: "folder", vod_remarks: "",
            });
            else if (isVideoName(row.name)) files.push({
                vod_id: "ownxl:" + encodeData({fileId: row.id, name: row.name}),
                vod_name: clean(row.name), vod_pic: VIDEO_ICON, vod_tag: "file", vod_remarks: sizeText(row.size),
            });
        }
        return {list: folders.concat(files), page: pg, pagecount: body.next_page_token ? pg + 1 : pg};
    }

    async function ownXunleiDetail(id) {
        const value = decodeOwn(id, "ownxl");
        return fileDetail(id, value.name || "迅雷云盘", "ownxl:" + encodeData(value), "迅雷原画");
    }

    async function ownGuangya(tid, pg) {
        requireAuth(guangyaCredential(), "光鸭云盘", "guangya_token/guangya_cookie");
        const body = await json("https://api.guangyapan.com/userres/v1/file/get_file_list", {
            method: "POST", body: JSON.stringify({parentId: tid, page: Math.max(0, pg - 1), pageSize: 50,
                orderBy: 3, sortType: 1}), headers: guangyaHeaders(true),
        });
        if (lower(body.msg) !== "success") throw new Error("光鸭云盘读取失败: " + errorText(body));
        const folders = [], files = [];
        for (const row of valueAt(body, "data", "list") || []) {
            if (Number(row.resType) === 2) folders.push({
                vod_id: String(row.fileId), vod_name: clean(row.fileName), vod_pic: FOLDER_ICON, vod_tag: "folder", vod_remarks: "",
            });
            else if (isVideoName(row.fileName)) files.push({
                vod_id: "owngy:" + encodeData({fileId: row.fileId, name: row.fileName}),
                vod_name: clean(row.fileName), vod_pic: VIDEO_ICON, vod_tag: "file", vod_remarks: sizeText(row.fileSize),
            });
        }
        return {list: folders.concat(files), page: pg, pagecount: pg};
    }

    async function ownGuangyaDetail(id) {
        const value = decodeOwn(id, "owngy");
        return fileDetail(id, value.name || "光鸭云盘", "owngy:" + encodeData(value), "光鸭原画");
    }

    async function play123(encoded) {
        const item = decodeData(encoded.slice(5));
        if (item.DownloadUrl) return {parse: 0, url: item.DownloadUrl, header: pan123Headers(false)};
        requireAuth(pan123Token(), "123云盘分享播放", "123_token/pan123_token");
        const body = await json("https://www.share.123pan.cn/api/v2/share/download/info", {
            method: "POST", body: JSON.stringify({
                FileID: Number(item.FileID) || item.FileID, ShareKey: item.ShareKey, Etag: item.Etag,
                S3KeyFlag: item.S3KeyFlag, Size: Number(item.Size || 0),
            }), headers: pan123Headers(true),
        });
        if (Number(body.code) !== 0) throw new Error("123云盘播放失败: " + errorText(body));
        const data = body.data || {};
        const dispatch = (data.dispatchList || [])[0] || {};
        const url = dispatch.prefix && data.downloadPath ? dispatch.prefix + data.downloadPath :
            data.DownloadURL || data.DownloadUrl || "";
        if (!url) throw new Error("123云盘播放接口未返回下载地址");
        return {parse: 0, url, header: pan123Headers(true)};
    }

    async function playOwn123(encoded) {
        const item = decodeData(encoded.slice(7));
        requireAuth(pan123Token(), "123云盘播放", "123_token/pan123_token");
        const body = await json("https://yun.123pan.com/api/file/download_info", {
            method: "POST", body: JSON.stringify({
                FileID: item.FileID || item.fileId, FileName: item.FileName || item.name,
                Etag: item.Etag || "", S3KeyFlag: item.S3KeyFlag || "", Size: item.Size || 0,
            }), headers: pan123Headers(true),
        });
        const url = valueAt(body, "data", "DownloadUrl") || valueAt(body, "data", "DownloadURL") || "";
        if (Number(body.code) !== 0 || !url) throw new Error("123云盘播放失败: " + errorText(body));
        return {parse: 0, url: unwrap123Url(url), header: pan123Headers(true)};
    }

    async function play189(encoded) {
        const item = decodeData(encoded.slice(5));
        if (item.downloadUrl) return {parse: 0, url: item.downloadUrl, header: tianyiHeaders(false)};
        throw new Error("天翼分享播放需要登录签名 Cookie/AccessToken；当前公开分享接口仅支持目录解析，未返回直链");
    }

    async function playOwn189(encoded) {
        const item = decodeData(encoded.slice(7));
        requireAuth(tianyiCookie(), "天翼云盘播放", "tianyi_cookie");
        const direct = credential("tianyi_download_base", "TIANYI_DOWNLOAD_BASE");
        if (direct) return {parse: 0, url: direct.replace("{fileId}", encodeURIComponent(item.fileId)), header: tianyiHeaders(true)};
        throw new Error("天翼网盘下载接口要求登录 AccessToken、Timestamp 与签名；请提供 ext.tianyi_download_base 模板");
    }

    async function playXunlei(encoded) {
        const item = decodeData(encoded.slice(4));
        if (item.webContentLink) return {parse: 0, url: item.webContentLink, header: xunleiHeaders()};
        requireAuth(xunleiCredential(), "迅雷分享播放", "xunlei_token/xunlei_cookie");
        throw new Error("迅雷分享播放需要登录后 restore 文件并轮询任务；公开分享未提供直接播放地址");
    }

    async function playOwnXunlei(encoded) {
        const item = decodeData(encoded.slice(7));
        requireAuth(xunleiCredential(), "迅雷云盘播放", "xunlei_token/xunlei_cookie");
        const headers = xunleiHeaders();
        const captcha = xunleiCaptcha();
        if (captcha) headers["x-captcha-token"] = captcha;
        const body = await json("https://api-pan.xunlei.com/drive/v1/files/" + encodeURIComponent(item.fileId) +
            "?space=&usage=PLAY&thumbnail_size=SIZE_LARGE", {headers});
        if (body.error || !body.web_content_link) throw new Error("迅雷播放失败: " + errorText(body) +
            "；请同时设置 ENV.XUNLEI_CAPTCHA_TOKEN");
        return {parse: 0, url: body.web_content_link, header: headers};
    }

    async function playGuangya(encoded) {
        const item = decodeData(encoded.slice(4));
        if (item.signedURL) return {parse: 0, url: item.signedURL, header: guangyaHeaders()};
        throw new Error("光鸭分享播放需要登录后 restore_share；公开 accessToken 只能列目录，不能签发下载地址");
    }

    async function playOwnGuangya(encoded) {
        const item = decodeData(encoded.slice(7));
        requireAuth(guangyaCredential(), "光鸭云盘播放", "guangya_token/guangya_cookie");
        const body = await json("https://api.guangyapan.com/userres/v1/get_res_download_url", {
            method: "POST", body: JSON.stringify({fileId: item.fileId}), headers: guangyaHeaders(true),
        });
        const url = valueAt(body, "data", "signedURL") || "";
        if (lower(body.msg) !== "success" || !url) throw new Error("光鸭播放失败: " + errorText(body));
        return {parse: 0, url, header: guangyaHeaders(true)};
    }

    function isWebAdapter() {
        return ["Wogg", "PanWebShare", "PanWebShareHJ", "SeedHub", "ShuangXing"].includes(adapter);
    }

    function isSearchAdapter() {
        return ["MiPan", "PanSou", "KuLe", "Baiku", "QuPanSo", "GuiGui", "KKPan", "AiPan", "Yidong4K", "Jike"].includes(adapter);
    }

    function ownRoot(name) {
        return {Pan123: "0", PanTianyi: "-11", PanXunlei: "", PanGuangya: ""}[name] || "";
    }

    function ensure() {
        if (!adapter) throw new Error("pan.js 尚未调用 init(ext)");
    }

    return {init, home, homeVod, category, detail, search, play};
}

async function jikeSearch(word, pg) {
    const body = await json("https://api.uuuka.com/api/search?keyword=" +
        encodeURIComponent(word) + "&page=" + pg + "&limit=20", {
        headers: {"User-Agent": UA},
    });
    if (!body || body.success !== true) return {list: [], page: pg, pagecount: 1};
    const data = body.data || {};
    return {
        page: Number(data.page || pg),
        pagecount: Number(data.total_pages || 1),
        total: Number(data.total || 0),
        list: arrayOf(data.items).map((row) => ({
            vod_id: String(row.source_link || ""),
            vod_name: String(row.title || "").replace(/^《|》.*$/g, ""),
            vod_pic: cloudIcon(String(row.source_link || "")),
            vod_remarks: String(row.update_time || ""),
        })).filter((row) => isPushable(row.vod_id)),
    };
}

async function parseExt(ext) {
    if (ext == null || ext === "") return {};
    if (typeof ext === "object" && !Array.isArray(ext)) return ext;
    const textValue = String(ext).trim();
    if (/^https?:\/\//.test(textValue)) {
        const response = await compatHttp(textValue, {headers: {"User-Agent": UA}, timeout: TIMEOUT, callTimeout: TIMEOUT});
        checkResponse(response, "ext 配置");
        return JSON.parse(bodyText(response.content));
    }
    try { return JSON.parse(textValue); }
    catch (_) { throw new Error("pan.js: ext 必须是 JSON 对象或配置 URL"); }
}

function directCard(link) {
    const provider = providerFromUrl(link);
    return {vod_id: link, vod_name: shareName(link), vod_pic: CLOUD_ICONS[provider === "ali" ? "aliyun" : provider] || "",
        vod_remarks: providerLabel(provider), vod_content: link};
}

function directDetail(link) {
    if (!isPushable(link)) throw new Error("Push: 仅支持 HTTP(S)、magnet/cili 或 file 目标");
    return linksDetail(link, shareName(link), "", [link], {vod_remarks: "网盘推送"});
}

function shareDetail(link) {
    const provider = providerFromUrl(link);
    return linksDetail(link, shareName(link), CLOUD_ICONS[provider === "ali" ? "aliyun" : provider] || "",
        [link], {vod_remarks: providerLabel(provider)});
}

function linksDetail(id, title, pic, links, extra) {
    const values = unique((links || []).map(normalizeShare).filter(isPushable));
    const episodes = values.map((url, index) =>
        (values.length > 1 ? String(title || "网盘资源") + " " + (index + 1) : String(title || "网盘资源")) + "$" + url);
    return linksDetailFromEpisodes(id, title, pic, values.length ? values.map(providerLabel).join("$$$") : "网盘资源", episodes, extra);
}

function linksDetailFromEpisodes(id, title, pic, sources, episodes, extra) {
    return {list: [Object.assign({
        vod_id: String(id || ""), vod_name: clean(title) || "网盘资源", vod_pic: String(pic || ""), vod_remarks: "",
        vod_play_from: Array.isArray(episodes) && episodes.length ? String(sources || "网盘资源") : "",
        vod_play_url: Array.isArray(episodes) ? episodes.join("#") : "", vod_content: Array.isArray(episodes) ? episodes.join("\n") : "",
    }, extra || {})]};
}

function genericOwnDetail(id, title, rows) {
    const episodes = rows.map(row => clean(row.vod_name) + "$" + row.vod_id);
    return linksDetailFromEpisodes(id, title, VIDEO_ICON, "原画", episodes);
}

function fileDetail(id, title, episode, source) {
    return linksDetailFromEpisodes(id, title, VIDEO_ICON, source, [clean(title) + "$" + episode]);
}

function fileRows(rows, parent, kind) {
    const output = [];
    for (const row of rows || []) {
        const name = row.FileName || row.fileName || row.name || "";
        const fileId = String(row.FileId || row.fileId || row.id || "");
        if (Number(row.Type) === 1 || row.isFolder === true) {
            output.push({vod_id: fileId, vod_name: clean(name), vod_pic: FOLDER_ICON, vod_tag: "folder", vod_remarks: ""});
        } else if (isVideoName(name)) {
            const encoded = {
                parent, fileId, FileID: fileId, FileName: name, Etag: row.Etag || row.etag || "",
                S3KeyFlag: row.S3KeyFlag || row.S3keyFlag || "", Size: row.Size || row.size || 0,
            };
            output.push({
                vod_id: kind === "123" ? "own123:" + encodeData(encoded) : fileId,
                vod_name: clean(name), vod_pic: VIDEO_ICON, vod_tag: "file", vod_remarks: sizeText(row.Size || row.size),
            });
        }
    }
    return {list: output, page: 1, pagecount: rows.length >= 100 ? 2 : 1};
}

function searchRow(row, type) {
    return {
        vod_id: String(row.url || ""), vod_name: clean(row.note || row.title || row.name),
        vod_pic: CLOUD_ICONS[type] || CLOUD_ICONS[providerFromUrl(row.url)] || "",
        vod_remarks: clean(row.datetime || row.source || row.updated_at || ""), vod_content: String(row.url || ""),
    };
}

function providerName(type) {
    return ({aliyun: "阿里", quark: "夸克", uc: "UC", baidu: "百度", xunlei: "迅雷",
        guangya: "光鸭", tianyi: "天翼", "123": "123", mobile: "移动"})[type] || type;
}

function providerLabel(provider) {
    return ({ali: "阿里云盘", quark: "夸克网盘", uc: "UC网盘", baidu: "百度网盘", tianyi: "天翼云盘",
        "123": "123云盘", xunlei: "迅雷云盘", guangya: "光鸭云盘", mobile: "移动云盘", HTTP: "直连",
        MAGNET: "磁力"})[provider] || "网盘资源";
}

function cloudIcon(link) {
    const provider = providerFromUrl(String(link || ""));
    return CLOUD_ICONS[provider === "ali" ? "aliyun" : provider] || "";
}

function adapterProvider(name) {
    return ({
        PanAli: "ali", PanQuark: "quark", PanUC: "uc", PanBaidu: "baidu", PanXunlei: "xunlei",
        PanGuangya: "guangya", PanTianyi: "tianyi", Pan123: "123",
    })[name] || "";
}

function providerFromUrl(value) {
    const text = decodeEntities(String(value || "")).toLowerCase();
    if (/aliyundrive|alipan/.test(text)) return "ali";
    if (/quark/.test(text)) return "quark";
    if (/drive\.uc\.cn|uc\.cn/.test(text)) return "uc";
    if (/pan\.baidu\.com|baidu\.com\/s\//.test(text)) return "baidu";
    if (/cloud\.189\./.test(text)) return "tianyi";
    if (/(?:^|\/)123(?:pan|[a-z0-9]*)\./.test(text) || /123pan/.test(text)) return "123";
    if (/xunlei/.test(text)) return "xunlei";
    if (/guangyapan|guangya/.test(text)) return "guangya";
    if (/yun\.139|139\.com|caiyun/.test(text)) return "mobile";
    if (/^magnet:|^cili:/.test(text)) return "MAGNET";
    return /^https?:/.test(text) ? "HTTP" : "";
}

function parseShare(value) {
    const raw = normalizeShare(value);
    let parsed;
    try { parsed = new URL(raw); } catch (_) { throw new Error("网盘分享链接格式错误: " + raw); }
    const path = decodeURIComponent(parsed.pathname);
    const fragment = decodeURIComponent(parsed.hash || "").replace(/^#/, "");
    const query = parsed.searchParams;
    const fragmentQuery = fragment.includes("?") ? new URLSearchParams(fragment.split("?").slice(1).join("?")) : null;
    let id = query.get("shareId") || query.get("linkID") || "";
    const fragmentMatch = fragment.match(/(?:^|\/)t\/([^/?#]+)/i);
    if (!id && fragmentMatch) id = fragmentMatch[1];
    if (!id) {
        const match = path.match(/\/(?:s\/|t\/|share\/|123pan\/)([^/?#]+)/i);
        if (match) id = match[1].replace(/^1/, providerFromUrl(raw) === "baidu" ? "" : "1");
        else id = path.split("/").filter(Boolean).pop() || "";
    }
    return {raw, id, password: firstValue(query.get("pwd"), query.get("password"), query.get("code"),
        fragmentQuery && fragmentQuery.get("pwd"), "")};
}

function extractShareLinks(html) {
    const text = decodeEntities(String(html || "")).replace(/\\\//g, "/");
    const urls = text.match(/https?:\/\/(?:[^\s"'<>\\)]+(?:aliyundrive|alipan|quark|drive\.uc|cloud\.189|123pan|123[a-z0-9]*\.com|baidu|xunlei|guangya)[^\s"'<>\\)]*|(?:www\.alipan\.com|pan\.quark\.cn|drive\.uc\.cn|cloud\.189\.(?:cn|com)|pan\.baidu\.com|pan\.xunlei\.com|www\.guangyapan\.com)[^\s"'<>\\)]*)/gi) || [];
    const attrs = (text.match(/(?:data-link|data-clipboard-text|href)=["']([^"']+)["']/gi) || [])
        .map(value => (value.match(/=["']([^"']+)/) || [])[1] || "");
    return unique(urls.concat(attrs, text.match(/magnet:\?xt=urn:[^\s"'<>\\)]+/gi) || [])
        .map(normalizeShare).filter(isPlayableShare));
}

function isPushable(value) {
    return /^(?:https?:\/\/|magnet:\?|cili:\/\/|file:\/\/)/i.test(stripPrefix(String(value || "").trim()));
}

function isPlayableShare(value) {
    const raw = stripPrefix(String(value || "").trim());
    if (/^magnet:\?/i.test(raw)) return true;
    if (!/^https?:\/\//i.test(raw)) return false;
    try {
        const parsed = new URL(raw);
        const host = parsed.hostname.toLowerCase();
        if (/pan\.quark\.cn$|drive\.uc\.cn$|pan\.baidu\.com$|(?:^|\.)alipan\.com$|(?:^|\.)aliyundrive\.com$|cloud\.189\.(?:cn|com)$|(?:^|\.)123pan\.(?:com|cn)$|pan\.xunlei\.com$|(?:^|\.)guangyapan\.com$/.test(host)) return true;
        return /\.(?:m3u8|mp4|mkv|flv|mov|avi|ts)(?:$|[?#])/i.test(parsed.pathname);
    } catch (_) {
        return false;
    }
}

function normalizeShare(value) {
    let text = decodeEntities(String(value || "").trim()).replace(/^push:\/\//i, "").replace(/^[（(]?提取码[:：]?\s*/i, "");
    text = text.replace(/[),，。；;]+$/, "");
    return text;
}

function stripPrefix(value) {
    return String(value || "").replace(/^action\//, "");
}

function shareName(link) {
    try { return decodeURIComponent(new URL(link).pathname.split("/").filter(Boolean).pop() || "网盘资源"); }
    catch (_) { return "网盘推送"; }
}

function firstId(id) {
    return String(Array.isArray(id) ? id[0] : id || "").split("$$$")[0];
}

function isHttp(value) { return /^https?:\/\//i.test(String(value || "")); }

function isVideoFile(row) { return isVideoName(row.FileName || row.fileName || row.name); }
function isVideoName(name) {
    return /\.(?:mp4|mkv|flv|rmvb|rm|wmv|mov|m3u8|avi|mpg|mpeg|ts|iso)$/i.test(String(name || ""));
}

function tianyiHeaders(auth) {
    const headers = {"Accept": "application/json;charset=UTF-8", "User-Agent": UA, Referer: "https://cloud.189.cn/"};
    const cookie = credential("tianyi_cookie", "TIANYI_COOKIE", "cloud189_cookie");
    if (cookie && auth) headers.Cookie = cookie;
    const token = credential("tianyi_access_token", "TIANYI_ACCESS_TOKEN");
    if (token) headers.accesstoken = token;
    return headers;
}

function tianyiCookie() { return credential("tianyi_cookie", "TIANYI_COOKIE", "cloud189_cookie"); }
function pan123Token() { return credential("pan123_token", "123_token", "123_access_token", "PAN123_TOKEN", "123_TOKEN"); }

function pan123Headers(auth) {
    const headers = {
        Referer: "https://yun.123pan.com/", Origin: "https://yun.123pan.com", platform: "android",
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) openlist-client", "app-version": "3",
        "Content-Type": "application/json",
    };
    const cookie = credential("123_cookie", "PAN123_COOKIE");
    const token = pan123Token();
    if (auth && cookie) headers.Cookie = cookie;
    if (auth && token) headers.Authorization = "Bearer " + token.replace(/^Bearer\s+/i, "");
    return headers;
}

function xunleiHeaders() {
    const headers = {Referer: "https://pan.xunlei.com/", Origin: "https://pan.xunlei.com", "User-Agent": UA,
        Accept: "application/json, text/plain, */*"};
    const cookie = credential("xunlei_cookie", "XUNLEI_COOKIE");
    const token = xunleiCredential();
    if (cookie) headers.Cookie = cookie;
    if (token && !token.includes("=")) headers.Authorization = "Bearer " + token.replace(/^Bearer\s+/i, "");
    return headers;
}

function xunleiCredential() {
    return credential("xunlei_token", "xunlei_access_token", "XUNLEI_TOKEN", "XUNLEI_ACCESS_TOKEN", "xunlei_cookie");
}

function xunleiCaptcha() {
    return credential("xunlei_captcha_token", "XUNLEI_CAPTCHA_TOKEN");
}

function guangyaHeaders(auth) {
    const headers = {"User-Agent": UA, Referer: "https://www.guangyapan.com/", "Content-Type": "application/json"};
    const cookie = credential("guangya_cookie", "GUANGYA_COOKIE");
    const token = credential("guangya_token", "guangya_access_token", "GUANGYA_TOKEN", "GUANGYA_ACCESS_TOKEN");
    if (auth && cookie) headers.Cookie = cookie;
    if (auth && token) headers.Authorization = "Bearer " + token.replace(/^Bearer\s+/i, "");
    return headers;
}

function guangyaCredential() {
    return credential("guangya_token", "guangya_access_token", "GUANGYA_TOKEN", "GUANGYA_ACCESS_TOKEN", "guangya_cookie");
}

function credential(...keys) {
    for (const key of keys) {
        if (key in CURRENT_SETTINGS && CURRENT_SETTINGS[key] != null && CURRENT_SETTINGS[key] !== "") return String(CURRENT_SETTINGS[key]);
        const value = compatEnvGet(key, "");
        if (value != null && value !== "") return String(value);
    }
    return "";
}

let CURRENT_SETTINGS = {};

function requireAuth(value, provider, names) {
    if (!value) throw new Error(provider + " 尚未登录：请提供 " + names + "（ext 或 ENV）");
}

async function json(url, options) {
    const response = await compatHttp(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options || {}));
    checkResponse(response, url);
    try { return JSON.parse(bodyText(response.content)); }
    catch (_) { throw new Error("接口返回的不是 JSON: " + url); }
}

async function text(url, headers, label) {
    const response = await compatHttp(url, {headers, timeout: TIMEOUT, callTimeout: TIMEOUT});
    checkResponse(response, label || url);
    return bodyText(response.content);
}

function checkResponse(response, label) {
    if (!response || response.error) throw new Error(label + " 请求失败: " + (response && response.error || "unknown"));
    const code = Number(response.code || response.status || 200);
    if (code < 200 || code >= 400) throw new Error(label + " HTTP " + code);
}

function bodyText(value) {
    if (value == null) return "";
    if (value instanceof ArrayBuffer) return new TextDecoder("utf-8").decode(new Uint8Array(value));
    return typeof value === "string" ? value : String(JSON.stringify(value));
}

function assertCode(body, label) {
    if (body && Object.prototype.hasOwnProperty.call(body, "code") && Number(body.code) !== 0 &&
        Number(body.code) !== 200) throw new Error(label + " 失败: " + errorText(body));
}

function assertNativeCode(body, label) {
    if (String(body.code) !== "000000") throw new Error(label + " 失败: " + errorText(body));
}

function errorText(value) {
    return String(value && (value.message || value.msg || value.res_message || value.error && value.error.message ||
        value.error && value.error.code) || "接口错误");
}

function aipHeaders() { return {"User-Agent": UA, Referer: "https://www.aipan.me/", Accept: "application/json, text/plain, */*"}; }
function yidongHeaders() {
    return {Origin: "https://vidsite.cloudseekr.com", Accept: "application/json, text/plain, */*",
        "Cache-Control": "no-cache", "User-Agent": UA, Referer: "https://vidsite.cloudseekr.com/vid/app/",
        Pragma: "no-cache", "Content-Type": "application/json; charset=utf-8"};
}
function siteHeaders(base) { return {"User-Agent": UA, Referer: trimSlash(base) + "/"}; }

function cachedCards(value) {
    const list = CURRENT_SETTINGS._cards && CURRENT_SETTINGS._cards[value];
    return Array.isArray(list) ? list : [];
}

function pagedRows(rows, page, limit, total) {
    return {list: rows, page: page || 1, pagecount: limit > 0 ? Math.max(1, Math.ceil(total / limit)) : 1,
        limit, total};
}

function encodeData(value) { return encodeURIComponent(JSON.stringify(value)); }
function decodeData(value) {
    try { return JSON.parse(decodeURIComponent(value)); }
    catch (_) { throw new Error("网盘内部播放标识已损坏"); }
}
function decodeOwn(id, prefix) {
    const value = String(id);
    if (!value.startsWith(prefix + ":")) throw new Error(prefix + " 缺少目录播放标识");
    return decodeData(value.slice(prefix.length + 1));
}

function unwrap123Url(url) {
    if (url.includes("filename")) return url;
    try {
        const parsed = new URL(url);
        const first = String(parsed.search || "").slice(1).split("=", 2)[1] || "";
        if (first) return decodeURIComponent(atob(first));
    } catch (_) {}
    return url;
}

function arrayValue(value) {
    if (Array.isArray(value)) return value;
    return value == null || value === "" ? [] : [String(value)];
}

function arrayOf(value) {
    if (Array.isArray(value)) return value;
    return value == null ? [] : [value];
}

function messageOf(value) {
    if (!value) return "未知错误";
    return String(value.message || value.msg || value.error || value);
}

function uniqueCards(rows) {
    const seen = new Set();
    return rows.filter(row => row && row.vod_id && !seen.has(row.vod_id) && seen.add(row.vod_id));
}

function unique(values) { return [...new Set((values || []).filter(Boolean))]; }
function firstValue(...values) { return values.find(value => value != null && String(value).trim() !== "") || ""; }
function valueAt(value, ...keys) { return keys.reduce((current, key) => current == null ? undefined : current[key], value); }
function firstClass(name) { return WEB_CLASSES[name] && WEB_CLASSES[name][0] && WEB_CLASSES[name][0][0]; }
function pageNumber(value) { const page = Number(value); return Number.isFinite(page) && page > 0 ? Math.floor(page) : 1; }
function trimSlash(value) { return String(value || "").replace(/\/+$/, ""); }
function lower(value) { return String(value || "").trim().toLowerCase(); }
function originOf(value) {
    try { return new URL(value).origin; } catch (_) { return ""; }
}
function absolute(base, path) {
    if (!path) return "";
    try { return new URL(path, ensureSlash(base)).toString(); }
    catch (_) { return String(path); }
}
function ensureSlash(value) { return String(value || "").endsWith("/") ? String(value) : String(value || "") + "/"; }
function clean(value) { return decodeEntities(String(value || "")).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(); }
function decodeEntities(value) {
    return String(value || "").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&nbsp;/gi, " ");
}
function firstMatch(text, patterns) {
    for (const pattern of patterns || []) {
        const match = String(text || "").match(pattern);
        if (match) return match[1] || match[0] || "";
    }
    return "";
}
function sizeText(value) {
    const size = Number(value || 0);
    if (!Number.isFinite(size) || size <= 0) return "";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const index = Math.min(units.length - 1, Math.floor(Math.log(size) / Math.log(1024)));
    return (size / Math.pow(1024, index)).toFixed(index > 1 ? 1 : 0) + units[index];
}
function randomFingerprint() {
    return Math.abs(Math.random() * 1e16).toString(16) + Date.now().toString(16);
}

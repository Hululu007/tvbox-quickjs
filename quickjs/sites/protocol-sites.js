import {compatHttp, compatJson} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const TIMEOUT = 15000;

function createSpider(site) {
    let adapter;

    function init(ext) {
        const parsed = parseExt(ext);
        const selected = String(parsed.key || parsed.adapter || parsed.provider || site && site.key || "");
        const factory = factories[selected];
        if (!factory) throw new Error(`Protocol adapter 不支持 Site.key: ${selected}`);
        adapter = factory(parsed, site || {});
    }

    async function home(filter) {
        ensure();
        return adapter.home ? adapter.home(Boolean(filter)) : {class: [], filters: {}};
    }

    async function homeVod() {
        ensure();
        if (adapter.homeVod) return adapter.homeVod();
        const value = adapter.home ? await adapter.home(false) : {};
        return {list: value.list || []};
    }

    async function category(tid, pg, filter, extend) {
        ensure();
        return adapter.category ?
            adapter.category(String(tid || ""), pageNumber(pg), extend || filter || {}) :
            {list: []};
    }

    async function detail(id) {
        ensure();
        const value = Array.isArray(id) ? id[0] : String(id || "").split("$$$")[0];
        return adapter.detail(String(value));
    }

    async function search(keyword, quick, pg) {
        ensure();
        if (!String(keyword || "").trim()) return {list: []};
        return adapter.search(String(keyword), pageNumber(pg));
    }

    async function play(flag, id, vipFlags) {
        ensure();
        return adapter.play ? adapter.play(String(flag || ""), String(id || ""), vipFlags) :
            {parse: 0, url: String(id || ""), header: {}};
    }

    function ensure() {
        if (!adapter) throw new Error("爬虫未初始化");
    }

    return {init, home, homeVod, category, detail, search, play};
}

const factories = {
    t4cheese: createT4,
    t4light: createT4,
    rebang: createAppTT,
    "sixv-current": createSixV,
    "dm84-current": createDm84,
    xpath: createXPathPlaceholder,
};

function createT4(options, site) {
    let siteUrl = "";
    let origin = "";
    let cookie = "";
    let type = 4;
    let playUrl = "";
    let playFromName = {};
    let categories = [];
    let removeCategories = [];
    let searchMode = "";
    let picDns = false;

    function configure(ext) {
        if (typeof ext === "string") {
            siteUrl = trimSlash(decodeExt(ext));
            return;
        }
        type = Number(ext.type || 4);
        siteUrl = trimSlash(String(ext.siteUrl || ext.url || ext.host || ""));
        playUrl = String(ext.playUrl || "");
        picDns = Boolean(ext.picDns);
        if (picDns) throw new Error("T4 picDns 依赖 Android ProxyOrigin 内部地址，QuickJS 无法生成该原生占位协议");
        categories = stringArray(ext.categories);
        removeCategories = stringArray(ext.rmCategories);
        searchMode = String(ext.searchMode || "index.php/vod/search/page/%s/wd/%s.html");
        playFromName = parsePairs(ext.playFromName);
        origin = originOf(siteUrl);
        cookie = String(ext.cookie || site.cookie || "");
        if (!siteUrl) throw new Error("T4 ext 缺少 siteUrl");
    }
    if (options && typeof options === "object") configure(options);
    else throw new Error("T4 ext 必须是 URL 或对象");

    async function home() {
        const params = type === 4 ? {filter: "true"} : {};
        const result = await t4Get(params);
        const rows = [];
        for (const item of result.class || []) {
            const name = String(item.type_name || "");
            if (blockedClass(name) || (categories.length && !categories.includes(name))) continue;
            rows.push(item);
        }
        const answer = {class: rows};
        if (Array.isArray(result.list)) answer.list = t4Cards(result.list);
        if (result.filters) answer.filters = result.filters;
        if (type === 1 && !(answer.list && answer.list.length)) {
            const detail = await t4Get({ac: "detail"});
            if (Array.isArray(detail.list)) answer.list = t4Cards(detail.list);
        }
        return answer;
    }

    async function category(tid, pg) {
        const result = await t4Get({ac: "detail", t: tid, pg: String(pg)});
        return {
            page: pg,
            pagecount: 2147483647,
            limit: 90,
            total: 2147483647,
            list: t4Cards(result.list || []),
        };
    }

    async function detail(id) {
        const result = await t4Get({ac: "detail", ids: id});
        const list = (result.list || []).map((vod) => {
            const value = Object.assign({}, vod);
            value.vod_id = String(value.vod_id == null ? id : value.vod_id);
            value.vod_pic = picture(value.vod_pic);
            if (value.vod_blurb) value.vod_content = String(value.vod_blurb) + String(value.vod_content || "");
            repairPlayFields(value);
            if (playFromName && value.vod_play_from) {
                value.vod_play_from = String(value.vod_play_from).split("$$$").map((name) =>
                    playFromName[name] || name).join("$$$");
            }
            return value;
        });
        return Object.assign({}, result, {list});
    }

    async function search(keyword, pg) {
        if (/^https?:\/\//i.test(searchMode)) {
            const url = formatSearch(searchMode, pg, encodeURIComponent(keyword));
            const html = await text(url, {headers: t4Headers()});
            return searchHtml(html, keyword);
        }
        const result = await t4Get({ac: "detail", wd: keyword, pg: String(pg)});
        return {list: t4Cards((result.list || []).filter((row) =>
            String(row.vod_name || "").includes(keyword) &&
            !blockedVod(row)))};
    }

    async function play(flag, id) {
        if (/\.m3u8(?:[?#]|$)/i.test(id)) {
            return directPlay(id);
        }
        if (/^https?:\/\//i.test(id)) return directPlay(id);
        if (type === 4) {
            const result = await t4Get({play: id, flag: playFromName[flag] || flag});
            if (!result.url) throw new Error("T4 播放接口未返回 url");
            return result;
        }
        const url = playUrl ? playUrl + id : id;
        if (!/^https?:\/\//i.test(url)) throw new Error("T4 非 type=4 播放需要 playUrl 或绝对地址");
        if (playUrl) {
            const result = await json(url, {headers: t4Headers()});
            if (!result.url) throw new Error("T4 playUrl 未返回 url");
            return result;
        }
        return directPlay(url);
    }

    async function t4Get(params) {
        const url = appendQuery(siteUrl, params);
        const result = await json(url, {headers: t4Headers()});
        if (!result || typeof result !== "object") throw new Error("T4 API 返回格式错误");
        return result;
    }

    function t4Headers() {
        const headers = {"User-Agent": UA};
        if (cookie) headers.Cookie = cookie;
        if (origin) headers.Referer = origin + "/";
        return headers;
    }

    function t4Cards(rows) {
        return (rows || []).filter((row) => !blockedVod(row)).map((row) => {
            const value = Object.assign({}, row);
            value.vod_pic = picture(value.vod_pic);
            return value;
        });
    }

    function picture(value) {
        return absolute(siteUrl, String(value || ""));
    }

    function blockedClass(name) {
        const deny = ["伦理", "三级", "福利", "写真", "色情", "午夜", "性"];
        return deny.some((word) => name.includes(word)) || removeCategories.includes(name);
    }

    function blockedVod(row) {
        return blockedClass(String(row.vod_class || ""));
    }

    async function searchHtml(html, keyword) {
        const parsed = htmlQuery(html, {queries: {links: {
            selector: "a[href*='index.php/vod/detail']",
            all: true,
            fields: {id: {attribute: "href"}, name: {}},
        }}});
        const ids = (parsed.links || []).filter((row) =>
            String(row.name || "").includes(keyword)).map((row) => {
            const match = String(row.id || "").match(/id\/(.*?)[.]html/);
            return match && match[1];
        }).filter(Boolean);
        if (!ids.length) return {list: []};
        return {list: t4Cards((await t4Get({ac: "detail", ids: ids.join(",")})).list || [])};
    }

    return {home, category, detail, search, play,
        homeVod: async () => ({list: (await home()).list || []})};
}

function createAppTT(options, site) {
    const base = trimSlash(String(options.siteUrl || options.url || options.host || ""));
    if (!base) throw new Error("AppTT ext 缺少 API 根地址");
    const appSecret = "7gp0bnd2sr85ydii2j32pcypscoc4w6c7g5spl";
    const headers = {"User-Agent": "okhttp-okgo/jeasonlzy"};
    let parsers = {};
    let fallbackFlag = "";

    async function home() {
        const result = unwrap(await postEndpoint("/v3/type/top_type", {}));
        return {class: (result.list || result || []).map((row) => ({
            type_id: String(row.type_id), type_name: String(row.type_name || ""),
        }))};
    }

    async function homeVod() {
        const result = unwrap(await postEndpoint("/v3/type/tj_vod", {}));
        const groups = result.type_vod || result.list || [];
        const list = [];
        for (const group of groups) {
            for (const row of group.vod || group.list || []) list.push(appCard(row));
        }
        return {list};
    }

    async function category(tid, pg) {
        const result = unwrap(await postEndpoint("/v3/home/type_search", {
            type_id: tid, page: String(pg), limit: "12",
        }));
        return {page: pg, pagecount: 999, limit: 20, total: 2147483647,
            list: (result.list || []).map(appCard)};
    }

    async function detail(id) {
        parsers = {};
        const value = unwrap(await postEndpoint("/v3/home/vod_details", {vod_id: id}));
        const content = clean(String(value.vod_content || "")
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"'));
        const from = [];
        const urls = [];
        for (const source of value.vod_play_list || []) {
            const flag = String(source.flag || "");
            const episodes = (source.urls || []).map((episode) =>
                `${clean(episode.name)}$${episode.url}`);
            if (!episodes.length) continue;
            from.push(flag);
            urls.push(episodes.join("#"));
            if (!parsers[flag] && source.parse_urls && source.parse_urls.length) {
                parsers[flag] = {url: String(source.parse_urls[0])};
            }
        }
        if (from.length) fallbackFlag = from[0];
        return {list: [{
            vod_id: String(id),
            vod_name: String(value.vod_name || ""),
            vod_pic: String(value.vod_pic || value.vod_pic_thumb || ""),
            vod_director: String(value.vod_director || ""),
            vod_actor: String(value.vod_actor || ""),
            vod_remarks: String(value.vod_remarks || ""),
            vod_area: String(value.vod_area || ""),
            vod_year: String(value.vod_year || ""),
            vod_content: content,
            vod_play_from: from.join("$$$"),
            vod_play_url: urls.join("$$$"),
        }]};
    }

    async function search(keyword) {
        const result = unwrap(await postEndpoint("/v3/home/search", {keyword}));
        return {list: (result.list || result || []).filter((row) =>
            String(row.vod_name || "").includes(keyword)).map(appCard)};
    }

    async function play(flag, id) {
        if (/m3u8/i.test(id)) return directPlay(id);
        if (!/^https?:\/\//i.test(id)) {
            const selected = parsers[flag] || parsers[fallbackFlag];
            if (!selected || !selected.url) throw new Error("AppTT 播放源缺少 parse_urls（需先调用 detail）");
            id = selected.url + id;
        }
        const response = await json(id, {headers: {...headers}});
        const value = unwrap(response);
        if (value && value.url) {
            return {parse: 0, url: String(value.url), playUrl: "", danmaku: String(value.danmaku || ""), header: headers};
        }
        if (typeof response.url === "string") return response;
        throw new Error("AppTT 解析接口未返回 url");
    }

    async function postEndpoint(path, fields) {
        const stamp = String(Math.floor(Date.now() / 1000));
        const data = Object.assign({
            sign: md5(appSecret + stamp),
            timestamp: stamp,
        }, fields || {});
        const response = await http(base + path, {
            method: "POST",
            data,
            postType: "form",
            headers,
        });
        assertHttp(response, "AppTT " + path);
        return parseJson(response.content, "AppTT " + path);
    }

    function appCard(row) {
        return {
            vod_id: String(row.vod_id || ""),
            vod_name: String(row.vod_name || ""),
            vod_pic: String(row.vod_pic || row.vod_pic_thumb || ""),
            vod_remarks: String(row.vod_remarks || ""),
        };
    }

    return {home, homeVod, category, detail, search, play};
}

function createSixV(options) {
    const host = trimSlash(String(options.siteUrl || options.url || "https://www.xb6v.com"));
    const headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/80.0.3987.163 Safari/537.36",
        Referer: host + "/",
    };
    const classes = [
        ["dianshiju/guoju", "国剧"], ["dianshiju/rihanju", "日韩剧"],
        ["dianshiju/oumeiju", "欧美剧"], ["xijupian", "喜剧片"],
        ["dongzuopian", "动作片"], ["aiqingpian", "爱情片"],
        ["kehuanpian", "科幻片"], ["kongbupian", "恐怖片"],
        ["juqingpian", "剧情片"], ["zhanzhengpian", "战争片"],
        ["jilupian", "纪录片"], ["donghuapian", "动画片"],
    ];

    function home() {
        return {class: classes.map(([type_id, type_name]) => ({type_id, type_name}))};
    }

    async function category(tid, pg) {
        return list(`${host}/${tid}${pg > 1 ? "/index_" + pg + ".html" : ""}`);
    }

    async function detail(id) {
        const html = await text(absolute(host, id), {headers});
        const parsed = htmlQuery(html, {queries: {
            title: {selector: ".article_container > h1"},
            picture: {selector: "#post_content img", attribute: "src"},
            contexts: {selector: ".context", all: true},
            contents: {selector: "#post_content", all: true, fields: {
                links: {selector: "table a", all: true, fields: {
                    name: {}, href: {attribute: "href"},
                }},
            }},
        }});
        const magnetGroups = (parsed.contents || []).map((content) =>
            (content.links || []).filter((link) =>
                String(link.href || "").startsWith("magnet")).map((link) =>
                clean(link.name) + "$" + link.href)).filter((items) => items.length);
        const inline = [];
        for (const match of html.matchAll(/(?:href=["'])?(magnet:\?[^"' \t\r\n<>]+)[^"'<>]*/gi)) {
            const value = match[1].replace(/&amp;/g, "&");
            if (!inline.some((item) => item.url === value)) {
                const dn = (value.match(/[?&]dn=([^&]+)/i) || [])[1] || "";
                let name = "磁力";
                try { name = dn ? decodeURIComponent(dn) : name; } catch (_) {}
                inline.push({name, url: value});
            }
        }
        if (!magnetGroups.length && inline.length) {
            magnetGroups.push(inline.map((item) => clean(item.name) + "$" + item.url));
        }
        const raw = (parsed.contexts || []).join("\n");
        return {list: [{
            vod_id: id,
            vod_name: clean(parsed.title),
            vod_pic: absolute(host, parsed.picture),
            type_name: metadata(raw, "类　　别"),
            vod_year: metadata(raw, "年　　代"),
            vod_area: metadata(raw, "产　　地"),
            vod_remarks: metadata(raw, "上映日期"),
            vod_actor: multilineMetadata(raw, "演　　员") || multilineMetadata(raw, "主　　演"),
            vod_director: multilineMetadata(raw, "导　　演"),
            vod_content: clean(raw.match(/◎简　　介([\s\S]*?)(?:<hr>|$)/i) ? RegExp.$1 : raw),
            vod_play_from: magnetGroups.length ? "此磁力源是边下载边播，内存小的慎用" : "",
            vod_play_url: magnetGroups.map((items) => items.join("#")).join("$$$"),
        }]};
    }

    async function search(keyword) {
        const response = await http(host + "/e/search/11index.php", {
            method: "POST",
            data: {
                show: "title", tempid: "1", tbname: "article", mid: "1",
                dopost: "search", submit: "", keyboard: keyword,
            },
            postType: "form",
            headers: Object.assign({Origin: host}, headers),
        });
        assertHttp(response, "6V 搜索");
        return {list: cards(response.content)};
    }

    async function list(url) {
        return {pagecount: 999, list: cards(await text(url, {headers}))};
    }

    function cards(html) {
        const result = htmlQuery(html, {queries: {cards: {
            selector: "#post_container .post_hover", all: true, fields: {
                href: {selector: "[class='zoom']", attribute: "href"},
                title: {selector: "[class='zoom']", attribute: "title"},
                pic: {selector: "[class='zoom'] img", attribute: "src"},
                remark: {selector: "[rel='category tag']"},
            },
        }}});
        return (result.cards || []).filter((row) => row.href && row.title).map((row) => ({
            vod_id: row.href,
            vod_name: clean(row.title),
            vod_pic: absolute(host, row.pic),
            vod_remarks: clean(row.remark),
        }));
    }

    return {home, category, detail, search,
        play: async (flag, id) => ({parse: 0, url: id, header: headers})};
}

function createDm84(options) {
    const host = trimSlash(String(options.siteUrl || options.url || "http://dmbus.cc"));
    const parseHost = "https://hhjx.hhplayer.com/api/parse";
    const headers = {
        "User-Agent": "Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    };

    async function home() {
        const html = await text(host, {headers});
        const parsed = htmlQuery(html, {queries: {
            classes: {selector: "ul.nav_row > li > a", all: true, fields: {href: {attribute: "href"}, name: {}}},
            videos: dmQuery(),
        }});
        const classes = (parsed.classes || []).filter((row) => row.href && String(row.href).startsWith("/list"))
            .map((row) => ({type_id: String(row.href).split("-")[1].slice(0, 1), type_name: clean(row.name).slice(0, 2)}));
        return {class: classes, filters: await loadFilters(classes), list: dmCards(parsed.videos)};
    }

    async function category(tid, pg, extend) {
        const url = `${host}/show-${encodeURIComponent(tid)}--${extend.by || "time"}-` +
            `${encodeURIComponent(extend.type || "")}--${encodeURIComponent(extend.year || "")}-${pg}.html`;
        return list(url);
    }

    async function detail(id) {
        const html = await text(`${host}/v/${id}`, {headers});
        const parsed = htmlQuery(html, {queries: {
            title: {selector: "h1.v_title"},
            remark: {selector: "p.v_desc > span.desc"},
            pic: {selector: "meta[property='og:image']", attribute: "content"},
            area: {selector: "meta[name='og:video:area']", attribute: "content"},
            type: {selector: "meta[name='og:video:class']", attribute: "content"},
            actor: {selector: "meta[name='og:video:actor']", attribute: "content"},
            content: {selector: "meta[property='og:description']", attribute: "content"},
            year: {selector: "meta[name='og:video:release_date']", attribute: "content"},
            director: {selector: "meta[name='og:video:director']", attribute: "content"},
            tabs: {selector: "ul.tab_control > li", all: true},
            lists: {selector: "ul.play_list", all: true, fields: {
                episodes: {selector: "a", all: true, fields: {name: {}, href: {attribute: "href"}}},
            }},
        }});
        const groups = (parsed.lists || []).map((list, index) => ({
            name: clean((parsed.tabs || [])[index] || `线路${index + 1}`),
            items: list.episodes || [],
        })).filter((group) => group.items.length);
        return {list: [{
            vod_id: id, vod_name: clean(parsed.title), vod_pic: absolute(host, parsed.pic),
            vod_remarks: clean(parsed.remark), vod_area: clean(parsed.area),
            type_name: clean(parsed.type), vod_actor: clean(parsed.actor),
            vod_content: clean(parsed.content), vod_year: clean(parsed.year),
            vod_director: clean(parsed.director),
            vod_play_from: groups.map((group) => group.name).join("$$$"),
            vod_play_url: groups.map((group) => group.items.map((item) =>
                clean(item.name) + "$" + item.href).join("#")).join("$$$"),
        }]};
    }

    async function search(keyword) {
        return list(`${host}/s----------.html?wd=${encodeURIComponent(keyword)}`);
    }

    async function play(flag, id) {
        const page = /^https?:\/\//i.test(id) ? id : trimSlash(host) + (String(id).startsWith("/") ? id : "/" + id);
        return {parse: 1, jx: 0, url: page, header: withOrigin(headers, page)};
    }

    async function resolveBootstrap(html) {
        const scripts = scriptBodies(html);
        for (const script of scripts) {
            const trimmed = script.trim();
            if (!trimmed.startsWith("window.__HHJX_BOOTSTRAP__") && !trimmed.startsWith("var player_")) continue;
            const first = trimmed.indexOf("{");
            const last = trimmed.lastIndexOf("}");
            if (first < 0 || last <= first) continue;
            let data;
            try { data = JSON.parse(trimmed.slice(first, last + 1)); }
            catch (error) { continue; }
            const response = await http(parseHost, {
                method: "POST",
                postType: "json",
                data: {url: data.url || "", t: Number(data.t || 0), key: data.key || "", client_fallback: false},
                headers: withOrigin(headers, "https://hhjx.hhplayer.com"),
            });
            assertHttp(response, "Dm84 HHJX");
            const parsed = parseJson(response.content, "Dm84 HHJX");
            if (parsed.url) return parsed.url;
        }
        return "";
    }

    async function loadFilters(classes) {
        const filters = {};
        for (const row of classes) {
            const html = await text(`${host}/list-${row.type_id}.html`, {headers});
            const parsed = htmlQuery(html, {queries: {blocks: {
                selector: "ul.list_filter > li > div", all: true, fields: {
                    values: {selector: "a", all: true},
                },
            }}});
            const blocks = parsed.blocks || [];
            filters[row.type_id] = [
                filter("类型", "type", blocks[0] && blocks[0].values),
                filter("时间", "year", blocks[1] && blocks[1].values),
                sortFilter(blocks[2] && blocks[2].values),
            ];
        }
        return filters;
    }

    async function list(url) {
        const parsed = htmlQuery(await text(url, {headers}), {queries: {videos: dmQuery()}});
        return {list: dmCards(parsed.videos)};
    }

    return {home, category, detail, search, play,
        homeVod: async () => ({list: (await home()).list || []})};
}

function createXPathPlaceholder() {
    const gap = "XPath/csp_XPathGuard: cc warning/placeholder source; no XPath runtime/config protocol exists in current-jadx";
    const fail = () => { throw new Error(gap); };
    return {
        home: fail, homeVod: fail, category: fail,
        detail: fail, search: fail, play: fail,
    };
}

function dmQuery() {
    return {selector: "div.item", all: true, fields: {
        href: {selector: "a.title", attribute: "href"},
        title: {selector: "a.title"},
        pic: {selector: "a.cover", attribute: "data-bg"},
        remark: {selector: "span.desc"},
    }};
}

function dmCards(rows) {
    return (rows || []).filter((row) => row.href && row.title).map((row) => ({
        vod_id: String(row.href).split("/").filter(Boolean).pop(),
        vod_name: clean(row.title),
        vod_pic: String(row.pic || ""),
        vod_remarks: clean(row.remark),
    }));
}

function filter(name, key, values) {
    const items = (values || []).filter(Boolean).map((value) => ({
        n: String(value).replace(/^按/, ""), v: String(value).replace(/^按/, ""),
    }));
    return {name, key, init: "", value: items};
}

function sortFilter(values) {
    const values2 = (values || []).filter(Boolean).map((value) => ({
        n: String(value).replace(/^按/, ""),
        v: String(value).replace("按时间", "time").replace("按人气", "hits").replace("按评分", "score"),
    }));
    return {name: "排序", key: "by", init: "time", value: values2};
}

function repairPlayFields(vod) {
    const from = String(vod.vod_play_from || "");
    const urls = String(vod.vod_play_url || "");
    if (!from || !urls) return;
    const fromParts = from.split("$$$");
    const urlParts = urls.split("$$$");
    if (fromParts.length === urlParts.length) return;
    if (fromParts.length === 1) {
        vod.vod_play_url = urlParts.join("$$$");
        return;
    }
    if (urlParts.length === 1) vod.vod_play_from = fromParts.join(",");
}

function parsePairs(value) {
    const result = {};
    for (const pair of String(value || "").split("&")) {
        const index = pair.indexOf("=");
        if (index > 0 && index < pair.length - 1) result[trim(pair.slice(0, index))] = trim(pair.slice(index + 1));
    }
    return result;
}

function stringArray(value) {
    if (Array.isArray(value)) return value.map(String);
    return value == null ? [] : String(value).split(",").filter(Boolean);
}

function decodeExt(value) {
    const input = String(value || "").trim();
    if (!input) throw new Error("Site.ext 为空");
    if (/^https?:\/\//i.test(input)) return input;
    if (input.startsWith("{")) return input;
    throw new Error("T4/AppTT 加密 ext 依赖 HideUtils native 解密；当前 QuickJS 无对应协议可独立复现");
}

function parseExt(ext) {
    if (ext && typeof ext === "object" && !Array.isArray(ext)) return ext;
    const value = String(ext || "").trim();
    if (!value) return {};
    if (value.startsWith("{")) {
        const parsed = parseJson(value, "Site.ext");
        if (!parsed || Array.isArray(parsed) || typeof parsed !== "object") throw new Error("Site.ext 必须是对象");
        return parsed;
    }
    return {siteUrl: decodeExt(value)};
}

function unwrap(value) {
    if (!value) throw new Error("API 返回空响应");
    if (value.data && typeof value.data === "object") return value.data;
    return value;
}

function iframeSource(html) {
    const parsed = htmlQuery(String(html || ""), {queries: {
        iframe: {selector: "iframe", fields: {src: {attribute: "src"}}},
    }});
    return parsed.iframe && parsed.iframe.src || "";
}

function scriptBodies(html) {
    const result = [];
    const expression = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
    let match;
    while ((match = expression.exec(String(html || "")))) result.push(match[1]);
    return result;
}

function withOrigin(source, origin) {
    return Object.assign({}, source, {origin});
}

function metadata(text, label) {
    const match = String(text || "").match(new RegExp("◎" + label + "　([^<\\n]*)"));
    return clean(match ? match[1] : "");
}

function multilineMetadata(text, label) {
    const match = String(text || "").match(new RegExp("◎" + label + "　([\\s\\S]*?)(?:</p>|<br>)"));
    return clean(match ? match[1] : "").replace(/\s+/g, ",");
}

function formatSearch(pattern, pg, keyword) {
    const values = [String(pg), keyword];
    let index = 0;
    return String(pattern).replace(/%s/g, () => values[index++] || "");
}

function directPlay(url) {
    return {parse: 0, jx: 0, url: String(url), header: {"User-Agent": UA}};
}

async function text(url, options) {
    const response = await http(url, options);
    assertHttp(response, url);
    return String(response.content || "");
}

async function json(url, options) {
    const response = await http(url, options);
    assertHttp(response, url);
    return parseJson(response.content, url);
}

async function http(url, options) {
    const value = await compatHttp(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options || {}));
    return value;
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

function appendQuery(url, params) {
    const parts = [];
    for (const key of Object.keys(params || {})) {
        if (params[key] !== undefined && params[key] !== null) {
            parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(params[key]));
        }
    }
    if (!parts.length) return url;
    return url + (url.includes("?") ? "&" : "?") + parts.join("&");
}

function absolute(base, value) {
    if (!value) return "";
    if (/^(?:https?:|magnet:|data:)/i.test(value)) return value;
    if (String(value).startsWith("//")) return (base.startsWith("https:") ? "https:" : "http:") + value;
    const origin = originOf(base);
    return (origin || trimSlash(base)) + (String(value).startsWith("/") ? value : "/" + value);
}

function originOf(url) {
    const match = String(url || "").match(/^https?:\/\/[^/]+/i);
    return match ? match[0] : "";
}

function trimSlash(value) {
    return String(value || "").replace(/\/+$/, "");
}

function trim(value) {
    return String(value || "").trim();
}

function pageNumber(pg) {
    return Math.max(1, Number(pg) || 1);
}

function clean(value) {
    return String(value || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&").replace(/middot;/g, "・").replace(/\s+/g, " ").trim();
}

function md5(input) {
    const bytes = [];
    for (let i = 0; i < input.length; i++) {
        const code = input.charCodeAt(i);
        if (code < 128) bytes.push(code);
        else if (code < 2048) bytes.push((code >> 6) | 192, (code & 63) | 128);
        else bytes.push((code >> 12) | 224, ((code >> 6) & 63) | 128, (code & 63) | 128);
    }
    const length = bytes.length;
    bytes.push(128);
    while (bytes.length % 64 !== 56) bytes.push(0);
    const bits = length * 8;
    for (let i = 0; i < 8; i++) bytes.push(Math.floor(bits / Math.pow(2, i * 8)) & 255);
    const shifts = [
        7,12,17,22, 7,12,17,22, 7,12,17,22, 7,12,17,22,
        5,9,14,20, 5,9,14,20, 5,9,14,20, 5,9,14,20,
        4,11,16,23, 4,11,16,23, 4,11,16,23, 4,11,16,23,
        6,10,15,21, 6,10,15,21, 6,10,15,21, 6,10,15,21,
    ];
    const constants = [];
    for (let i = 0; i < 64; i++) constants[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
    let a = 1732584193, b = -271733879, c = -1732584194, d = 271733878;
    for (let offset = 0; offset < bytes.length; offset += 64) {
        const words = [];
        for (let i = 0; i < 16; i++) {
            words[i] = bytes[offset + i * 4] | (bytes[offset + i * 4 + 1] << 8) |
                (bytes[offset + i * 4 + 2] << 16) | (bytes[offset + i * 4 + 3] << 24);
        }
        let aa = a, bb = b, cc = c, dd = d;
        for (let i = 0; i < 64; i++) {
            let f, g;
            if (i < 16) { f = (bb & cc) | (~bb & dd); g = i; }
            else if (i < 32) { f = (dd & bb) | (~dd & cc); g = (5 * i + 1) % 16; }
            else if (i < 48) { f = bb ^ cc ^ dd; g = (3 * i + 5) % 16; }
            else { f = cc ^ (bb | ~dd); g = (7 * i) % 16; }
            const oldD = dd;
            dd = cc;
            cc = bb;
            const rotate = shifts[i];
            const sum = (aa + f + constants[i] + words[g]) | 0;
            bb = (bb + ((sum << rotate) | (sum >>> (32 - rotate)))) | 0;
            aa = oldD;
        }
        a = (a + aa) | 0; b = (b + bb) | 0; c = (c + cc) | 0; d = (d + dd) | 0;
    }
    const out = [];
    for (const number of [a, b, c, d]) {
        for (let i = 0; i < 4; i++) out.push(((number >>> (i * 8)) & 255).toString(16).padStart(2, "0"));
    }
    return out.join("");
}

export default createSpider;

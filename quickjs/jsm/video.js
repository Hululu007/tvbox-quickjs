import {compatHttp, compatJson} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const SHARE = /https?:\/\/(?:pan\.quark\.cn\/s\/|drive\.uc\.cn\/s\/|pan\.baidu\.com\/(?:s\/1|share\/init|s\/)|pan\.xunlei\.com\/s\/)[^\s"'<>]+/g;

export default function createSpider(site) {
    let adapter, settings = {};
    async function init(ext) {
        settings = await parseSettings(ext == null || ext === "" ? site && site.ext : ext);
        const key = normalizeKey(settings.adapter || settings.provider || settings.key || site && site.key);
        const make = adapters[key] || aliases[key];
        if (!make) throw new Error(`video.js 不支持 Site.ext.adapter: ${key || "(空)"}`);
        adapter = await make(settings, site || {});
        return "";
    }
    return {
        init,
        async home(filter) { ensure(); return call(adapter.home, filter, {class: [], filters: {}, list: []}); },
        async homeVod() {
            ensure();
            if (adapter.homeVod) return adapter.homeVod();
            const value = adapter.home ? await adapter.home(false) : {};
            return {list: value.list || []};
        },
        async category(tid, pg, filter, extend) {
            ensure();
            if (!adapter.category) return {list: []};
            return adapter.category(String(tid || ""), page(pg), extend || filter || {});
        },
        async detail(id) {
            ensure();
            const value = Array.isArray(id) ? id[0] : String(id || "");
            return adapter.detail(adapter.keepComposite ? String(value || "") : String(value || "").split("$$$")[0]);
        },
        async search(keyword, quick, pg) {
            ensure();
            if (!String(keyword || "").trim()) return {list: []};
            return adapter.search ? adapter.search(String(keyword), page(pg), Boolean(quick)) : {list: []};
        },
        async play(flag, id, vipFlags) {
            ensure();
            if (adapter.play) return adapter.play(String(flag || ""), String(id || ""), vipFlags || []);
            return player(String(id || ""));
        },
    };
    function ensure() {
        if (!adapter) throw new Error("video.js 尚未 init");
    }
}

async function call(fn, filter, fallback) {
    return fn ? fn(Boolean(filter)) : fallback;
}

const aliases = {
    "4kz": createC4K,
    "4kzhinan": createC4K,
    c4k: createC4K,
    "c4kzhinan": createC4K,
    hdmoli: createHDmoli,
    pomo: createPomo,
    "new6v": createNew6v,
    banyundao: createBanYunDao,
    panyun: createBanYunDao,
    dianyingg: createDianYingG,
    dyg: createDianYingG,
    libvio: createLibvio,
    ikanbot: createIkanbot,
    web1905: createWeb1905,
    "1905": createWeb1905,
    duboku: createDuboku,
    xbpq: createXBPQ,
    fyyy: createFyyy,
    meijumi: createMeijuMi,
    xunlei8: createXunlei8,
};

const adapters = aliases;

function createC4K(options) {
    return createPanHtml({
        options,
        classes: [["/books/zuixin", "最新"], ["/books/top250", "TOP250"], ["/books/juji", "剧集"], ["/books/dianying", "电影"]],
        list: ".posts-item.book-item.d-flex.style-book-v",
        cardLink: "div.item-header > div > a",
        cardTitle: "div.item-body.flex-fill > h3 > a",
        cardPic: "div.item-header > div > a > img",
        picAttr: "data-src",
        cardNote: "div.item-body.flex-fill > div",
        categoryPath: (tid, pg) => hostPath(tid) + "/page/" + pg,
        searchPath: (key, pg) => "/page/" + pg + "?post_type=book&s=" + encodeURIComponent(key),
        search: async (host, key) => {
            const target = host + "?post_type=book&s=" + encodeURIComponent(key);
            return htmlWithRetry(target, {headers: webHeaders(host)}, 3, 1200);
        },
        detail: {
            title: "div.d-flex.flex-wrap.mb-4 > div.site-name-box.flex-fill.mb-3 > h1",
            pic: "div.book-cover.text-center.mr-0.mr-md-3.mt-4.mt-md-0 > img",
            picAttr: "data-src",
            content: "div.panel.site-content.card > div > div > p",
            share: "div.book-info.flex-fill > div.site-body.text-sm > div.mt-n2 > div.site-go.mt-3",
        },
    });
}

function createHDmoli(options) {
    return createPanHtml({
        options,
        classes: [["1", "电影"], ["2", "剧集"], ["41", "动画"]],
        list: "ul.myui-vodlist li",
        cardLink: "a.myui-vodlist__thumb",
        cardTitle: "a.myui-vodlist__thumb",
        titleAttr: "title",
        cardPic: "img.vod-poster",
        cardNote: "span.pic-text",
        categoryPath: (tid, pg) => "/mlist/index" + tid + "-" + pg + ".html",
        searchPath: key => "/search.php?searchkey=" + encodeURIComponent(key),
        searchList: "ul#searchList li",
        detail: {title: "h1", pic: "img.vod-poster", content: "#description-full", share: ".resource-option", shareAttr: "data-url"},
    });
}

function createPomo(options) {
    return createPanHtml({
        options,
        classes: [["huayurm", "华语热门"], ["jiating", "家庭影院"], ["donghuadadiany", "动画大电影"], ["lengmenjiapian", "热门佳片"], ["paihangbang", "TOP250"], ["sort/12", "蓝光原盘"], ["dianshiju", "剧集"]],
        list: "div.bg-cardbg",
        cardLink: "a",
        cardTitle: "h3",
        cardPic: "img",
        cardNote: "div.tag-container div.tag",
        categoryPath: (tid, pg) => "/" + tid + "/page/" + pg,
        searchPath: key => "//?keyword=" + encodeURIComponent(key),
        detail: {title: "h2.x-dbjs-title", pic: ".x-dbjs-poster img", content: ".x-dbjs-desc-block p"},
    });
}

function createNew6v(options) {
    return createPanHtml({
        options,
        defaultHost: "https://www.hao6v.cc",
        dynamicClasses: "ul#menus a",
        dynamicSkip: /首页|最新|旧版/,
        list: "ul#post_container li",
        cardLink: "a",
        cardTitle: "h2",
        cardPic: "img",
        cardNote: ".info_date",
        categoryPath: (tid, pg) => pg === 1 ? hostPath(tid) : hostPath(tid) + "index_" + pg + ".html",
        search: async (host, key) => html("https://www.hao6v.org/e/search/so.php", {
            method: "POST",
            headers: webHeaders(host),
            data: {show: "title", tempid: "1", tbname: "article", mid: "1", dopost: "search", submit: "", keyboard: key},
        }),
        detail: {title: "div#content>div>h1", pic: "div#post_content img", content: "div#post_content",
            share: "a[href^='magnet:'],a[href^='ed2k:']", shareAttr: "href"},
        specialList: (tid, doc, source) => source.includes("/qian") ? select(doc, "div#tab-content li").map(row => ({
            vod_id: absolute(options._host, attr(row, "a", "href")),
            vod_name: text(row, "a"),
            vod_pic: "",
            vod_remarks: "",
        })) : null,
    });
}

function createBanYunDao(options) {
    return createPanHtml({
        options,
        defaultHost: "https://pan.movedaos.com",
        classes: [["2", "影视"], ["3", "动漫"], ["4", "电影"], ["5", "韩剧"]],
        list: "section.ds-cate-posts div.ds-grid article.ds-card",
        cardLink: "a.ds-card__cover-link",
        cardTitle: "h3.ds-card__title a span",
        cardPic: "img.ds-card__cover",
        cardNote: "a.ds-card__cat",
        homeList: "div.ds-hot-scroll a.ds-hot-card",
        homeTitle: "h3.ds-hot-card__title",
        homePic: "img.ds-hot-card__cover",
        homeNote: "span.ds-hot-card__cat",
        categoryPath: (tid, pg) => "/category-" + tid + (pg === 1 ? "" : "_" + pg) + ".html",
        searchApi: async (host, key) => compatJson(host + "/zb_users/plugin/panso_search/api.php?q=" + encodeURIComponent(key) + "&page=1&limit=10", {headers: webHeaders(host)}),
        searchMap: body => arrayOf(body.list).map(x => ({
            vod_id: x.url, vod_name: cleanTitle(x.title), vod_pic: cloudIcon(x.drive), vod_remarks: clean(x.category),
        })),
        detail: {title: "h1.ds-media__title,article h1", pic: "img.ds-media__poster", picAttr: "src", content: "div.ds-media__intro", share: "article button[data-open-link]", shareAttr: "data-url"},
        titleClean: cleanTitle,
    });
}

function createDianYingG(options) {
    options.url = options.url || options.siteUrl || "https://www.dyg123.net";
    return createPanHtml({
        options,
        classes: [["dy", "电影"], ["dsj", "电视剧"], ["dongman", "动漫"], ["duanju", "短剧"], ["zyjm", "综艺"]],
        list: "div.index-area ul li",
        cardLink: "a.link-hover",
        cardTitle: "p.name",
        cardTitleFallback: "a.link-hover",
        cardPic: "a.link-hover img",
        picAttrs: ["data-original", "src"],
        cardNote: "p.other i",
        categoryPath: (tid, pg) => "/" + tid + (pg === 1 ? "" : "/index_" + pg + ".html"),
        detail: {title: "div.ct-l div:first-child", content: "div.ct-l", share: "div.ct-l a", shareAttr: "href"},
        searchForm: async (host, key) => {
            const response = await compatHttp(host + "/e/search/index.php", {
                method: "POST", headers: webHeaders(host), data: {keyboard: key, submit: "搜 索", show: "title,zhuyan", tempid: "1"},
            });
            const location = headerValue(response.headers, "location");
            const target = location || parseRedirect(String(response.content));
            return target ? host + (target.startsWith("/") ? target : "/e/search/" + target) : "";
        },
    });
}

function createLibvio(options) {
    let host = "", cookie = String(options.cookie || ""), pow = "";
    const adapter = createPanHtml({
        options,
        classes: [["1", "电影"], ["2", "剧集"], ["4", "番剧"], ["15", "日韩"], ["16", "欧美"]],
        list: "ul.stui-vodlist li",
        cardLink: "a.stui-vodlist__thumb",
        cardTitle: "a.stui-vodlist__thumb",
        titleAttr: "title",
        cardPic: "a.stui-vodlist__thumb",
        picAttr: "data-original",
        cardNote: "span.pic-text",
        categoryPath: (tid, pg) => "/type/" + tid + "-" + pg + ".html",
        searchPath: key => "/search/-------------.html?wd=" + encodeURIComponent(key) + "&submit=",
        detail: {title: "h1.title", pic: "img#js-poster-img", picAttr: "data-original", content: "span.detail-content,span.detail-sketch", share: "#js-netdisk-card a.js-netdisk-link", shareAttr: "data-u", decodeShare: base64Decode},
        onHost: value => { host = value; },
        headerFactory: () => libHeaders(),
    });
    const originalDetail = adapter.detail;
    adapter.init = async function () {
        host = await selectHost(options, "https://www.libvio.io");
        const page = await html(host, {headers: libHeaders()});
        if (/__cdn_pow|正在验证您的浏览器/.test(page)) {
            const token = pick(page, /TS\s*=\s*"([^"]+)"/);
            const salt = pick(page, /SIG\s*=\s*"([^"]+)"/);
            const prefix = pick(page, /DIFF\s*=\s*"([^"]+)"/);
            const mode = pick(page, /MODE\s*=\s*"([^"]+)"/);
            if (!token || !salt || !prefix) throw new Error("Libvio __cdn_pow 参数已变化");
            let answer = "";
            for (let i = 0; i < 2097152; i++) {
                if ((await sha256Hex(salt + i)).startsWith(prefix)) { answer = String(i); break; }
            }
            if (!answer) throw new Error("Libvio __cdn_pow 未能解出");
            pow = `__cdn_pow=${token}_${mode}_${answer}_${salt}`;
            const response = await compatHttp(host, {headers: libHeaders()});
            cookie = mergeCookies(cookie, response.headers && (response.headers["set-cookie"] || response.headers["Set-Cookie"]));
        }
    };
    adapter.detail = async function (id) {
        await adapter.init();
        const out = await originalDetail(id);
        return out;
    };
    adapter.play = libPlay;
    return adapter;
    function libHeaders() {
        const h = {"User-Agent": UA, Referer: host + "/", Origin: host, "Accept-Language": "zh-CN,zh;q=0.9", Cookie: [cookie, pow].filter(Boolean).join("; ")};
        return h;
    }
    async function libPlay(flag, id) {
        if (!String(id).startsWith("/w/")) return player(id, libHeaders());
        const doc = await html(absolute(host, id), {headers: libHeaders()});
        const section = String(doc).slice(Math.max(0, String(doc).indexOf("player_aaaa")));
        let url = jsonString(section, "url");
        if (url && /^https?:/.test(url.replaceAll("\\/", "/"))) return player(url.replaceAll("\\/", "/"), libHeaders());
        if (!/^https?:/.test(url)) {
            const raw = pick(section, /"parseUrl"\s*:\s*"([^"]+)"/) || "/vid/ty4.php";
            const vid = pick(section, /"id"\s*:\s*"?(\d+)/);
            const nid = pick(section, /"nid"\s*:\s*"?(\d+)/);
            if (raw && raw.includes("?")) {
                const first = await compatJson(absolute(host, raw.replaceAll("\\u0026", "&") + `&url=${encodeURIComponent(url)}&id=${vid}&nid=${nid}`), {headers: libHeaders()});
                url = first.url || first.data && first.data.url;
            } else {
                const body = await compatJson(absolute(host, `/vid/ty4.php?url=${encodeURIComponent(url)}&id=${vid}&nid=${nid}`), {headers: libHeaders()});
                const parseUrl = String(body.parseUrl || "").replaceAll("\\u0026", "&");
                const final = await compatJson(absolute(host, parseUrl), {method: "POST", postType: "json", headers: libHeaders(), data: {url: body.rawUrl, ep: body.ep}});
                url = final.url;
            }
        }
        return player(url, libHeaders());
    }
}

function createIkanbot(options) {
    let host = trimSlash(options.url || options.siteUrl || "https://www.ikanbot.com");
    let order = String(options.order || options.sort || "");
    const headers = () => ({"User-Agent": UA, Referer: "https://www.douban.com/"});
    const card = row => ({
        vod_id: attr(row, "a", "href") + "$$$" + text(row, "p,.title,h5") + "$$$" + withHeaders(absolute(host, attr(row, "img", "data-src"))),
        vod_name: text(row, "p,.title,h5"),
        vod_pic: withHeaders(absolute(host, attr(row, "img", "data-src"))),
    });
    return {
        keepComposite: true,
        home: () => ({
            class: [["hot/index-movie-热门", "电影"], ["hot/index-tv-热门", "剧集"], ["billboard", "榜单"], ["kanlist/全部", "片单"]].map(([type_id, type_name]) => ({type_id, type_name})),
            filters: {},
            list: [],
        }),
        homeVod: async () => ({list: select(await html(host, {headers: headers()}), "body div.v-list div.item").map(card)}),
        category: async (tid, pg, extend) => {
            if (extend.cateId) tid = extend.cateId;
            let path = "/" + tid + ".html";
            if (tid.includes("article")) path = tid;
            if (pg > 1 && !/billboard|article/.test(tid)) path = "/" + tid + "-p-" + pg + ".html";
            const doc = await html(absolute(host, path), {headers: headers()});
            const selector = tid.includes("kanlist") ? "div.reslut-list div.media" : /billboard|article/.test(tid) ? "div#video-list div.item" : "div.v-list div.item";
            return {list: select(doc, selector).map(card), page: pg, pagecount: 2147483647};
        },
        detail: async raw => {
            const parts = String(raw).split("$$$");
            const pageUrl = absolute(host, parts[0].split("$$$")[0]);
            const doc = await html(pageUrl, {headers: headers()});
            const id = pick(doc, /id="current_id" value="([^"]+)"/);
            const mtype = pick(doc, /id="mtype" value="([^"]+)"/);
            const token = pick(doc, /id="e_token" value="([^"]+)"/);
            const response = await compatJson(host + "/api/getResN?videoId=" + id + "&mtype=" + mtype + "&token=" + ikanToken(id, token), {
                headers: Object.assign(headers(), {Accept: "*/*", Referer: pageUrl, "X-Requested-With": "XMLHttpRequest"}),
            });
            const from = [], urls = [];
            for (const item of arrayOf(response.data && response.data.list)) {
                const episodes = safeJson(item.resData);
                if (!Array.isArray(episodes) || !episodes.length) continue;
                const flag = String(episodes[0].flag || "线路");
                from.push(flag.replace("m3u8", "线路"));
                urls.push(episodes.map(x => x.url).filter(Boolean).join("#"));
            }
            if (order.startsWith("[排序:")) reorder(from, urls, order.slice(4, -1).split(","));
            return {list: [{
                vod_id: raw, vod_name: parts[1] || text(doc, "h1,.title"), vod_pic: parts[2] || attr(doc, "img", "data-src"),
                vod_year: text(doc, "div.detail > .year"), vod_area: text(doc, "div.detail > .country"),
                vod_actor: text(doc, "div.detail > .celebrity"), vod_play_from: from.join("$$$"), vod_play_url: urls.join("$$$"),
            }]};
        },
        search: async (key, pg) => {
            const doc = await html(host + "/search?q=" + encodeURIComponent(key) + (pg > 1 ? "&p=" + pg : ""), {headers: headers()});
            return {list: select(doc, "body .media").map(card)};
        },
        play: (_flag, id) => player(id, {"User-Agent": UA}),
    };
}

function createWeb1905(options) {
    const host = trimSlash(options.url || options.siteUrl || "https://www.1905.com");
    const headers = () => ({"User-Agent": "Mozilla/5.0 (Linux; Android 17) AppleWebKit/537.36 Mobile Safari/537.36", Referer: host + "/", Accept: "application/json, text/plain, */*"});
    return {
        home: () => ({class: [["", "电影"], ["922", "微电影"], ["927", "纪录片"], ["586", "晚会"], ["178", "独家"], ["1024", "综艺"]].map(([type_id, type_name]) => ({type_id, type_name})), filters: {}, list: []}),
        category: async (tid, pg) => {
            const data = await compatJson(`${host}/m/api/loadpage/vodlist/?o=3&catid=${encodeURIComponent(tid)}&order=3&page=${pg}`, {headers: headers()});
            return {list: arrayOf(data.list).map(x => ({vod_id: x.contentid, vod_name: x.title, vod_pic: x.thumb, vod_remarks: x.score || ""})), page: pg};
        },
        detail: async id => {
            let data = await compatJson(`${host}/api/content/?m=Vod&a=getVodSidebar&id=${encodeURIComponent(id)}&fomat=json`, {headers: headers()});
            if (!data || !data.title) {
                const page = await html(`${host}/vod/play/${encodeURIComponent(id)}.shtml`, {headers: headers()});
                data = {
                    title: clean(pick(page, /<title>([^<]+)<\/title>/i)).replace(/[-—].*$/, ""),
                    thumb: pick(page, /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i),
                    description: pick(page, /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i),
                    info: {},
                };
            }
            const info = data.info || {};
            const episodes = arrayOf(info.series_data);
            const list = [[data.title || "播放", id]].concat(episodes.map(x => [x.title, x.contentid]));
            return {list: [{vod_id: id, vod_name: data.title, vod_pic: data.thumb, vod_content: data.description, vod_director: data.direct,
                vod_actor: data.starring, vod_remarks: data.commendreason, vod_play_from: "1905", vod_play_url: list.map(x => x[0] + "$" + x[1]).join("#")}]};
        },
        search: async key => {
            const doc = await html(host + "/search/index-p-type-all-q-" + encodeURIComponent(key) + ".html", {headers: headers()});
            return {list: select(doc, "div.movie_box > div > div").map(row => {
                const href = attr(row, "div > ul > li.paly-tab-icon > a", "href");
                return {vod_id: pick(href, /play\/(.*?)\.sh/) || href, vod_name: attr(row, "img", "alt"), vod_pic: attr(row, "img", "src"), vod_remarks: ""};
            })};
        },
        play: async (_flag, id) => {
            const nonce = Math.floor(Date.now() / 1000), expire = nonce + 600, uuid = makeUuid(), playerId = uuid.replaceAll("-", "").slice(5, 20);
            const page = encodeURIComponent(`${host}/vod/play/${id}.shtml`).replaceAll("%2F", "%2F");
            const plain = `cid=${id}&expiretime=${expire}&nonce=${nonce}&page=${page}&playerid=${playerId}&type=hls&uuid=${uuid}.dde3d61a0411511d`;
            const signature = await md5Hex(plain);
            const response = await compatHttp(`https://profile.m1905.com/mvod/getVideoinfo.php?nonce=${nonce}&expiretime=${expire}&cid=${id}&uuid=${uuid}&playerid=${playerId}&page=${page}&type=hls&signature=${signature}&callback=`, {headers: headers()});
            const data = safeJson(String(response.content || "").replace(/^\w*\(/, "").replace(/\)\s*$/, "")).data || {};
            const quality = ["uhd", "hd", "sd"].find(x => data.sign && data.sign[x]) || "";
            const sign = data.sign && data.sign[quality] && data.sign[quality].sign || "";
            const item = data.quality && data.quality[quality] || {};
            const path = data.path && data.path[quality] && data.path[quality].path || "";
            const media = String(item.host || "") + sign + path;
            return media ? player(media) : {parse: 1, jx: 0, url: `${host}/vod/play/${id}.shtml`, playUrl: "", header: headers()};
        },
    };
}

function createDuboku(options) {
    const api = trimSlash(options.url || options.api || "https://api.dbokutv.com");
    const classes = [["1", "电影"], ["2", "电视剧"], ["3", "综艺"], ["4", "动漫"], ["21", "短剧"], ["20", "港剧"], ["13", "陆剧"], ["15", "日韩剧"], ["14", "台泰剧"]];
    return {
        home: () => ({class: classes.map(([type_id, type_name]) => ({type_id, type_name})), filters: {}, list: []}),
        homeVod: async () => {
            const data = await compatJson(api + "/home" + dubSign(), {headers: dubHeaders()});
            const rows = data.VodList || data.list || [];
            return {list: arrayOf(rows).map(dubCard)};
        },
        category: async (tid, pg, ext) => {
            const cate = ext.cateId || tid, path = `/vodshow/${cate}-${ext.area || ""}-${ext.by || ""}-${ext.class || ""}-${ext.lang || ""}----${pg}---${ext.year || ""}`;
            const data = await compatJson(api + path + dubSign(), {headers: dubHeaders()});
            return {list: arrayOf(data.VodList || data.list).map(dubCard), page: pg, pagecount: 2147483647, limit: 48};
        },
        detail: async id => {
            const data = await compatJson(api + id + dubSign(), {headers: dubHeaders()});
            const episodes = arrayOf(data.Playlist).map(x => x.EpisodeName + "$" + dubDecode(x.VId)).join("#");
            return {list: [{vod_id: id, vod_name: data.Name, vod_pic: dubDecode(data.TnId), vod_year: data.ReleaseYear,
                vod_content: data.Description, vod_actor: String(data.Actor || ""), vod_director: data.Director,
                vod_play_from: episodes ? "独播库" : "", vod_play_url: episodes}]};
        },
        search: async key => {
            const data = await compatJson(api + "/vodsearch" + dubSign() + "&wd=" + encodeURIComponent(key), {headers: dubHeaders()});
            return {list: arrayOf(data).map(dubCard)};
        },
        play: async (_flag, id) => {
            const data = await compatJson(api + id + dubSign(), {headers: dubHeaders()});
            const url = data.url || data.Url || data.data && (data.data.url || data.data.Url) ||
                data.HId && dubDecode(data.HId) || data.VId && dubDecode(data.VId) || data.VuId && dubDecode(data.VuId) || "";
            if (!/^https?:/.test(url)) throw new Error("独播库播放接口未返回媒体地址");
            return player(url, {origin: "https://w.duboku.io", referer: "https://w.duboku.io/"});
        },
    };
}

function createMeijuMi(options) {
    return createTorrentHtml(options, "https://www.meijumi.net", "ul.nav-menu a", "div#post_list_box article", "美剧迷", "ul.search-page article", /更新|推荐|首页|韩剧|即将/);
}

function createXunlei8(options) {
    const host = trimSlash(options.url || options.siteUrl || "https://xunlei8.cc");
    const headers = webHeaders(host);
    return {
        home: () => ({class: [{type_id: "list", type_name: "电影"}, {type_id: "tv", type_name: "电视剧"}], filters: {}, list: []}),
        category: async (tid, pg, ext) => {
            const arr = [tid, ext["1"] || "0", ext["2"] || "0", ext["3"] || "0", ext["4"] || "date", pg];
            const doc = await html(`${host}/${arr.join("-")}-30.html`, {headers});
            return {list: select(doc, "div.bc3ba").map(row => torrentCard(row, host, "a", "a", "img", ".b9b4a")), page: pg};
        },
        detail: async id => torrentDetail(absolute(host, id), host, "迅雷电影天堂", "div.ba330 img", "div.b586afc9>h1", "div.bf8243b9 li", headers, true),
        search: async key => {
            const doc = await html(host + "/s/" + encodeURIComponent(key) + ".html", {headers});
            return {list: select(doc, "div.b59a2b64df1").map(row => torrentCard(row, host, "a", "h2", "img", ""))};
        },
        play: torrentPlay,
    };
}

async function createFyyy(options) {
    const categoryTemplate = String(options.分类url || options.category || "");
    const host = trimSlash(options.url || options.host || options.siteUrl ||
        (categoryTemplate.match(/^https?:\/\/[^/]+/i) || [])[0] || options.fyyyUrl || "http://ntfeiyu.com");
    const headers = webHeaders(host);
    const tagAttr = (tag, name) => {
        const match = tag.match(new RegExp("\\b" + name + "=[\"']([^\"']*)", "i"));
        return match ? match[1] : "";
    };
    const cardRows = source => {
        const result = [];
        for (const match of String(source).matchAll(/<a\b(?=[^>]*\bclass=["'][^"']*\bmyui-vodlist__thumb\b)[^>]*>/gi)) {
            const tag = match[0];
            const href = tagAttr(tag, "href"), title = tagAttr(tag, "title");
            const pic = (tag.match(/url\((?:["']?)([^)"']+)/i) || [])[1] || tagAttr(tag, "data-original");
            if (href && title) result.push({vod_id: absolute(host, href), vod_name: clean(title), vod_pic: absolute(host, pic), vod_remarks: ""});
        }
        return result;
    };
    return {
        home: () => ({class: [["1", "电影"], ["2", "电视剧"], ["3", "综艺"], ["4", "动漫"]]
            .map(([type_id, type_name]) => ({type_id, type_name})), filters: {}, list: []}),
        category: async (tid, pg) => {
            const url = categoryTemplate
                ? fill(categoryTemplate, Object.assign({}, {cateId: tid, catePg: pg, pg, page: pg, area: "", by: "", class: "", lang: "", year: ""}))
                : `${host}/nt/${tid}/page/${pg}.html`;
            return {list: cardRows(await html(url, {headers})), page: pg, pagecount: 2147483647};
        },
        detail: async id => {
            const url = absolute(host, id), page = await html(url, {headers});
            const episodes = [...String(page).matchAll(/<a\b(?=[^>]*href=["'][^"']*\/yu\/)[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)]
                .map(x => clean(x[2]) + "$" + absolute(host, x[1])).filter(x => !x.startsWith("$"));
            return {list: [{vod_id: url, vod_name: clean((page.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1]),
                vod_pic: "", vod_content: clean((page.match(/<div[^>]+class=["'][^"']*content[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) || [])[1]),
                vod_play_from: episodes.length ? "飞宇线路" : "", vod_play_url: episodes.join("#")}]};
        },
        search: async key => ({list: cardRows(await html(host + "/search.php?searchword=" + encodeURIComponent(key), {headers}))}),
        play: async (_flag, id) => {
            const page = await html(absolute(host, id), {headers});
            const url = matchUrl(page);
            if (!url) throw new Error("飞宇播放页未找到媒体地址");
            return player(url, headers);
        },
    };
}

async function createXBPQ(options) {
    let rule = options.rule || options.rules || options;
    if (typeof rule === "string") rule = await loadRule(rule);
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) throw new Error("XBPQ ext.rule 必须是 JSON 规则对象或规则 URL");
    const host = trimSlash(first(rule.url, rule.站点, rule.主页url, rule.host, rule.siteUrl, rule.baseUrl));
    if (!host) throw new Error("XBPQ 规则缺少 url/站点/siteUrl");
    const headers = Object.assign({"User-Agent": UA}, objectValue(rule.headers || rule.请求头 || {}));
    const val = (...keys) => first(...keys.map(k => rule[k]));
    const R = {
        home: val("首页", "home_url"),
        classes: val("分类", "分类数组", "fenlei", "class"),
        className: val("分类名称", "cateName"),
        classId: val("分类ID", "cateId"),
        category: val("分类url", "分类链接", "分类页", "class_url", "cateUrl"),
        list: val("数组", "列表数组", "列表数组规则", "list", "分类数组"),
        name: val("标题", "列表标题", "list_name", "vod_name"),
        pic: val("图片", "列表图片", "list_pic", "vod_pic"),
        id: val("链接", "列表链接", "list_id", "vod_id"),
        note: val("副标题", "列表副标题", "list_remarks"),
        search: val("搜索url", "搜索链接", "搜索页", "search_url"),
        searchList: val("搜索数组", "search_list"),
        detailUrl: val("详情url", "detail_url"),
        title: val("详情标题", "标题规则", "detail_name"),
        detailPic: val("详情图片", "detail_pic"),
        director: val("导演", "导演值", "detail_director"),
        actor: val("主演", "演员", "detail_actor"),
        content: val("简介", "详情简介", "detail_desc"),
        year: val("年份", "detail_year"),
        area: val("地区", "detail_area"),
        from: val("线路数组", "线路列表", "play_from"),
        fromName: val("线路标题", "线路名称"),
        playList: val("播放数组", "选集数组", "play_list"),
        episodeName: val("选集标题", "play_name"),
        episodeUrl: val("选集链接", "play_url"),
        direct: val("直接播放", "force_play"),
        parse: val("播放解析", "嗅探词", "play_parse"),
    };
    const initialClasses = parseClasses(R.classes, R.className, R.classId);
    return {
        home: async () => {
            let doc = "";
            if (R.home && (!initialClasses.length || options.homeVideo !== false)) {
                doc = await html(fill(host, R.home, {}), {headers});
            }
            const classes = initialClasses.length ? initialClasses : autoClasses(doc, R);
            return {class: classes, filters: rule.filters || {}, list: R.list && doc ? ruleCards(doc, R, host) : []};
        },
        category: async (tid, pg, ext) => {
            const variables = Object.assign({}, ext, {cateId: tid, type_id: tid, pg, page: pg, wd: ""});
            const path = R.category || tid;
            const doc = await fetchRule(fill(absolute(host, path), variables), rule, headers, variables);
            return {list: ruleCards(doc, R, host), page: pg, pagecount: Number(val("分类页数", "pagecount")) || 2147483647};
        },
        detail: async id => {
            const url = absolute(host, String(val("详情地址前缀", "detail_prefix") || "") + id);
            const doc = await fetchRule(fill(R.detailUrl ? absolute(host, R.detailUrl) : url, {id, url}), rule, headers, {id});
            const split = extractPlayGroups(doc, R, host);
            const data = {
                vod_id: id,
                vod_name: ruleValue(doc, R.title, "h1,.title"),
                vod_pic: absolute(host, first(ruleValue(doc, R.detailPic, "img"), "")),
                vod_director: ruleValue(doc, R.director),
                vod_actor: ruleValue(doc, R.actor),
                vod_year: ruleValue(doc, R.year),
                vod_area: ruleValue(doc, R.area),
                vod_content: ruleValue(doc, R.content),
                vod_play_from: split.from.join("$$$"),
                vod_play_url: split.url.join("$$$"),
            };
            if (!data.vod_play_url) {
                const shared = unique(findShareLinks(doc));
                if (shared.length) {
                    data.vod_play_from = shared.map((x, i) => "网盘" + (i + 1)).join("$$$");
                    data.vod_play_url = shared.join("$$$");
                }
            }
            return {list: [data]};
        },
        search: async (key, pg) => {
            if (!R.search) return {list: []};
            const variables = {wd: key, keyword: key, key, pg, page: pg};
            const doc = await fetchRule(fill(absolute(host, R.search), variables), rule, headers, variables);
            const rows = ruleRows(doc, R.searchList || R.list);
            return {list: rows.map(row => ruleCard(row, R, host, true))};
        },
        play: async (flag, id) => {
            if (/^https?:/.test(id) && (/m3u8|mp4|pan\./.test(id))) return player(id, headers);
            const forced = truthy(R.direct);
            if (forced || /^magnet:|^ed2k:|^thunder:/.test(id)) return player(id, headers);
            const page = /^https?:/.test(id) ? id : absolute(host, id);
            const doc = await html(page, {headers});
            const url = jsonString(doc, "url") || matchUrl(doc);
            return url ? player(url, headers) : player(id, headers);
        },
    };
}

function createPanHtml(config) {
    const options = Object.assign({}, config.options || {});
    let host = "";
    const headers = config.headerFactory || (() => webHeaders(host));
    const adapter = {
        async home() {
            await setup();
            let classes = config.classes || [];
            if (config.dynamicClasses) {
                const doc = await html(host, {headers: headers()});
                classes = select(doc, config.dynamicClasses).filter(x => !config.dynamicSkip.test(clean(text(x, ""))))
                    .map(x => [attr(x, "", "href"), clean(text(x, ""))]);
            }
            return {class: classes.map(([type_id, type_name]) => ({type_id, type_name})), filters: {}, list: await adapter.homeVod().then(x => x.list)};
        },
        async homeVod() {
            await setup();
            const doc = await html(host, {headers: headers()});
            return {list: cards(config.homeList || config.list, doc, config, host)};
        },
        async category(tid, pg, extend) {
            await setup();
            const id = extend.cateId || tid;
            const url = absolute(host, config.categoryPath(id, pg, extend));
            const doc = await html(url, {headers: headers()});
            const custom = config.specialList && config.specialList(id, doc, url);
            return {list: custom || cards(config.list, doc, config, host), page: pg, pagecount: 2147483647};
        },
        async detail(id) {
            await setup();
            const url = absolute(host, id);
            const doc = await html(url, {headers: headers()});
            const d = config.detail || {};
            const title = (config.titleClean || clean)(text(doc, d.title || "h1"));
            let pic = attr(doc, d.pic || "", d.picAttr || "src");
            if (d.picAttr === "src") pic ||= attr(doc, d.pic, "data-src");
            const shares = findShareNodes(doc, d.share, d.shareAttr, d.decodeShare);
            const links = unique(shares.concat(findShareLinks(String(doc))));
            return {list: [{
                vod_id: id, vod_name: title, vod_pic: absolute(host, pic), vod_content: clean(text(doc, d.content || "")),
                vod_play_from: links.map(x => panName(x)).join("$$$"),
                vod_play_url: links.join("$$$"),
                vod_director: metadata(doc, "导演|导　演"),
                vod_actor: metadata(doc, "主演|演员"),
                vod_year: metadata(doc, "年代|时间|年份"),
                vod_area: metadata(doc, "地区|产地|国家"),
            }]};
        },
        async search(key, pg) {
            await setup();
            if (config.searchApi) return {list: (config.searchMap || (x => arrayOf(x.list)))(await config.searchApi(host, key, pg))};
            let doc;
            if (config.searchForm) {
                const target = await config.searchForm(host, key, pg);
                doc = target ? await html(target, {headers: headers()}) : "";
            } else if (config.search) {
                doc = await config.search(host, key, pg);
            } else {
                doc = await html(absolute(host, config.searchPath ? config.searchPath(key, pg) : "/?s=" + encodeURIComponent(key)), {headers: headers()});
            }
            return {list: cards(config.searchList || config.list, doc, config, host)};
        },
        play: (_flag, id) => playbackTarget(id, headers()),
    };
    return adapter;
    async function setup() {
        if (!host) {
            host = await selectHost(options, config.defaultHost);
            options._host = host;
            if (config.onHost) config.onHost(host);
        }
        if (config.setup) await config.setup(adapter, host, headers);
    }
}

function createTorrentHtml(options, defaultHost, navSelector, listSelector, from, searchSelector, skip) {
    let host = trimSlash(options.url || options.siteUrl || defaultHost);
    const headers = () => webHeaders(host);
    return {
        home: async () => {
            const doc = await html(host, {headers: headers()});
            return {class: select(doc, navSelector).map(x => ({type_id: attr(x, "", "href"), type_name: clean(text(x, ""))}))
                    .filter(x => !skip.test(x.type_name)), filters: {}, list: []};
        },
        category: async (tid, pg) => {
            const doc = await html(fill(absolute(host, tid), {page: pg, pg}), {headers: headers()});
            return {list: select(doc, listSelector).map(row => torrentCard(row, host, "a", "a", "img", ".gxts")), page: pg};
        },
        detail: id => torrentDetail(absolute(host, id), host, from, "div.single-content img", ".entry-title", "div.single-content a[href^=magnet],a[href^=ed2k]", headers(), false),
        search: async key => {
            const doc = await html(host + "/?s=" + encodeURIComponent(key), {headers: headers()});
            return {list: select(doc, searchSelector).map(row => torrentCard(row, host, "a", "a", "img", ".gxts"))};
        },
        play: torrentPlay,
    };
}

async function torrentDetail(url, host, from, picSelector, titleSelector, linksSelector, headers, reverse) {
    const doc = await html(url, {headers});
    let rows = select(doc, linksSelector);
    if (reverse) rows = rows.reverse();
    const episodes = rows.map(row => {
        let href = attr(row, "", "href"), name = clean(text(row, ""));
        if (/^ed2k:/i.test(href)) name = decodeURIComponentSafe(pick(href, /\|file\|(.*?)\|/)) || name;
        if (/^magnet:/i.test(href)) name = decodeURIComponentSafe(pick(href, /(?:^|&)dn=([^&]+)/)) || name;
        return href && !/^https?:/.test(href) ? name + "$" + href : "";
    }).filter(Boolean);
    if (!episodes.length) {
        const regex = /(?:href=["'])?((?:magnet|ed2k):[^"'<> \t\r\n]+)/gi;
        let match;
        while ((match = regex.exec(String(doc)))) {
            episodes.push("下载源" + (episodes.length + 1) + "$" + decodeHtml(match[1]));
        }
    }
    return {list: [{vod_id: url, vod_name: clean(text(doc, titleSelector)).replace("迅雷下载", ""), vod_pic: absolute(host, attr(doc, picSelector, "src")),
        vod_play_from: episodes.length ? from : "", vod_play_url: episodes.join("#")}]};
}

function torrentCard(row, host, idSelector, titleSelector, picSelector, noteSelector) {
    let title = clean(attr(row, titleSelector, "title") || text(row, titleSelector));
    if (title.includes("《") && title.includes("》")) title = title.slice(title.indexOf("《") + 1, title.indexOf("》"));
    return {vod_id: absolute(host, attr(row, idSelector, "href")), vod_name: title.replace("迅雷下载", "").trim(),
        vod_pic: withHeaders(absolute(host, attr(row, picSelector, "src")), host), vod_remarks: clean(text(row, noteSelector))};
}

function torrentPlay(_flag, id) {
    let url = String(id || "");
    if (/^thunder:\/\//i.test(url)) {
        try {
            const encoded = url.replace(/^thunder:\/\//i, "").replace(/\/$/, "").replaceAll("-", "+").replaceAll("_", "/");
            const decoded = utf8Decode(base64Bytes(encoded));
            if (/^AA[\s\S]*ZZ$/i.test(decoded)) url = decoded.slice(2, -2);
        } catch (_) {}
    }
    return playbackTarget(url, {"User-Agent": UA});
}

function cards(selector, doc, config, host) {
    return select(doc, selector).map(row => {
        const href = attr(row, config.cardLink || "a", "href");
        const title = (config.titleClean || clean)(attr(row, config.cardTitle || "a", config.titleAttr || "title") ||
            (config.cardTitleFallback && text(row, config.cardTitleFallback)) || text(row, config.cardTitle || "a"));
        let pic = "";
        for (const key of config.picAttrs || [config.picAttr || "src"]) pic = pic || attr(row, config.cardPic || "img", key);
        return {vod_id: absolute(host, href), vod_name: title, vod_pic: absolute(host, pic), vod_remarks: clean(text(row, config.cardNote || ""))};
    }).filter(x => x.vod_id && x.vod_name);
}

function dubCard(x) {
    return {vod_id: dubDecode(x.DId || x.id), vod_name: x.Name || x.name, vod_pic: dubDecode(x.TnId || x.pic), vod_remarks: x.Tag || x.Rating && x.Rating + "分" || ""};
}

function dubHeaders() {
    return {"User-Agent": UA, Connection: "Keep-Alive", Referer: "https://www.duboku.tv/"};
}

function dubSign() {
    const now = Math.floor(Date.now() / 1000), rng = new Random(now), amount = rng.nextInt(800000000) % 800000001;
    const value = String(100000000 + amount) + String(900000000 - amount), stamp = String(Date.now());
    let mixed = "", n = Math.max(value.length, stamp.length);
    for (let i = 0; i < n; i++) mixed += (value[i] || "") + (stamp[i] || "");
    const sign = randomChars(60, now + 60, "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ");
    const token = randomChars(38, now + 38, "XYZ0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVW");
    return "?sign=" + sign + "&ssid=" + base64Encode(mixed).replaceAll("=", ".") + "&token=" + token;
}

function dubDecode(input) {
    const value = String(input || ""), out = [];
    for (let i = 0; i < value.length; i += 10) out.push(value.slice(i, i + 10).split("").reverse().join(""));
    return utf8Decode(base64Bytes(out.join("").replaceAll(".", "=")));
}

class Random {
    constructor(seed) { this.seed = (Number(seed) || 1) >>> 0; }
    nextInt(bound) { this.seed = (Math.imul(this.seed, 1103515245) + 12345) >>> 0; return Math.floor(this.seed / 4294967296 * bound); }
}

function randomChars(length, seed, alphabet) {
    const rng = new Random(seed);
    let value = "";
    for (let i = 0; i < length; i++) value += alphabet[rng.nextInt(alphabet.length)];
    return value;
}

function ruleCards(doc, rule, host) {
    return ruleRows(doc, rule.list || rule.数组).map(row => ruleCard(row, rule, host, false)).filter(x => x.vod_id && x.vod_name);
}

function ruleCard(row, rule, host, search) {
    return {
        vod_id: absolute(host, ruleValue(row, search && rule.searchId || rule.id, "a")),
        vod_name: ruleValue(row, rule.name, "h2,h3,.title,a"),
        vod_pic: absolute(host, ruleValue(row, rule.pic, "img")),
        vod_remarks: ruleValue(row, rule.note, ".remarks,.pic-text"),
    };
}

function ruleRows(source, expression) {
    if (!expression) return select(source, "ul li,article,.module-item,.list-item");
    return extract(source, expression);
}

function extractPlayGroups(doc, rule, host) {
    const from = [], urls = [];
    const groups = rule.from ? extract(doc, rule.from) : [doc];
    for (let i = 0; i < groups.length; i++) {
        const group = groups[i];
        const name = ruleValue(group, rule.fromName, "") || "线路" + (i + 1);
        const episodes = rule.playList ? extract(group, rule.playList) : select(group, "a[href]");
        const entries = episodes.map(ep => {
            const n = ruleValue(ep, rule.episodeName, "a") || "播放";
            const u = ruleValue(ep, rule.episodeUrl, "a") || attr(ep, "a", "href");
            return u ? n + "$" + absolute(host, u) : "";
        }).filter(Boolean);
        if (entries.length) { from.push(name); urls.push(entries.join("#")); }
    }
    return {from, url: urls};
}

function parseClasses(value, nameRule, idRule) {
    if (!value) return [];
    if (Array.isArray(value)) return value.map(x => ({type_id: String(x.type_id ?? x.id ?? x.v ?? ""), type_name: String(x.type_name ?? x.name ?? x.n ?? "")}));
    const textValue = String(value);
    if (textValue.includes("&") && textValue.includes("$")) {
        const names = value.split("&")[0].split("|"), ids = (value.split("&")[1] || value).split("|");
        return names.map((name, i) => ({type_id: ids[i] || name, type_name: name}));
    }
    if (textValue.includes("#")) return textValue.split("#").filter(Boolean).map(x => {
        const p = x.split("$");
        return {type_name: p[0], type_id: p[1] || p[0]};
    });
    return [];
}

function autoClasses(doc, rule) {
    const rows = ruleRows(doc, rule.classes || "nav a");
    return rows.map(row => ({type_id: ruleValue(row, rule.classId, "a"), type_name: ruleValue(row, rule.className, "a")}))
        .filter(x => x.type_id && x.type_name);
}

async function fetchRule(url, rule, headers, variables) {
    const method = String(rule.分类请求方式 || rule.请求方式 || rule.method || "GET").toUpperCase();
    const h = Object.assign({}, headers, rule.headers || {});
    if (method === "GET") return html(fill(url, variables), {headers: h});
    const data = Object.assign({}, rule.data || rule.请求数据 || {});
    for (const k of Object.keys(data)) data[k] = fill(String(data[k]), variables);
    return html(fill(url, variables), {method, postType: rule.postType || "form", headers: h, data});
}

function ruleValue(source, expression, fallback) {
    const exp = String(expression || fallback || "");
    if (!exp) return "";
    const values = extract(source, exp);
    return clean(first(...values));
}

function extract(source, expression) {
    let value = String(source || ""), exp = String(expression || "").trim();
    if (!exp) return [];
    if (exp.startsWith("//") || exp.startsWith("xpath:")) {
        exp = exp.replace(/^xpath:/, "");
        const tag = (exp.match(/\/\/([a-zA-Z0-9_-]+)/) || [])[1] || "*";
        const attrName = pick(exp, /@([a-zA-Z0-9_-]+)\/?$/);
        if (typeof pdfa === "function") {
            const rows = pdfa(value, tag);
            return rows.map(row => attrName ? elementAttr(row, attrName) : cleanStrip(row));
        }
    }
    if (exp.includes("&&") && exp.indexOf("&&") > 0 && !exp.startsWith("href=\"")) {
        const pieces = exp.split("&&");
        let rows = [value];
        for (let i = 0; i < pieces.length; i++) {
            const piece = pieces[i];
            if (!piece) continue;
            if (/^(Text|text)$/i.test(piece)) return rows.map(cleanStrip);
            if (/^(href|src|data-src|title|data-url|data-u)$/i.test(piece)) return rows.map(x => elementAttr(x, piece));
            if (i === 0) rows = select(value, piece);
            else rows = rows.flatMap(row => select(row, piece));
        }
        return rows;
    }
    if (exp.startsWith("href=\"") || exp.startsWith("src=\"")) {
        const q = exp.slice(0, exp.indexOf("="));
        return [pick(value, new RegExp(q + "\\s*=\\s*[\"']([^\"']+)"))];
    }
    if (/\s|[.#:[\]>+~]/.test(exp)) {
        const comma = exp.indexOf("&&");
        const selector = comma >= 0 ? exp.slice(0, comma) : exp;
        const rows = select(value, selector);
        return rows.length ? rows.map(x => selector.includes("img") ? attr(x, "", "src") || attr(x, "", "data-src") : cleanStrip(x)) : [text(value, selector)];
    }
    return [clean(exp)];
}

async function loadRule(value) {
    if (!/^https?:/.test(value)) {
        const parsed = safeJson(value);
        if (parsed && typeof parsed === "object") return parsed;
        throw new Error("XBPQ 规则字符串不是 URL 或 JSON");
    }
    return compatJson(value, {headers: {"User-Agent": UA}});
}

function findShareNodes(doc, selector, field, decode) {
    if (!selector) return [];
    return select(doc, selector).map(row => {
        let value = attr(row, "", field || "href") || attr(row, "", "data-url") || attr(row, "", "data-u");
        if (decode) value = decode(value);
        return value;
    }).filter(Boolean);
}

function findShareLinks(source) {
    const text = String(source || "");
    const result = (text.match(SHARE) || []).concat(text.match(/(?:magnet|ed2k):[^"'<> \t\r\n]+/gi) || []);
    return result.map(decodeHtml).map(x => x.replace(/&amp;/g, "&"));
}

async function selectHost(options, fallback) {
    const candidates = [];
    const add = value => {
        if (!value) return;
        if (Array.isArray(value)) value.forEach(add);
        else String(value).split(",").map(x => x.trim()).filter(Boolean).forEach(x => candidates.push(x));
    };
    add(options.site);
    add(options.url || options.siteUrl || options.host);
    if (fallback) add(fallback);
    for (const value of unique(candidates)) {
        const host = trimSlash(value);
        if (!/^https?:/.test(host)) continue;
        try {
            const response = await compatHttp(host, {method: "HEAD", timeout: 5000, headers: {"User-Agent": UA}});
            if (Number(response.code || 200) < 500) return host;
        } catch (_) {
            if (candidates.length === 1) return host;
        }
    }
    throw new Error("未找到可访问站点: " + candidates.join(","));
}

async function parseSettings(ext) {
    if (ext && typeof ext === "object" && !Array.isArray(ext)) return Object.assign({}, ext);
    const text = String(ext || "").trim();
    if (!text) return {};
    if (/^https?:\/\//.test(text)) return {url: text};
    const value = safeJson(text);
    if (value && typeof value === "object" && !Array.isArray(value)) return value;
    throw new Error("video.js Site.ext 必须是 JSON 对象或 URL");
}

async function html(url, options) {
    const response = await compatHttp(url, options || {});
    if (response.error) throw new Error(response.error);
    if (Number(response.code || 200) >= 400) throw new Error(`HTTP ${response.code}: ${url}`);
    return String(response.content ?? "");
}

async function htmlWithRetry(url, options, retries = 2, delayMs = 800) {
    let last;
    for (let attempt = 0; attempt <= retries; attempt++) {
        try {
            return await html(url, options);
        } catch (error) {
            last = error;
            if (!/HTTP 429/.test(String(error && error.message || error)) || attempt === retries) throw error;
            await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
        }
    }
    throw last;
}

function select(source, selector) {
    if (!selector) return [];
    const value = String(source || "");
    if (!value) return [];
    if (typeof pdfa === "function") {
        for (const item of String(selector).split(",")) {
            try {
                const rows = pdfa(value, item.trim());
                if (rows && rows.length) return rows;
            } catch (_) { }
        }
    }
    return [];
}

function text(source, selector) {
    if (!source) return "";
    if (!selector) return cleanStrip(source);
    if (typeof pdfh === "function") {
        for (const item of String(selector).split(",")) {
            try {
                const value = pdfh(source, item.trim() + "&&Text");
                if (value) return clean(value);
            } catch (_) { }
        }
    }
    const rows = select(source, selector);
    return rows.length ? cleanStrip(rows[0]) : "";
}

function attr(source, selector, name) {
    if (!source || !name) return "";
    if (typeof pdfh === "function") {
        const selected = selector ? String(selector).split(",") : [""];
        for (const item of selected) {
            try {
                const value = pdfh(source, (item.trim() ? item.trim() + "&&" : "&&") + name);
                if (value) return String(value);
            } catch (_) { }
        }
    }
    const target = selector ? select(source, selector)[0] || "" : String(source);
    return elementAttr(target, name);
}

function elementAttr(source, name) {
    const m = String(source || "").match(new RegExp("\\b" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*=\\s*[\"']([^\"']*)[\"']", "i"));
    return m ? decodeHtml(m[1]) : "";
}

function metadata(source, label) {
    return firstMatch(cleanStrip(source), new RegExp("(?:^|\\s)(?:" + label + ")[：:]\\s*([^\\n\\r]+)"));
}

function player(url, headers) {
    return {parse: 0, jx: 0, url: String(url || ""), playUrl: "", header: headers || {}};
}

function playbackTarget(url, headers) {
    const value = String(url || "");
    if (/^(?:magnet|ed2k|thunder|cili):/i.test(value) || /\.(?:m3u8|mp4|mkv|flv|avi|mov|wmv|ts|mpd)(?:[?#]|$)/i.test(value)) {
        return player(value, headers);
    }
    return {parse: 1, jx: 0, url: value, playUrl: "", header: headers || {}};
}

function webHeaders(host) {
    return {"User-Agent": UA, Referer: trimSlash(host) + "/", Origin: trimSlash(host)};
}

function withHeaders(url) {
    return url ? url + "@Headers=" + JSON.stringify({"User-Agent": UA, Referer: "https://www.douban.com/"}) : "";
}

function fill(template, variables) {
    return String(template || "").replace(/\{([^{}]+)\}/g, (_, key) => variables[key] == null ? "" : encodeURIComponent(String(variables[key])));
}

function hostPath(value) {
    return String(value || "").startsWith("/") ? value : "/" + String(value || "");
}

function absolute(base, value) {
    const raw = decodeHtml(String(value || ""));
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw;
    if (!base) return raw;
    try { return new URL(raw, trimSlash(base) + "/").href; }
    catch (_) { return trimSlash(base) + (raw.startsWith("/") ? raw : "/" + raw); }
}

function panName(url) {
    if (/quark\.cn/.test(url)) return "夸克网盘";
    if (/drive\.uc\.cn/.test(url)) return "UC网盘";
    if (/baidu\.com/.test(url)) return "百度网盘";
    if (/xunlei\.com/.test(url)) return "迅雷云盘";
    return "网盘";
}

function cloudIcon(name) {
    const type = /阿里/.test(name) ? "ali" : /夸克/.test(name) ? "quark" : /UC/.test(name) ? "uc" : /百度/.test(name) ? "baidu" : /迅雷/.test(name) ? "xunlei" : "";
    return type ? `https://cdn-icons-png.flaticon.com/512/cloud/${type}.png` : "";
}

function cleanTitle(value) { return clean(value).replace(/\s*\([^)]*\)/g, ""); }
function normalizeKey(value) { return String(value || "").trim().toLowerCase().replace(/[^a-z0-9]/g, ""); }
function page(value) { return Math.max(1, Number(value) || 1); }
function truthy(value) { return value === true || value === 1 || /^(1|true|yes)$/i.test(String(value || "")); }
function objectValue(value) { return value && typeof value === "object" && !Array.isArray(value) ? value : {}; }
function first(...values) { return values.find(x => x != null && String(x).trim() !== "") ?? ""; }
function arrayOf(value) { return Array.isArray(value) ? value : value == null ? [] : [value]; }
function unique(values) { return Array.from(new Set(values.filter(Boolean))); }
function trimSlash(value) { return String(value || "").replace(/\/+$/, ""); }
function clean(value) { return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ").replace(/\s+/g, " ").trim(); }
function cleanStrip(value) { return clean(decodeHtml(String(value || ""))); }
function decodeHtml(value) { return String(value || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">"); }
function safeJson(value) { try { return JSON.parse(value); } catch (_) { return null; } }
function decodeURIComponentSafe(value) { try { return decodeURIComponent(String(value || "").replace(/\+/g, "%20")); } catch (_) { return String(value || ""); } }
function pick(source, regex) { const match = String(source || "").match(regex); return match ? match[1] : ""; }
function jsonString(source, key) { return pick(source, new RegExp(`"${key}"\\s*:\\s*"([^"]+)`)).replaceAll("\\/", "/").replaceAll("\\u0026", "&"); }
function matchUrl(source) { return pick(source, /(https?:\/\/[^"'<> ]+\.(?:m3u8|mp4)[^"'<> ]*)/) || ""; }
function firstMatch(source, regex) { const match = String(source || "").match(regex); return match ? clean(match[1]) : ""; }
function parseRedirect(source) { return pick(source, /location(?:\.href)?\s*=\s*["']([^"']+)/i); }
function headerValue(headers, name) { const h = headers || {}; const key = Object.keys(h).find(x => x.toLowerCase() === name.toLowerCase()); return key ? h[key] : ""; }
function mergeCookies(a, b) {
    const values = String(b || "").split(/,(?=[^;,]+=)/).concat(String(a || "").split(";")).map(x => x.split(";")[0].trim()).filter(Boolean);
    return unique(values).join("; ");
}
function ikanToken(id, text) {
    const digits = String(id).slice(-4).split("");
    let out = "";
    for (const digit of digits) {
        const offset = Number(digit) % 3 + 1;
        out += text.slice(offset, offset + 8);
        text = text.slice(offset + 8);
    }
    return out;
}
function reorder(from, urls, order) {
    const pairs = order.flatMap(key => from.map((x, i) => [x, urls[i]]).filter(x => x[0].includes(key)));
    from.splice(0, from.length, ...pairs.map(x => x[0]));
    urls.splice(0, urls.length, ...pairs.map(x => x[1]));
}
function makeUuid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
        const r = Math.floor(Math.random() * 16), v = c === "x" ? r : r & 3 | 8;
        return v.toString(16);
    });
}

function base64Bytes(value) {
    const binary = globalThis.atob ? globalThis.atob(String(value || "").replaceAll(".", "=")) : base64Fallback(String(value || "").replaceAll(".", "="));
    return Uint8Array.from(binary, x => x.charCodeAt(0));
}
function base64Decode(value) { return utf8Decode(base64Bytes(value)); }
function utf8Decode(value) { try { return new TextDecoder("utf-8").decode(value); } catch (_) { return String.fromCharCode(...value); } }
function base64Encode(value) {
    const bytes = new TextEncoder().encode(String(value));
    let binary = ""; bytes.forEach(x => { binary += String.fromCharCode(x); });
    return globalThis.btoa ? globalThis.btoa(binary) : base64EncodeFallback(bytes);
}
function base64Fallback(value) {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let output = "", bits = 0, count = 0;
    for (const c of String(value).replace(/=+$/, "")) {
        const v = chars.indexOf(c); if (v < 0) continue;
        bits = bits << 6 | v; count += 6;
        if (count >= 8) { count -= 8; output += String.fromCharCode(bits >> count & 255); }
    }
    return output;
}
function base64EncodeFallback(bytes) {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let output = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2], n = a << 16 | (b || 0) << 8 | (c || 0);
        output += chars[n >> 18] + chars[n >> 12 & 63] + (b == null ? "=" : chars[n >> 6 & 63]) + (c == null ? "=" : chars[n & 63]);
    }
    return output;
}

async function sha256Hex(value) {
    const bytes = new TextEncoder().encode(String(value));
    if (globalThis.crypto && crypto.subtle) {
        const hash = await crypto.subtle.digest("SHA-256", bytes);
        return Array.from(new Uint8Array(hash), x => x.toString(16).padStart(2, "0")).join("");
    }
    return sha256Fallback(bytes);
}

function sha256Fallback(data) {
    const rightRotate = (x, n) => x >>> n | x << 32 - n, k = [
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
    ];
    let h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const bytes = Array.from(data), bitLength = bytes.length * 8;
    bytes.push(128); while (bytes.length % 64 !== 56) bytes.push(0);
    for (let i = 7; i >= 0; i--) bytes.push(bitLength >>> i * 8 & 255);
    for (let offset = 0; offset < bytes.length; offset += 64) {
        const w = new Array(64);
        for (let i = 0; i < 16; i++) w[i] = bytes[offset + i * 4] << 24 | bytes[offset + i * 4 + 1] << 16 | bytes[offset + i * 4 + 2] << 8 | bytes[offset + i * 4 + 3];
        for (let i = 16; i < 64; i++) {
            const a = w[i - 15], b = w[i - 2];
            const s0 = rightRotate(a, 7) ^ rightRotate(a, 18) ^ a >>> 3, s1 = rightRotate(b, 17) ^ rightRotate(b, 19) ^ b >>> 10;
            w[i] = w[i - 16] + s0 + w[i - 7] + s1 | 0;
        }
        let [a,b,c,d,e,f,g,hh] = h;
        for (let i = 0; i < 64; i++) {
            const s1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25), ch = e & f ^ ~e & g;
            const t1 = hh + s1 + ch + k[i] + w[i] | 0, s0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22), maj = a & b ^ a & c ^ b & c;
            const t2 = s0 + maj | 0; hh = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0;
        }
        h = [h[0]+a|0,h[1]+b|0,h[2]+c|0,h[3]+d|0,h[4]+e|0,h[5]+f|0,h[6]+g|0,h[7]+hh|0];
    }
    return h.map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

function md5Hex(value) {
    const x = [], bytes = new TextEncoder().encode(String(value));
    for (let i = 0; i < bytes.length; i++) x[i >> 2] |= bytes[i] << (i % 4 * 8);
    const length = bytes.length, add = (a,b) => a + b | 0, rol = (n,s) => n << s | n >>> 32 - s;
    const f = [ (a,b,c) => a&b|~a&c, (a,b,c) => a&c|b&~c, (a,b,c) => a^b^c, (a,b,c) => b^(a|~c) ];
    const g = [[i => i],[i => (5*i+1)%16],[i => (3*i+5)%16],[i => 7*i%16]];
    const s = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21], k = Array.from({length:64},(_,i)=>Math.floor(Math.abs(Math.sin(i+1))*4294967296));
    x[length >> 2] |= 128 << length % 4 * 8; x[((length + 8 >> 6) + 1) * 16 - 2] = length * 8;
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let i = 0; i < x.length; i += 16) {
        let a=a0,b=b0,c=c0,d=d0;
        for (let j=0;j<64;j++) {
            const q=Math.floor(j/16), n=add(add(f[q](b,c,d),a),add(k[j],x[i+g[q][0](j)]||0));
            a=d; d=c; c=b; b=add(b,rol(n,s[q*4+j%4]));
        }
        a0=add(a0,a); b0=add(b0,b); c0=add(c0,c); d0=add(d0,d);
    }
    return [a0,b0,c0,d0].map(v => Array.from({length:4},(_,i)=>(v>>>i*8&255).toString(16).padStart(2,"0")).join("")).join("");
}

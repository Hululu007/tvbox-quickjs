const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const TIMEOUT = 15000;

function createSpider(site) {
    let adapter;

    function init(ext) {
        const options = parseObject(ext);
        adapter = adapters[String(site && site.key || options.key || "")] ||
            adapters[String(options.adapter || "")];
        if (!adapter) throw new Error("QuickJS ext.adapter 与 Site.key 不匹配");
    }

    async function home(filter) {
        ensureAdapter();
        return adapter.home ? adapter.home(filter) : {class: [], filters: {}};
    }

    async function homeVod() {
        ensureAdapter();
        return adapter.homeVod ? adapter.homeVod() : {list: []};
    }

    async function category(tid, pg, filter, extend) {
        ensureAdapter();
        return adapter.category ? adapter.category(tid, pageNumber(pg), extend || {}) : {list: []};
    }

    async function detail(id) {
        ensureAdapter();
        if (String(id).includes("$$$")) {
            id = String(id).split("$$$")[0];
        }
        return adapter.detail(String(id));
    }

    async function search(key, quick, pg) {
        ensureAdapter();
        if (!String(key || "").trim()) return {list: []};
        return adapter.search(String(key), pageNumber(pg));
    }

    async function play(flag, id, vipFlags) {
        ensureAdapter();
        return adapter.play ? adapter.play(String(id)) : {parse: 0, url: String(id), header: {}};
    }

    function ensureAdapter() {
        if (!adapter) throw new Error("爬虫未初始化");
    }

    return {init, home, homeVod, category, detail, search, play};
}

const adapters = {
    anime1: createAnime1(),
    dm84: createDm84(),
    sixv: createSixV(),
    firstaid: createFirstAid(),
};

function createAnime1() {
    const host = "https://anime1.me";
    const catalogHost = "https://d1zquzjgwo9yb.cloudfront.net";
    const pic = "https://sta.anicdn.com/playerImg/8.jpg";
    const catalogHeaders = {
        "User-Agent": UA,
        "Accept": "application/json, text/javascript, */*; q=0.01",
        "Origin": host,
        "Referer": host + "/",
        "X-Requested-With": "XMLHttpRequest",
    };
    let catalog = [];

    async function loadCatalog() {
        if (catalog.length) return catalog;
        const response = await json(catalogHost + "/?_=" + Date.now(), {headers: catalogHeaders});
        if (!Array.isArray(response)) throw new Error("Anime1 目录返回格式错误");
        catalog = response.map((row) => ({
            id: String(row[0]),
            name: String(row[1]),
            remark: String(row[2]),
            year: String(row[3]),
            season: String(row[4]),
            team: String(row[5]),
        }));
        return catalog;
    }

    async function home() {
        const rows = await loadCatalog();
        const current = new Date().getFullYear() + 1;
        const classes = [{type_id: "0", type_name: "最近更新"}];
        for (let i = 1; i < 7; i++) {
            classes.push({type_id: String(i), type_name: String(current - i)});
        }
        classes.push({type_id: "7", type_name: "更早"});
        return {class: classes, list: rows.slice(0, 12).map(card)};
    }

    async function category(tid, pg) {
        const rows = await loadCatalog();
        const id = Number(tid);
        const boundary = new Date().getFullYear() + 1 - 6;
        let selected;
        if (id === 0) selected = rows.slice(0, 100);
        else if (id < 7) selected = rows.filter((item) => yearOf(item.year) === new Date().getFullYear() + 1 - id);
        else selected = rows.filter((item) => yearOf(item.year) < boundary);
        return page(selected.map(card), pg, 20);
    }

    async function detail(id) {
        const rows = await loadCatalog();
        const record = rows.find((item) => item.id === id);
        if (!record) return {list: []};
        let url = host + "/?cat=" + encodeURIComponent(id);
        const episodes = {};
        for (let guard = 0; url && guard < 20; guard++) {
            const html = await text(url, {headers: catalogHeaders});
            const parsed = htmlQuery(html, {
                queries: {
                    articles: {
                        selector: "article",
                        all: true,
                        fields: {
                            title: {selector: "h2"},
                            apireqs: {selector: "div.vjscontainer video", attribute: "data-apireq", all: true},
                        },
                    },
                    previous: {selector: "div.nav-previous a", fields: {url: {attribute: "href"}}},
                },
            });
            for (const article of parsed.articles || []) {
                const bracket = String(article.title || "").match(/\[([^\]]+)]/);
                const prefix = bracket ? bracket[1] : String(article.title || "正片");
                (article.apireqs || []).forEach((request, index) => {
                    if (!request) return;
                    const name = article.apireqs.length > 1 ?
                        prefix + String(index + 1).padStart(article.apireqs.length < 10 ? 1 : 2, "0") :
                        prefix.padStart(2, "0");
                    episodes[name] = request;
                });
            }
            url = parsed.previous && parsed.previous.url ? absolute(host, parsed.previous.url) : "";
        }
        const names = Object.keys(episodes).sort(compareEpisodeNames);
        const vod = card(record);
        vod.type_name = record.season;
        vod.vod_year = record.year;
        vod.vod_area = "日本";
        vod.vod_actor = record.team;
        vod.vod_content = record.remark;
        vod.vod_play_from = "Anime1";
        vod.vod_play_url = names.map((name) => name + "$" + episodes[name]).join("#");
        return {list: [vod]};
    }

    async function search(keyword) {
        const rows = await loadCatalog();
        return {list: rows.filter((item) => item.name.includes(keyword)).slice(0, 20).map(card)};
    }

    async function play(apiRequest) {
        const response = await http("https://v.anime1.me/api", {
            method: "POST",
            data: {d: decodeURIComponent(apiRequest)},
            postType: "form",
            headers: {
                "User-Agent": UA,
                "Origin": host,
                "Referer": host + "/",
                "Accept": "*/*",
            },
            cookie: true,
        });
        assertHttp(response, "Anime1 播放");
        const body = JSON.parse(response.content || "{}");
        const source = body.s && body.s[0] && body.s[0].src;
        if (!source) throw new Error("Anime1 播放接口未返回媒体地址");
        const url = source.startsWith("//") ? "https:" + source : absolute(host, source);
        return {
            parse: 0,
            jx: 0,
            url,
            header: {
                "User-Agent": UA,
                "Referer": host,
                "Origin": host,
            },
        };
    }

    function card(item) {
        return {vod_id: item.id, vod_name: item.name, vod_pic: pic, vod_remarks: item.remark};
    }

    return {home, homeVod: () => home().then((result) => ({list: result.list})), category, detail, search, play};
}

function createDm84() {
    const host = "http://dm84.tv";
    const headers = {
        "User-Agent": UA,
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        "Referer": host + "/",
    };

    async function home() {
        const html = await text(host, {headers});
        const parsed = htmlQuery(html, {
            queries: {
                classes: {
                    selector: "ul.nav_row > li > a",
                    all: true,
                    fields: {id: {attribute: "href"}, name: {}},
                },
                videos: videoQuery("div.item"),
            },
        });
        const classes = (parsed.classes || []).filter((item) => String(item.id).startsWith("/list"))
            .map((item) => ({type_id: String(item.id).split("-")[1].slice(0, 1), type_name: String(item.name).slice(0, 2)}));
        return {class: classes, list: parseDm84Videos(parsed.videos)};
    }

    async function category(tid, pg, extend) {
        const type = encodeURIComponent(extend.type || "");
        const year = encodeURIComponent(extend.year || "");
        const sort = encodeURIComponent(extend.by || "time");
        const url = `${host}/show-${encodeURIComponent(tid)}--${sort}-${type}--${year}-${pg}.html`;
        return parseListUrl(url);
    }

    async function detail(id) {
        const html = await text(host + "/v/" + id, {headers});
        const parsed = htmlQuery(html, {
            queries: {
                name: {selector: "h1.v_title"},
                remark: {selector: "p.v_desc > span.desc"},
                picture: {selector: "meta[property='og:image']", fields: {value: {attribute: "content"}}},
                tabs: {selector: "ul.tab_control > li", all: true},
                lists: {
                    selector: "ul.play_list",
                    all: true,
                    fields: {
                        episodes: {
                            selector: "a",
                            all: true,
                            fields: {name: {}, id: {attribute: "href"}},
                        },
                    },
                },
                meta: {
                    selector: "head",
                    fields: {
                        area: {selector: "meta[name='og:video:area']", attribute: "content"},
                        type: {selector: "meta[name='og:video:class']", attribute: "content"},
                        actor: {selector: "meta[name='og:video:actor']", attribute: "content"},
                        content: {selector: "meta[property='og:description']", attribute: "content"},
                        year: {selector: "meta[name='og:video:release_date']", attribute: "content"},
                        director: {selector: "meta[name='og:video:director']", attribute: "content"},
                    },
                },
            },
        });
        const tabs = parsed.tabs || [];
        const groups = (parsed.lists || []).map((list, index) => ({
            name: tabs[index] || ("线路" + (index + 1)),
            items: list.episodes || [],
        })).filter((group) => group.items.length);
        const vod = {
            vod_id: id,
            vod_name: parsed.name,
            vod_pic: parsed.picture && parsed.picture.value,
            vod_remarks: parsed.remark,
            vod_year: parsed.meta && parsed.meta.year,
            vod_area: parsed.meta && parsed.meta.area,
            type_name: parsed.meta && parsed.meta.type,
            vod_actor: parsed.meta && parsed.meta.actor,
            vod_director: parsed.meta && parsed.meta.director,
            vod_content: parsed.meta && parsed.meta.content,
            vod_play_from: groups.map((group) => group.name).join("$$$"),
            vod_play_url: groups.map((group) => group.items.map((episode) =>
                clean(episode.name) + "$" + episode.id).join("#")).join("$$$"),
        };
        return {list: [vod]};
    }

    async function search(keyword) {
        return parseListUrl(host + "/s----------.html?wd=" + encodeURIComponent(keyword));
    }

    async function play(id) {
        const html = await text(absolute(host, id), {headers});
        const parsed = htmlQuery(html, {queries: {url: {
            selector: "iframe",
            fields: {src: {attribute: "src"}},
        }}});
        const url = parsed.url && parsed.url.src;
        if (!url) throw new Error("Dm84 未找到播放地址");
        return {parse: 0, jx: 0, url: absolute(host, url), header: headers};
    }

    async function parseListUrl(url) {
        const html = await text(url, {headers});
        const parsed = htmlQuery(html, {queries: {videos: videoQuery("div.item")}});
        return {list: parseDm84Videos(parsed.videos)};
    }

    return {home, homeVod: () => home().then((value) => ({list: value.list})), category, detail, search, play};
}

function createSixV() {
    const host = "https://www.xb6v.com";
    const headers = {"User-Agent": UA, "Referer": host + "/"};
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
        const url = host + "/" + tid + (pg > 1 ? "/index_" + pg + ".html" : "");
        return parseCards(url);
    }

    async function detail(id) {
        const html = await text(absolute(host, id), {headers});
        const parsed = htmlQuery(html, {
            queries: {
                title: {selector: ".article_container > h1"},
                picture: {selector: "#post_content img", attribute: "src"},
                content: {selector: ".context", all: true},
                links: {
                    selector: "#post_content table a",
                    all: true,
                    fields: {name: {}, href: {attribute: "href"}},
                },
            },
        });
        const magnets = (parsed.links || []).filter((item) =>
            String(item.href || "").startsWith("magnet:")).map((item) =>
            clean(item.name) + "$" + item.href);
        const raw = (parsed.content || []).join("\n");
        return {list: [{
            vod_id: id,
            vod_name: parsed.title,
            vod_pic: parsed.picture,
            vod_content: raw,
            vod_play_from: magnets.length ? "6V磁力" : "",
            vod_play_url: magnets.join("#"),
        }]};
    }

    async function search(keyword) {
        const response = await http(host + "/e/search/index.php", {
            method: "POST",
            data: {
                show: "title", tempid: "1", tbname: "article", mid: "1",
                dopost: "search", submit: "", keyboard: keyword,
            },
            postType: "form",
            headers: Object.assign({"Origin": host}, headers),
        });
        assertHttp(response, "6V 搜索");
        return {list: parseSixVCards(response.content)};
    }

    async function parseCards(url) {
        return {list: parseSixVCards(await text(url, {headers}))};
    }

    function parseSixVCards(html) {
        const parsed = htmlQuery(html, {queries: {cards: {
            selector: "#post_container .post_hover",
            all: true,
            fields: {
                id: {selector: "[class='zoom']", attribute: "href"},
                name: {selector: "[class='zoom']", attribute: "title"},
                pic: {selector: "[class='zoom'] img", attribute: "src"},
                remark: {selector: "[rel='category tag']"},
            },
        }}});
        return (parsed.cards || []).filter((item) => item.id && item.name).map((item) => ({
            vod_id: item.id, vod_name: clean(item.name),
            vod_pic: absolute(host, item.pic), vod_remarks: clean(item.remark),
        }));
    }

    return {home, category, detail, search, play: async (id) => ({parse: 0, url: id, header: headers})};
}

function createFirstAid() {
    const host = "https://m.youlai.cn";
    const headers = {"User-Agent": UA, "Referer": host + "/"};
    const classes = [
        ["jijiu|0", "急救技能"], ["jijiu|1", "家庭生活"],
        ["jijiu|2", "急危重症"], ["jijiu|3", "常见损伤"],
        ["jijiu|4", "动物致伤"], ["jijiu|5", "海洋急救"],
        ["jijiu|6", "中毒急救"], ["jijiu|7", "意外事故"],
    ];

    function home() {
        return {class: classes.map(([type_id, type_name]) => ({type_id, type_name}))};
    }

    async function category(tid) {
        const parts = String(tid).split("|");
        const section = Number(parts[1] || 0);
        const html = await text(host + "/" + parts[0], {headers});
        const parsed = htmlQuery(html, {queries: {
            pictures: {selector: ".block100", all: true, fields: {src: {attribute: "src"}}},
            sections: {
                selector: ".jj-title-li",
                all: true,
                fields: {cards: {selector: ".list-br3", fields: {
                    href: {selector: "a", attribute: "href"},
                    name: {selector: "a"},
                }, all: true}},
            },
        }});
        const selected = (parsed.sections && parsed.sections[section] && parsed.sections[section].cards) || [];
        const picture = parsed.pictures && parsed.pictures[section] && parsed.pictures[section].src;
        return {page: 1, pagecount: 1, list: selected.map((item) => ({
            vod_id: absolute(host, item.href), vod_name: clean(item.name), vod_pic: absolute(host, picture),
        }))};
    }

    async function detail(id) {
        const html = await text(absolute(host, id), {headers});
        const parsed = htmlQuery(html, {queries: {
            name: {selector: ".video-title.h1-title"},
            picture: {selector: ".video-cover.list-flex-in img", attribute: "src"},
            actor: {selector: "span.doc-name"},
            content: {selector: ".img-text-con"},
            source: {selector: "#video source", attribute: "src"},
        }});
        return {list: [{
            vod_id: id,
            vod_name: parsed.name,
            vod_pic: absolute(host, parsed.picture),
            vod_area: "中国",
            vod_actor: parsed.actor,
            vod_content: clean(parsed.content),
            vod_play_from: "急救教学",
            vod_play_url: clean(parsed.name) + "$" + absolute(host, parsed.source),
        }]};
    }

    async function search(keyword) {
        const html = await text(host + "/cse/search?q=" + encodeURIComponent(keyword), {headers});
        const parsed = htmlQuery(html, {queries: {cards: {
            selector: ".search-video-li.list-br2",
            all: true,
            fields: {
                href: {selector: "a", attribute: "href"},
                name: {selector: "h5.line-clamp1"},
                pic: {selector: "dt.logo-bg img", attribute: "src"},
            },
        }}});
        return {list: (parsed.cards || []).map((item) => ({
            vod_id: absolute(host, item.href),
            vod_name: clean(item.name),
            vod_pic: absolute(host, String(item.pic).startsWith("//") ? "https:" + item.pic : item.pic),
        }))};
    }

    return {home, category, detail, search, play: async (id) => ({parse: 0, url: id, header: headers})};
}

function videoQuery(selector) {
    return {
        selector,
        all: true,
        fields: {
            id: {selector: "a.title", attribute: "href"},
            name: {selector: "a.title"},
            pic: {selector: "a.cover", attribute: "data-bg"},
            remark: {selector: "span.desc"},
        },
    };
}

function parseDm84Videos(rows) {
    return (rows || []).filter((item) => item.id && item.name).map((item) => ({
        vod_id: String(item.id).split("/").filter(Boolean).pop(),
        vod_name: clean(item.name),
        vod_pic: absolute("http://dm84.tv", item.pic),
        vod_remarks: clean(item.remark),
    }));
}

async function text(url, options) {
    const response = await http(url, options);
    assertHttp(response, url);
    return String(response.content || "");
}

async function json(url, options) {
    const value = await net.json(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options || {}));
    return value;
}

async function http(url, options) {
    return net.http(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options || {}));
}

function assertHttp(response, label) {
    if (!response || response.error) throw new Error(label + " 请求失败: " + (response && response.error || "unknown"));
    const code = Number(response.code || 0);
    if (code && (code < 200 || code >= 400)) throw new Error(label + " HTTP " + code);
}

function parseObject(ext) {
    if (ext == null || ext === "") return {};
    const value = typeof ext === "string" ? JSON.parse(ext) : ext;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Site.ext 必须是对象");
    return value;
}

function page(items, pg, size) {
    const number = Math.max(1, Number(pg) || 1);
    const start = (number - 1) * size;
    return {
        page: number,
        pagecount: Math.max(1, Math.ceil(items.length / size)),
        limit: size,
        total: items.length,
        list: items.slice(start, start + size),
    };
}

function pageNumber(pg) {
    return Math.max(1, Number(pg) || 1);
}

function absolute(base, value) {
    if (!value) return "";
    if (/^https?:\/\//i.test(value) || /^(magnet|data):/i.test(value)) return value;
    if (value.startsWith("//")) return base.startsWith("https:") ? "https:" + value : "http:" + value;
    const origin = base.match(/^https?:\/\/[^/]+/);
    return (origin ? origin[0] : base.replace(/\/$/, "")) + (value.startsWith("/") ? value : "/" + value);
}

function clean(value) {
    return String(value || "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&").replace(/middot;/g, "・").trim();
}

function yearOf(value) {
    const match = String(value).match(/(\d{4})/);
    return match ? Number(match[1]) : 0;
}

function compareEpisodeNames(left, right) {
    const a = Number.parseFloat(left);
    const b = Number.parseFloat(right);
    if (!Number.isNaN(a) && !Number.isNaN(b)) return a - b;
    return left.localeCompare(right);
}

export default createSpider;

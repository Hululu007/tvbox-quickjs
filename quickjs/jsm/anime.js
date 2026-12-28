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
    animeghg: createAnimeGHG,
    ghg: createAnimeGHG,
    animegiri: createAnimeGiri,
    giri: createAnimeGiri,
    animehuazi: createAnimeHuazi,
    huazi: createAnimeHuazi,
    animexifan: createAnimeXifan,
    xifan: createAnimeXifan,
    xbpqxifan: (options) => createXBPQ("xifan", options),
    xifanxbpq: (options) => createXBPQ("xifan", options),
    xbpqbashi: (options) => createXBPQ("bashi", options),
    bashixbpq: (options) => createXBPQ("bashi", options),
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

function createAnimeXifan(options) {
    const host = trimHost(options.url || options.host || "https://next.xifanacg.com");
    const apiHost = trimHost(options.api || "https://api.xifanacg.com");
    const headers = {"User-Agent": UA, Referer: host + "/"};
    function home() {
        return {class: [["tv", "TV动画"], ["movie", "剧场版"], ["ova", "OVA"], ["web", "Web动画"], ["other", "其他"]]
            .map((x) => ({type_id: x[0], type_name: x[1]})), filters: {}, list: []};
    }
    function parseItemList(html) {
        const normalized = html.replace(/\\"/g, "\"");
        const at = normalized.indexOf("ItemList");
        if (at < 0) throw new Error("AnimeXifan 页面缺少 ItemList JSON-LD");
        const raw = balancedObject(normalized, normalized.lastIndexOf("{", at));
        if (!raw) throw new Error("AnimeXifan ItemList 数据不完整");
        const value = JSON.parse(raw);
        return array(value.itemListElement).map((x) => x.item || null).filter(Boolean).map((x) => ({
            vod_id: x.url || "", vod_name: x.name || "", vod_pic: x.image || "", vod_remarks: x.datePublished || "",
        }));
    }
    async function homeVod() { return {list: await parseItemList(await requestText(host, headers))}; }
    async function category(tid, pg) {
        const html = await requestText(host + "/browse?type=2&format=" + encodeURIComponent(tid) + "&sort=created_at&page=" + pg, headers);
        return {page: pg, list: parseItemList(html)};
    }
    async function detail(ids) {
        const url = absolute(host, ids[0]);
        const html = await requestText(url, headers);
        const parsed = query(html, {
            title: {selector: "h1"}, description: {selector: "p.whitespace-pre-line"},
            images: {selector: "img", all: true, fields: {src: {attribute: "src"}}},
        });
        const sourceText = html.replace(/\\"/g, "\"");
        const sourcePattern = /\{"id":\d+,"code":"([^"]*)","name":"([^"]*)","episodes":\[(.*?)\]\}/g;
        const from = [], plays = [];
        let source;
        while ((source = sourcePattern.exec(sourceText))) {
            const episodePattern = /\{"id":(\d+),"kind":"[^"]*","title":"([^"]*)",[^}]*?"episode_number":(\d+)/g;
            const episodes = [];
            let episode;
            while ((episode = episodePattern.exec(source[3]))) {
                episodes.push(safeName(episode[3] + " " + episode[2]) + "$" + host + "/anime/" + animeId(url) +
                    "/play/" + episode[1] + "?source=" + encodeURIComponent(source[1]));
            }
            if (episodes.length) { from.push(source[2] || source[1] || "播放"); plays.push(episodes.join("#")); }
        }
        if (!from.length) throw new Error("AnimeXifan 详情页未提取到剧集，页面结构可能已变更");
        const image = array(parsed.images).map((x) => x.src).find((x) => /img2\.xfmanga\.top/.test(x)) || "";
        return {list: [{
            vod_id: url, vod_name: clean(parsed.title), vod_pic: image, vod_content: clean(parsed.description),
            vod_play_from: from.join("$$$"), vod_play_url: plays.join("$$$"),
        }]};
    }
    async function play(flag, id) {
        const episode = match(id, /\/play\/(\d+)/);
        const source = match(id, /[?&]source=([^&]+)/, 1, true);
        if (!episode || !source) throw new Error("AnimeXifan 播放 ID 格式错误");
        const sourceId = source === "AL" ? 1 : source === "CS" ? 2 : source === "xfy2" ? 5 : 4;
        const body = await requestJson(apiHost + "/functions/v1/issue-web-playback", Object.assign({}, headers, {
            "Content-Type": "application/json",
        }), {action: "fallback", episode_id: Number(episode), source_id: sourceId});
        if (!body.url) throw new Error("AnimeXifan 播放接口未返回 url");
        return player(body.url, headers);
    }
    async function search(keyword) {
        const apiHeaders = Object.assign({}, headers, {
            "Content-Type": "application/json",
            apikey: "sb_publishable_OBIVAWACIX6lPXrO98_z24_HcsmalkA",
        });
        const body = await requestJson(apiHost + "/rest/v1/rpc/search_animes", apiHeaders, {
            search_term: keyword, page_number: 1, items_per_page: 24, sort_by: "created_at", sort_order: "desc",
        });
        if (!Array.isArray(body)) throw new Error("AnimeXifan 搜索接口格式异常");
        return {list: body.filter((x) => x && x.id && x.title).map((x) => ({
            vod_id: host + "/anime/" + x.id, vod_name: x.title, vod_pic: x.cover_url || "",
            vod_remarks: textValue(x.release_year) + " · " + textValue(x.bangumi_score),
        }))};
    }
    return {home, homeVod, category, detail, search, play};
}

function createXBPQ(kind, options) {
    const preset = kind === "bashi" ? {
        host: "https://www.dongman84.com",
        class: [["28", "国漫"], ["30", "日漫"], ["31", "欧美动漫"], ["33", "动漫电影"]],
        category: "{host}/list-{tid}-{pg}.html",
        search: "{host}/s--------------.html?wd={wd}",
        selector: "ul.v_list li div.item",
        title: "a.title", href: "a.title", pic: "a.cover",
        detailTitle: "h1.v_title a", detailPic: "div.cover img", content: "div#intro",
        line: "div#play_list ul.play_list", episode: "li a",
    } : {
        host: "https://next.xifanacg.com",
        class: [["tv", "TV动画"], ["movie", "剧场版"], ["ova", "OVA"], ["web", "Web动画"], ["other", "其他"]],
        category: "{host}/browse?type=2&format={tid}&sort=created_at&page={pg}",
    };
    const supplied = objectValue(options.config || options.xbpq || options.rule || {});
    const rule = Object.assign({}, preset, supplied);
    if (!rule.host && !options.url) throw new Error("XBPQ 配置缺少 host/url");
    const host = trimHost(options.url || rule.host);
    if (!rule.category || !rule.selector) {
        return kind === "xifan" ? createAnimeXifan(options) : createAnimeBashi(options);
    }
    const headers = Object.assign({"User-Agent": UA, Referer: host + "/"}, objectValue(options.headers || rule.headers));
    function home() {
        return {class: array(rule.class).map((x) => Array.isArray(x) ?
            {type_id: textValue(x[0]), type_name: textValue(x[1])} :
            {type_id: textValue(x.type_id || x.id), type_name: textValue(x.type_name || x.name)})};
    }
    async function cards(url) {
        const html = await requestText(url, headers);
        const data = query(html, {rows: {selector: String(rule.selector), all: true, fields: {
            href: {selector: String(rule.href || "a"), attribute: "href"},
            title: {selector: String(rule.title || "a"), attribute: "title"},
            text: {selector: String(rule.title || "a")},
            pic: {selector: String(rule.pic || "img"), attribute: rule.picAttr || "src"},
            lazyPic: {selector: String(rule.pic || "img"), attribute: "data-bg"},
            remark: {selector: String(rule.remark || ".desc")},
        }}});
        return array(data.rows).filter((x) => x.href).map((x) => ({
            vod_id: absolute(host, x.href), vod_name: clean(x.title || x.text),
            vod_pic: absolute(host, x.pic || x.lazyPic), vod_remarks: clean(x.remark),
        }));
    }
    async function category(tid, pg) {
        const template = String(rule.category);
        return {page: pg, list: await cards(template.replaceAll("{host}", host).replaceAll("{tid}", encodeURIComponent(tid)).replaceAll("{pg}", pg))};
    }
    async function detail(ids) {
        const url = absolute(host, ids[0]);
        const html = await requestText(url, headers);
        if (kind === "xifan" && !rule.detailTitle) return createAnimeXifan(options).detail(ids);
        const parsed = query(html, {
            title: {selector: String(rule.detailTitle || "h1")},
            pic: {selector: String(rule.detailPic || "img"), attribute: rule.detailPicAttr || "src"},
            content: {selector: String(rule.content || "")},
            lines: {selector: String(rule.line || "ul"), all: true, fields: {
                episodes: {selector: String(rule.episode || "a"), all: true, fields: {name: {}, href: {attribute: "href"}}},
            }},
        });
        const from = [], play = [];
        array(parsed.lines).forEach((line, index) => {
            const episodes = array(line.episodes).filter((x) => x.href).map((x) =>
                safeName(clean(x.name)) + "$" + absolute(host, x.href));
            if (episodes.length) { from.push(rule.lineName || "线路" + (index + 1)); play.push(episodes.join("#")); }
        });
        if (!from.length) throw new Error("XBPQ 详情没有可用播放列表");
        return {list: [{
            vod_id: url, vod_name: clean(parsed.title), vod_pic: absolute(host, parsed.pic),
            vod_content: clean(parsed.content), vod_play_from: from.join("$$$"), vod_play_url: play.join("$$$"),
        }]};
    }
    async function search(keyword) {
        if (!rule.search) {
            return kind === "xifan" ? createAnimeXifan(options).search(keyword) : createAnimeBashi(options).search(keyword);
        }
        const url = String(rule.search).replaceAll("{host}", host).replaceAll("{wd}", encodeURIComponent(keyword));
        return {list: await cards(url)};
    }
    function play(flag, id) {
        if (kind === "bashi") return createAnimeBashi(options).play(flag, id);
        if (kind === "xifan") return createAnimeXifan(options).play(flag, id);
        throw new Error("XBPQ 播放规则未实现");
    }
    return {home, homeVod: () => ({list: []}), category, detail, search, play};
}

function createAnimeGHG(options) {
    const host = trimHost(options.url || options.host || "http://bkbfdm.cenmo.fun");
    const aesKey = utf8("ziISjqkXPsGUMRNGyWigxDGtJbfTdcGv");
    const aesIv = utf8("WonrnVkxeIxDcFbv");
    let channels = null, channelsAt = 0;

    async function api(path, params) {
        const query = Object.keys(params || {}).filter((key) => textValue(params[key])).map((key) =>
            encodeURIComponent(key) + "=" + encodeURIComponent(textValue(params[key]))).join("&");
        const timestamp = String(Date.now());
        const authSource = "0.1.0-" + timestamp + "-3-1.0.0-win32";
        const authentication = base64Encode(aesCbcEncrypt(utf8(base64Encode(utf8(authSource))), aesKey, aesIv));
        const headers = {
            Accept: "application/json", "Content-Type": "application/json", "x-version": "2024-09-24",
            appid: "4150439554430627", system: "3", requrl: host, ts: timestamp,
            authentication, "User-Agent": "Mozilla/5.0",
        };
        const raw = await requestText(host + path + (query ? "?" + query : ""), headers);
        let value;
        if (raw.trim().startsWith("{")) {
            value = JSON.parse(raw);
        } else {
            value = decryptEnvelope(raw);
        }
        if (Number(value.code) !== 20000) {
            throw new Error("AnimeGHG 接口失败（code " + textValue(value.code) + (value.message || value.msg ? "：" + (value.message || value.msg) : "") + "）");
        }
        return value.data && typeof value.data === "object" ? value.data : value;
    }
    async function channelData() {
        if (channels && Date.now() - channelsAt < 1800000) return channels;
        const value = await api("/pc/channel", {"top-level": "true"});
        channels = array(Array.isArray(value) ? value : value.data || value.list);
        if (!channels.length) throw new Error("AnimeGHG 分类数据格式异常");
        channelsAt = Date.now();
        return channels;
    }
    async function home(filter) {
        const rows = await channelData();
        const classes = [], filters = {};
        for (const row of rows) {
            if (!row.id || !row.name) continue;
            const id = textValue(row.id);
            classes.push({type_id: id, type_name: row.name});
            if (filter) {
                const options = [];
                addGhgFilter(options, "type", "类型", row.types);
                addGhgFilter(options, "area", "地区", row.areas);
                addGhgFilter(options, "year", "年份", row.years);
                options.push(filterRule("sort", "排序", [
                    ["综合排序", "default"], ["最新上线", "addtime"], ["热度最高", "hits"],
                    ["最好评", "gold"], ["最多播放", "weight"],
                ]));
                filters[id] = options;
            }
        }
        return {class: classes, filters, list: []};
    }
    function addGhgFilter(result, key, name, values) {
        const options = [];
        for (const raw of array(values)) {
            const value = textValue(raw).trim();
            if (value && !options.some((x) => x.v === value)) options.push({n: value, v: value});
        }
        if (options.length) result.push({key, name, value: [{n: "全部", v: ""}, ...options]});
    }
    async function list(path, params, pg) {
        const data = await api(path, params);
        const total = Math.max(0, Number(data.total) || 0);
        return {page: pg, pagecount: Math.max(1, Math.ceil(total / 24)), limit: 24, total,
            list: array(data.items).map(ghgCard).filter(Boolean)};
    }
    function category(tid, pg, extend) {
        return list("/pc/video/list", {
            channel: tid, page: pg, limit: 24, type: extend.type || extend.class || "",
            area: extend.area || "", year: extend.year || "", sort: extend.sort || "default",
        }, pg);
    }
    async function detail(ids) {
        const result = [];
        for (const id of ids) {
            if (!/^\d+$/.test(id)) throw new Error("AnimeGHG 详情 ID 必须为数字");
            const data = await api("/pc/video/detail", {id});
            const item = ghgCard(data);
            if (!item) throw new Error("AnimeGHG 详情数据不完整: " + id);
            const from = [], plays = [];
            for (const source of array(data.parts)) {
                if (!source || !source.play) continue;
                const episodes = array(source.part).map(String).filter((x) => x.trim()).map((part) => {
                    const payload = base64UrlEncode(JSON.stringify({id, play: source.play, part: part.trim()}));
                    return safeName(part) + "$dmghg:" + payload;
                });
                if (episodes.length) {
                    from.push(safeName(source.play_zh || source.play));
                    plays.push(episodes.join("#"));
                }
            }
            if (!from.length) {
                from.push("播放");
                plays.push("");
            }
            result.push(Object.assign(item, {
                vod_year: data.year || "", vod_area: data.area || "", vod_actor: data.actor || "",
                vod_director: data.director || "", vod_content: data.content || "",
                vod_play_from: from.join("$$$"), vod_play_url: plays.join("$$$"),
            }));
        }
        return {list: result};
    }
    async function play(flag, id) {
        let token;
        try { token = JSON.parse(utf8String(base64UrlBytes(id.slice(6)))); } catch (_) {
            throw new Error("AnimeGHG 播放 ID 无效，请重新打开详情");
        }
        if (!id.startsWith("dmghg:") || !/^\d+$/.test(textValue(token.id)) || !token.play || !token.part) {
            throw new Error("AnimeGHG 播放 ID 无效，请重新打开详情");
        }
        const data = await api("/pc/video/play", {id: token.id, play: token.play, part: token.part});
        const rows = array(Array.isArray(data) ? data : data.data || data.list);
        if (!rows.length) throw new Error("AnimeGHG 此剧集暂无可用线路");
        const urls = [];
        for (const row of rows) {
            const raw = textValue(row.url).trim();
            const parse = textValue(row.parse);
            let resolved = [];
            if (parse.includes("wrap_md5_id")) resolved = await resolveWrapped(row, raw, parse);
            else if (/^https?:/.test(raw)) resolved = [raw];
            for (const url of resolved) urls.push(safeName(row.res || "默认"), url);
        }
        if (!urls.length) throw new Error("AnimeGHG 上游未返回可播放的媒体地址");
        const values = [];
        for (let i = 0; i + 1 < urls.length; i += 2) values.push({n: urls[i], v: urls[i + 1]});
        return {parse: 0, jx: 0, url: values[0].v, quality: values.length > 1 ? {values, position: 0} : undefined};
    }
    async function resolveWrapped(row, raw, parse) {
        if (!/^(?:new-)?[a-f0-9]{32}$/i.test(raw)) throw new Error("AnimeGHG 尚不支持此线路的播放解析规则");
        const keyText = extractRuleString(parse, "MD5_AES_KEY"), ivText = extractRuleString(parse, "MD5_AES_IV");
        const key = utf8(keyText), iv = utf8(ivText);
        if (key.length !== 16 || iv.length !== 16) throw new Error("AnimeGHG 播放规则的 AES 参数无效");
        const auth = extractRuleObject(parse, "API_AUTH_CONFIG");
        const headerAuth = extractRuleObject(parse, "API_HEADER_AUTH");
        const path = "/" + extractRuleString(auth, "PATH").replace(/^\/+|\/+$/g, "");
        const nonce = randomHex(20).slice(0, 4);
        const reversed = Array.from(raw.replace(/^new-/, "").toLowerCase()).reverse().join("");
        const marker = md5(nonce + ":" + reversed + ":" + keyText + ":" + ivText).slice(0, 2);
        const payload = nonce + "-" + reversed.slice(0, 16) + marker + reversed.slice(16);
        const encoded = base64Encode(aesCbcEncrypt(utf8(payload), key, iv)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
        const expire = Number(match(auth, /\bEXPIRE\s*=\s*(\d+)/)) || 600;
        const until = Math.floor(Date.now() / 1000) + expire;
        const random = randomHex(16);
        const signature = md5(path + "-" + until + "-" + random + "-0-" + extractRuleString(auth, "KEY"));
        const sign = "sign=" + until + "-" + random + "-0-" + signature;
        const primary = ghgAuth(extractRuleString(headerAuth, "KEY"), [], path, encoded, sign, expire);
        const extra = ghgAuth(extractRuleString(headerAuth, "EXTRA_KEY"), [primary], path, encoded, sign, 0);
        const check = ghgAuth(extractRuleString(headerAuth, "CHECK_KEY"), [primary, extra], path, encoded, sign, 0);
        const endpoint = extractRuleString(parse, "API_ENDPOINT") + encodeURIComponent(encoded) + "&" + sign;
        if (!/^https?:/.test(endpoint)) throw new Error("AnimeGHG 播放解析地址无效");
        const headers = {
            Accept: "*/*", Connection: "keep-alive", "User-Agent": "Mozilla/5.0",
        };
        headers[extractRuleString(headerAuth, "HEADER")] = primary;
        headers[extractRuleString(headerAuth, "EXTRA_HEADER")] = extra;
        headers[extractRuleString(headerAuth, "PROBE_HEADER")] = extractRuleString(headerAuth, "PROBE_KEY");
        headers[extractRuleString(headerAuth, "CHECK_HEADER")] = check;
        const body = await requestJson(endpoint, headers);
        if (Number(body.code) !== 0) throw new Error("AnimeGHG 上游未返回可播放媒体地址");
        const addresses = array(body.data && body.data.playAddr).slice().sort((a, b) =>
            Number(a.size || 0) - Number(b.size || 0));
        const result = [];
        for (const address of addresses) {
            if (!address.addr || !address.m3u8FileDomain) continue;
            const domain = decryptMedia(iv, key, address.m3u8FileDomain);
            const pathPart = decryptMedia(iv, key, address.addr);
            let url = domain + pathPart;
            if (!/^https?:/.test(url)) continue;
            url = url.replace("play.ddmm.hzhcbkj.cn", "m3bkbfdm.hzhcbkj.cn")
                .replace("new.ddmm.hzhcbkj.cn", "m3bkbfdm.hzhcbkj.cn")
                .replace("bdmov.a.yximgs.com", "v4-kling.kechuangai.com")
                .replace("hwmov6.a.yximgs.com", "v4-kling.kechuangai.com");
            if (domain.includes("anixx.r2")) url = "https://sns-music.xhscdn.com/104002e031m0qe7o84s0m6saf3o";
            result.push(url);
        }
        if (!result.length) throw new Error("AnimeGHG 上游未返回可播放媒体地址");
        return result;
    }
    function decryptMedia(keyIvSource, aesKeySource, value) {
        try {
            return utf8String(aesCbcDecrypt(base64Bytes(value), keyIvSource, aesKeySource)).trim();
        } catch (_) { return value; }
    }
    function ghgAuth(key, previous, path, encoded, sign, expire) {
        const until = expire > 0 ? Math.floor(Date.now() / 1000) + expire : 0;
        const nonce = randomHex(20).slice(0, 20);
        const fields = [path, encoded, sign];
        if (until) fields.push(String(until));
        fields.push(...previous, nonce, key);
        return "v1:" + (until ? String(until) + ":" : "") + nonce + ":" + md5(fields.join("|"));
    }
    function search(keyword, pg) {
        return list("/pc/video/search", {key: keyword, page: pg, limit: 24}, pg);
    }
    function ghgCard(row) {
        if (!row || row.id == null || !row.name) return null;
        const pic = textValue(row.pic);
        return {vod_id: textValue(row.id), vod_name: row.name, vod_pic: /^https?:/.test(pic) ? pic : "",
            vod_remarks: row.continu || ""};
    }
    return {home, homeVod: () => ({list: []}), category, detail, search, play};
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
function objectValue(value) {
    if (!value) return {};
    if (typeof value === "string") {
        try { value = JSON.parse(value); } catch (_) { throw new Error("XBPQ config 不是有效 JSON"); }
    }
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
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
function unsupportedSearch(name) {
    return async () => { throw new Error(name + " 搜索未实现：反编译源未提供可用搜索端点"); };
}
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
function animeId(url) {
    const value = match(url, /\/anime\/(\d+)/);
    if (!value) throw new Error("AnimeXifan 动漫 URL 缺少 anime ID");
    return value;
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
function filterRule(key, name, values) {
    return {key, name, value: values.map((x) => ({n: x[0], v: x[1]}))};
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
function extractRuleString(source, name) {
    const found = match(source, new RegExp("\\b" + escapeRegExp(name) + "\\s*=\\s*\"([^\"\\r\\n]*)\""));
    if (!found) throw new Error("AnimeGHG 播放规则缺少参数 " + name);
    return found;
}
function extractRuleObject(source, name) {
    const expression = new RegExp("\\b" + escapeRegExp(name) + "\\s*=\\s*\\{([\\s\\S]*?)\\}");
    const found = match(source, expression);
    if (!found) throw new Error("AnimeGHG 播放规则缺少配置 " + name);
    return found;
}
function escapeRegExp(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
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
function concatBytes(...parts) {
    const out = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
    let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.length; }
    return out;
}
function randomHex(length) {
    let out = "";
    while (out.length < length) out += Math.floor(Math.random() * 256).toString(16).padStart(2, "0");
    return out.slice(0, length);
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

const AES_SBOX = Uint8Array.from([
    0x63,0x7c,0x77,0x7b,0xf2,0x6b,0x6f,0xc5,0x30,0x01,0x67,0x2b,0xfe,0xd7,0xab,0x76,
    0xca,0x82,0xc9,0x7d,0xfa,0x59,0x47,0xf0,0xad,0xd4,0xa2,0xaf,0x9c,0xa4,0x72,0xc0,
    0xb7,0xfd,0x93,0x26,0x36,0x3f,0xf7,0xcc,0x34,0xa5,0xe5,0xf1,0x71,0xd8,0x31,0x15,
    0x04,0xc7,0x23,0xc3,0x18,0x96,0x05,0x9a,0x07,0x12,0x80,0xe2,0xeb,0x27,0xb2,0x75,
    0x09,0x83,0x2c,0x1a,0x1b,0x6e,0x5a,0xa0,0x52,0x3b,0xd6,0xb3,0x29,0xe3,0x2f,0x84,
    0x53,0xd1,0x00,0xed,0x20,0xfc,0xb1,0x5b,0x6a,0xcb,0xbe,0x39,0x4a,0x4c,0x58,0xcf,
    0xd0,0xef,0xaa,0xfb,0x43,0x4d,0x33,0x85,0x45,0xf9,0x02,0x7f,0x50,0x3c,0x9f,0xa8,
    0x51,0xa3,0x40,0x8f,0x92,0x9d,0x38,0xf5,0xbc,0xb6,0xda,0x21,0x10,0xff,0xf3,0xd2,
    0xcd,0x0c,0x13,0xec,0x5f,0x97,0x44,0x17,0xc4,0xa7,0x7e,0x3d,0x64,0x5d,0x19,0x73,
    0x60,0x81,0x4f,0xdc,0x22,0x2a,0x90,0x88,0x46,0xee,0xb8,0x14,0xde,0x5e,0x0b,0xdb,
    0xe0,0x32,0x3a,0x0a,0x49,0x06,0x24,0x5c,0xc2,0xd3,0xac,0x62,0x91,0x95,0xe4,0x79,
    0xe7,0xc8,0x37,0x6d,0x8d,0xd5,0x4e,0xa9,0x6c,0x56,0xf4,0xea,0x65,0x7a,0xae,0x08,
    0xba,0x78,0x25,0x2e,0x1c,0xa6,0xb4,0xc6,0xe8,0xdd,0x74,0x1f,0x4b,0xbd,0x8b,0x8a,
    0x70,0x3e,0xb5,0x66,0x48,0x03,0xf6,0x0e,0x61,0x35,0x57,0xb9,0x86,0xc1,0x1d,0x9e,
    0xe1,0xf8,0x98,0x11,0x69,0xd9,0x8e,0x94,0x9b,0x1e,0x87,0xe9,0xce,0x55,0x28,0xdf,
    0x8c,0xa1,0x89,0x0d,0xbf,0xe6,0x42,0x68,0x41,0x99,0x2d,0x0f,0xb0,0x54,0xbb,0x16,
]);
const AES_INV_SBOX = (() => {
    const out = new Uint8Array(256);
    for (let i = 0; i < 256; i++) out[AES_SBOX[i]] = i;
    return out;
})();
function aesExpand(key) {
    if (![16, 24, 32].includes(key.length)) throw new Error("AES key 长度无效");
    const nk = key.length / 4, nr = nk + 6;
    const output = new Uint8Array((nr + 1) * 16);
    output.set(key);
    let made = key.length, rcon = 1;
    while (made < output.length) {
        const temp = Array.from(output.slice(made - 4, made));
        if (made % key.length === 0) {
            temp.push(temp.shift());
            for (let i = 0; i < 4; i++) temp[i] = AES_SBOX[temp[i]];
            temp[0] ^= rcon; rcon = aesMul(rcon, 2);
        } else if (nk > 6 && made % key.length === 16) {
            for (let i = 0; i < 4; i++) temp[i] = AES_SBOX[temp[i]];
        }
        for (let i = 0; i < 4; i++) {
            output[made] = output[made - key.length] ^ temp[i];
            made++;
        }
    }
    return {keys: output, rounds: nr};
}
function aesAddRound(state, keys, round) {
    for (let i = 0; i < 16; i++) state[i] ^= keys[round * 16 + i];
}
function aesShift(state, inverse) {
    const old = state.slice();
    for (let row = 1; row < 4; row++) for (let col = 0; col < 4; col++)
        state[row + col * 4] = old[row + ((col + (inverse ? -row : row) + 4) % 4) * 4];
}
function aesMul(a, b) {
    let result = 0;
    while (b) {
        if (b & 1) result ^= a;
        a = (a << 1) ^ ((a & 0x80) ? 0x11b : 0); b >>= 1;
    }
    return result;
}
function aesMix(state, inverse) {
    const old = state.slice(), matrix = inverse ? [14,11,13,9] : [2,3,1,1];
    for (let col = 0; col < 4; col++) {
        const at = col * 4, source = old.slice(at, at + 4);
        for (let row = 0; row < 4; row++) state[at + row] = matrix.reduce((value, factor, k) =>
            value ^ aesMul(source[(row + k) % 4], factor), 0);
    }
}
function aesBlock(input, key, decrypt) {
    const state = input.slice(), {keys, rounds} = aesExpand(key);
    if (!decrypt) {
        aesAddRound(state, keys, 0);
        for (let round = 1; round <= rounds; round++) {
            for (let i = 0; i < 16; i++) state[i] = AES_SBOX[state[i]];
            aesShift(state, false);
            if (round < rounds) aesMix(state, false);
            aesAddRound(state, keys, round);
        }
    } else {
        aesAddRound(state, keys, rounds);
        for (let round = rounds - 1; round >= 0; round--) {
            aesShift(state, true);
            for (let i = 0; i < 16; i++) state[i] = AES_INV_SBOX[state[i]];
            aesAddRound(state, keys, round);
            if (round) aesMix(state, true);
        }
    }
    return state;
}
function aesCbcEncrypt(input, key, iv) {
    if (iv.length !== 16) throw new Error("AES IV 长度无效");
    const padding = 16 - input.length % 16;
    const padded = concatBytes(input, Uint8Array.from({length: padding}, () => padding));
    const out = new Uint8Array(padded.length); let previous = iv.slice();
    for (let offset = 0; offset < padded.length; offset += 16) {
        const block = padded.slice(offset, offset + 16);
        for (let i = 0; i < 16; i++) block[i] ^= previous[i];
        previous = aesBlock(block, key, false); out.set(previous, offset);
    }
    return out;
}
function aesCbcDecrypt(input, key, iv) {
    if (!input.length || input.length % 16 || iv.length !== 16) throw new Error("AES 密文或 IV 长度错误");
    const out = new Uint8Array(input.length); let previous = iv.slice();
    for (let offset = 0; offset < input.length; offset += 16) {
        const current = input.slice(offset, offset + 16), block = aesBlock(current, key, true);
        for (let i = 0; i < 16; i++) block[i] ^= previous[i];
        out.set(block, offset); previous = current;
    }
    const padding = out[out.length - 1];
    if (padding < 1 || padding > 16 || out.slice(out.length - padding).some((x) => x !== padding))
        throw new Error("AES PKCS7 padding 无效");
    return out.slice(0, out.length - padding);
}

function derRead(bytes, at) {
    const tag = bytes[at++]; let length = bytes[at++];
    if (length & 128) {
        const count = length & 127; length = 0;
        for (let i = 0; i < count; i++) length = length * 256 + bytes[at++];
    }
    return {tag, value: bytes.slice(at, at + length), next: at + length};
}
function derChildren(bytes) {
    const out = [];
    for (let at = 0; at < bytes.length;) {
        const item = derRead(bytes, at); out.push(item); at = item.next;
    }
    return out;
}
function bigintBytes(bytes) {
    let out = 0n;
    for (const byte of bytes) out = out << 8n | BigInt(byte);
    return out;
}
function bigintToBytes(value, length) {
    const out = new Uint8Array(length);
    for (let i = length - 1; i >= 0; i--) { out[i] = Number(value & 255n); value >>= 8n; }
    return out;
}
function modPow(base, exponent, modulus) {
    let out = 1n; base %= modulus;
    while (exponent) {
        if (exponent & 1n) out = out * base % modulus;
        exponent >>= 1n; base = base * base % modulus;
    }
    return out;
}
function pkcs8Parts() {
    const root = derRead(base64Bytes(GHG_PRIVATE_KEY), 0), outer = derChildren(root.value);
    const octet = outer[2] && outer[2].value;
    if (!octet) throw new Error("AnimeGHG PKCS#8 私钥格式错误");
    const inner = derRead(octet, 0), fields = derChildren(inner.value);
    if (fields.length < 4) throw new Error("AnimeGHG RSA 私钥字段缺失");
    return {n: bigintBytes(fields[1].value), d: bigintBytes(fields[3].value)};
}
function decryptEnvelope(raw) {
    const pieces = raw.trim().split(".");
    if (pieces.length !== 2) throw new Error("AnimeGHG 无效密文");
    const {n, d} = pkcs8Parts(), cipher = base64Bytes(pieces[0]);
    const length = Math.ceil(n.toString(2).length / 8);
    if (cipher.length !== length) throw new Error("AnimeGHG RSA 密文块长度错误");
    const decoded = bigintToBytes(modPow(bigintBytes(cipher), d, n), length);
    if (decoded[0] !== 0 || decoded[1] !== 2) throw new Error("AnimeGHG RSA 解密格式错误");
    let separator = 2;
    while (separator < decoded.length && decoded[separator] !== 0) separator++;
    if (separator < 10 || decoded.length - separator - 1 !== 16) throw new Error("AnimeGHG RSA padding 无效");
    const key = decoded.slice(separator + 1), iv = key.slice().reverse();
    return JSON.parse(utf8String(aesCbcDecrypt(base64Bytes(pieces[1]), key, iv)).trim());
}

const GHG_PRIVATE_KEY = "MIIEuwIBADANBgkqhkiG9w0BAQEFAASCBKUwggShAgEAAoIBAQC9seBMLsLkNymxzsY8Nm0Pln2pBeiE5vl0O/K3YDGQWcw0VKxMWu+zD/mOQFAQ2jEWUck24P+byyK01ZPx4IYS206rAiOqFN8svTxpJ5B4fA62PWHjO3g5oamTMnlVLYxHjAFsBux336KZYYG+F3i2fGQSlK8x0WbwW7SiRYtSyzbzoaymxc9DlPS77DITMvtx972p8TZOWwCNmIBVrJWIKPie5UPSJMRBi4c6Kr458/Vvgizneu/JEUDI3uC9+3Ez04xqKjGp1YjLVwZA5sGsXqwlZthb41GTPOl7jPkUmLKc/4us5DPfq7mYNLHotKtjBS6gk9H2PxZvASvKsnkdAgMBAAECggEAEbJgfHr4T5Yd26qwr7lcH1Io0vXsJUnvB7r3/8eHmDHobRFhKZZqOkhJPc4eKhRQ9AYZQXdoIT6oNDqgnLYXi/bNtgJzFVDxKRlWY3D/d14LeVDsquhHZQkB6uuQijO/nIUhNNTIhr5kSu7fzb4e0tdz9o/McFdaxR2pEmJuhwCo5ohE/z1Oo+PC2OGiXRuVoBm4GWckBdPi1XyK/5nINmcEkXN1A0DnLzqlSMBSyqFWz3klQcKXK9KFoDjLL0kha1Uqyz5Yv5YD/tGeC7jDZrLmfSrJOXOFXaHZXXh5yfkLrahRkz5iXEP0PqgVpu4LGtVRQtnfbFkLkNMyxjDCeQKBgQDCpAd7ChDT4rbempyH9aUmKpF02Y9aLXLhcjUdyczqIKUBFPtuKo6waMemYYqwToHjuh5cl7ER9O45jTn1pAP/JN2F8pJ8NXCNBHkAH1bIgnJyb3LIxTfvb11KZehbpKcQt+wNQ+2wtFboTysn2W/3lgI84IP+nmnGmFbuqa5EEwKBgQD5frNAn1+8xdgGsdSC5JyKgqH7+bLyR5l1uQRmpMvUmQoU1DEUbnpBu2D1DaaFjCQ2WogLJQCtvkr/FC8eLk2AxxXs/gjtu3WqbZ1BR+Ho8LbU9017L/hkWla+rxDB2KujdNyXTL5WgehZl5LdFubTay7SQZBGT9uuDdGyuokUDwKBgBIXxUo+qUnI7U7L+Hj68JsXoeXGw3iSePdT8nQOainpVu0+0hBvjEwBsW1Z69ZvtctBZckdoKwWpH5dDmIzGNwCxUTKQ6ugHBI/tC+6ugpxdcoFahoXmxd6tqVPy8WZDJ6VOjARfGrMmLeHhG9z2uCc5SBbjmmAuDxptMsCotxZAoGBALiJiFgyCYP86g35lm/CXC7u9JUFWeBuKQmz8ZdiKQl0sMo7MJomJPNdfxeCIzsALwCs8ZccpWXdLGeDLF6sbNLlbkg+lagRUbTfIsNYQbYj5Xeb+4k0MAs57pNXtZNLiZh7JXYbY2Vk7NDnlc9F0zFpQ9ZsfCQliR0yR3plEmLtAn9G1h4VRqeBI3CA55Ho7Sb8CxwNN1RUh2JjJd8nzv1PABmz6/ya2oAzSfuhlpTl0dcsR54chj+MIh8xVHNitpEZRb8wosoDdZE5fn92zUk54C8qEq874ffnq5r6VPfTpr8PVONxDF4TK7YlQUGIoIlhuiT3/5qCKjQe+GSkICSf";

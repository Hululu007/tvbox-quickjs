import {compatHttp, compatJson} from "../lib/runtime.js";
import LZString from "../lib/lz-string.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
const TIMEOUT = 15000;
const DOU_BAN_KEY = "0ac44ae016490db2204ce0a042db2916";

function createSpider(site) {
    let adapter;

    function init(ext) {
        const options = parseExt(ext, site);
        const key = String(options.adapter || options.provider || site && site.key || "").toLowerCase();
        const factory = adapters[key];
        if (!factory) throw new Error("不支持的媒体 Site.ext.adapter: " + key);
        adapter = factory();
        if (adapter.init) adapter.init(options);
        return "";
    }

    async function home(filter) {
        ensure();
        return adapter.home ? adapter.home(Boolean(filter)) : {class: [], filters: {}, list: []};
    }

    async function homeVod() {
        ensure();
        return adapter.homeVod ? adapter.homeVod() : {list: []};
    }

    async function category(tid, pg, filter, extend) {
        ensure();
        return adapter.category(String(tid || ""), pageNumber(pg), extend || filter || {});
    }

    async function detail(id) {
        ensure();
        return adapter.detail(Array.isArray(id) ? id.map(String) : String(id));
    }

    async function search(keyword, quick, pg) {
        ensure();
        if (!String(keyword || "").trim()) return {list: []};
        return adapter.search(String(keyword), pageNumber(pg));
    }

    async function play(flag, id, vipFlags) {
        ensure();
        return adapter.play(String(flag || ""), String(id || ""), vipFlags || []);
    }

    function ensure() {
        if (!adapter) throw new Error("爬虫未初始化");
    }

    return {init, home, homeVod, category, detail, search, play};
}

const adapters = {
    alllive: createAlllive,
    doudou: createDouDou,
    music: createMusic,
    mtv: createBili,
    k9580: createK9580,
    doubao: createDoubao,
    livegz: createK9580,
    yueting: createYueTing,
};

function createAlllive() {
    let base = "", cookie = "", huyaUid = "";
    function init(options) {
        base = first(options.url, options.api, options.host).replace(/\/+$/, "");
        if (!base) throw new Error("Alllive 需要 Site.ext 中的 API 地址");
        cookie = String(options.cookie || "");
    }
    async function home() {
        const classes = [
            ["bilibili", "哔哩"], ["douyu", "斗鱼"], ["huya", "虎牙"],
            ["sou", "🔍搜索"], ["PCgame", "网游"], ["djry", "单机热游"],
            ["syxx", "手游休闲"], ["yl", "娱乐天地"], ["kjwh", "科技文化"],
        ].map(([type_id, type_name]) => ({type_id, type_name}));
        return {class: classes, filters: {bilibili: categoryFilters(), douyu: categoryFilters(), huya: categoryFilters()}, list: []};
    }
    async function category(tid, pg, extend) {
        if (tid === "sou") return searchCards(true);
        if (tid.endsWith("sou9*9")) return search(String(extend.kw || ""), pg);
        if (!tid.includes("_") && ["PCgame", "djry", "syxx", "yl", "kjwh"].includes(tid)) tid = "douyu_" + tid;
        const parts = tid.split("_");
        const siteName = parts.shift();
        const cid = parts.join("_") || String(extend.type || extend.cid || "");
        let data;
        if (siteName === "bilibili" && !cid) {
            data = await getJson(base + "/api/bilibili/getRecommendRooms?page=" + pg);
        } else if (cid) {
            data = await getJson(base + "/api/" + siteName + "/getCategoryRooms?id=" + encodeURIComponent(cid) + "&pid=1&page=" + pg);
        } else {
            const categories = await getJson(base + "/api/" + siteName + "/getCategories");
            const root = arrayOf(categories.data);
            const firstCategory = root[0] && root[0].list && root[0].list[0];
            if (!firstCategory) return {list: []};
            return {list: root.flatMap((group) => (arrayOf(group.list)).map((item) => ({
                vod_id: siteName + "_" + item.cid, vod_name: item.name, vod_pic: item.pic,
                vod_remarks: group.name, style: {type: "list"},
            })))};
        }
        const body = data.data || {};
        if (body.cookie) cookie = String(body.cookie);
        return {list: arrayOf(body.list).map((item) => allLiveCard(siteName, item, body.cookie || cookie))};
    }
    async function detail(raw) {
        const parts = String(raw).split("_");
        const siteName = parts.shift();
        const id = parts.join("_").split("@")[0];
        const response = await getJson(base + "/api/" + siteName + "/getRoomDetail?id=" + encodeURIComponent(id));
        const item = response.data || {};
        const groups = arrayOf(item.stream).map((stream) => {
            const episodes = arrayOf(stream.lines).map((line) => String(line.name || "线路") + "$" + String(line.url || ""));
            return [String(stream.name || "直播"), episodes.join("#")];
        }).filter((x) => x[1]);
        return {list: [{
            vod_id: raw, vod_name: item.title, vod_pic: item.cover,
            vod_remarks: item.online ? String(item.online) : "",
            vod_director: item.siteId, vod_actor: item.nickname, type_name: item.category,
            vod_content: item.url || "", vod_play_from: groups.map((x) => x[0]).join("$$$"),
            vod_play_url: groups.map((x) => x[1]).join("$$$"),
        }]};
    }
    async function search(keyword, pg) {
        const words = String(keyword || "").trim();
        if (!words) return searchCards(false);
        for (const siteName of ["douyu", "huya"]) {
            const response = await getJson(base + "/api/" + siteName + "/searchRooms?page=" + pg + "&kw=" + encodeURIComponent(words));
            const rows = arrayOf((response.data || {}).list);
            if (rows.length) return {list: rows.map((item) => allLiveCard(siteName, item))};
        }
        return {list: []};
    }
    async function play(flag, id) {
        if (!/^https?:/.test(id)) id = "https:" + id.replace(/^\/\//, "");
        return player(id, {"Referer": base + "/"});
    }
    function allLiveCard(siteName, item, extraCookie) {
        return {
            vod_id: siteName + "_" + item.roomId,
            vod_name: item.title || item.nickname,
            vod_pic: item.cover,
            vod_remarks: item.nickname || item.category,
        };
    }
    function searchCards(folder) {
        return {list: [
            {vod_id: "douyusou9*9", vod_name: "斗鱼搜索", vod_pic: "", style: {type: "input"}},
            {vod_id: "huyasou9*9", vod_name: "虎牙搜索", vod_pic: "", style: {type: "input"}},
        ], folder};
    }
    function categoryFilters() {
        return [{key: "type", name: "分类", value: [{n: "默认", v: ""}]}];
    }
    return {init, home, homeVod: home, category, detail, search, play};
}

function createDouDou() {
    function home() {
        const classes = [
            ["hot_gaia", "热播电影"], ["tv_hot", "热播剧集"], ["show_hot", "热播综艺"],
            ["movie", "电影筛选"], ["tv", "电视筛选"],
            ["rank_list_movie", "电影榜单"], ["rank_list_tv", "电视剧榜单"],
        ];
        return {class: classes.map(([type_id, type_name]) => ({type_id, type_name})), list: []};
    }
    async function category(tid, pg, extend) {
        const sort = String(extend.sort || "T");
        const start = (pg - 1) * 20;
        const tags = String(extend.area || "");
        let url;
        if (tid === "hot_gaia" || tid === "tv_hot" || tid === "show_hot") {
            url = `https://frodo.douban.com/api/v2/${tid === "hot_gaia" ? "movie/hot_gaia" : tid === "tv_hot" ? "tv/recommend" : "subject_collection/show_hot"}`;
            url += `?apikey=${DOU_BAN_KEY}&sort=${encodeURIComponent(sort)}&count=20&start=${start}`;
            if (tags) url += "&area=" + encodeURIComponent(tags);
        } else if (tid.startsWith("rank_list")) {
            const kind = tid.endsWith("movie") ? "movie" : "tv";
            url = `https://frodo.douban.com/api/v2/${kind}/recommend?apikey=${DOU_BAN_KEY}&sort=${sort}&count=20&start=${start}`;
        } else {
            url = `https://frodo.douban.com/api/v2/${tid}/recommend?apikey=${DOU_BAN_KEY}&sort=${sort}&count=20&start=${start}`;
            if (extend.area) url += "&area=" + encodeURIComponent(extend.area);
            if (extend.type) url += "&tags=" + encodeURIComponent(extend.type);
        }
        const body = await getJson(url);
        const rows = body.items || body.subject_collection_items || body.subjects || [];
        return {list: rows.filter((x) => !(x.ad || x.playlist)).map(doubanCard)};
    }
    function doubanCard(item) {
        const subject = item.subject || item;
        const pic = subject.pic && (subject.pic.normal || subject.pic.large || subject.pic.small);
        return {
            vod_id: "msearch:###" + String(subject.title || subject.id || "").split("###")[0] + "###" + (subject.id || ""),
            vod_name: subject.title || item.title,
            vod_pic: pic,
            vod_remarks: subject.rating && subject.rating.value != null ? "评分：" + subject.rating.value : "",
        };
    }
    async function detail(id) {
        const value = String(Array.isArray(id) ? id[0] : id || ""), parts = value.split("###");
        let name = parts[1] || parts[0] || "";
        try { name = decodeURIComponent(name); } catch (_) {}
        return {list: [{vod_id: value, vod_name: name.replace(/^msearch:/, "") || "豆瓣条目", vod_pic: "",
            vod_content: "豆瓣为元数据索引，请通过名称搜索可播放源。", vod_play_from: "", vod_play_url: ""}]};
    }
    return {home, homeVod: () => ({list: []}), category, detail, search: emptySearch, play: directPlay};
}

function createMusic() {
    const host = "http://www.4c44.com";
    let cookie = "";
    const fallbackPic = "https://img07.sogoucdn.com/v2/thumb/retype_exclude_gif/ext/auto/q/95/crop/xy/ai/t/0/?appid=122&url=https://s1.imagehub.cc/images/2026/03/01/9991fceaab9b26082b523d691e3616f5.md.jpg";
    function init(options) { cookie = String(options.cookie || ""); }
    async function home() {
        const html = await text(host, {headers: musicHeaders()});
        const parsed = htmlQuery(html, {queries: {links: {selector: "div.pull-right > div > ul > li > a", all: true, fields: {href: {attribute: "href"}, title: {attribute: "title"}}}}});
        const classes = [{type_id: "sou", type_name: "🔍搜索"}];
        for (const row of parsed.links || []) classes.push({type_id: stripHtmlSuffix(row.href), type_name: clean(row.title)});
        return {class: classes, list: []};
    }
    async function category(tid, pg) {
        if (tid === "sou") return {list: [{vod_id: "sou9*9", vod_name: "可搜索 歌星/歌名", vod_pic: fallbackPic, style: {type: "input"}}]};
        if (tid.startsWith("sou9*9") || tid.startsWith("/so/")) return search(tid.split("*9").pop(), pg);
        const url = absolute(host, "/" + tid.replace(/^\/+/, "") + "/" + pg + ".html");
        return parseMusicList(await text(url, {headers: musicHeaders()}), host);
    }
    async function detail(id) {
        const html = await text(absolute(host, id), {headers: musicHeaders()});
        const parsed = htmlQuery(html, {queries: {
            title: {selector: ".play_list h1"},
            rows: {selector: ".play_list > ul > li", all: true, fields: {
                name: {selector: ".name a"}, href: {selector: ".name a", attribute: "href"},
                pic: {selector: "img", attribute: "src"}, mv: {selector: ".mv a", attribute: "href"},
            }},
        }});
        const rows = parsed.rows || [];
        const media = rows.map((row) => clean(row.name) + "$" + absolute(host, row.href));
        return {list: [{
            vod_id: id, vod_name: clean(parsed.title), vod_pic: absolute(host, rows[0] && rows[0].pic || fallbackPic),
            vod_play_from: "音乐", vod_play_url: media.join("#"),
        }]};
    }
    async function search(keyword, pg) {
        return parseMusicList(await text(host + "/so/" + encodeURIComponent(keyword) + ".html", {headers: musicHeaders()}));
    }
    function parseMusicList(html) {
        const parsed = htmlQuery(html, {queries: {lists: {selector: "div.lksinger_list > ul > li,div.singer_list > ul > li,div.video_list > ul > li,.ilingku_fl > li", all: true, fields: {
            name: {selector: ".name a"}, href: {selector: ".name a", attribute: "href"}, pic: {selector: "img", attribute: "src"},
        }}}});
        return {list: (parsed.lists || []).map((row) => ({vod_id: row.href, vod_name: clean(row.name), vod_pic: absolute(host, row.pic || fallbackPic)}))};
    }
    async function play(flag, id) {
        if (/radio/i.test(id)) return player(id, musicHeaders());
        const html = await text(absolute(host, id), {headers: musicHeaders()});
        const match = html.match(/"music","(.*?)"/);
        if (match && match[1]) return player(host + "/data/down.php?ac=vplay&id=" + match[1] + "&q=1080", musicHeaders());
        if (/^https?:/.test(id)) return player(id, musicHeaders());
        throw new Error("Music 未找到可播放音乐地址");
    }
    function musicHeaders() { return {"User-Agent": UA, "Cookie": cookie, "Referer": host + "/"}; }
    return {init, home, category, detail, search, play};
}

function createBili() {
    let cookie = "", classes = [], fingerprinted = false;
    function init(options) {
        cookie = String(options.cookie || options.token || "");
        if (!cookie && options.SESSDATA) cookie = "SESSDATA=" + options.SESSDATA;
        classes = arrayOf(options.classes || options.peizhi);
    }
    async function home() {
        const values = classes.map((item) => {
            if (typeof item === "string") {
                const p = item.split("#");
                return {type_id: p.slice(1).join("#") || p[0], type_name: p[0]};
            }
            return {type_id: String(item.type_id || item.id || item.url || ""), type_name: String(item.type_name || item.name || item.title || "")};
        });
        const result = {class: values, list: [], filters: {}};
        const filter = [
            {key: "order", name: "排序", value: [["默认", "totalrank"], ["播放", "click"], ["最新", "pubdate"], ["弹幕", "dm"]].map(([n, v]) => ({n, v}))},
            {key: "duration", name: "时长", value: [["全部", "0"], ["60分钟以上", "4"], ["30~60分钟", "3"], ["10~30分钟", "2"], ["10分钟以下", "1"]].map(([n, v]) => ({n, v}))},
        ];
        values.forEach((x) => { result.filters[x.type_id] = filter; });
        return result;
    }
    async function homeVod() {
        const body = await biliJson("https://api.bilibili.com/x/web-interface/popular?ps=20");
        return {list: biliCards(arrayOf((body.data || {}).list))};
    }
    async function category(tid, pg, extend) {
        let url = tid;
        if (url.includes("{pg}")) url = url.replace("{pg}", pg);
        else if (!/^https?:/.test(url)) url = "https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=" + encodeURIComponent(url) +
            "&order=" + encodeURIComponent(extend.order || "totalrank") + "&duration=" + encodeURIComponent(extend.duration || "0") + "&page=" + pg + "&tid=";
        const response = await biliJson(url);
        const root = response.data || response;
        return {page: Number(root.page || pg), pagecount: Number(root.numPages || root.pagecount || 1), list: biliCards(root.result || root.vlist || root.list || [])};
    }
    async function detail(id) {
        const values = String(id).split("@");
        const aid = values[0].replace(/^av/, "");
        const body = await biliJson("https://api.bilibili.com/x/web-interface/view?aid=" + aid);
        const data = body.data || {};
        const pages = arrayOf(data.pages);
        const episodes = pages.length ? pages.map((page) => String(page.part || page.page) + "$" + aid + "+" + page.cid) :
            [String(data.title || "B站") + "$" + aid + "+" + (data.cid || "")];
        let related = [];
        if (data.bvid) {
            const result = await biliJson("https://api.bilibili.com/x/web-interface/archive/related?bvid=" + data.bvid);
            related = arrayOf(result.data).slice(0, 20).map((item) => String(item.title) + "$" + item.aid + "+" + item.cid);
        }
        return {list: [{
            vod_id: aid, vod_name: data.title, vod_pic: imageUrl(data.pic), vod_remarks: formatDuration(data.duration),
            vod_actor: data.owner && data.owner.name, vod_director: data.owner && data.owner.name, vod_content: data.desc,
            vod_play_from: related.length ? "B站$$$相关" : "B站",
            vod_play_url: episodes.join("#") + (related.length ? "$$$" + related.join("#") : ""),
        }]};
    }
    async function search(keyword, pg) {
        const url = "https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=" + encodeURIComponent(keyword) +
            "&order=totalrank&duration=0&page=" + pg;
        const body = await biliJson(url);
        return {list: biliCards((body.data || {}).result || [])};
    }
    async function play(flag, id) {
        const parts = String(id).split("+");
        const aid = parts[0], cid = parts[1] || "";
        const body = await biliJson(`https://api.bilibili.com/x/player/playurl?avid=${aid}&cid=${cid}&qn=120&fourk=1`);
        const row = (((body.data || {}).durl || [])[0]) || {};
        if (!row.url) throw new Error("Bili 播放接口未返回媒体地址");
        return player(row.url, biliHeaders());
    }
    async function biliJson(url) {
        if (!cookie && !fingerprinted) {
            fingerprinted = true;
            try {
                const fingerprint = await getJson("https://api.bilibili.com/x/frontend/finger/spi", {headers: biliHeaders()});
                const data = fingerprint.data || {};
                if (data.b_3) cookie = "buvid3=" + String(data.b_3) + "; buvid4=" + String(data.b_4 || "");
            } catch (_) {}
        }
        return getJson(url, {headers: biliHeaders()});
    }
    function biliHeaders() {
        return {"User-Agent": UA, "Referer": "https://www.bilibili.com/",
            "Origin": "https://www.bilibili.com", "Cookie": cookie};
    }
    function biliCards(rows) {
        return arrayOf(rows).map((item) => ({
            vod_id: String(item.aid || item.id || "").replace(/^av/, ""), vod_name: clean(item.title),
            vod_pic: imageUrl(item.pic || item.cover), vod_remarks: item.owner && item.owner.name || item.author || "",
        }));
    }
    return {init, home, homeVod, category, detail, search, play};
}

function createK9580() {
    const host = "https://www.9580.cc";
    const headers = {"User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8", "Accept-Language": "zh-CN,zh;q=0.9", "Referer": host + "/"};
    const cached = Object.create(null);
    function home() {
        return {class: sportsClasses()};
    }
    async function category(tid, pg) {
        if (tid === "live_tab" || tid === "live") {
            const data = await pageData(host);
            return {list: collectMatches(data).map((m) => sportCard(m, "live"))};
        }
        const suffix = tid === "replay_football" ? "1" : tid === "replay_basketball" ? "2" : "";
        const html = await text(host + "/huifang/" + (suffix || ""), {headers});
        const parsed = extractWindowPage(html);
        let matches = collectMatches(parsed);
        if (!matches.length) matches = matchObjects(jsonFromText(html));
        matches = suffix ? matches.filter((m) => sportType(m) === (suffix === "1" ? "football" : "basketball")) : matches;
        return {page: pg, pagecount: 1, list: matches.map((m) => sportCard(m, "replay"))};
    }
    async function detail(raw) {
        const [kind, id] = splitSportId(raw);
        if (kind === "live") {
            const data = await pageData(host);
            const match = collectMatches(data).find((m) => String(m.id) === id);
            if (!match) throw new Error("9580 未找到比赛数据");
            return sportDetail(match, match.lines || match.streams || [], "直播线路", id);
        }
        const result = await getJson(host + "/api/replay.php?id=" + encodeURIComponent(id), {headers});
        const list = arrayOf(result.list || result.data);
        return sportDetail(cached[id] || {id}, list, "回放线路", id);
    }
    async function play(flag, id) {
        if (!/^https?:/.test(id)) id = host + "/replay/" + encodeURIComponent(id);
        return player(id, headers);
    }
    async function pageData(url) {
        const html = await text(url, {headers});
        const data = extractWindowPage(html);
        collectMatches(data).forEach((m) => { cached[String(m.id)] = m; });
        return data;
    }
    return {home, category, detail, search: emptySearch, play};
}

function createDoubao() {
    const host = "https://www.xixizb.com";
    const headers = {"User-Agent": UA, "Accept": "application/json, text/plain, */*", "Referer": host + "/"};
    const cached = Object.create(null);
    function home() { return {class: sportsClasses()}; }
    async function category(tid, pg) {
        if (tid === "live_tab" || tid === "live") {
            const now = Date.now();
            const body = await getJson(host + "/api/v1/matches/window?from=" + (now - 86400000) + "&to=" + (now + 86400000), {headers});
            return {list: collectMatches(body).map((m) => sportCard(m, "live"))};
        }
        const body = await getJson(host + "/api/v1/replays?page=" + pg + "&pageSize=20", {headers});
        let items = arrayOf(body.items);
        if (tid === "replay_football") items = items.filter((x) => !/篮|NBA|CBA/i.test(String(x.league || x.sport)));
        if (tid === "replay_basketball") items = items.filter((x) => /篮|NBA|CBA/i.test(String(x.league || x.sport)));
        items.forEach((x) => { cached[String(x.matchId || x.id)] = x; });
        return {list: items.map((x) => sportCard(normalizeDoubao(x), "replay"))};
    }
    async function detail(raw) {
        const [kind, id] = splitSportId(raw);
        let data;
        if (kind === "live") {
            data = (await getJson(host + "/api/v1/matches/" + encodeURIComponent(id) + "/page", {headers})).match;
        } else {
            data = cached[id];
            if (!data) {
                const body = await getJson(host + "/api/v1/replays?matchId=" + encodeURIComponent(id), {headers});
                data = arrayOf(body.items)[0] || {};
            }
        }
        data = normalizeDoubao(data || {});
        const replay = kind === "replay" ? await getJson(host + "/api/v1/replays?matchId=" + encodeURIComponent(id), {headers}) : null;
        return sportDetail(data, arrayOf(replay && replay.items || data.lines || data.streams), kind === "live" ? "直播线路" : "回放线路", id);
    }
    async function play(flag, id) {
        if (!/^https?:/.test(id)) throw new Error("豆宝播放地址无效");
        return player(id, headers);
    }
    return {home, category, detail, search: emptySearch, play};
}

function createLiveGz() {
    let base = "https://api.rqqakqyn.com";
    const key = "KANGEQIU@8868!~.";
    const iv = "0200010900030207";
    const headers = {"User-Agent": "okhttp/3.12.0", "client-version": "3.0.4.0"};
    function init(options) { base = first(options.url, options.host).replace(/\/+$/, "") || base; }
    function home() {
        return {class: [
            {type_id: "1-0-0", type_name: "热播"},
            {type_id: "0-0-1", type_name: "足球"},
            {type_id: "0-0-2", type_name: "篮球"},
            {type_id: "0-37-0", type_name: "NBA"},
        ]};
    }
    async function category(tid, pg) {
        const rows = await liveGzRequest("/gz/live/sports?parameter=key", {frame: "0", hot: tid.split("-")[0], tag: tid.split("-")[1], type: tid.split("-")[2]});
        const result = arrayOf(rows);
        return {list: result.filter((x) => Number(x.m_status) === 2).map((x) => ({
            vod_id: [x.mid, x.match_id, x.ball_type].join("-"), vod_name: (teamName(x.home || x.home_team) + " - " + teamName(x.away || x.away_team)),
            vod_pic: x.cover || (x.home && x.home.logo), vod_remarks: liveRemark(x),
        }))};
    }
    async function detail(id) {
        const p = String(id).split("-");
        const value = await liveGzRequest("/gz/live/detail?parameter=key", {ball_type: p[2], match_id: p[1], mid: p[0]});
        const lines = arrayOf(value.live_line || value.live_lines || value.streams)
            .flatMap((line) => arrayOf(line && (line.lines || line.urls || line.list) || line))
            .map((line, index) => typeof line === "string" ? {name: "线路" + (index + 1), url: line} : line)
            .filter((line) => line && (line.m3u8 || line.url || line.stream_url));
        return {list: [{
            vod_id: id, vod_name: teamName(value.home) + " VS " + teamName(value.away),
            vod_pic: value.home && value.home.logo, vod_remarks: liveRemark(value), vod_content: "请勿相信视频中任何广告",
            vod_play_from: lines.length ? "吃瓜直播" : "",
            vod_play_url: lines.map((x, i) => (x.name || i + 1) + "$" + (x.m3u8 || x.url || x.stream_url)).join("#"),
        }]};
    }
    async function liveGzRequest(path, value) {
        const plain = JSON.stringify(value);
        const parameter = aesCbcEncrypt(plain, key, iv);
        const body = await postJson(base + path, {parameter}, {headers, postType: "form"});
        const cipher = body.data;
        if (!cipher) throw new Error("LiveGz 接口未返回加密数据");
        return JSON.parse(aesCbcDecrypt(cipher, key, iv));
    }
    async function play(flag, id) { return player(id, {}); }
    return {init, home, category, detail, search: emptySearch, play};
}

function createYueTing() {
    const contentHost = "https://json.tingyou8.vip/azybk/json_v1";
    const apiHosts = ["https://appp.fdhtbz.cn/api", "https://laopaoaappi.oobyvy.vip/api"];
    const session = "quickjs-" + Date.now().toString(36);
    const yueHeaders = {"User-Agent": "zybk/1.0.6"};
    function home() {
        const classes = [["2", "小说"], ["1", "评书"]].map(([type_id, type_name]) => ({type_id, type_name}));
        return {class: classes, filters: yueTingFilters()};
    }
    async function category(tid, pg, extend) {
        const group = extend && extend.class;
        const path = group ? `/types/${encodeURIComponent(group)}/comprehensive/p${pg}` : `/categories/${encodeURIComponent(tid)}/comprehensive/p${pg}`;
        return {list: yueCards(await yueEncryptedJson(contentHost + path)), page: pg, pagecount: pg + 1};
    }
    async function detail(raw) {
        const id = String(raw);
        const info = await yueEncryptedJson(contentHost + "/album_info/" + encodeURIComponent(id));
        const chapterData = await yueEncryptedJson(contentHost + "/album_chapters/" + encodeURIComponent(id));
        const episodes = arrayOf(chapterData.chapters).map((x) => x.title + "$" + id + "|||" + x.index);
        return {list: [{vod_id: id, vod_name: info.title, vod_pic: info.cover_url, type_name: info.cat,
            vod_actor: info.teller, vod_director: info.author, vod_content: info.title,
            vod_play_from: episodes.length ? "听听" : "", vod_play_url: episodes.join("#")}]};
    }
    async function search(keyword, pg) {
        const request = aesGcmEncrypt(JSON.stringify({keyword, page: pg}));
        const headers = {"User-Agent": yueHeaders["User-Agent"]};
        const response = await compatHttp("https://tingyoufm.com/api/search", {
            method: "POST", data: request, postType: "json", buffer: 1, headers,
            timeout: TIMEOUT, callTimeout: TIMEOUT,
        });
        assertHttp(response, "悦听搜索");
        const bytes = ArrayBuffer.isView(response.content)
            ? Array.from(response.content)
            : Array.isArray(response.content)
                ? response.content
                : Array.from(utf8(String(response.content || "")));
        if (!bytes.length) throw new Error("悦听搜索返回空响应");
        let body;
        try { body = JSON.parse(xChaChaDecrypt(bytes.map((x) => Number(x).toString(16).padStart(2, "0")).join(""))); }
        catch (error) { throw new Error("悦听搜索响应解密失败: " + String(error.message || error)); }
        return {list: yueCards(body.results)};
    }
    async function play(flag, id) {
        const [album, chapter] = String(id).split("|||");
        if (!album || chapter == null) throw new Error("悦听播放参数错误");
        const data = {album_id: album, chapter_idx: Number(chapter) || 0};
        let last = null;
        for (const host of apiHosts) {
            try {
                const headers = {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/147 Safari/537.36",
                    "Content-Type": "application/json", "Origin": "https://tingyou.fm", "Referer": "https://tingyou.fm/",
                    "X-Listening-Session": session, "X-Listening-Timezone": "Asia/Shanghai",
                };
                const body = await postJson(host + "/h5/listening/play", data, {headers, postType: "json"});
                if (body.play_url) return player(body.play_url, {"User-Agent": headers["User-Agent"], "Referer": headers.Referer});
                last = new Error("悦听播放地址为空");
            } catch (e) { last = e; }
        }
        throw last || new Error("悦听接口暂时不可用");
    }
    async function yueEncryptedJson(url) {
        const body = await getJson(url, {headers: {"User-Agent": "zybk/1.0.6"}});
        if (!body.payload) throw new Error("悦听接口返回格式错误");
        return JSON.parse(xChaChaDecrypt(body.payload));
    }
    return {home, category, detail, search, play};
}

function sportsClasses() {
    return [
        ["live_tab", "📡 赛事直播"], ["replay_all", "🎬 全部回放"],
        ["replay_football", "⚽ 足球回放"], ["replay_basketball", "🏀 篮球回放"],
    ].map(([type_id, type_name]) => ({type_id, type_name}));
}

function sportCard(item, kind) {
    const id = String(item.id || item.matchId || item.mid || "");
    const home = teamName(item.home);
    const away = teamName(item.away);
    const score = (item.homeScore != null && item.awayScore != null) ? item.homeScore + "-" + item.awayScore + " " : "";
    return {vod_id: kind + "###" + id, vod_name: home + " VS " + away, vod_pic: item.thumbnailPath || imageUrl(item.cover),
        vod_remarks: "🔴 " + score + " | " + (item.league || item.sport || "")};
}

function sportDetail(match, lines, label, id) {
    const items = arrayOf(lines).flatMap((line) => arrayOf(line.lines || line.urls || line.list || line).map((x) =>
        typeof x === "string" ? x : {name: x.name || line.name || "线路", url: x.url || x.m3u8 || line.url || ""}
    )).filter(Boolean);
    const episodes = items.map((item, index) => (typeof item === "string" ? "线路" + (index + 1) : item.name) + "$" +
        (typeof item === "string" ? item : item.url)).filter((x) => !x.endsWith("$"));
    const status = match.state || match.status || "";
    return {list: [{vod_id: id, vod_name: teamName(match.home) + " VS " + teamName(match.away), vod_pic: match.thumbnailPath || imageUrl(match.cover),
        vod_remarks: status, type_name: match.league, vod_content: "请勿相信视频中任何广告",
        vod_play_from: label, vod_play_url: episodes.join("#") || "暂无$"}]};
}

function normalizeDoubao(item) {
    item = item || {};
    return Object.assign({}, item, {
        id: item.matchId || item.id,
        home: item.home && item.home.name ? item.home : item.home,
        away: item.away && item.away.name ? item.away : item.away,
    });
}

function teamName(value) {
    if (value && typeof value === "object") return String(value.name || value.title || "");
    return String(value || "");
}

function collectMatches(value) {
    const found = [];
    const walk = (node, key) => {
        if (!node || typeof node !== "object") return;
        if (!Array.isArray(node) && (node.id != null || node.matchId != null) && (node.home != null || node.away != null)) {
            if (!found.some((x) => String(x.id || x.matchId) === String(node.id || node.matchId))) found.push(node);
        }
        if (Array.isArray(node)) node.forEach((x) => walk(x, key));
        else Object.keys(node).forEach((k) => {
            if (k === "matches" || k === "past" || k === "rp" || k === "items" || Array.isArray(node[k])) walk(node[k], k);
        });
    };
    walk(value, "");
    return found;
}

function matchObjects(value) {
    return collectMatches(value);
}

function extractWindowPage(html) {
    const marker = "window.PAGE=";
    const at = html.indexOf(marker);
    if (at < 0) {
        const script = htmlQuery(html, {queries: {value: {selector: "script#__NUXT__", all: false}}});
        return script.value ? jsonFromText(script.value) : {};
    }
    const start = at + marker.length;
    let depth = 0, quote = "", escaped = false, end = start;
    for (; end < html.length; end++) {
        const c = html[end];
        if (quote) {
            if (escaped) escaped = false;
            else if (c === "\\") escaped = true;
            else if (c === quote) quote = "";
        } else if (c === '"' || c === "'") quote = c;
        else if (c === "{" || c === "[") depth++;
        else if ((c === "}" || c === "]") && --depth === 0) { end++; break; }
        else if (!depth && c === ";") break;
    }
    try { return JSON.parse(html.slice(start, end)); } catch (e) { return jsonFromText(html.slice(start, end)); }
}

function jsonFromText(text) {
    const value = String(text || "");
    const start = value.search(/[\[{]/);
    if (start < 0) return {};
    for (let end = value.length; end > start; end--) {
        try { return JSON.parse(value.slice(start, end)); } catch (e) {}
    }
    return {};
}

function sportType(item) {
    return /篮|nba|cba|nbl|fiba|euroleague/i.test([item.sport, item.type, item.league, item.title].join(" ")) ? "basketball" : "football";
}

function splitSportId(raw) {
    const parts = String(raw).split("###");
    return [parts[0] || "live", parts.slice(1).join("###")];
}

function liveRemark(item) {
    const time = item.start_at || item.start || item.startsAt;
    return (time ? String(time).slice(0, 16).replace("T", " ") + " | " : "") + String(item.league || item.type || "");
}

function yueCards(rows) {
    return arrayOf(rows.data || rows).map((x) => ({vod_id: x.id, vod_name: x.title, vod_pic: x.cover_url, vod_remarks: x.teller || ""}));
}

function yueTingFilters() {
    const make = (rows) => [{key: "class", name: "类型", value: rows.map(([n, v]) => ({n, v}))}];
    return {
        "2": make([["所有类型", ""], ["玄幻奇幻", "46"], ["武侠小说", "11"], ["言情通俗", "19"], ["相声小品", "21"], ["恐怖惊悚", "14"], ["官场商战", "17"], ["历史军事", "15"], ["百家讲坛", "9"], ["刑侦反腐", "16"], ["有声文学", "10"], ["人物纪实", "18"], ["广播剧", "36"], ["英文读物", "22"], ["轻音清心", "23"], ["二人转", "31"], ["健康养生", "33"], ["综艺娱乐", "34"], ["头条", "40"], ["戏曲", "38"], ["脱口秀", "41"], ["童话寓言", "20"], ["亲子教育", "43"], ["教育培训", "44"]]),
        "1": make([["所有类型", ""], ["单田芳", "1"], ["刘兰芳", "2"], ["田连元", "3"], ["袁阔成", "4"], ["连丽如", "5"], ["孙一", "8"], ["王子封臣", "30"], ["马长辉", "25"], ["昊儒书场", "26"], ["王军", "27"], ["王玥波", "28"], ["石连君", "29"], ["粤语评书", "12"], ["关永超", "35"], ["张少佐", "6"], ["田战义", "7"], ["其他评书", "13"]]),
    };
}

function throwCryptoGap(label, message) { throw new Error(label + " 无法在 pure QuickJS 中完成: " + message); }
function directPlay(flag, id) { return Promise.resolve(player(id, {})); }
function emptyDetail() { return Promise.resolve({list: []}); }
function emptySearch() { return Promise.resolve({list: []}); }

function player(url, header) { return {parse: 0, jx: 0, url, header: header || {}}; }
function parseExt(ext, site) {
    let value = ext == null || ext === "" ? site && site.ext : ext;
    if (value == null || value === "") return {};
    if (typeof value === "string") {
        if (/^\s*https?:\/\//i.test(value)) return {url: value.trim()};
        const parsed = JSON.parse(value);
        if (parsed && typeof parsed === "object") return parsed;
        throw new Error("Site.ext 必须是对象、JSON 对象或 URL");
    }
    if (typeof value !== "object" || Array.isArray(value)) throw new Error("Site.ext 必须是对象");
    return value;
}
function pageNumber(pg) { return Math.max(1, Number(pg) || 1); }
function arrayOf(value) { return Array.isArray(value) ? value : []; }
function first() { return Array.from(arguments).filter((x) => x != null && String(x) !== "").map(String)[0] || ""; }
async function text(url, options) {
    const response = await compatHttp(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options || {}));
    assertHttp(response, url);
    return String(response.content || "");
}
async function getJson(url, options) {
    const response = await compatHttp(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options || {}));
    assertHttp(response, url);
    const raw = String(response.content || "{}").trim();
    try { return JSON.parse(raw); }
    catch (e) {
        try {
            const decoded = LZString.decompressFromBase64(raw);
            if (decoded) return JSON.parse(decoded);
        } catch (_) { }
        throw new Error(url + " 返回的不是 JSON");
    }
}
async function postJson(url, data, options) {
    return getJson(url, Object.assign({method: "POST", data}, options || {}));
}
function assertHttp(response, label) {
    if (!response || response.error) throw new Error(label + " 请求失败: " + (response && response.error || "unknown"));
    const code = Number(response.code || 0);
    if (code && (code < 200 || code >= 400)) throw new Error(label + " HTTP " + code);
}
function absolute(base, value) {
    if (!value) return "";
    if (/^(https?:|magnet:)/i.test(value)) return value;
    if (value.startsWith("//")) return "http:" + value;
    const origin = base.match(/^https?:\/\/[^/]+/);
    return (origin ? origin[0] : base.replace(/\/$/, "")) + (value.startsWith("/") ? value : "/" + value);
}
function clean(value) { return String(value || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim(); }
function stripHtmlSuffix(value) { return String(value || "").replace(/^\/+/, "").replace(/\.html.*$/, ""); }
function imageUrl(value) { return String(value || "").startsWith("//") ? "https:" + value : String(value || ""); }
function formatDuration(value) {
    const seconds = Number(value) || 0;
    return seconds >= 3600 ? Math.floor(seconds / 3600) + "小时" + Math.floor((seconds % 3600) / 60) + "分钟" : Math.floor(seconds / 60) + "分钟";
}

const YUE_KEY = hexBytes("ea9d9d4f9a983fe6f6382f29c7b46b8d6dc47abc6da36662e6ddff8c78902f65");

function aesGcmEncrypt(text) {
    const nonce = randomBytes(12), plain = utf8(text), roundKeys = expandKey(YUE_KEY);
    const j0 = nonce.concat([0, 0, 0, 1]), cipher = [];
    for (let offset = 0; offset < plain.length; offset += 16) {
        const counter = j0.slice();
        increment32(counter, Math.floor(offset / 16) + 1);
        const stream = aesBlock(counter, roundKeys);
        cipher.push(...plain.slice(offset, offset + 16).map((x, i) => x ^ stream[i]));
    }
    const tag = aesGcmTag(cipher, roundKeys, j0);
    return bytesHex([1].concat(nonce, cipher, tag));
}
function aesGcmTag(cipher, roundKeys, j0) {
    const h = aesBlock(Array(16).fill(0), roundKeys);
    const blocks = cipher.length ? cipher.slice() : [];
    while (blocks.length % 16) blocks.push(0);
    blocks.push(0, 0, 0, 0, 0, 0, 0, 0);
    const length = cipher.length * 8;
    for (let i = 7; i >= 0; i--) { blocks.push(Number((BigInt(length) >> BigInt(i * 8)) & 255n)); }
    let y = Array(16).fill(0);
    for (let i = 0; i < blocks.length; i += 16) y = ghashMultiply(y.map((x, n) => x ^ blocks[i + n]), h);
    return y.map((x, i) => x ^ aesBlock(j0, roundKeys)[i]);
}
function ghashMultiply(input, hash) {
    const result = Array(16).fill(0), next = hash.slice();
    for (let i = 0; i < 128; i++) {
        if (input[Math.floor(i / 8)] & (1 << (7 - i % 8))) {
            for (let j = 0; j < 16; j++) result[j] ^= next[j];
        }
        const low = next[15] & 1;
        for (let j = 15; j > 0; j--) next[j] = next[j] >>> 1 | next[j - 1] << 7 & 128;
        next[0] >>>= 1;
        if (low) next[0] ^= 0xe1;
    }
    return result;
}
function increment32(value, count) {
    let carry = count >>> 0;
    for (let i = 15; i >= 12 && carry; i--) {
        const sum = value[i] + (carry & 255);
        value[i] = sum & 255;
        carry = (carry >>> 8) + (sum >>> 8);
    }
}

function xChaChaDecrypt(encoded) {
    const bytes = hexBytes(encoded);
    if (bytes.length < 41) throw new Error("悦听密文长度不足");
    const version = bytes[0], nonce = bytes.slice(1, 25);
    let payload = bytes.slice(25);
    if (version === 2) payload.reverse();
    const cipher = payload.slice(0, -16), tag = payload.slice(-16);
    const key = hChaCha20(YUE_KEY, nonce.slice(0, 16));
    const ietfNonce = [0, 0, 0, 0].concat(nonce.slice(16));
    const polyKey = chachaXor(key, ietfNonce, 0, Array(64).fill(0)).slice(0, 32);
    const expected = poly1305(polyKey, polyAeadMessage(cipher));
    if (!equalBytes(expected, tag)) throw new Error("悦听 XChaCha20-Poly1305 校验失败");
    return decodeUtf8(chachaXor(key, ietfNonce, 1, cipher));
}
function hChaCha20(key, nonce) {
    const state = words("expand 32-byte k").concat(littleWords(key), littleWords(nonce));
    rounds(state);
    return wordsToBytes([state[0], state[1], state[2], state[3], state[12], state[13], state[14], state[15]]);
}
function chachaXor(key, nonce, counter, data) {
    const output = [];
    for (let offset = 0; offset < data.length; offset += 64) {
        const state = words("expand 32-byte k").concat(littleWords(key), [counter >>> 0], littleWords(nonce));
        const working = state.slice();
        rounds(working);
        const stream = wordsToBytes(working.map((x, i) => (x + state[i]) >>> 0));
        for (let i = 0; i < Math.min(64, data.length - offset); i++) output.push(data[offset + i] ^ stream[i]);
        counter++;
    }
    return output;
}
function rounds(state) {
    for (let i = 0; i < 10; i++) {
        quarter(state, 0, 4, 8, 12); quarter(state, 1, 5, 9, 13);
        quarter(state, 2, 6, 10, 14); quarter(state, 3, 7, 11, 15);
        quarter(state, 0, 5, 10, 15); quarter(state, 1, 6, 11, 12);
        quarter(state, 2, 7, 8, 13); quarter(state, 3, 4, 9, 14);
    }
}
function quarter(s, a, b, c, d) {
    s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl32(s[d] ^ s[a], 16);
    s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl32(s[b] ^ s[c], 12);
    s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl32(s[d] ^ s[a], 8);
    s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl32(s[b] ^ s[c], 7);
}
function rotl32(x, count) { return ((x << count) | (x >>> (32 - count))) >>> 0; }
function words(text) { return littleWords(Array.from(text).map((x) => x.charCodeAt(0))); }
function littleWords(bytes) {
    const out = [];
    for (let i = 0; i < bytes.length; i += 4) out.push((bytes[i] | bytes[i + 1] << 8 | bytes[i + 2] << 16 | bytes[i + 3] << 24) >>> 0);
    return out;
}
function wordsToBytes(wordsValue) {
    const out = [];
    for (const value of wordsValue) for (let i = 0; i < 4; i++) out.push(value >>> (i * 8) & 255);
    return out;
}
function polyAeadMessage(cipher) {
    const out = cipher.slice();
    while (out.length % 16) out.push(0);
    for (let i = 0; i < 8; i++) out.push(0);
    const length = BigInt(cipher.length);
    for (let i = 0; i < 8; i++) out.push(Number(length >> BigInt(i * 8) & 255n));
    return out;
}
function poly1305(key, message) {
    let r = littleBig(key.slice(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn;
    const s = littleBig(key.slice(16, 32)), p = (1n << 130n) - 5n, accumulator = 0n;
    let value = accumulator;
    for (let offset = 0; offset < message.length; offset += 16) {
        const block = message.slice(offset, offset + 16);
        value = ((value + (littleBig(block) + (1n << BigInt(block.length * 8)))) * r) % p;
    }
    return bigBytes((value + s) & ((1n << 128n) - 1n), 16);
}
function littleBig(bytes) {
    let value = 0n;
    for (let i = bytes.length - 1; i >= 0; i--) value = value << 8n | BigInt(bytes[i]);
    return value;
}
function bigBytes(value, size) {
    const out = Array(size).fill(0);
    for (let i = 0; i < size; i++) out[i] = Number(value >> BigInt(i * 8) & 255n);
    return out;
}
function randomBytes(size) {
    const native = globalThis.crypto && globalThis.crypto.getRandomValues;
    if (native) {
        const bytes = new Uint8Array(size);
        globalThis.crypto.getRandomValues(bytes);
        return Array.from(bytes);
    }
    const value = [];
    for (let i = 0; i < size; i++) value.push((Math.floor(Math.random() * 256) ^ (Date.now() + i)) & 255);
    return value;
}
function hexBytes(text) {
    const clean = String(text || "").trim().replace(/\s/g, "");
    if (clean.length % 2) throw new Error("十六进制长度错误");
    const out = [];
    for (let i = 0; i < clean.length; i += 2) {
        const value = Number.parseInt(clean.slice(i, i + 2), 16);
        if (!Number.isFinite(value)) throw new Error("十六进制格式错误");
        out.push(value);
    }
    return out;
}
function bytesHex(bytes) { return bytes.map((x) => x.toString(16).padStart(2, "0")).join(""); }
function equalBytes(a, b) { return a.length === b.length && a.every((x, i) => x === b[i]); }

const SBOX = [
    99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,
    183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,
    9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,
    208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,
    205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,
    50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,
    120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,
    248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22,
];
const INV_SBOX = [
    82,9,106,213,48,54,165,56,191,64,163,158,129,243,215,251,124,227,57,130,155,47,255,135,52,142,67,68,196,222,233,203,84,123,148,50,
    166,194,35,61,238,76,149,11,66,250,195,78,8,46,161,102,40,217,36,178,118,91,162,73,109,139,209,37,114,248,246,100,134,104,152,22,
    212,164,92,204,93,101,182,146,108,112,72,80,253,237,185,218,94,21,70,87,167,141,157,132,144,216,171,0,140,188,211,10,247,228,88,5,
    184,179,69,6,208,44,30,143,202,63,15,2,193,175,189,3,1,19,138,107,58,145,17,65,79,103,220,234,151,242,207,206,240,180,230,115,150,172,
    116,34,231,173,53,133,226,249,55,232,28,117,223,110,71,241,26,113,29,41,197,137,111,183,98,14,170,24,190,27,252,86,62,75,198,210,121,
    32,154,219,192,254,120,205,90,244,31,221,168,51,136,7,199,49,177,18,16,89,39,128,236,95,96,81,127,169,25,181,74,13,45,229,122,159,
    147,201,156,239,160,224,59,77,174,42,245,176,200,235,187,60,131,83,153,97,23,43,4,126,186,119,214,38,225,105,20,99,85,33,12,125,
];

function aesCbcEncrypt(text, keyText, ivText) {
    const key = utf8(keyText), iv = utf8(ivText), raw = utf8(text), blocks = Math.ceil((raw.length + 1) / 16);
    const input = Array(blocks * 16).fill(blocks * 16 - raw.length);
    for (let i = 0; i < raw.length; i++) input[i] = raw[i];
    let previous = iv.slice(), output = [];
    const roundKeys = expandKey(key);
    for (let offset = 0; offset < input.length; offset += 16) {
        const block = input.slice(offset, offset + 16).map((x, i) => x ^ previous[i]);
        previous = aesBlock(block, roundKeys);
        output = output.concat(previous);
    }
    return base64Encode(output);
}
function aesCbcDecrypt(encoded, keyText, ivText) {
    const data = base64Decode(encoded), key = utf8(keyText);
    let previous = utf8(ivText), output = [];
    const roundKeys = expandKey(key);
    for (let offset = 0; offset < data.length; offset += 16) {
        const block = data.slice(offset, offset + 16);
        const plain = aesDecryptBlock(block, roundKeys).map((x, i) => x ^ previous[i]);
        output = output.concat(plain); previous = block;
    }
    const pad = output[output.length - 1];
    if (pad < 1 || pad > 16) throw new Error("LiveGz AES 填充错误");
    return decodeUtf8(output.slice(0, -pad));
}
function expandKey(key) {
    const nr = key.length === 32 ? 14 : key.length === 24 ? 12 : 10;
    const nk = key.length / 4, total = 4 * (nr + 1), words = [];
    for (let i = 0; i < nk; i++) words.push(key.slice(i * 4, i * 4 + 4));
    for (let i = nk; i < total; i++) {
        let temp = words[i - 1].slice();
        if (i % nk === 0) {
            temp = temp.slice(1).concat(temp[0]).map((x) => SBOX[x]);
            temp[0] ^= rcon(i / nk);
        }
        else if (nk > 6 && i % nk === 4) temp = temp.map((x) => SBOX[x]);
        words[i] = words[i - nk].map((x, j) => x ^ temp[j]);
    }
    const keys = [];
    for (let i = 0; i <= nr; i++) keys.push(words.slice(i * 4, i * 4 + 4).flat());
    return keys;
}
function rcon(value) { let x = 1; for (let i = 1; i < value; i++) x = xtime(x); return x; }
function aesBlock(input, keys) {
    let s = input.map((x, i) => x ^ keys[0][i]);
    for (let round = 1; round < keys.length - 1; round++) {
        s = s.map((x) => SBOX[x]); s = shiftRows(s); s = mixColumns(s); s = s.map((x, i) => x ^ keys[round][i]);
    }
    return shiftRows(s.map((x) => SBOX[x])).map((x, i) => x ^ keys[keys.length - 1][i]);
}
function aesDecryptBlock(input, keys) {
    let s = input.map((x, i) => x ^ keys[keys.length - 1][i]);
    for (let round = keys.length - 2; round > 0; round--) {
        s = invShiftRows(s).map((x) => INV_SBOX[x]); s = s.map((x, i) => x ^ keys[round][i]); s = invMixColumns(s);
    }
    return invShiftRows(s).map((x) => INV_SBOX[x]).map((x, i) => x ^ keys[0][i]);
}
function shiftRows(s) {
    const o = Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = s[((c + r) % 4) * 4 + r];
    return o;
}
function invShiftRows(s) {
    const o = Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = s[((c + 4 - r) % 4) * 4 + r];
    return o;
}
function mixColumns(s) {
    const o = [];
    for (let c = 0; c < 4; c++) {
        const a = s.slice(c * 4, c * 4 + 4), x = a[0] ^ a[1] ^ a[2] ^ a[3];
        o.push( a[0] ^ x ^ xtime(a[0] ^ a[1]), a[1] ^ x ^ xtime(a[1] ^ a[2]), a[2] ^ x ^ xtime(a[2] ^ a[3]), a[3] ^ x ^ xtime(a[3] ^ a[0]) );
    }
    return o;
}
function invMixColumns(s) {
    const o = [];
    for (let c = 0; c < 4; c++) {
        const a = s.slice(c * 4, c * 4 + 4);
        o.push(gmul(a[0],14)^gmul(a[1],11)^gmul(a[2],13)^gmul(a[3],9), gmul(a[0],9)^gmul(a[1],14)^gmul(a[2],11)^gmul(a[3],13),
            gmul(a[0],13)^gmul(a[1],9)^gmul(a[2],14)^gmul(a[3],11), gmul(a[0],11)^gmul(a[1],13)^gmul(a[2],9)^gmul(a[3],14));
    }
    return o;
}
function xtime(x) { return ((x << 1) ^ ((x & 128) ? 27 : 0)) & 255; }
function gmul(a, b) { let x = 0; for (; b; b >>= 1) { if (b & 1) x ^= a; a = xtime(a); } return x; }
function utf8(value) {
    const out = [];
    const source = unescape(encodeURIComponent(String(value)));
    for (let i = 0; i < source.length; i++) out.push(source.charCodeAt(i));
    return out;
}
function decodeUtf8(value) {
    let binary = "";
    for (const byte of value) binary += String.fromCharCode(byte);
    try { return decodeURIComponent(escape(binary)); }
    catch (e) { throw new Error("AES 解密结果不是有效 UTF-8"); }
}
function base64Encode(bytes) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i], b = bytes[i + 1] || 0, c = bytes[i + 2] || 0, n = a << 16 | b << 8 | c;
        out += alphabet[n >> 18 & 63] + alphabet[n >> 12 & 63] + (i + 1 < bytes.length ? alphabet[n >> 6 & 63] : "=") + (i + 2 < bytes.length ? alphabet[n & 63] : "=");
    }
    return out;
}
function base64Decode(value) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const clean = String(value).replace(/[\s=]/g, ""), out = [];
    for (let i = 0; i < clean.length; i += 4) {
        const n = alphabet.indexOf(clean[i]) << 18 | alphabet.indexOf(clean[i + 1]) << 12 |
            (alphabet.indexOf(clean[i + 2]) < 0 ? 0 : alphabet.indexOf(clean[i + 2])) << 6 |
            (alphabet.indexOf(clean[i + 3]) < 0 ? 0 : alphabet.indexOf(clean[i + 3]));
        out.push(n >> 16 & 255); if (clean[i + 2]) out.push(n >> 8 & 255); if (clean[i + 3]) out.push(n & 255);
    }
    return out;
}

export default createSpider;

import {compatEnvGet, compatHttp, compatJson} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const MOBILE_UA = "Mozilla/5.0 (Linux; Android 10; TVBox) AppleWebKit/537.36 Chrome/124 Safari/537.36";
const adapters = {
    sports88, sportsfeiqiu, sportsguazi, sportskafei, sportqiutong,
    djuu, qingtingfm, tingtingyou, tingbokan, tingjinxia, firstaid,
    yst, bili, biliys, acfun, qishui, tongqu,
};

export default function createSpider(site) {
    let spider;
    async function init(ext) {
        const raw = parseExt(ext, site);
        const name = canonical(raw.adapter || raw.provider || raw.name || site && (site.key || site.name));
        if (!adapters[name]) throw new Error("media.js 不支持 Site.ext.adapter: " + name);
        const options = withEnv(name, raw);
        spider = adapters[name](options);
        if (spider.init) await spider.init(options);
    }
    const ready = (method) => {
        if (!spider) throw new Error("爬虫未初始化");
        return spider[method];
    };
    return {
        init,
        home: async (filter) => (ready("home") && spider.home(Boolean(filter))) || {class: [], list: []},
        homeVod: async () => (ready("homeVod") && spider.homeVod()) || {list: []},
        category: async (tid, pg, filter, extend) => ready("category")(String(tid || ""), page(pg), extend || filter || {}),
        detail: async (id) => ready("detail")(Array.isArray(id) ? String(id[0] || "") : String(id || "")),
        search: async (key, quick, pg) => String(key || "").trim() ? ready("search")(String(key).trim(), page(pg), Boolean(quick)) : {list: []},
        play: async (flag, id, vipFlags) => ready("play")(String(flag || ""), String(id || ""), vipFlags || []),
    };
}

function sports88(options) {
    let host = trimSlash(options.url || "http://www.88kanqiu.la");
    const headers = {"User-Agent": UA};
    const filters = {
        "": [{key: "cateId", name: "类型", value: values([["篮球综合", "4"], ["足球综合", "23"], ["其他直播", "21"]])}],
        "4": [{key: "cateId", name: "类型", value: values([["NBA", "1"], ["CBA", "2"], ["篮球综合", "4"], ["纬来体育", "21"]])}],
        "23": [{key: "cateId", name: "类型", value: values([["英超", "8"], ["西甲", "9"], ["意甲", "10"], ["欧冠", "12"], ["欧联", "13"], ["德甲", "14"], ["法甲", "15"], ["欧国联", "16"], ["足总杯", "27"], ["国王杯", "33"], ["中超", "7"], ["亚冠", "11"], ["足球综合", "23"], ["美职联", "26"]])}],
        "21": [{key: "cateId", name: "类型", value: values([["网球", "29"], ["斯诺克", "30"], ["MLB", "38"], ["UFC", "32"], ["NFL", "25"], ["CCTV5", "18"]])}],
    };
    return {
        init(o) { host = trimSlash(o.url || o.host || host); },
        home: () => ({class: classes([["", "全部直播"], ["4", "篮球直播"], ["23", "足球直播"], ["21", "其他直播"]]), filters}),
        category: async (tid, pg, ext) => {
            const category = ext.cateId == null ? tid : ext.cateId;
            const html = await text(host + (category ? `/match/${category}/live` : ""), headers);
            const rows = htmlQuery(html, {queries: {rows: {selector: ".list-group-item", all: true, fields: {
                href: {selector: ".btn.btn-primary", attribute: "href"}, name: {selector: ".row.d-none"},
                fallback: {}, pic: {selector: ".col-xs-1 img", attribute: "src"},
                remark: {selector: ".btn.btn-primary"},
            }}}}).rows || [];
            return singlePage(rows.filter((x) => x.href).map((x) => ({
                vod_id: host + String(x.href || "").replace("play", "source"),
                vod_name: clean(x.name || x.fallback), vod_pic: absolute(host, x.pic || "https://pic.imgdb.cn/item/657673d6c458853aeff94ab9.jpg"),
                vod_remarks: clean(x.remark),
            })));
        },
        detail: async (id) => {
            if (id === host) return {list: [{vod_name: "比赛尚未开始"}]};
            const body = await json(id, headers);
            const raw = String(body.data || "");
            let decoded = null;
            for (let offset = 0; offset < Math.min(12, raw.length); offset++) {
                try {
                    const text = base64UrlDecode(raw.slice(offset));
                    const at = text.indexOf("{");
                    if (at < 0) continue;
                    const source = text.slice(at), end = source.lastIndexOf("}");
                    const value = JSON.parse(source.slice(0, end + 1));
                    if (Array.isArray(value.links)) { decoded = value; break; }
                } catch (_) {}
            }
            const links = decoded && decoded.links || [];
            return one({vod_id: id, vod_play_from: "88看球", vod_play_url: links.map((x) => x.name + "$" + String(x.url).replaceAll("#", "***")).join("#")});
        },
        search: empty,
        play: async (flag, id) => {
            const target = String(id).replaceAll("***", "#");
            if (/play\.sportsteam/i.test(target)) return {parse: 1, jx: 0, url: target, header: headers};
            return play(target, headers);
        },
    };
}

function sportsfeiqiu() {
    let endpoint = "http://api.j9y5m8k8w7q9h8a.xyz", playHost = "", imei = uuid(), base = "";
    const key = "zNuZTzWqOliEgJAL";
    const requestHeaders = () => ({"User-Agent": "okhttp/4.2.2", imei, device: "1", platform: "fqzb", base});
    return {
        init: async (o) => {
            if (o.url) endpoint = trimSlash(o.url);
            imei = String(o.imei || imei);
            const cfg = aesDecrypt(String((await compatHttp("https://pullcfg.butueaa.cn/domain/master/raw/18", {headers: {"User-Agent": "okhttp/4.2.2"}})).content || ""), key, key);
            const hosts = parseJsonFirst(cfg);
            endpoint = trimSlash(o.url || hosts[0] || endpoint);
            base = aesEncrypt(JSON.stringify({"api-version": "11", "im-uid": "", "invit-code": "", version: "2.3.6", "os-ver": "9", imid: "", "phone-model": "22081212C", imtoken: "", "dun-imei": "", imei, device: "1"}), key, key);
            const domainText = aesDecrypt(String((await compatHttp(endpoint + "/v191/domain", {headers: requestHeaders()})).content || ""), key, key);
            const domain = parseJsonFirst(domainText);
            playHost = domain.data?.openim_zb_api_list?.[0] || endpoint;
        },
        home: () => ({class: classes([["1", "足球"], ["2", "篮球"], ["101", "电竞"], ["3", "其他"]])}),
        category: async (tid, pg) => {
            const cipher = encodeURIComponent(aesEncrypt(JSON.stringify({sport_id: tid, tab: "0", hot: "0"}), key, key));
            const response = await json(endpoint + "/v220/schedule?data=" + cipher, requestHeaders());
            const groups = response.data?.list || [];
            const list = groups.flatMap((group) => (group.list || []).map((item) => ({
                vod_id: item.match_id + "|||" + item.sport_id, vod_name: item.home_name + " vs " + item.away_name,
                vod_pic: item.home_logo, vod_remarks: item.alias_name + (String(group.tab).includes("matching") ? " " + item.home_score + ":" + item.away_score + " 直播中" : " " + item.match_date + " 未开赛"),
            })));
            return {list, page: pg, pagecount: 999999, limit: 999, total: 2147483647};
        },
        detail: async (id) => {
            const [matchId, sportId] = id.split("|||");
            const data = aesEncrypt(JSON.stringify({sport_id: sportId, match_id: matchId, page: "0", page_size: "18"}), key, key);
            const raw = await text(endpoint + "/v171/matchs_live?data=" + encodeURIComponent(data), requestHeaders());
            const rows = parseJsonFirst(aesDecrypt(raw, key, key)).data || [];
            if (!rows.length) return {list: []};
            return one({
                vod_id: id, vod_name: rows[0].room_title,
                vod_play_from: "飞球", vod_play_url: rows.map((x) => (x.user_nickname || "比赛原声") + "$" + x.chatroom_id + "|||" + id).join("#"),
            });
        },
        search: empty,
        play: async (flag, id) => {
            const [roomId, matchId, sportId] = id.split("|||");
            await text(endpoint + "/v131/room?data=" + encodeURIComponent(aesEncrypt(JSON.stringify({room_id: roomId, sport_id: sportId, match_id: matchId}), key, key)), requestHeaders());
            const encrypted = aesEncrypt(JSON.stringify({room_id: roomId, sport_id: sportId, match_id: matchId, code_id: "gqzm"}), key, key);
            const response = await compatHttp(playHost + "/v230/play/url", {method: "POST", data: {data: encrypted}, headers: requestHeaders()});
            const raw = String(response.content || "");
            let body;
            try { body = parseJsonFirst(raw); }
            catch (_) { body = parseJsonFirst(aesDecrypt(raw, key, key)); }
            const playData = body.data?.data || body.data || {};
            const url = playData.play_url || "";
            if (!url) throw new Error("飞球上游未返回播放地址（当前场次可能尚未开播）");
            return play(url, {"User-Agent": "okhttp/4.2.2"});
        },
    };
}

function sportsguazi() {
    const key = "KANGEQIU@8868!~.", iv = "0200010900030207";
    const host = "https://api.46d5umpk.com";
    const headers = {"User-Agent": "okhttp/3.12.0", "content-type": "application/x-www-form-urlencoded", "user-platform": "null", "client-version": "3.0.1.1", "client-channel": "", token: ""};
    const query = async (path, value) => {
        const response = await compatHttp(host + path, {method: "POST", data: {parameter: aesEncrypt(JSON.stringify(value), key, iv)}, headers});
        const outer = JSON.parse(String(response.content || "{}"));
        return parseJsonFirst(aesDecrypt(String(outer.data || ""), key, iv));
    };
    return {
        home: () => ({class: classes([["hot", "热门"], ["nba", "NBA"], ["football", "足球"], ["basketball", "篮球"]])}),
        category: async (tid, pg) => {
            if (pg !== 1) return empty();
            const values = {hot: [1, 0, 0], nba: [0, 37, 0], football: [0, 0, 1], basketball: [0, 0, 2]}[tid] || [0, 0, 0];
            const rows = await query("/gz/live/sports?parameter=key", {frame: "0", hot: String(values[0]), tag: String(values[1]), type: String(values[2])});
            return {list: rows.filter((x) => Number(x.match_time) * 1000 >= Date.now() - 86400000 && Number(x.m_status) < 2).map((x) => {
                const home = x.home || {}, away = x.visiting || {};
                return {vod_id: String(x.mid), vod_name: home.name + " vs " + away.name, vod_pic: home.logo,
                    vod_remarks: x.event_name + " " + dateTime(Number(x.match_time) * 1000) + " " + x.match_status_info + score(home, away)};
            })};
        },
        detail: async (id) => {
            const x = await query("/gz/live/detail?parameter=key", {mid: id});
            const home = x.home || {}, away = x.visiting || {};
            return one({vod_id: id, vod_name: home.name + " vs " + away.name, vod_pic: home.logo,
                vod_remarks: x.match_status_info + score(home, away), vod_content: x.match_status_info,
                vod_play_from: "瓜子", vod_play_url: (x.live_line || []).map((line) => line.name + "$" + line.m3u8).join("#")});
        },
        search: empty,
        play: async (flag, id) => play(id, {"User-Agent": "Lavf/57.83.100", Referer: "http://WJiZxLXA2.com/"}),
    };
}

function sportskafei() {
    const headers = {"User-Agent": UA, Accept: "application/json"};
    return {
        home: () => ({class: classes([["hot", "热门"], ["1", "足球"], ["2", "篮球"]]), filters: {}}),
        category: async (tid, pg) => {
            try {
                const body = await json(`https://kafeizhibo.cc/api/v1/schedule?type=${tid}&page=${pg}&size=30`, headers);
                if (Number(body.code) !== 200) return empty();
                return {list: (body.data || []).map((x) => ({vod_id: x.archor?.room_id || "", vod_name: x.home_team + " VS " + x.away_team, vod_pic: x.home_team_logo, vod_remarks: x.league_name})), page: pg, pagecount: 100, limit: 30, total: 6000};
            } catch (_) { return empty(); }
        },
        detail: async (id) => {
            try {
                const body = await json("https://kafeizhibo.cc/api/v1/room/" + id, headers);
                const info = body.data?.room_info || {};
                return one({vod_id: info.room_id || id, vod_name: info.title, vod_director: info.league,
                    vod_actor: info.home_team + " VS " + info.away_team, vod_play_from: "咖啡体育",
                    vod_play_url: (body.data?.signals || []).map((x) => x.name + "$" + x.stream_url).join("#")});
            } catch (_) { return {list: []}; }
        },
        search: empty, play: async (flag, id) => play(id, Object.assign({}, headers, {Referer: "https://kafeizhibo.cc/"})),
    };
}

function sportqiutong() {
    const host = "https://aapi20.xbncs.com/api";
    const headers = {"User-Agent": UA};
    return {
        home: () => ({class: classes([["-1", "全部"], ["1", "足球"], ["2", "篮球"]])}),
        category: async (tid, pg) => {
            const nav = tid === "-1" ? "" : tid;
            try {
                const rows = (await json(host + `/room/page?roomType=&navId=${nav}&roomId=&word=&page=${pg}&pageSize=30&channelId=3&platform=1`, headers)).data?.list || [];
                return {list: rows.map((x) => ({vod_id: safe(x.roomId), vod_name: safe(x.title), vod_pic: safe(x.cover), vod_remarks: safe(x.navName)})), page: pg, pagecount: 71582788, limit: 30, total: 2147483647};
            } catch (_) { return empty(pg); }
        },
        detail: async (id) => {
            const data = (await json(host + `/room/info?roomId=${id}&channelId=3&platform=1`, headers)).data || {};
            const episodes = [["flv", data.pushUrl], ["m3u8", data.pullUrl]].filter((x) => x[1]).map(([n, url]) => n + "$" + unescapeUrl(url));
            return episodes.length ? one({vod_id: id, vod_name: safe(data.title), vod_pic: safe(data.cover), vod_content: safe(data.description), type_name: safe(data.nickName), vod_play_from: "球通", vod_play_url: episodes.join("#")}) : {code: -1, msg: "暂无播放数据", list: []};
        },
        search: empty, play: async (flag, id) => play(unescapeUrl(id)),
    };
}

function djuu() {
    const host = "https://m.djuu.com";
    const headers = {"User-Agent": UA, Referer: host + "/"};
    let playlist = [];
    const parseMusic = (html, listSelector) => {
        const ids = [...String(html).matchAll(/data-bs-id=["'](\d+)["']/gi)].map((match) => match[1]);
        return (htmlQuery(html, {queries: {rows: {selector: listSelector, all: true, fields: {
        id: {attribute: "data-bs-id"}, name: {selector: "div.me-2 > span"},
    }}}}).rows || []).map((x, index) => ({id: x.id || ids[index] || "", name: clean(x.name)}));
    };
    return {
        home: () => ({class: [{type_id: "djlist", type_name: "曲库", type_flag: "1"}], filters: {}}),
        category: async (tid, pg) => {
            if (tid === "djlist") {
                playlist = [];
                if (pg !== 1) return empty();
                const html = await text(host + "/djlist", headers);
                const rows = htmlQuery(html, {queries: {rows: {selector: "div.my-3 div.mb-2", all: true, fields: {
                    title: {selector: "div.fs-5"}, pic: {selector: "img", attribute: "src"},
                    onclick: {selector: "div.fs-5", attribute: "onclick"},
                }}}}).rows || [];
                const folders = rows.map((x) => ({vod_id: String(x.onclick).split("('")[1]?.split("')")[0]?.replace("1_1.html", "1_{pg}.html") || "", vod_name: clean(x.title), vod_pic: picHeader(absolute(host, x.pic)), vod_tag: "folder"}));
                if (folders[0]?.vod_id) {
                    const songs = parseMusic(await text(host + folders[0].vod_id.replace("{pg}", "1"), headers),
                        "div#djuu-musiclist-djlist div.djuu-list-item");
                    if (songs.length) return {list: songs.map((x) => ({vod_id: [x.id, x.name, picHeader(host + "/static/mobile/images/play/logo.png"), folders[0].vod_name].join("$$$"),
                        vod_name: x.name, vod_pic: picHeader(host + "/static/mobile/images/play/logo.png"), vod_tag: "file"})), page: 1, pagecount: 1};
                }
                return {list: folders, page: pg, pagecount: 2147483647};
            }
            const html = await text(host + tid.replace("{pg}", pg), headers);
            const rows = parseMusic(html, "div#djuu-musiclist-djlist div.djuu-list-item");
            const title = htmlQuery(html, {queries: {x: {selector: "div.fs-4"}}}).x || "";
            playlist = rows.map((x) => x.name + "$" + x.id);
            return {list: rows.map((x) => ({vod_id: [x.id, x.name, picHeader(host + "/static/mobile/images/play/logo.png"), clean(title)].join("$$$"), vod_name: x.name, vod_pic: picHeader(host + "/static/mobile/images/play/logo.png"), vod_tag: "file"})), page: pg, pagecount: 2147483647};
        },
        detail: async (id) => {
            const p = id.split("$$$");
            return one({vod_id: id, vod_name: playlist.length ? p[3] : p[1], vod_pic: p[2], vod_play_from: "DJ呦呦网", vod_play_url: playlist.length ? playlist.join("#") : p[1] + "$" + p[0]});
        },
        search: async (_key, pg) => {
            return empty(pg);
        },
        play: async (flag, id) => {
            const mediaId = String(id || "").match(/\d+/)?.[0] || "";
            const body = await json(host + "/play/music", headers, {method: "POST", data: {id: mediaId}, postType: "form"});
            const url = body.data?.url || body.data?.play_url || body.data?.src || body.url || "";
            if (!/^https?:/.test(url)) return play("", headers);
            return play(url, headers);
        },
    };
}
/*
        search: async (key, pg) => {
            playlist = [];
            const html = await text(host + "/search?musicname=" + encodeURIComponent(key) + (pg > 1 ? "&page=" + pg : ""), headers);
            return {list: parseMusic(html, "div#djuu-musiclist-search div.djuu-list-item").map((x) => ({vod_id: [x.id, x.name, picHeader(host + "/static/mobile/images/play/logo.png"), ""].join("$$$"), vod_name: x.name, vod_pic: picHeader(host + "/static/mobile/images/play/logo.png"), vod_tag: "file"})), page: pg};
        },
        play: async (flag, id) => {
            const body = await json(host + "/play/music", headers, {method: "POST", data: {id}, postType: "form"});
            return play(body.data?.url || "", headers);
        },
    };
}
*/

function qingtingfm() {
    const host = "https://www.qtfm.cn", headers = {"User-Agent": UA, Referer: host};
    const graph = async (query) => (await compatJson("https://webbff.qtfm.cn/www", {method: "POST", data: {query}, postType: "json", headers})).data;
    return {
        home: () => ({class: classes(zip("217 99 3 5 7 83 19 31 44 59 69 85 111 129 139 151 169 187 202 239 254 257 259 281 291 316 327 351 357 308 342 433 442 429 439 432 441 430 431 440 438 435 436 434".split(" "), "广东 浙江 北京 天津 河北 上海 山西 内蒙古 辽宁 吉林 黑龙江 江苏 安徽 福建 江西 山东 河南 湖北 湖南 广西 海南 重庆 四川 贵州 云南 陕西 甘肃 宁夏 新疆 西藏 青海 资讯 音乐 交通 经济 文艺 都市 体育 双语 综合 生活 旅游 曲艺 方言".split(" ")))}),
        category: async (tid, pg, ext) => {
            const cid = ext.cateId || tid;
            const data = await graph(`{\n radioPage(cid:${cid}, page:${pg}){\n contents\n }\n}`);
            const rows = data?.radioPage?.contents?.items || [];
            return {list: rows.map((x) => ({vod_id: x.id, vod_name: x.title, vod_pic: ensureHttps(x.imgUrl), vod_remarks: x.desc})), page: pg, pagecount: rows.length < 12 ? pg : pg + 1, limit: 12};
        },
        detail: async (id) => {
            const album = (await json("https://webapi.qtfm.cn/api/pc/radio/" + id, headers)).album || {};
            return one({vod_id: id, vod_name: album.title, vod_pic: album.cover, vod_content: album.description, vod_play_from: "蜻蜓FM", vod_play_url: album.title + "$" + album.id});
        },
        search: async (key, pg) => {
            const data = await graph(`{\n searchResultsPage(keyword:"${jsonEscape(key)}", page:${pg}, include:"channel_live") {\n tdk, searchData, numFound\n }\n}`);
            return {list: (data?.searchResultsPage?.searchData || []).map((x) => ({vod_id: x.id, vod_name: x.title, vod_pic: x.cover, vod_remarks: x.description})), page: pg};
        },
        play: async (flag, id) => play("https://lhttp-hw.qtfm.cn/live/" + id + "/64k.mp3", headers),
    };
}

function tingtingyou() {
    const host = "https://api-preview.toulaopao.cc/api/h5/listening";
    const headers = {"User-Agent": UA, Referer: "https://www.tingyou.fm/", Origin: "https://www.tingyou.fm", "Content-Type": "application/json"};
    const card = (x) => ({vod_id: x.id, vod_name: x.title, vod_pic: x.cover_url, vod_remarks: x.type});
    return {
        home: () => ({class: classes([["latest", "最新"], ["hot", "热门"], ["recommend", "推荐"], ["serial", "连载"], ["storytelling", "评书"]])}),
        category: async (tid, pg) => {
            try {
                const b = await json(host + "/rank?section=" + tid + "&page=" + pg, headers);
                if (b.detail !== "成功") return empty();
                const limit = Number(b.page_size) || 30;
                return {list: (b.items || []).map(card), page: pg, pagecount: Math.ceil(Number(b.total || 0) / limit), limit, total: Number(b.total || 0)};
            } catch (_) { return empty(); }
        },
        detail: async (id) => {
            const [album, chapters] = await Promise.all([json(host + "/album/" + id, headers), json(host + "/chapters/" + id, headers)]);
            return one({vod_id: album.id || id, vod_name: album.title, vod_pic: album.cover_url, vod_remarks: album.count, vod_content: album.synopsis, vod_director: album.author, vod_actor: album.teller, type_name: album.type,
                vod_play_from: "听友", vod_play_url: (chapters.chapters || []).map((x) => x.title + "$" + id + "|" + x.index).join("#")});
        },
        search: async (key, pg) => {
            const b = await json(host + "/search", headers, {method: "POST", data: {keyword: key, page: pg}, postType: "json"});
            return {list: (b.results || []).map(card), page: pg, pagecount: 100, limit: 20, total: 2000};
        },
        play: async (flag, id) => {
            const [album_id, chapter_idx] = id.split("|");
            const b = await json(host + "/play", headers, {method: "POST", data: {album_id, chapter_idx: Number(chapter_idx)}, postType: "json"});
            return play(b.play_url || "");
        },
    };
}

function tingbokan() {
    const headers = {"User-Agent": UA};
    const names = ["故事会", "儿童文学", "少年读物", "文艺少年", "青春励志", "个人提升", "育儿心经", "心理哲学", "家庭健康", "历史小说", "科技科普", "经典必读", "商业财经", "红色岁月", "音乐戏剧", "社会观察", "相声评书", "国学经典"];
    const ids = Array.from({length: 18}, (_, i) => String(1303 + i));
    const card = (x) => ({vod_id: x.id + "@" + x.name, vod_name: x.name, vod_pic: x.cover, vod_remarks: x.extra?.author || ""});
    return {
        home: () => ({class: classes(ids.slice(0, 11).map((id, i) => [id, names[i]]))}),
        category: async (tid, pg) => {
            const b = await json(`https://api.bookan.com.cn/voice/book/list?instance_id=25304&page=${pg}&category_id=${tid}&num=24`, headers);
            const data = b.data || {}, list = Number(b.code) === 0 ? data.list || [] : [];
            const last = Number(data.last_page || pg);
            return {list: list.map(card), page: pg, pagecount: last, limit: 24, total: last * 24};
        },
        detail: async (id) => {
            const [albumId, title] = splitAt(id), episodes = [];
            let last = 1, pg = 1, remark = "";
            do {
                const b = await json(`https://api.bookan.com.cn/voice/album/units?album_id=${albumId}&page=${pg}&num=200&order=1`, headers);
                if (Number(b.code) !== 0) break;
                last = Number(b.data?.last_page || 1);
                const rows = b.data?.list || [];
                if (pg === 1 && rows[0]) remark = "更新于 " + rows[0].updated_at;
                episodes.push(...rows.map((x) => x.title + "$" + x.file));
                pg++;
            } while (pg <= last);
            return one({vod_id: albumId, vod_name: title, vod_remarks: remark, vod_play_from: "博看听书", vod_play_url: episodes.join("#")});
        },
        search: async (key) => {
            if (!key) return {list: []};
            const b = await json("https://es.bookan.com.cn/api/v3/voice/book?instanceId=25304&keyword=" + encodeURIComponent(key) + "&pageNum=1&limitNum=20", headers);
            return {list: Number(b.code) === 0 ? (b.data?.list || []).map(card) : []};
        },
        play: async (flag, id) => play(id, headers),
    };
}

function tingjinxia(options) {
    let host = trimSlash(options.url || "https://m.ting15.com");
    const headers = (referer = host + "/") => ({"User-Agent": UA, Referer: referer, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"});
    const cats = [["wuxiaxuanhuan", "武侠玄幻"], ["kongbulingyi", "恐怖灵异"], ["tuilixuanyi", "推理悬疑"], ["dushiyanqing", "都市言情"], ["jiatinglunli", "家庭伦理"], ["wenxuemingzhu", "文学名著"], ["jingdianpingshu", "经典评书"], ["quyixiqu", "曲艺戏曲"], ["xiangshengxiaopin", "相声小品"]];
    const parse = (html) => (htmlQuery(html, {queries: {rows: {selector: ".clist > a[href],section a[href$=.html]:has(h3)", all: true, fields: {
        href: {attribute: "href"}, title: {selector: "h3"}, text: {}, pic: {selector: "dt img,img", attribute: "src"}, status: {selector: "dd p", all: true},
    }}}}).rows || []).filter((x) => x.href && !/^https?:|javascript:/i.test(x.href)).map((x) => {
        let name = clean(x.title || x.text).replace(/^\[[^\]]*]/, "").trim(), status = (x.status || []).map(clean).find((v) => /^(连载|状态)/.test(v)) || "听书";
        return {vod_id: x.href, vod_name: name, vod_pic: picHeader(absolute(host, x.pic), host), vod_remarks: status.replace(/^状态[:：]?/, "").trim()};
    }).slice(0, 95);
    return {
        init(o) { host = trimSlash(o.url || host); },
        home: async () => ({class: classes(cats), list: parse(await text(host + "/", headers())), filters: Object.fromEntries(cats.map(([id]) => [id, [{key: "order", name: "排序", value: values([["全部", ""], ["热门", "hits"], ["最新", "addtime"]])}]]))}),
        category: async (tid, pg, ext) => {
            const path = "/" + tid + (ext.order ? `/index${pg}-order-${ext.order}.html` : pg <= 1 ? "/" : `/index${pg}`);
            const html = await text(absolute(host, path), headers());
            const pages = (htmlQuery(html, {queries: {p: {selector: ".cpage span", all: true}}}).p || []).map((x) => String(x).match(/(\d+)\s*\/\s*(\d+)/)).find(Boolean);
            const list = parse(html);
            return {list, page: pg, pagecount: pages ? Number(pages[2]) : pg, limit: list.length, total: list.length};
        },
        detail: async (id) => {
            const html = await text(absolute(host, id), headers(host + "/" + id));
            const q = htmlQuery(html, {queries: {
                title: {selector: ".binfo h1"}, pic: {selector: ".bimg img", attribute: "src"}, info: {selector: ".binfo p", all: true},
                intro: {selector: ".intro p", all: true}, links: {selector: ".plist a.f", all: true, fields: {href: {attribute: "href"}, title: {}}},
            }});
            const pick = (prefix) => (q.info || []).map(clean).find((x) => x.startsWith(prefix))?.slice(prefix.length).replace(/^[:：]/, "").trim() || "";
            const intro = (q.intro || []).map(clean).find((x) => x && !x.includes("看APP") && x.length > 20) || "";
            return one({vod_id: id, vod_name: clean(q.title), vod_pic: picHeader(absolute(host, q.pic), host), vod_content: intro,
                vod_director: pick("作者"), type_name: pick("类型"), vod_actor: pick("播音"), vod_remarks: pick("状态"),
                vod_play_from: "堇夏", vod_play_url: (q.links || []).filter((x) => x.href && x.title).map((x) => clean(x.title) + "$" + x.href).join("#")});
        },
        search: async (key) => ({list: parse(await text(host + "/?s=ting-search-wd-" + encodeURIComponent(key), headers()))}),
        play: async (flag, id) => {
            const path = "/" + id.replace(/^.*\$/, "").replace(/^\/+/, "");
            const html = await text(absolute(host, path), headers(host + path));
            const meta = htmlQuery(html, {queries: {b: {selector: "meta[name=_b]", attribute: "content"}, p: {selector: "meta[name=_p]", attribute: "content"}, cp: {selector: "meta[name=_cp]", attribute: "content"}, c: {selector: "meta[name=_c]", attribute: "content"}, audio: {selector: "audio#player", attribute: "src"}}});
            let url = "";
            if (meta.b && meta.p) {
                const data = {bookId: meta.b, isPay: meta.p, page: meta.cp || "1"};
                if (meta.c) data.xt = meta.c;
                try { const b = await json(host + "/?s=api-getneoplay", headers(host + path), {method: "POST", data, postType: "form"}); if (Number(b.status) === 1) url = b.url || b.ourl || ""; } catch (_) {}
            }
            return play(url || meta.audio || host + path, headers(host + "/"));
        },
    };
}

function firstaid() {
    const host = "https://m.youlai.cn", headers = {"User-Agent": UA};
    return {
        home: () => ({class: classes(["急救技能", "家庭生活", "急危重症", "常见损伤", "动物致伤", "海洋急救", "中毒急救", "意外事故"].map((name, i) => ["jijiu|" + i, name]))}),
        category: async (tid) => {
            const [path, indexText] = tid.split("|"), index = Number(indexText);
            const html = await text(host + "/" + path, headers);
            const q = htmlQuery(html, {queries: {pic: {selector: ".block100", all: true, fields: {src: {attribute: "src"}}}, groups: {selector: ".jj-title-li", all: true, fields: {rows: {selector: ".list-br3", all: true, fields: {href: {selector: "a", attribute: "href"}, name: {selector: "a"}}}}}}});
            return singlePage(((q.groups || [])[index]?.rows || []).map((x) => ({vod_id: absolute(host, x.href), vod_name: clean(x.name), vod_pic: (q.pic || [])[index]?.src || ""})));
        },
        detail: async (id) => {
            const html = await text(id, headers);
            const q = htmlQuery(html, {queries: {title: {selector: ".video-title.h1-title"}, pic: {selector: ".video-cover.list-flex-in img", attribute: "src"}, doctor: {selector: "span.doc-name"}, content: {selector: ".img-text-con"}, url: {selector: "#video source", attribute: "src"}, fallback: {selector: "#video", attribute: "src"}}});
            const media = absolute(host, q.url || q.fallback);
            return one({vod_id: id, vod_name: clean(q.title), vod_pic: q.pic, vod_actor: clean(q.doctor), vod_area: "中国", vod_content: clean(q.content), vod_play_from: "Qile", vod_play_url: media ? clean(q.title) + "$" + media : ""});
        },
        search: async (key) => {
            const html = await text(host + "/cse/search?q=" + encodeURIComponent(key), headers);
            const rows = htmlQuery(html, {queries: {rows: {selector: ".search-video-li.list-br2", all: true, fields: {href: {selector: "a", attribute: "href"}, title: {selector: "h5.line-clamp1"}, pic: {selector: "dt.logo-bg img", attribute: "src"}}}}}).rows || [];
            return {list: rows.map((x) => ({vod_id: absolute(host, x.href), vod_name: clean(x.title), vod_pic: ensureHttps(x.pic)}))};
        },
        play: direct,
    };
}

function yst() {
    const headers = {"User-Agent": UA, Referer: "https://www.btime.com/"};
    return {
        home: () => ({class: classes([2026, 2025, 2024, 2023, 2022, 2021, 2020, 2019, 2018].map((y) => [`btv_08da67cea600bf3c78973427bfaba12d_s0_${y}`, String(y)])), list: []}),
        category: async (tid) => {
            const b = await json("https://pc.api.btime.com/btimeweb/infoFlow?list_id=" + tid + "&refresh=1&count=2000&expands=pageinfo", headers);
            if (Number(b.errno) !== 0) return empty();
            return {list: (b.data?.list || []).map((x) => ({vod_id: x.gid, vod_name: x.data?.title, vod_pic: x.data?.covers?.[0] || "", vod_remarks: x.data?.corner?.[0]?.text || ""})), page: 1, pagecount: 1};
        },
        detail: async (id) => {
            const b = await json("https://app.api.btime.com/video/play?id=" + id, headers);
            const data = b.data || {};
            return one({vod_id: id, vod_pic: data.video_covers || "", vod_play_from: "养生堂", vod_play_url: "养生堂$" + (data.video_stream?.[0]?.stream_url || "")});
        },
        search: empty, play: direct,
    };
}

function bili(options) {
    let cookie = env("bili_cookie", options.cookie || "");
    let mode = options.n || options.name || "哔哩合集";
    const headers = () => ({"User-Agent": UA, Cookie: cookie, Referer: "https://www.bilibili.com/", Origin: "https://www.bilibili.com"});
    const normal = [["搞笑", "搞笑"], ["游戏", "游戏"], ["影视集锦", "影视集锦"], ["科技数码", "科技数码"], ["音乐", "音乐"], ["明星娱乐", "明星娱乐"], ["三农", "三农"], ["播客", "播客"], ["体育运动", "体育运动"], ["知识", "知识"], ["美妆穿搭", "美妆穿搭"], ["VLOG", "VLOG"], ["动物星球", "动物星球"], ["家庭生活", "家庭生活"], ["美食", "美食"], ["动画漫画", "动画漫画"], ["汽车", "汽车"], ["手工绘画", "手工绘画"], ["资讯", "资讯"], ["舞蹈", "舞蹈"]];
    return {
        init: async (o) => {
            mode = o.n || o.name || mode;
            let value = o.cookie || env("bili_cookie", cookie);
            if (/^https?:/.test(value)) try { value = (await json(value)).cookie || ""; } catch (_) { value = ""; }
            cookie = value;
            if (!cookie) {
                try {
                    const fingerprints = (await json("https://api.bilibili.com/x/frontend/finger/spi", headers())).data || {};
                    cookie = ["buvid3=" + String(fingerprints.b_3 || ""), "buvid4=" + String(fingerprints.b_4 || "")].filter(x => !x.endsWith("=")).join("; ");
                } catch (_) {}
            }
        },
        home: () => {
            let cats = normal;
            if (mode === "哔哩合集") cats = [["我的关注", "我的关注"], ["最新动态", "最新动态"], ["历史记录", "历史记录"], ...normal];
            else if (mode === "哔哩听书") cats = ["有声小说", "玄幻有声小说", "奇幻有声小说", "都市有声小说", "言情有声小说", "武侠有声小说", "仙侠有声小说", "科幻有声小说", "重生有声小说", "穿越有声小说", "恐怖惊悚有声小说", "网游竞技有声小说"].map((x) => [x, x]);
            const filters = {};
            cats.forEach(([id]) => filters[id] = biliFilters());
            return {class: classes(cats), filters};
        },
        category: async (tid, pg, ext) => {
            if (/^(我的关注|最新动态|历史记录)$/.test(tid)) return biliPrivate(tid, pg, headers);
            const keyword = tid + (ext.tid ? " " + ext.tid : "");
            const body = await json(`https://api.bilibili.com/x/web-interface/wbi/search/type?search_type=video&keyword=${encodeURIComponent(keyword)}&order=${ext.order || "totalrank"}&duration=${ext.duration || "0"}&page=${pg}`, headers());
            return {list: biliCards(body.data?.result || [])};
        },
        detail: async (id) => {
            const data = (await json("https://api.bilibili.com/x/web-interface/view?aid=" + id, headers())).data || {};
            const play = (await json(`https://api.bilibili.com/x/player/playurl?avid=${id}&cid=${data.cid}&qn=127&fnval=4048&fourk=1`, headers())).data || {};
            const qualities = (play.accept_quality || []).filter((q) => q <= 80);
            const descriptions = play.accept_description || [];
            const episodes = (data.pages || [{part: data.title, cid: data.cid}]).map((p) => `${p.part}$${id}+${p.cid}+${qualities.join(":")}+${descriptions.join(":")}`);
            return one({vod_id: id, vod_name: data.title, vod_pic: ensureHttps(data.pic), type_name: data.tname, vod_content: data.desc, vod_actor: data.owner?.name, vod_remarks: formatDuration(data.duration), vod_play_from: "B站", vod_play_url: episodes.join("#")});
        },
        search: async (key, pg) => ({list: biliCards((await json(`https://api.bilibili.com/x/web-interface/search/type?search_type=video&keyword=${encodeURIComponent(key)}&page=${pg}`, headers())).data?.result || [])}),
        play: async (flag, id) => {
            const [aid, cid] = id.split("+");
            const body = await json(`https://api.bilibili.com/x/player/playurl?avid=${aid}&cid=${cid}&qn=127&fnval=4048&fourk=1`, headers());
            const result = body.data || {}, dash = result.dash || {};
            const urls = [dash.video?.[0]?.baseUrl, dash.audio?.[0]?.baseUrl].filter(Boolean);
            if (urls.length) {
                const choices = values(urls.map((url, i) => [i ? "音频" : "视频", url]));
                return {parse: 0, url: choices[0].v, quality: {values: choices, position: 0}, header: headers()};
            }
            return play(result.durl?.[0]?.url || "", headers());
        },
    };
}

function biliys(options) {
    let cookie = env("bili_cookie", options.cookie || "");
    const headers = () => ({"User-Agent": UA, Cookie: cookie.replace(/,/g, "%2C"), Referer: "https://www.bilibili.com/"});
    const cats = [["1", "番剧"], ["2", "电影"], ["3", "纪录"], ["4", "国创"], ["5", "剧集"], ["7", "综艺"]];
    const filters = Object.fromEntries(cats.map(([id]) => [id, [
        {key: "order", name: "排序", value: values([["更新时间", "0"], ["弹幕数量", "1"], ["播放数量", "2"], ["追看人数", "3"], ["最高评分", "4"], ["开播时间", "5"], ["上映时间", "6"]])},
        {key: "season_status", name: "付费", value: values([["全部", "-1"], ["免费", "1"], ["付费", "2%2C6"], ["大会员", "4%2C6"]])},
    ]]));
    return {
        init: async (o) => { cookie = o.cookie || cookie; },
        home: () => ({class: classes(cats), filters}),
        category: async (tid, pg, ext) => {
            const data = (await json(`https://api.bilibili.com/pgc/season/index/result?order=${ext.order || "2"}&season_status=${ext.season_status || "-1"}&style_id=-1&sort=-1&area=-1&pagesize=20&type=1&season_type=${tid}&page=${pg}`, headers())).data || {};
            return {list: (data.list || []).map((x) => ({vod_name: x.title, vod_id: x.season_id, vod_pic: x.cover, vod_remarks: x.index_show})), page: Number(data.num || pg), pagecount: Math.ceil(Number(data.total || 0) / Number(data.size || 20)), limit: Number(data.size || 20), total: Number(data.total || 0)};
        },
        detail: async (id) => {
            const x = (await json("https://api.bilibili.com/pgc/view/web/season?season_id=" + id, headers())).result || {};
            return one({vod_id: id, vod_name: x.title, vod_pic: x.cover, vod_content: x.evaluate, vod_actor: x.actors, vod_play_from: "哔哩影视", vod_play_url: (x.episodes || []).map((ep) => (ep.share_copy || ep.title) + "$" + ep.aid + "+" + ep.cid).join("#")});
        },
        search: async (key, pg) => {
            const rows = [];
            for (const type of ["media_ft", "media_bangumi"]) {
                const b = await json(`https://api.bilibili.com/x/web-interface/wbi/search/type?search_type=${type}&keyword=${encodeURIComponent(key)}&page=${pg}`, headers());
                rows.push(...(b.data?.result || []).map((x) => ({vod_id: x.season_id, vod_name: clean(x.title), vod_pic: x.cover, vod_remarks: x.index_show})));
            }
            return {list: rows};
        },
        play: async (flag, id) => {
            const [avid, cid] = id.split("+");
            const b = await json(`https://api.bilibili.com/pgc/player/web/playurl?avid=${avid}&cid=${cid}&qn=127&fnval=1&fourk=1`, headers());
            const data = b.result || b.data || {};
            return play(data.durl?.[0]?.url || "", headers());
        },
    };
}

function acfun() {
    const headers = {"User-Agent": UA, Referer: "https://www.acfun.cn/"};
    const card = (x) => ({vod_id: x.dougaId, vod_name: x.title || x.contentTitle, vod_pic: x.coverUrl, vod_remarks: "播放：" + (x.user?.fanCount || "")});
    return {
        home: async () => {
            const b = await json("https://www.acfun.cn/rest/pc-direct/page/queryNavigators", headers);
            return {class: (b.data || []).map((x) => ({type_id: String(x.cid), type_name: x.navName})), filters: {}};
        },
        homeVod: async () => ({list: (await json("https://www.acfun.cn/rest/pc-direct/rank/channel?channelId=&subChannelId=&rankLimit=30&rankPeriod=DAY", headers)).rankList?.map(card) || []}),
        category: async (tid, pg) => {
            const b = await json("https://www.acfun.cn/rest/pc-direct/channel/resource/query/match", headers, {method: "POST", data: {sortField: "rankScore", channelId: tid, page: pg}, postType: "form"});
            return {list: Number(b.result) === 0 ? (b.feed || []).map(card) : []};
        },
        detail: async (id) => {
            const html = await text("https://www.acfun.cn/v/ac" + id, headers);
            const info = parseAssignedObject(html, "window.videoInfo");
            if (!info) return {list: []};
            return one({vod_id: id, vod_name: info.title, vod_pic: info.coverUrl, vod_content: String(info.description || ""), vod_year: info.createTimeMillis ? String(new Date(info.createTimeMillis).getFullYear()) : "", vod_director: info.user?.name, vod_area: info.user?.ipLocation, type_name: info.channel?.name, vod_play_from: "ACFun", vod_play_url: info.title + "$" + id + "|" + info.currentVideoId});
        },
        search: empty,
        play: async (flag, id) => {
            const [resourceId] = id.split("|");
            const b = await json("https://www.acfun.cn/rest/pc-direct/play/playInfo/ksPlayJson", headers, {method: "POST", data: {resourceId, resourceType: "2"}, postType: "form"});
            const playInfo = JSON.parse(b.playInfo?.ksPlayJson || "{}");
            const rows = playInfo.adaptationSet?.[0]?.representation || [];
            const choices = rows.flatMap((x) => x.qualityType && x.backupUrl?.[0] ? [[x.qualityType, x.backupUrl[0]]] : []);
            if (!choices.length) return play("");
            const list = values(choices);
            return {parse: 0, url: list[0].v, quality: {values: list, position: 0}, header: headers};
        },
    };
}

function qishui(options) {
    const host = "https://api.qishui.com", headers = {"User-Agent": MOBILE_UA, Accept: "application/json, text/plain, */*", Referer: "https://music.douyin.com/"};
    const cats = [["推荐", "0"], ["小说", "7517124833219647498"], ["音乐", "7475643857839036443"], ["现言", "7532767202778847282"], ["爽文", "7532779130690492426"], ["助眠", "7425531925765429274"], ["脱口秀", "7446747083388524571"], ["男频", "7532758933284804618"], ["女频", "7532763414768146458"], ["影视解说", "7425531055719716915"], ["相声", "7426586511761954843"], ["历史", "7425531262276229158"], ["社会时政", "7517125056763320329"], ["科普", "7425531697234319397"], ["财经", "7425531430040328218"], ["职场", "7446749038886688778"], ["悬疑", "7532766138716510235"], ["重生", "7532768064795465774"], ["脑洞", "7532768160219568179"], ["穿越", "7532767797405112347"]];
    const api = (path) => json(host + path, headers);
    const post = (path, data) => json(host + path, {...headers, "Content-Type": "application/json; charset=utf-8"}, {method: "POST", data, postType: "json"});
    const track = (x) => unwrapTrack(x);
    const card = (x) => {
        x = track(x);
        if (!x?.id) return null;
        return {vod_id: String(x.id), vod_name: x.name || x.title || "未知歌曲", vod_pic: cover(x.album?.url_cover || x.url_cover), vod_remarks: artists(x) + (x.album?.name ? " · " + x.album.name : " 汽水音乐")};
    };
    const qualities = async (id) => collectQualities(await api("/luna/h5/seo_track?track_id=" + encodeURIComponent(id) + "&device_platform=web"));
    const searchTracks = async (key, pg) => {
        const body = {search_type: "track", q: key, cursor: pg <= 1 ? null : String((pg - 1) * 20), search_id: hash(key), search_method: "input", search_scene: "search_result"};
        const response = await post("/luna/search/track?device_platform=web", body);
        const group = (response.result_groups || []).find((x) => x.id === "tracks") || {};
        return [group, (group.data || []).map(track).filter(Boolean)];
    };
    return {
        home: () => ({class: classes([["home", "模式"], ["discover", "发现"], ["listen_video", "听抖音"]]), filters: {listen_video: [{key: "cate", name: "分类", value: cats.map(([n, v]) => ({n, v}))}]}}),
        homeVod: async () => categoryModes(1),
        category: async (tid, pg, ext) => tid === "home" ? categoryModes(pg) : tid === "discover" ? discover(pg) : listenVideo(pg, ext.cate || "0"),
        detail: async (id) => {
            const decoded = decodePacked(id);
            if (decoded?.type === "video") {
                return one({vod_id: id, vod_name: decoded.value.name || "听抖音", vod_pic: decoded.value.pic, vod_actor: decoded.value.author, vod_play_from: "抖音视频", vod_play_url: "播放$v:" + decoded.value.vid});
            }
            if (decoded?.type === "collection") {
                const value = decoded.value, kind = value.kind;
                let tracks = [];
                if (kind === "radio") tracks = (await post("/luna/feed/radio/tracks", {radio_id: value.id, played_media: [], feed_radio_media_extra: {real_groups: []}, flow_type: 2, full_media: true})).items || [];
                else if (kind === "brief_chart" || kind === "chart") tracks = await chartTracks(value.id);
                else if (kind === "playlist") tracks = (await post("/luna/playlist/detail?max_length=4194304", {playlist_id: value.id, cursor: null, count: 100, feed_playlist_extra: {har: null, commerce_block_pattern: null}, type: null, sort_type: null, session_id: null, reverse: false, ab_param: "", limited_free_scene: 0})).media_resources || [];
                if (!tracks.length) tracks = (await searchTracks(value.name || "热门歌曲", 1))[1];
                return collectionDetail(id, tracks, value);
            }
            if (decoded?.type === "mode") {
                const value = decoded.value;
                let tracks;
                if (value.id === "default") tracks = await chartTracks("7036274230471712007");
                else if (value.id === "familiar") tracks = (await post("/luna/feed/radio/tracks", {radio_id: "7408841207276748809", played_media: [], feed_radio_media_extra: {real_groups: []}, flow_type: 2, full_media: true})).items || [];
                else tracks = (await searchTracks(value.name || "热门歌曲", 1))[1];
                return collectionDetail(id, tracks, value);
            }
            const seo = await api("/luna/h5/seo_track?track_id=" + encodeURIComponent(id) + "&device_platform=web");
            const song = track(seo.seo_track) || {id};
            const qs = await qualities(id);
            return one({vod_id: id, vod_name: song.name || "汽水音乐", vod_pic: cover(song.album?.url_cover || song.url_cover), type_name: "音乐", vod_director: artists(song), vod_content: ("专辑：" + (song.album?.name || "未知专辑") + "\n" + (seo.lyric?.content || "")).slice(0, 1850),
                vod_play_from: qs.length ? qs.map((x) => x.label).join("$$$") : "汽水音乐",
                vod_play_url: qs.length ? qs.map((x) => (song.name || "播放") + "$a:" + id + ":" + x.key).join("$$$") : (song.name || "播放") + "$a:" + id + ":auto"});
        },
        search: async (key, pg) => {
            const [group, tracks] = await searchTracks(key, pg);
            return {list: tracks.map(card).filter(Boolean), page: pg, pagecount: group.has_more ? pg + 1 : pg, limit: 20};
        },
        play: async (flag, id) => {
            if (id.startsWith("v:")) return play("https://aweme.snssdk.com/aweme/v1/play/?video_id=" + encodeURIComponent(id.slice(2)) + "&ratio=1080p&line=0", headers);
            const match = id.match(/^a:([^:]+):(.+)$/);
            const trackId = match ? match[1] : id, key = match ? match[2] : "auto";
            const qs = await qualities(trackId);
            const q = qs.find((x) => x.key === key) || qs[0];
            return play(q?.url || "", headers);
        },
    };

    async function categoryModes(pg) {
        const first = await post("/luna/feed/mode", {ab_param: "", feed_extra: null});
        const modes = [
            {id: "default", name: "默认模式", kind: "preference", sub: ""},
            {id: "familiar", name: "熟悉模式", kind: "preference", sub: ""},
            {id: "fresh", name: "新鲜模式", kind: "preference", sub: ""},
        ];
        (first.feed_mode_block || []).forEach((block) => (block.feed_mode || []).forEach((x) => {
            const scene = x.entity?.feed_scene_mode;
            modes.push({id: scene?.scene_mode_id || x.text, name: x.text || "听歌模式", kind: "scene", sub: scene?.sub_queue_type || ""});
        }));
        const seen = new Set();
        return {list: modes.filter((x) => x.id && !seen.has(normalize(x.name)) && seen.add(normalize(x.name))).map((x) => ({vod_id: pack("mode", {...x, pic: "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/23/19/5a/23195ac8-3fbf-d33b-16ed-20854f9afd35/AppIcon-0-0-1x_U007epad-0-1-0-85-220.png/512x512bb.jpg"}), vod_name: x.name, vod_pic: "https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/23/19/5a/23195ac8-3fbf-d33b-16ed-20854f9afd35/AppIcon-0-0-1x_U007epad-0-1-0-85-220.png/512x512bb.jpg", vod_remarks: "听歌模式"})), page: pg, pagecount: pg};
    }
    async function discover(pg) {
        const blocks = (await post("/luna/discover", {ab_param: "", selected_boost: null, playlist_mix_param: null, feed_discover_extra: null, first_request: true})).blocks || [];
        for (let i = 0; i < 2; i++) {
            const mix = await post("/luna/discover/mix", {block_type: "discover_playlist_mix", sub_channel_id: 0, latest_douyin_liked_playlist_show_ts: null, feed_discover_extra: {}, cursor: null, count: 50, session_id: null, ab_param: ""});
            blocks.push({inner_block: mix.inner_block || [], title: "发现"});
        }
        const list = [], seen = new Set();
        for (const block of blocks) for (const inner of (block.inner_block || (block.resources ? [block] : []))) for (const r of inner.resources || []) {
            const kind = r.type || "radio", id = String(r.resource_id || inner.inner_block_id || "");
            if (!id || seen.has(kind + ":" + id)) continue;
            seen.add(kind + ":" + id);
            const style = r.style || {}, value = {id, kind, name: style.title || inner.title || "发现", desc: style.desc || block.title || "发现", pic: cover(style.cover_url || (r.entity?.playlist?.url_cover || style.cover_url_list?.[0]))};
            list.push({vod_id: pack("collection", value), vod_name: value.name, vod_pic: value.pic, vod_remarks: value.desc.slice(0, 80)});
        }
        return {list, page: pg, pagecount: pg};
    }
    async function listenVideo(pg, cate) {
        const name = cats.find((x) => x[1] === String(cate))?.[0] || "推荐";
        const keyword = name === "推荐" ? "热门视频" : name;
        const body = {search_type: "listen_video", q: keyword, cursor: pg <= 1 ? null : String((pg - 1) * 20), search_id: hash(keyword + ":video"), search_method: "input", search_scene: "search_result", scene_name: "listen_video"};
        const b = await post("/luna/search/listen_video?device_platform=web", body);
        const group = (b.result_groups || []).find((x) => x.id === "listen_video") || {};
        const list = (group.data || []).map((x) => {
            const v = x.entity?.video; if (!v) return null;
            const vid = v.vid || v.clip?.vid; if (!vid) return null;
            const value = {vid, video_id: v.video_id, name: v.title || v.description || "听抖音", pic: cover(v.cover_url || v.image_url), author: v.artists?.[0]?.user_info?.nickname || "汽水视频", duration: v.duration || 0};
            return {vod_id: pack("video", value), vod_name: value.name, vod_pic: value.pic, vod_remarks: value.author};
        }).filter(Boolean);
        return {list, page: pg, pagecount: group.has_more ? pg + 1 : pg, limit: 20};
    }
    async function chartTracks(id) {
        const b = await api("/luna/charts/" + encodeURIComponent(id));
        return (b.chart?.track_ranks || b.chart?.tracks || b.track_ranks || b.tracks || b.items || []).map(track).filter(Boolean);
    }
    async function collectionDetail(id, list, value) {
        const q = list.length ? await qualities(list[0].id) : [];
        const from = q.length ? q.map((x) => x.label) : ["最高音质"];
        const url = from.map((_, i) => list.map((x) => (x.name || x.title || "播放") + "$a:" + x.id + ":" + (q[i]?.key || "auto")).join("#"));
        return {list: [{vod_id: id, vod_name: value.name || "汽水音乐", vod_pic: value.pic, vod_content: value.desc || "汽水音乐 App 分类", vod_play_from: from.join("$$$"), vod_play_url: url.join("$$$")}]};
    }
}

function tongqu() {
    const headers = {"User-Agent": UA, Referer: "https://www.boosj.com/"};
    const names = ["全部", "辅食", "动画", "儿童舞蹈", "少儿英语", "儿童歌曲", "才艺", "播视自制", "故事", "亲子教育", "美术", "其他", "儿童游戏", "识物", "绘本", "古诗", "科普", "儿童玩具", "播视童趣儿童玩具"];
    const ids = ["all", "28", "582", "3364", "3366", "3367", "3622", "3782", "3822", "3842", "4402", "4583", "4762", "4842", "4843", "4844", "4845", "5102", "5142"];
    const common = () => [{key: "area", name: "年龄段", value: values([["全部", ""], ["6岁以上", "?p367=370"], ["3~6岁", "?p367=369"], ["0~3岁", "?p367=368"]])}, {key: "by", name: "排序", value: values([["全部", ""], ["最新发布", "lately"], ["最多播放", "pop"], ["最多评论", "view"]])}];
    const cardsFrom = (html) => {
        const rows = [], seen = new Set();
        for (const block of html.matchAll(/<div class="bj-col4">([\s\S]*?)<\/div>\s*<\/div>/gi)) {
            const s = block[1], id = s.match(/boosj\.com\/(\d+)\.html/)?.[1]; if (!id || seen.has(id)) continue; seen.add(id);
            rows.push({vod_id: id, vod_name: decodeHtml(s.match(/<h3>[\s\S]*?title="([^"]+)"/i)?.[1] || id), vod_pic: ensureHttps(s.match(/(?:data-original|src)="([^"]+)"/i)?.[1] || ""), vod_remarks: clean(s.match(/icon_duration[\s\S]*?<span class="played">([^<]*)<\/span>/i)?.[1] || "")});
        }
        return rows;
    };
    return {
        home: () => ({class: classes(zip(ids, names)), filters: Object.fromEntries(ids.map((id) => [id, common()]))}),
        homeVod: async () => {
            const html = await text("https://www.boosj.com/baby/", headers);
            return {list: cardsFrom(html)};
        },
        category: async (raw, pg, ext) => {
            let tid = raw;
            if (!tid || tid === "all" || tid === "_") tid = ""; else if (tid.startsWith("_")) tid = tid.slice(1);
            const by = ext.by || "", area = ext.area || "";
            let url = "https://www.boosj.com/search_res_3362__";
            if (!tid) url += pg === 1 && !by ? "____.html" : (pg === 1 ? "__" : "_" + pg + "_") + by + ".html";
            else url += tid + (pg === 1 && !by ? "__.html" : (pg === 1 ? "__" : "_" + pg + "_") + by + ".html");
            const rows = cardsFrom(await text(url + area, headers));
            return {list: rows, page: pg, pagecount: rows.length ? pg + 1 : pg, limit: 24, total: 9999};
        },
        detail: async (id) => {
            const html = await text("https://www.boosj.com/" + id + ".html", headers);
            return one({vod_id: id, vod_name: clean(html.match(/<h2 class="video_title">([^<]+)<\/h2>/i)?.[1] || id), vod_play_from: "童趣", vod_play_url: "播放$" + id});
        },
        search: async (key) => {
            const b = await json("https://search.boosj.com/m_ajax?q=" + encodeURIComponent(key) + "&p=1&typeId=3362", headers);
            return {list: Number(b.code) === 200 ? (b.body?.result || []).map((x) => ({vod_id: String(x.id), vod_name: x.resourceName, vod_pic: x.imageUrl, vod_remarks: x.clickNumStr})) : []};
        },
        play: async (flag, id) => {
            const videoId = String(id).match(/\d+/)?.[0] || "";
            const config = await json("https://gslb.boosj.com/ipv2.json", headers);
            config._id = videoId;
            const query = Object.keys(config).map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(String(config[k])).replaceAll("%20", "%20")).join("&");
            const requestHeaders = {...headers, Referer: "https://www.boosj.com/" + videoId + ".html"};
            const b = await json((config.gslb || "https://gslb.boosj.com/gslbm") + "?" + query, requestHeaders);
            return play(b.url ? b.url + (b.t ? "?" + b.t : "") : "", requestHeaders);
        },
    };
}

async function biliPrivate(tid, pg, headers) {
    let url;
    if (tid === "我的关注") url = "https://api.bilibili.com/x/relation/followings?vmid=0&pn=" + pg + "&ps=30";
    else if (tid === "历史记录") url = "https://api.bilibili.com/x/v2/history?pn=" + pg + "&ps=30";
    else url = "https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?type=video&offset=" + encodeURIComponent(pg > 1 ? pg : "");
    try {
        const data = (await json(url, headers())).data || {};
        const rows = data.list || data.items || [];
        return {list: rows.map((x) => x.modules ? {vod_id: x.modules.module_dynamic?.major?.archive?.aid, vod_name: x.modules.module_dynamic?.major?.archive?.title, vod_pic: x.modules.module_dynamic?.major?.archive?.cover} : biliCards([x])[0]).filter((x) => x.vod_id)};
    } catch (_) { return {list: []}; }
}

function biliCards(rows) {
    return (rows || []).map((x) => ({vod_id: x.aid || x.id, vod_name: clean(x.title), vod_pic: ensureHttps(x.pic || x.cover), vod_remarks: x.author || x.owner?.name || ""}));
}
function biliFilters() {
    return [{key: "order", name: "排序", value: values([["综合排序", "totalrank"], ["最多点击", "click"], ["最新发布", "pubdate"], ["最多弹幕", "dm"], ["最多收藏", "stow"]])},
        {key: "duration", name: "时长", value: values([["全部", "0"], ["60分钟以上", "4"], ["30~60分钟", "3"], ["10~30分钟", "2"], ["10分钟以下", "1"]])}];
}
function unwrapTrack(x) {
    if (!x || typeof x !== "object") return null;
    if (x.id && (x.name || x.title)) return x;
    for (const path of [["track"], ["entity", "track_wrapper", "track"], ["track_wrapper", "track"], ["entity", "track"]]) {
        let v = x;
        for (const key of path) v = v?.[key];
        if (v?.id) return v;
    }
    return null;
}
async function collectQualities(seo) {
    const q = [], model = seo.track_player?.video_model;
    let list = [];
    try { const parsed = typeof model === "string" ? JSON.parse(model) : model; list = parsed?.video_list || []; } catch (_) {}
    list.filter((x) => !x.encrypt_info).forEach((x, i) => {
        const url = x.main_url || x.backup_url, bitrate = Number(x.video_meta?.bitrate || x.video_meta?.real_bitrate || 0);
        if (url) q.push({key: x.video_meta?.quality || String(i), label: qualityLabel(bitrate, i), url, bitrate});
    });
    if (!q.length && seo.track_player?.url_player_info) {
        try {
            const b = await json(seo.track_player.url_player_info, {"User-Agent": MOBILE_UA});
            for (const [i, x] of (b.Result?.Data?.PlayInfoList || []).entries()) if (x.MainPlayUrl || x.BackupPlayUrl) q.push({key: String(i), label: qualityLabel(Number(x.Bitrate || 0), i), url: x.MainPlayUrl || x.BackupPlayUrl, bitrate: Number(x.Bitrate || 0)});
        } catch (_) {}
    }
    return [...new Map(q.map((x) => [x.key + "|" + x.bitrate, x])).values()].sort((a, b) => b.bitrate - a.bitrate);
}
function qualityLabel(bits, index) {
    const kbps = Math.max(0, Math.floor(Number(bits) / 1000));
    const label = kbps >= 900 ? "无损音质" : kbps >= 190 ? "极高音质" : kbps >= 96 ? "标准音质" : "省流音质";
    return label + (kbps > 0 ? `(${kbps}K)` : index + 1);
}
function parseAssignedObject(source, marker) {
    const at = String(source).indexOf(marker);
    if (at < 0) return null;
    const start = source.indexOf("{", at);
    if (start < 0) return null;
    let depth = 0, quoted = false, escaped = false;
    for (let i = start; i < source.length; i++) {
        const c = source[i];
        if (quoted) { if (escaped) escaped = false; else if (c === "\\") escaped = true; else if (c === '"') quoted = false; }
        else if (c === '"') quoted = true;
        else if (c === "{") depth++;
        else if (c === "}" && --depth === 0) try { return JSON.parse(source.slice(start, i + 1)); } catch (_) { return null; }
    }
    return null;
}

function parseExt(ext, site) {
    let value = ext == null || ext === "" ? site?.ext : ext;
    if (value == null || value === "") return {};
    if (typeof value === "string") {
        if (/^\s*https?:/i.test(value)) return {url: value.trim()};
        value = JSON.parse(value);
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Site.ext 必须为对象");
    return value;
}
function canonical(value) { return String(value || "").replace(/^csp_/i, "").replace(/[^a-z0-9]/gi, "").toLowerCase(); }
function withEnv(name, options) {
    const output = Object.assign({}, options);
    for (const key of ["url", "host", "api", "cookie", "token", "imei", "name", "n", "deviceId"]) {
        if (output[key] != null && String(output[key]) !== "") continue;
        const envKey = "QIST_" + name.replace(/[^a-z0-9]/gi, "_").toUpperCase() + "_" + key.replace(/[^a-z0-9]/gi, "_").toUpperCase();
        const value = compatEnvGet(envKey, "");
        if (value) output[key] = value;
    }
    return output;
}
function env(key, fallback = "") { return String(compatEnvGet(key, fallback) || fallback || ""); }
function classes(list) { return list.map(([type_id, type_name]) => ({type_id, type_name})); }
function values(list) { return list.map(([n, v]) => ({n, v})); }
function zip(a, b) { return a.map((x, i) => [x, b[i]]); }
function page(v) { return Math.max(1, Number(v) || 1); }
function empty(pg = 1) { return {list: [], page: pg, pagecount: pg, limit: 30, total: 0}; }
function singlePage(list) { return {list, page: 1, pagecount: 1, limit: list.length, total: list.length}; }
function one(vod) { return {list: [vod]}; }
function play(url, header = {}) { return {parse: 0, jx: 0, url, header}; }
async function direct(flag, id) { return play(id); }
async function json(url, headers = {}, extra = {}) { return parseJson((await request(url, headers, extra)).content); }
async function text(url, headers = {}, extra = {}) { return String((await request(url, headers, extra)).content || ""); }
async function request(url, headers, extra) {
    const response = await compatHttp(url, Object.assign({headers, timeout: 20000, callTimeout: 20000}, extra || {}));
    if (response.error) throw new Error(url + " 请求失败: " + response.error);
    const code = Number(response.code || 200);
    if (code < 200 || code >= 400) throw new Error(url + " HTTP " + code);
    return response;
}
function parseJson(raw) {
    if (raw && typeof raw === "object") return raw;
    try { return JSON.parse(String(raw || "{}").replace(/^\uFEFF/, "")); }
    catch (e) { throw new Error("接口返回的不是 JSON"); }
}
function parseJsonFirst(raw) {
    const text = String(raw || "").trim();
    try { return JSON.parse(text); } catch (_) {}
    for (const start of ["{", "["]) {
        const at = text.indexOf(start);
        if (at < 0) continue;
        for (let end = text.length; end > at; end--) {
            try { return JSON.parse(text.slice(at, end)); } catch (_) {}
        }
    }
    throw new Error("接口返回的不是 JSON");
}
function safe(v) { return v == null || String(v) === "null" ? "" : String(v); }
function clean(v) { return String(v || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(); }
function decodeHtml(v) { return clean(String(v || "").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))); }
function absolute(base, value) {
    value = String(value || "");
    if (!value || /^https?:/i.test(value)) return value;
    if (value.startsWith("//")) return "https:" + value;
    const origin = String(base).match(/^https?:\/\/[^/]+/)?.[0] || trimSlash(base);
    return origin + (value.startsWith("/") ? value : "/" + value);
}
function ensureHttps(v) { return String(v || "").startsWith("//") ? "https:" + v : String(v || ""); }
function trimSlash(v) { return String(v || "").replace(/\/+$/, ""); }
function picHeader(url, referer) { return url + (url.includes("@Headers") ? "" : "@Referer=" + (referer || "https://m.djuu.com/") + "@User-Agent=" + UA); }
function formatDuration(v) { const s = Number(v) || 0; return s > 0 ? Math.floor(s / 60) + "分鐘" : ""; }
function score(home, away) { const a = Number(home.score || 0), b = Number(away.score || 0); return a || b ? " 比分" + a + "-" + b : ""; }
function dateTime(ms) { const d = new Date(ms); return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }
function artists(track) { return (track?.artists || []).map((x) => x.name || x.simple_display_name).filter(Boolean).join(" / "); }
function cover(value) {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return "";
    const url = value.urls?.[0] || value.url_list?.[0] || "";
    const uri = value.uri || "";
    if (url && /\/img\/?$/.test(String(url)) && uri) return String(url).replace(/\/+$/, "") + "/" + uri.replace(/^\/+/, "") + (value.template_prefix ? "~" + value.template_prefix + "-ori.image" : "");
    return String(url || uri || "");
}
function normalize(v) { return String(v || "").toLowerCase().replaceAll(" ", ""); }
function jsonEscape(v) { return String(v).replaceAll("\\", "\\\\").replaceAll('"', '\\"'); }
function splitAt(v) { const at = String(v).indexOf("@"); return at < 0 ? [String(v), ""] : [v.slice(0, at), v.slice(at + 1)]; }
function unescapeUrl(v) {
    let value = String(v || "").replaceAll("\\/", "/");
    if (/%[0-9a-f]{2}/i.test(value)) try { value = decodeURIComponent(value); } catch (_) {}
    return value;
}
function uuid() { return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => ((Math.random() * 16 | 0) & (c === "x" ? 15 : 3)).toString(16)); }
function pack(type, value) { return type + ":" + base64Utf8(JSON.stringify(value)); }
function decodePacked(value) {
    const at = String(value).indexOf(":"); if (at < 0) return null;
    try { return {type: value.slice(0, at), value: JSON.parse(base64Utf8Decode(value.slice(at + 1)))}; } catch (_) { return null; }
}
function base64Utf8(value) {
    return base64Encode(utf8(value)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function base64Utf8Decode(value) {
    const normalized = String(value).replaceAll("-", "+").replaceAll("_", "/");
    const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
    return decodeUtf8(base64Decode(padded));
}
function base64UrlDecode(value) {
    return decodeUtf8(base64Decode(String(value).replaceAll("-", "+").replaceAll("_", "/")));
}
function hash(value) {
    let h = 5381;
    for (const b of utf8(value)) h = ((h << 5) + h) ^ b;
    return String(h >>> 0);
}
function utf8(value) { return Array.from(unescape(encodeURIComponent(String(value))), (c) => c.charCodeAt(0)); }

const SBOX = [
99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
const INV_SBOX = Array(256);
for (let i = 0; i < 256; i++) INV_SBOX[SBOX[i]] = i;
function expandKey(key) {
    const source = typeof key === "string" ? utf8(key) : key, words = [];
    for (let i = 0; i < 4; i++) words[i] = source.slice(i * 4, i * 4 + 4);
    for (let i = 4; i < 44; i++) {
        let temp = words[i - 1].slice();
        if (i % 4 === 0) {
            temp = temp.slice(1).concat(temp[0]).map((x) => SBOX[x]);
            temp[0] ^= rcon(i / 4);
        }
        words[i] = words[i - 4].map((x, n) => x ^ temp[n]);
    }
    return Array.from({length: 11}, (_, r) => words.slice(r * 4, r * 4 + 4).flat());
}
function aesCbcCrypt(input, key, iv, encrypt) {
    const keys = expandKey(key), ivb = utf8(iv), out = [];
    let previous = ivb.slice();
    if (encrypt) {
        const source = input.slice(), pad = 16 - source.length % 16;
        for (let i = 0; i < pad; i++) source.push(pad);
        for (let at = 0; at < source.length; at += 16) {
            const block = source.slice(at, at + 16).map((x, i) => x ^ previous[i]);
            previous = aesBlock(block, keys);
            out.push(...previous);
        }
    } else {
        for (let at = 0; at < input.length; at += 16) {
            const block = input.slice(at, at + 16), plain = aesDecryptBlock(block, keys).map((x, i) => x ^ previous[i]);
            previous = block; out.push(...plain);
        }
        const pad = out[out.length - 1] || 0;
        if (pad > 0 && pad <= 16) out.splice(-pad, pad);
    }
    return out;
}
function aesEncrypt(text, key, iv) {
    return base64Encode(aesCbcCrypt(utf8(text), key, iv, true));
}
function aesDecrypt(text, key, iv) {
    const clean = String(text || "").trim();
    let raw;
    if (/^[0-9a-f]+$/i.test(clean) && clean.length % 2 === 0) raw = hex(clean);
    else raw = base64Decode(clean);
    return decodeUtf8(aesCbcCrypt(raw, key, iv, false));
}
function aesBlock(input, keys) {
    let s = input.map((x, i) => x ^ keys[0][i]);
    for (let r = 1; r < 10; r++) s = mixColumns(shiftRows(s.map((x) => SBOX[x]))).map((x, i) => x ^ keys[r][i]);
    return shiftRows(s.map((x) => SBOX[x])).map((x, i) => x ^ keys[10][i]);
}
function aesDecryptBlock(input, keys) {
    let s = input.map((x, i) => x ^ keys[10][i]);
    for (let r = 9; r > 0; r--) s = invMixColumns(invShiftRows(s).map((x) => INV_SBOX[x]).map((x, i) => x ^ keys[r][i]));
    return invShiftRows(s).map((x) => INV_SBOX[x]).map((x, i) => x ^ keys[0][i]);
}
function shiftRows(s) { const o = Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = s[((c + r) % 4) * 4 + r]; return o; }
function invShiftRows(s) { const o = Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = s[((c + 4 - r) % 4) * 4 + r]; return o; }
function mixColumns(s) {
    const o = [];
    for (let c = 0; c < 4; c++) {
        const a = s.slice(c * 4, c * 4 + 4), x = a[0] ^ a[1] ^ a[2] ^ a[3];
        o.push(a[0] ^ x ^ xtime(a[0] ^ a[1]), a[1] ^ x ^ xtime(a[1] ^ a[2]), a[2] ^ x ^ xtime(a[2] ^ a[3]), a[3] ^ x ^ xtime(a[3] ^ a[0]));
    }
    return o;
}
function invMixColumns(s) {
    const o = [];
    for (let c = 0; c < 4; c++) {
        const a = s.slice(c * 4, c * 4 + 4);
        o.push(gmul(a[0],14)^gmul(a[1],11)^gmul(a[2],13)^gmul(a[3],9),gmul(a[0],9)^gmul(a[1],14)^gmul(a[2],11)^gmul(a[3],13),gmul(a[0],13)^gmul(a[1],9)^gmul(a[2],14)^gmul(a[3],11),gmul(a[0],11)^gmul(a[1],13)^gmul(a[2],9)^gmul(a[3],14));
    }
    return o;
}
function xtime(x) { return ((x << 1) ^ (x & 128 ? 27 : 0)) & 255; }
function gmul(a, b) { let x = 0; for (; b; b >>= 1) { if (b & 1) x ^= a; a = xtime(a); } return x; }
function rcon(v) { let x = 1; for (let i = 1; i < v; i++) x = xtime(x); return x; }
function hex(value) { const out = []; for (let i = 0; i < value.length; i += 2) out.push(parseInt(value.slice(i, i + 2), 16)); return out; }
function decodeUtf8(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length;) {
        const first = bytes[i++];
        if (first < 128) out += String.fromCharCode(first);
        else if (first < 224) out += String.fromCharCode((first & 31) << 6 | bytes[i++] & 63);
        else if (first < 240) out += String.fromCharCode((first & 15) << 12 | (bytes[i++] & 63) << 6 | bytes[i++] & 63);
        else {
            const code = (first & 7) << 18 | (bytes[i++] & 63) << 12 | (bytes[i++] & 63) << 6 | bytes[i++] & 63;
            const value = code - 0x10000;
            out += String.fromCharCode(0xd800 | value >> 10, 0xdc00 | value & 1023);
        }
    }
    return out;
}
function base64Encode(bytes) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let output = "";
    for (let i = 0; i < bytes.length; i += 3) {
        const a = bytes[i], b = bytes[i + 1] || 0, c = bytes[i + 2] || 0, n = a << 16 | b << 8 | c;
        output += alphabet[n >> 18 & 63] + alphabet[n >> 12 & 63] +
            (i + 1 < bytes.length ? alphabet[n >> 6 & 63] : "=") +
            (i + 2 < bytes.length ? alphabet[n & 63] : "=");
    }
    return output;
}
function base64Decode(value) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const clean = String(value).replace(/[\s=]/g, ""), output = [];
    for (let i = 0; i < clean.length; i += 4) {
        const n = alphabet.indexOf(clean[i]) << 18 | alphabet.indexOf(clean[i + 1]) << 12 |
            (alphabet.indexOf(clean[i + 2]) < 0 ? 0 : alphabet.indexOf(clean[i + 2])) << 6 |
            (alphabet.indexOf(clean[i + 3]) < 0 ? 0 : alphabet.indexOf(clean[i + 3]));
        output.push(n >> 16 & 255);
        if (clean[i + 2]) output.push(n >> 8 & 255);
        if (clean[i + 3]) output.push(n & 255);
    }
    return output;
}

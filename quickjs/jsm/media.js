import {compatEnvGet, compatHttp} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
const adapters = {
    djuu, tingtingyou, tingbokan, firstaid,
    yst, bili, biliys,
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
function clean(v) { return String(v || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(); }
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
function artists(track) { return (track?.artists || []).map((x) => x.name || x.simple_display_name).filter(Boolean).join(" / "); }
function cover(value) {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return "";
    const url = value.urls?.[0] || value.url_list?.[0] || "";
    const uri = value.uri || "";
    if (url && /\/img\/?$/.test(String(url)) && uri) return String(url).replace(/\/+$/, "") + "/" + uri.replace(/^\/+/, "") + (value.template_prefix ? "~" + value.template_prefix + "-ori.image" : "");
    return String(url || uri || "");
}
function splitAt(v) { const at = String(v).indexOf("@"); return at < 0 ? [String(v), ""] : [v.slice(0, at), v.slice(at + 1)]; }
const SBOX = [
99,124,119,123,242,107,111,197,48,1,103,43,254,215,171,118,202,130,201,125,250,89,71,240,173,212,162,175,156,164,114,192,183,253,147,38,54,63,247,204,52,165,229,241,113,216,49,21,4,199,35,195,24,150,5,154,7,18,128,226,235,39,178,117,9,131,44,26,27,110,90,160,82,59,214,179,41,227,47,132,83,209,0,237,32,252,177,91,106,203,190,57,74,76,88,207,208,239,170,251,67,77,51,133,69,249,2,127,80,60,159,168,81,163,64,143,146,157,56,245,188,182,218,33,16,255,243,210,205,12,19,236,95,151,68,23,196,167,126,61,100,93,25,115,96,129,79,220,34,42,144,136,70,238,184,20,222,94,11,219,224,50,58,10,73,6,36,92,194,211,172,98,145,149,228,121,231,200,55,109,141,213,78,169,108,86,244,234,101,122,174,8,186,120,37,46,28,166,180,198,232,221,116,31,75,189,139,138,112,62,181,102,72,3,246,14,97,53,87,185,134,193,29,158,225,248,152,17,105,217,142,148,155,30,135,233,206,85,40,223,140,161,137,13,191,230,66,104,65,153,45,15,176,84,187,22];
const INV_SBOX = Array(256);
for (let i = 0; i < 256; i++) INV_SBOX[SBOX[i]] = i;

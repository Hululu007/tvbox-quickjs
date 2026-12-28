import {compatHttp, compatJson} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const factories = {
    hema: createHema,
    shorthema: createHema,
    weiguan: createWeiguan,
    shortweiguan: createWeiguan,
    haokan: createHaokan,
    shorthaokan: createHaokan,
    xingya: createXingya,
    shortxingya: createXingya,
};

export default function createSpider(site) {
    let adapter;
    let options = {};
    async function init(ext) {
        options = parseExt(ext);
        const key = normalizeName(options.adapter || options.provider || options.type || site && site.key);
        const factory = factories[key];
        if (!factory) throw new Error(`short.js 不支持 adapter: ${key || "(空)"}`);
        adapter = factory();
        if (adapter.init) await adapter.init(options, site || {});
        return "";
    }
    async function home(filter) {
        return await ready().home(Boolean(filter));
    }
    async function homeVod() {
        return await (ready().homeVod ? ready().homeVod() : ready().home(true));
    }
    async function category(tid, pg, filter, extend) {
        return await ready().category(String(tid || ""), page(pg), extend || filter || {});
    }
    async function detail(id) {
        const value = Array.isArray(id) ? id.map(String) : String(id || "");
        return await ready().detail(value);
    }
    async function search(keyword, quick, pg) {
        return await ready().search(String(keyword || "").trim(), page(pg), Boolean(quick));
    }
    async function play(flag, id, vipFlags) {
        return await ready().play(String(flag || ""), String(id || ""), vipFlags || []);
    }
    function ready() {
        if (!adapter) throw new Error("short.js 尚未初始化");
        return adapter;
    }
    return {init, home, homeVod, category, detail, search, play};
}

function createHema() {
    const base = "https://freevideo.zqqds.cn";
    const key = utf8("dzkjgfyxgshylgzm"), iv = utf8("apiupdownedcrypt");
    let datas = "";
    function identity() {
        const stamp = new Date();
        const shortStamp = stamp.getFullYear() + pad(stamp.getMonth() + 1) + pad(stamp.getDate()) + pad(stamp.getHours()) + pad(stamp.getMinutes()) + pad(stamp.getSeconds());
        const session = uuid();
        return encryptJson({
            version: "3.6.0", pname: "com.dz.hmjc", channelCode: "HMJC1000001",
            utdidTmp: "A" + shortStamp + "TVBX", token: "", utdid: "7d2e96f3ed64e228ef1b337de386cdce",
            os: "android", osv: 30,
            brand: "Redmi", model: "M2012K10C", manu: "Xiaomi", userId: "",
            launch: "shortcut", mchid: "HMJC1000001", nchid: "HMJC1000004",
            session1: session, session2: session, startScene: "shortcut",
            recSwitch: true, installTime: Date.now(), p: 36,
        });
    }
    function encryptJson(value) { return base64(aesCbcEncrypt(utf8(JSON.stringify(value)), key, iv)); }
    async function request(path, value, retry) {
        if (!datas) datas = identity();
        const response = await compatHttp(base + path, {
            method: "POST", data: encryptJson(value),
            headers: {"User-Agent": "okhttp/4.10.0", "Content-Type": "application/json; charset=utf-8", alg: "HG45LKBS", datas, "x-request-id": uuid()},
        });
        assertHttp(response, "河马");
        const outer = parseJson(response.content);
        if (Number(outer.code) === 8 && !retry) { datas = identity(); return request(path, value, true); }
        const encrypted = outer.data || outer.datas;
        if (encrypted && typeof encrypted === "string") return parseJson(utf8ToString(aesCbcDecrypt(base64Bytes(encrypted), key, iv)));
        return encrypted && typeof encrypted === "object" ? encrypted : outer;
    }
    function cards(rows) {
        return array(rows).map((x) => ({
            vod_id: String(x.bookId || ""), vod_name: x.bookName || "",
            vod_pic: x.coverWap || "", vod_remarks: `${x.finishStatusCn || ""}${x.updateNum ? "/" + x.updateNum + "集" : ""}`,
            vod_score: x.videoStarsNum ? x.videoStarsNum + "分" : "",
        })).filter((x) => x.vod_id);
    }
    function homeRows(data) {
        const rows = [];
        for (const group of array(data.columnData)) rows.push(...cards(group.videoData));
        if (!rows.length) rows.push(...cards(data.videoData));
        return rows;
    }
    async function home() {
        const data = await request("/free-video-portal/portal/1125", {recSwitch: true, pageFlag: "", theaterSubscriptSwitch: true});
        const classes = [], filters = {}, list = homeRows(data);
        for (const group of array(data.channelGroupData)) {
            const id = String(group.channelGroupId);
            const name = group.channelGroupName === "全部" ? "推荐" : group.channelGroupName;
            classes.push({type_id: id, type_name: name || id});
            const values = array(group.channelData).map((x) => ({n: x.channelName, v: String(x.channelId) + "@" + x.channelName}));
            if (values.length) filters[id] = [{key: "class", name: "类型", value: values}];
        }
        return {class: classes, filters, list};
    }
    async function category(tid, pg, extend) {
        const selected = String(extend.class || "");
        const channelId = selected.includes("@") ? Number(selected.split("@")[0]) : 0;
        const body = {recSwitch: true, pageFlag: pg > 1 ? String(pg - 1) : "", theaterSubscriptSwitch: true, channelGroupId: Number(tid)};
        if (channelId > 0) body.channelId = channelId;
        const data = await request("/free-video-portal/portal/1125", body);
        const list = homeRows(data);
        const next = data.hasMore || list.length >= 18 ? pg + 1 : pg;
        return {page: pg, pagecount: next, limit: 18, total: next * 18, list};
    }
    async function detail(raw) {
        const id = arrayFirst(raw);
        const data = await request("/free-video-portal/portal/1131", {bookId: id, needNextChapter: 0, isNeedAlias: "", bookAlias: "", resolutionRate: "1080P"});
        const info = data.videoInfo || data, chapters = data.chapterList || info.chapterList || [];
        const eps = chapters.map((x) => `${x.chapterName || "章节"}$${id}@${x.chapterId}`);
        const vod = makeVod(id, info.bookName || "", info.coverWap || "", info.introduction || "", "河马$$$河马$$$河马", [eps, eps, eps]);
        vod.vod_remarks = info.finishStatusCn || ""; vod.vod_actor = info.protagonist || "";
        return {list: [vod]};
    }
    function pickUrl(value, preferred) {
        if (typeof value === "string") return /^https?:/i.test(value) ? value : "";
        if (Array.isArray(value)) for (const item of value) { const url = pickUrl(item, preferred); if (url) return url; }
        if (value && typeof value === "object") {
            if (preferred && value[preferred]) { const url = pickUrl(value[preferred], preferred); if (url) return url; }
            for (const key of ["mp4Url", "mp4SwitchUrl", ...Object.keys(value)]) { const url = pickUrl(value[key], preferred); if (url) return url; }
        }
        return "";
    }
    async function play(flag, id) {
        const at = id.indexOf("@");
        if (at < 1) return player("");
        const bookId = id.slice(0, at), chapterId = id.slice(at + 1);
        const body = {
            bookId, chapterId, unClockType: "load", tierPlaySource: null, chapterIds: [chapterId],
            omap: {expId: null, logId: null, originName: "bigdata_rec", recId: null, scene: "dzmf_video_sc_reco", sceneId: "dzmf_video_sc_reco", strategyId: "godum7go", strategyName: "omap"},
        };
        const data = await request("/free-video-portal/portal/1139", body);
        let row = array(data.chapterInfo)[0] || data.chapterInfo || {};
        let url = pickUrl(row.content, flag);
        if (!url && data.ad) url = pickUrl(data.ad.content, flag);
        return player(url, {"User-Agent": "aliplayer(appv=2.7.1&av=7.1.0&av2=7.1.0_46933858&os=android&ov=11&dm=M2012K10C)"});
    }
    async function search(keyword) {
        const data = await request("/free-video-portal/portal/1803", {keyword, page: 1, size: 15, hotWordType: 2});
        return {list: cards(data.searchVos || data.content)};
    }
    return {home, homeVod: home, category, detail, search, play};
}

function createWeiguan() {
    const base = "https://api.drama.9ddm.com";
    let query = "";
    function init() {
        query = "?version_code=1600&version_name=1.6.0&device_name=Pixel+7&device_type=phone&is_first_day=true&is_first_24h=true&app_launch_way=icon&default_homepage=homepage_interaction&device_owning_firm=Google&font_scale=default&os_type=1&clientInfo=" + md5(randomText(10));
    }
    async function post(path, body) {
        const result = await json(base + path + query, {method: "POST", data: JSON.stringify(body), headers: {"User-Agent": "okhttp/5.1.0", "Content-Type": "application/json"}});
        return result;
    }
    function cards(rows) { return array(rows).map((x) => ({vod_id: String(x.oneId || ""), vod_name: x.title || "", vod_pic: x.horzPoster || x.vertPoster || "", vod_remarks: String(x.episodeCount || "")})); }
    async function home() {
        const data = await json(base + "/drama/home/shortVideoTags" + query, {headers: {"User-Agent": "okhttp/5.1.0"}});
        return {class: array(data.tags).map((x) => ({type_id: String(x), type_name: String(x)})), list: []};
    }
    async function category(tid, pg, extend) {
        const data = await post("/drama/home/search", {audience: "全部", order: "最新", page: pg, pageSize: 30, searchWord: "", subject: extend.cateId || tid});
        const list = cards(data.data);
        return {page: pg, pagecount: list.length < 30 ? pg : pg + 1, limit: 30, total: list.length, list};
    }
    async function detail(raw) {
        const id = arrayFirst(raw);
        const data = await json(base + "/drama/home/shortVideoDetail" + query + "&oneId=" + encodeURIComponent(id) + "&page=1&pageSize=1000&userId=0&queryAll=true", {headers: {"User-Agent": "okhttp/5.1.0"}});
        const episodes = array(data.data).map((x) => `${x.playOrder || ""}$${base64(utf8(JSON.stringify(x.videoClarityList || [])))}`);
        const vod = makeVod(id, data.title || "", data.vertPoster || "", data.description || "", "微观短剧", episodes);
        return {list: [vod]};
    }
    async function play(flag, id) {
        const rows = parseJson(utf8ToString(base64Bytes(id)));
        const urls = array(rows).flatMap((x) => [x.name || "播放", x.url || ""]).filter(Boolean);
        const values = [];
        for (let i = 0; i + 1 < urls.length; i += 2) if (urls[i + 1]) values.push({n: urls[i], v: urls[i + 1]});
        return {
            parse: 0,
            url: values[0]?.v || "",
            quality: values.length > 1 ? {values, position: 0} : undefined,
            header: {"User-Agent": "okhttp/5.1.0"},
        };
    }
    async function search(keyword) {
        const data = await post("/drama/home/search", {audience: "", order: "", page: 1, pageSize: 30, searchWord: keyword, subject: ""});
        return {list: cards(data.data)};
    }
    return {init, home, homeVod: home, category, detail, search, play};
}

function createHaokan() {
    const base = "https://sv.baidu.com";
    const mobileUA = "Mozilla/5.0 (Linux; Android 11; M2012K10C Build/RP1A.200720.011; wv) AppleWebKit/537.36 Chrome/87.0.4280.141 Mobile Safari/537.36 haokan/7.80.0.18 Talos/1.8.7";
    const headers = {
        "User-Agent": mobileUA, "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
        Cookie: "BAIDUCUID=giHCu0azv80G8SfQ0avU8gaaH8jfiv86ju2MugiR2i8-k3a35avAa1_mA",
        "Talos-Module-Version": "1.0.71.1", "Talos-Module-Name": "shortDrama",
    };
    function card(x) { return {vod_id: String(x.playlet_id || x.id || ""), vod_name: x.playlet_title || x.title || "", vod_pic: x.playlet_poster || x.cover_url || "", vod_remarks: x.episodes_num_text || x.tag || ""}; }
    async function home() {
        const data = await json(base + "/haokan/ui-feed/playletShelfFeed?osbranch=a0", {method: "POST", data: "from=feed", headers});
        const classes = [];
        for (const panel of array(data && data.data && data.data.playlet_shelf_filter_panel)) for (const tag of array(panel.tag_list))
            classes.push({type_id: String(tag.tag_id), type_name: tag.name});
        return {class: classes, list: []};
    }
    async function category(tid, pg, extend) {
        const data = await json(base + "/haokan/ui-feed/playletTagsFeed?osbranch=a0", {
            method: "POST", data: form({tag_id: extend.cateId || tid, rn: "9", pn: String(pg)}), headers,
        });
        const list = array(data && data.data && data.data.list).map(card);
        return {page: pg, pagecount: list.length ? Math.ceil(2147483647 / 9) : pg, limit: 9, total: list.length ? 2147483647 : 0, list};
    }
    async function detail(raw) {
        const id = arrayFirst(raw);
        const common = `enable_enter_playlet=0&seek_time=0&hotspot=0&auto_show_hot_point_panel=0&type=playlet&commonlist_id=${Date.now()}&scene=&vid=&enable_atlas=0&mark_pn=&uk=&ctime=0&from=playlet_new&id=${encodeURIComponent(id)}&rn=10&pn=1&direction=3`;
        const outer = await json(base + "/appui/api?osbranch=a0", {method: "POST", data: form({"video/commonlist": common}), headers});
        const results = (((outer["video/commonlist"] || {}).data || {}).results || []);
        const vid = results.length && results[0].content && results[0].content.vid;
        const data = await json(base + "/haokan/ui-video/playlet/rec/detail?osbranch=a0", {method: "POST", data: form({vid: vid || "", playlet_id: id}), headers});
        const info = data.data || {};
        const episodes = array(info.vid_list).map((x, i) => `第${i + 1}集$${x}|||${id}`);
        return {list: [makeVod(id, info.playlet_title || "", info.playlet_poster || "", info.description || "", "短剧", episodes)]};
    }
    function best(rows) {
        const list = array(rows);
        for (const key of ["1080p", "sc"]) { const found = list.find((x) => x && x.key === key); if (found && found.url) return found.url; }
        return list.length ? list[0].url || "" : "";
    }
    async function play(flag, id) {
        const pieces = id.split("|||");
        const body = "method=post&vid=" + pieces[0] + "&immersive_mode=v4_5&tplname=feed_small_video&tag=playlet_talos&tab=detail&external_from=&is_dp_video=0&immersive_square_type=3&video_set_id=" + (pieces[1] || "") + "&play_screen_type=1&play_volume_type=2&play_external_device_type=1";
        const data = await json(base + "/appui/api?osbranch=a0", {method: "POST", data: form({"video/relate": body}), headers});
        const related = data["video/relate"] || {};
        const clarity = (((related.data || {}).cur_video || {}).clarityUrl || []);
        return player(best(clarity), {"User-Agent": mobileUA});
    }
    async function search(keyword) {
        const data = await json(base + "/haokan/ui-interact/playlet/search/sugs?osbranch=a0", {method: "POST", data: form({search_word: keyword}), headers});
        return {list: array(data && data.data).map(card)};
    }
    return {home, homeVod: home, category, detail, search, play};
}

function createXingya() {
    const api = "https://app.whjzjx.cn";
    let token = "";
    async function auth() {
        if (token) return;
        const now = Date.now();
        const raw = JSON.stringify({
            device: md5(String(now)), package_name: "com.jz.xydj", install_first_open: true,
            first_install_time: now, last_update_time: now, timestamp: now,
        });
        const encrypted = base64(aesEcbEncrypt(utf8(raw), utf8("B@ecf920Od8A4df7")));
        const result = await json("https://u.shytkjgs.com/user/v3/account/login", {
            method: "POST", data: encrypted, headers: {platform: "1", user_agent: UA, "content-type": "application/json; charset=utf-8"},
        });
        token = result && result.data && result.data.token || "";
        if (!token) throw new Error("星芽登录失败");
    }
    function headers() { return {authorization: token, platform: "1", version_name: "3.8.3.1"}; }
    async function get(path) { await auth(); return json(api + path, {headers: headers()}); }
    function cards(rows) { return array(rows).map((x) => x && x.theater ? x.theater : null).filter(Boolean).map((x) => ({vod_id: String(x.id), vod_name: x.title || "", vod_pic: x.cover_url || "", vod_remarks: x.theme || x.play_amount_str || ""})); }
    async function home() { return {class: [["1","剧场"],["3","新剧"],["2","热播"],["7","星选"],["5","阳光"]].map(([type_id,type_name]) => ({type_id,type_name})), list: []}; }
    async function category(tid, pg) {
        const result = await get(`/v1/theater/home_page?theater_class_id=${encodeURIComponent(tid)}&page_num=${pg}&page_size=24`);
        return {page: pg, pagecount: pg + 1, limit: 90, total: 9999, list: cards(result && result.data && result.data.list)};
    }
    async function homeVod() {
        const result = await get("/v1/theater/home_page?theater_class_id=1&class2_id=4&page_num=1&page_size=24");
        return {list: cards(result && result.data && result.data.list)};
    }
    async function detail(raw) {
        const id = arrayFirst(raw);
        const result = await get("/v2/theater_parent/detail?theater_parent_id=" + encodeURIComponent(id));
        const data = result.data || {};
        const episodes = array(data.theaters).map((x) => `${x.num || ""}$${x.son_video_url || ""}`);
        if (!episodes.length && data.video_url) episodes.push("1$" + data.video_url);
        return {list: [Object.assign(makeVod(id, data.title || id, data.cover_url || "", data.introduction || "", "星芽", episodes), {vod_remarks: data.filing || "", type_name: firstValue(array(data.desc_tags)[0], "")})]};
    }
    async function search(keyword) {
        await auth();
        const data = await json(api + "/v3/search", {method: "POST", data: JSON.stringify({text: keyword}), headers: Object.assign(headers(), {"Content-Type": "application/json"})});
        return {list: array(data && data.data && data.data.theater && data.data.theater.search_data).filter((x) => x && Number(x.id) > 0).map((x) => ({vod_id: String(x.id), vod_name: x.title || "", vod_pic: x.cover_url || "", vod_remarks: x.score_str || ""}))};
    }
    async function play(flag, id) { return player(id, {"User-Agent": "Linux; Android 12; Pixel 3 XL) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/98.0.4758.101 Mobile Safari/537.36"}); }
    return {home, homeVod, category, detail, search, play};
}

function utf8ToString(bytes) {
    let result = "";
    for (let i = 0; i < bytes.length;) {
        let code = bytes[i++];
        if (code < 0x80) result += String.fromCharCode(code);
        else if (code < 0xe0) result += String.fromCharCode((code & 31) << 6 | bytes[i++] & 63);
        else if (code < 0xf0) result += String.fromCharCode((code & 15) << 12 | (bytes[i++] & 63) << 6 | bytes[i++] & 63);
        else {
            code = (code & 7) << 18 | (bytes[i++] & 63) << 12 | (bytes[i++] & 63) << 6 | bytes[i++] & 63;
            code -= 0x10000;
            result += String.fromCharCode(0xd800 | code >> 10, 0xdc00 | code & 1023);
        }
    }
    return result;
}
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
function base64Bytes(value) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let text = String(value).replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
    let bits = 0, count = 0; const out = [];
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
function bytesHex(bytes) { return Array.from(bytes, (x) => x.toString(16).padStart(2, "0")).join(""); }
function concatBytes(...parts) {
    const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
    let offset = 0;
    for (const part of parts) { out.set(part, offset); offset += part.length; }
    return out;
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
    if (key.length !== 16) throw new Error("瓜子仅支持 AES-128");
    const result = new Uint8Array(176); result.set(key);
    let made = 16, rcon = 1;
    while (made < 176) {
        const temp = Array.from(result.slice(made - 4, made));
        if (made % 16 === 0) {
            temp.push(temp.shift()); for (let i = 0; i < 4; i++) temp[i] = AES_SBOX[temp[i]];
            temp[0] ^= rcon; rcon = aesMul(rcon, 2);
        }
        for (let i = 0; i < 4; i++) {
            result[made] = result[made - 16] ^ temp[i];
            made++;
        }
    }
    return result;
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
    const old = state.slice();
    for (let col = 0; col < 4; col++) {
        const at = col * 4, a = old.slice(at, at + 4);
        for (let row = 0; row < 4; row++) {
            const matrix = inverse ? [14,11,13,9] : [2,3,1,1];
            state[at + row] = matrix.reduce((value, factor, k) =>
                value ^ aesMul(a[(row + k) % 4], factor), 0);
        }
    }
}
function aesBlock(input, key, decrypt) {
    const state = input.slice(), keys = aesExpand(key);
    if (!decrypt) {
        aesAddRound(state, keys, 0);
        for (let round = 1; round <= 10; round++) {
            for (let i = 0; i < 16; i++) state[i] = AES_SBOX[state[i]];
            aesShift(state, false);
            if (round < 10) aesMix(state, false);
            aesAddRound(state, keys, round);
        }
    } else {
        aesAddRound(state, keys, 10);
        for (let round = 9; round >= 0; round--) {
            aesShift(state, true);
            for (let i = 0; i < 16; i++) state[i] = AES_INV_SBOX[state[i]];
            aesAddRound(state, keys, round);
            if (round) aesMix(state, true);
        }
    }
    return state;
}
function aesCbcEncrypt(input, key, iv) {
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
    if (!input.length || input.length % 16) throw new Error("AES 密文长度错误");
    const out = new Uint8Array(input.length); let previous = iv.slice();
    for (let offset = 0; offset < input.length; offset += 16) {
        const current = input.slice(offset, offset + 16);
        const block = aesBlock(current, key, true);
        for (let i = 0; i < 16; i++) block[i] ^= previous[i];
        out.set(block, offset); previous = current;
    }
    const padding = out[out.length - 1];
    if (padding < 1 || padding > 16 || out.slice(out.length - padding).some((x) => x !== padding))
        throw new Error("AES PKCS7 padding 无效");
    return out.slice(0, out.length - padding);
}

function md5(value) {
    const bytes = utf8(value), length = bytes.length, padded = new Uint8Array(((length + 9 + 63) >> 6) << 6);
    padded.set(bytes); padded[length] = 0x80;
    const bit = length * 8, view = new DataView(padded.buffer);
    view.setUint32(padded.length - 8, bit >>> 0, true); view.setUint32(padded.length - 4, Math.floor(bit / 0x100000000), true);
    const h = [0x67452301,0xefcdab89,0x98badcfe,0x10325476];
    const shifts = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    const k = Array.from({length: 64}, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000));
    for (let offset = 0; offset < padded.length; offset += 64) {
        const m = Array.from({length: 16}, (_, i) => view.getUint32(offset + i * 4, true));
        let [a,b,c,d] = h;
        for (let i = 0; i < 64; i++) {
            let f, g;
            if (i < 16) { f = (b & c) | (~b & d); g = i; }
            else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
            else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
            else { f = c ^ (b | ~d); g = (7 * i) % 16; }
            const oldD = d; d = c; c = b;
            const sum = (a + f + k[i] + m[g]) | 0;
            b = (b + ((sum << shifts[i]) | (sum >>> (32 - shifts[i])))) | 0; a = oldD;
        }
        h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
    }
    return h.flatMap((word) => [word & 255, word >>> 8 & 255, word >>> 16 & 255, word >>> 24 & 255]).map((x) => x.toString(16).padStart(2, "0")).join("");
}

function base64(bytes) { return base64Encode(bytes); }
function aesEcbEncrypt(input, key) {
    const padding = 16 - input.length % 16;
    const padded = concatBytes(input, Uint8Array.from({length: padding}, () => padding));
    const out = new Uint8Array(padded.length);
    for (let at = 0; at < padded.length; at += 16) out.set(aesBlock(padded.slice(at, at + 16), key, false), at);
    return out;
}
function parseExt(value) {
    if (value && typeof value === "object") return Object.assign({}, value);
    if (!value) return {};
    const text = String(value).trim();
    try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object") return parsed;
    } catch (_) { }
    if (/^https?:\/\//i.test(text)) return {url: text};
    if (/^[a-z][\w-]*$/i.test(text)) return {adapter: text};
    return decodePairs(text);
}
function decodePairs(value) {
    const output = {};
    for (const part of String(value).split(/[&|]/)) {
        const at = part.indexOf("=");
        if (at > 0) output[decodeURIComponent(part.slice(0, at))] = decodeURIComponent(part.slice(at + 1));
    }
    return output;
}
function normalizeName(value) {
    return String(value || "").replace(/^csp_/i, "").toLowerCase().replace(/[\s_-]+/g, "");
}
function page(value) {
    const number = Number.parseInt(String(value || "1"), 10);
    return Number.isFinite(number) && number > 0 ? number : 1;
}
function array(value) { return Array.isArray(value) ? value : value == null ? [] : [value]; }
function arrayFirst(value) {
    if (Array.isArray(value)) return String(value[0] || "");
    return String(value || "").split("$$$")[0];
}
function firstValue(...values) {
    for (const value of values) if (value != null && String(value) !== "") return String(value);
    return "";
}
function stripTags(value) {
    return String(value || "").replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").replace(/&#39;/g, "'").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
function text(value) { return stripTags(value); }
function filter(key, name, values) {
    return {key, name, value: values.map(([n, v]) => ({n, v}))};
}
function makeVod(id, name, pic, content, from, episodes) {
    return {
        vod_id: String(id || ""), vod_name: name || "", vod_pic: pic || "",
        vod_remarks: "", vod_content: content || "",
        vod_play_from: Array.isArray(from) ? from.join("$$$") : String(from || ""),
        vod_play_url: Array.isArray(episodes) && Array.isArray(episodes[0]) ? episodes.map((x) => x.join("#")).join("$$$") : array(episodes).join("#"),
    };
}
function player(url, header) {
    return {parse: 0, playUrl: "", url: String(url || ""), header: header || {}};
}
function form(data) {
    return Object.keys(data || {}).map((key) => encodeURIComponent(key) + "=" + encodeURIComponent(data[key] == null ? "" : String(data[key]))).join("&");
}
async function json(url, options) {
    return compatJson(url, Object.assign({timeout: 20000}, options || {}));
}
function parseJson(value) {
    if (typeof value === "object") return value;
    return JSON.parse(String(value || "{}"));
}
function assertHttp(response, label) {
    const code = Number(response && (response.code || response.status || 200));
    if (response && response.error) throw new Error(label + ": " + response.error);
    if (code < 200 || code >= 400) throw new Error(label + ": HTTP " + code);
}
function pad(value) { return String(value).padStart(2, "0"); }
function randomText(length) {
    const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let value = "";
    for (let i = 0; i < length; i++) value += alphabet[Math.floor(Math.random() * alphabet.length)];
    return value;
}
function uuid() {
    const bytes = new Uint8Array(16);
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    bytes[6] = bytes[6] & 15 | 64; bytes[8] = bytes[8] & 63 | 128;
    const hex = bytesHex(bytes);
    return hex.slice(0,8) + "-" + hex.slice(8,12) + "-" + hex.slice(12,16) + "-" + hex.slice(16,20) + "-" + hex.slice(20);
}


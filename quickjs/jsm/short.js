import {compatHttp, compatJson} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const factories = {
    qimao: createQimao,
    shortqimao: createQimao,
    hema: createHema,
    shorthema: createHema,
    weiguan: createWeiguan,
    shortweiguan: createWeiguan,
    haokan: createHaokan,
    shorthaokan: createHaokan,
    xingya: createXingya,
    shortxingya: createXingya,
    ygp: createYgp,
    feiyu: createFeiyu,
    gz360: createGz360,
    guazi: createGz360,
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

function createQimao() {
    let store = "https://api-store.qmplaylet.com";
    let reader = "https://api-read.qmplaylet.com";
    async function init(options) {
        store = cleanUrl(options.store || options.api || store);
        reader = cleanUrl(options.reader || options.readApi || reader);
        try {
            const data = await json("https://neptune.qmplaylet.com/playlet-domain-android.json", {
                headers: {"User-Agent": "okhttp/4.10.0"},
            });
            store = cleanUrl(data && data.data && data.data.bc || store);
            reader = cleanUrl(data && data.data && data.data.ks || reader);
        } catch (_) { }
    }
    async function request(base, path, params) {
        const detail = {
            static_score: "0.8",
            uuid: "00000000-6f7c-e347-0000-000000000000",
            "device-id": "202504012213236fa2ed536aed584e0cc8a6a09fe2f2d4016cdc5bc74f2d5f",
            mac: "", sourceuid: "9494817a02a93435", "refresh-type": "0", model: "M2012K10C",
            "wlb-imei": "", AUTHORIZATION: "6bcc46919d10d06a", brand: "Redmi", oaid: "",
            "oaid-no-cache": "", "sys-ver": "11", "trusted-id": "", "phone-level": "H",
            imei: "", "wlb-uid": "6bcc46919d10d06a", "session-id": String(Date.now()),
        };
        const qmp = obfuscateB64(base64(utf8(JSON.stringify(detail))));
        const signed = Object.assign({}, params);
        signed.sign = md5(Object.keys(signed).sort().map((k) => k + "=" + (signed[k] == null ? "" : signed[k])).join("") + "d3dGiJc651gSQ8w1");
        const headers = {
            authorization: "", reg: "", "is-white": "", "user-agent": "webviewversion/0",
            "net-env": "1", channel: "va-vivo_lf", platform: "android",
            "application-id": "com.duoduo.read", "app-version": "10001",
            "qm-params": qmp, "no-permiss": "3",
            sign: md5(`AUTHORIZATION=app-version=10001application-id=com.duoduo.readchannel=va-vivo_lfis-white=net-env=1platform=androidqm-params=${qmp}reg=d3dGiJc651gSQ8w1`),
        };
        const body = form(signed);
        return json(base + path, {method: "POST", data: body, headers});
    }
    function cards(rows) {
        return array(rows).filter((x) => x && (x.playlet_id || x.id)).map((x) => ({
            vod_id: String(x.playlet_id || x.id),
            vod_name: stripTags(x.title || ""),
            vod_pic: firstValue(x.image_link, x.image, x.cover, x.vertical_cover, x.playlet_cover),
            vod_remarks: String(firstValue(x.total_episode_num, x.total_num, x.sub_title)),
        }));
    }
    async function home() {
        const result = await request(store, "/api/v1/playlet/index", {tag_id: "0", playlet_privacy: "1", operation: "1"});
        const tags = array(result && result.data && result.data.tag_items);
        return {class: tags.map((x) => ({type_id: String(x.tag_id || ""), type_name: x.tag_name || ""})).filter((x) => x.type_id), list: []};
    }
    async function category(tid, pg) {
        const result = await request(store, "/api/v1/playlet/index", {
            tag_id: tid, next_id: pg > 1 ? String(pg) : "1", playlet_privacy: tid === "0" ? "0" : "1",
        });
        const list = cards(result && result.data && result.data.list);
        return {page: pg, pagecount: list.length ? pg + 1 : pg, limit: 20, list};
    }
    async function detail(raw) {
        const id = arrayFirst(raw);
        const result = await request(reader, "/player/api/v1/playlet/info", {playlet_id: id});
        const data = result && result.data || {};
        const episodes = array(data.play_list).map((x, i) => `${x.sort || i + 1}$${x.video_url || ""}`).filter((x) => !x.endsWith("$"));
        return {list: [makeVod(id, data.title || id, firstValue(data.image_link, data.image, data.cover), data.intro, "七猫", episodes)]};
    }
    async function search(keyword) {
        if (!keyword) return {list: []};
        const result = await request(store, "/api/v1/playlet/search", {
            extend: "", page: "1", wd: keyword, read_preference: "0", "0": "6bcc46919d10d06a" + Date.now(),
        });
        return {page: 1, pagecount: 1, limit: 20, list: cards(result && result.data && result.data.list)};
    }
    async function play(flag, id) {
        return player(id, {"User-Agent": "webviewversion/0", Referer: "Dalvik/2.1.0 (Linux; U; Android 11; M2012K10C Build/RP1A.200720.011)"});
    }
    return {init, home, homeVod: home, category, detail, search, play};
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

function createYgp() {
    const base = "https://www.6huo.com/";
    const headers = {"User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "zh-CN,zh;q=0.9"};
    const filters = {
        "1": [["喜剧","喜剧"],["爱情","爱情"],["动作","动作"],["科幻","科幻"],["剧情","剧情"],["悬疑","悬疑"],["恐怖","恐怖"]],
        "0": [["大陆","大陆"],["香港","香港"],["台湾","台湾"],["美国","美国"],["日本","日本"],["韩国","韩国"],["英国","英国"]],
    };
    async function html(url) {
        const response = await compatHttp(url, {headers});
        assertHttp(response, "YGP");
        return String(response.content || "");
    }
    function pageCards(markup) {
        const rows = [];
        const block = markup.match(/div\.inner-2col-main[\s\S]*?<\/div>/i);
        const source = block ? block[0] : markup;
        for (const match of source.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
            const inner = match[2];
            const title = attr(inner, "title") || text(inner);
            if (!title || !/<img\b/i.test(inner)) continue;
            const src = attr(inner, "src");
            rows.push({vod_id: normalizeHref(match[1], base), vod_name: title, vod_pic: pic(src), vod_remarks: stripTags(inner).replace(title, "").trim()});
        }
        return rows;
    }
    async function home() {
        return {class: [{type_id: "movlist/", type_name: "预告片世界"}], filters: {"movlist/": [
            {key: "0", name: "地区", value: [{n: "全部", v: ""}, ...filters["0"].map(([n,v]) => ({n,v}))]},
            {key: "1", name: "类型", value: [{n: "全部", v: ""}, ...filters["1"].map(([n,v]) => ({n,v}))]},
            {key: "2", name: "年份", value: [{n: "全部", v: ""}, ...yearValues(2027, 1980)]},
            {key: "3", name: "排序", value: [{n: "最近更新",v:""},{n:"热门",v:"hot"},{n:"上映时间",v:"pubtime"}]},
        ]}, list: pageCards(await html(base))};
    }
    async function category(tid, pg, extend) {
        const values = ["", "", "", "", String(pg)];
        for (const key of Object.keys(extend || {})) { const at = Number(key); if (at >= 0 && at < 5) values[at] = encodeURIComponent(extend[key] || ""); }
        const url = base + tid + values.join("_");
        const markup = await html(url);
        const list = markup.includes("没有找到您想要的结果哦") ? [] : pageCards(markup);
        const pages = arrayFromMatches(markup, /class=["'][^"']*current[^"']*["'][^>]*>(\d+)<|class=["']page-nav["'][\s\S]*?<\/p>/gi).map(Number).filter(Boolean);
        return {page: pg, pagecount: pages.length ? Math.max(pg, ...pages) : pg, limit: 30, total: pages.length ? Math.max(pg, ...pages) * 30 : list.length, list};
    }
    async function detail(raw) {
        const id = arrayFirst(raw), url = normalizeHref(id, base), markup = await html(url);
        const root = queryBlock(markup, "div.inner-wrapper");
        const image = queryAttr(markup, /div\.movie-title-mpic\s*>\s*a\s*>\s*img/i, "src");
        const name = queryText(markup, "h1.movie-name");
        const summary = queryText(markup, "div.movie-title-detail p");
        const playFrom = [], playUrl = [];
        for (const item of allBlocks(markup, "div", "tlist")) {
            playFrom.push(stripTags((item.match(/<th[^>]*>([\s\S]*?)<\/th>/i) || [,""])[1]));
            const links = [];
            for (const link of item.matchAll(/<a\b[^>]*class=["'][^"']*tlist-bbs-tdtitle[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi))
                links.push(text(link[2]) + "$" + normalizeHref(link[1], base));
            if (links.length) playUrl.push(links.join("#"));
        }
        return {list: [{
            vod_id: id, vod_name: name, vod_pic: pic(image),
            type_name: extractAll(summary, /(?:类型|movie type)[：: ]([^主演导演上映剧情]+)[ /]?/g).join("/"),
            vod_year: capture(summary, /上映：?(\d{4})/), vod_area: capture(summary, /地区：?([^主演导演上映剧情]+)/),
            vod_actor: capture(summary, /主演：([\s\S]+?)(?:剧情|$)/), vod_director: capture(summary, /导演：(.+?)主演/),
            vod_content: capture(summary, /剧情：([\s\S]+?)(?:\(详细\)|$)/),
            vod_play_from: playFrom.join("$$$") || "暂无预告", vod_play_url: playUrl.join("$$$") || "暂无预告$" + url,
        }]};
    }
    async function play(flag, id) { return {parse: 1, url: normalizeHref(id, base)}; }
    async function search(keyword) { return {list: pageCards(await html(base + "?keyword=" + encodeURIComponent(keyword) + "&view=search"))}; }
    function pic(src) { return src ? normalizeHref(src, base) + "@Headers=" + JSON.stringify(headers) : ""; }
    return {home, homeVod: home, category, detail, search, play};
}

function createFeiyu() {
    const base = "https://4kyszx.top";
    let secret = "";
    async function init() {
        secret = bytesToHex(hmacSha256(utf8("cms_device_salt_v1_2024cms_app_sign_key_v1_2024_secure"), utf8("f45a775875e2e004adbcea78e3312218")));
    }
    async function request(path, params, sortRaw) {
        const stamp = String(Math.floor(Date.now() / 1000)), nonce = base64(utf8(randomText(16)));
        const entries = Object.entries(params || {});
        const signedQuery = entries.map(([k,v]) => k + "=" + (sortRaw ? v : encodeURIComponent(String(v)))).join("&");
        const message = ["GET", path, signedQuery, stamp, nonce, "2.6.8+1"].join("\n");
        const headers = {
            "x-signature": bytesToHex(hmacSha256(utf8(secret), utf8(message))), "user-agent": "Dart/3.10 (dart:io)",
            "x-nonce": nonce, accept: "application/json", "x-timestamp": stamp, host: "4kyszx.top",
            "content-type": "application/json", "x-app-version": "2.6.8+1", "x-platform": "android", "x-device-id": "f45a775875e2e004adbcea78e3312218",
        };
        const actual = entries.map(([k,v]) => k + "=" + encodeURIComponent(String(v))).join("&");
        return json(base + path + (actual ? "?" + actual : ""), {headers});
    }
    function responseList(data) { return Array.isArray(data) ? data : array(data && data.list); }
    function card(x) { return {vod_id: String(x.id), vod_name: x.name || x.title || "", vod_pic: x.pic || x.cover || "", vod_remarks: x.remarks || x.subTitle || x.subtitle || ""}; }
    async function home() {
        const result = await request("/api/app/categories");
        return {class: responseList(result.data).map((x) => ({type_id: String(x.id), type_name: x.name || ""})), filters: {}, list: []};
    }
    async function homeVod() {
        const result = await request("/api/app/ranking/list", {category: "1"});
        return {list: responseList(result.data).map(card)};
    }
    async function category(tid, pg, extend) {
        const params = {page: String(pg), page_size: "20"};
        for (const key of ["class","year","area","lang"]) if (extend[key]) params[key] = extend[key];
        const result = await request(`/api/app/categories/${tid}/videos`, params, true);
        const list = responseList(result.data).map(card);
        return {page: pg, pagecount: list.length < 20 ? pg : pg + 1, limit: 20, list};
    }
    async function detail(raw) {
        const id = arrayFirst(raw), result = await request("/api/app/videos/" + encodeURIComponent(id));
        const data = result.data || {};
        const groups = array(data.playGroups).sort((a,b) => qualityRank(b) - qualityRank(a));
        const from = [], urls = [];
        for (const group of groups) {
            from.push(group.name || group.code || "播放");
            urls.push(array(group.playUrls).map((x) => `${x.name || "播放"}$${group.parseApi || ""}||${x.url || ""}`).join("#"));
        }
        return {list: [Object.assign(card(data), {
            type_name: data.categoryName || "", vod_year: data.year || "", vod_area: data.area || "",
            vod_actor: data.actor || "", vod_director: data.director || "", vod_content: data.content || "",
            vod_play_from: from.join("$$$"), vod_play_url: urls.join("$$$"),
        })]};
    }
    function qualityRank(x) {
        const text = String(x.name || x.code || "").toLowerCase();
        return text.includes("4k") ? 100 : /蓝光|藍光|2k/.test(text) ? 90 : /高清|hd/.test(text) ? 80 : /m3u8|采集|採集|资源|資源|zy/.test(text) ? 10 : 50;
    }
    async function play(flag, id) {
        const at = id.indexOf("||"), parser = at >= 0 ? id.slice(0, at) : "", target = at >= 0 ? id.slice(at + 2) : id;
        if (!parser) return {parse: 0, jx: 0, url: target};
        if (/json|api/i.test(parser)) {
            try {
                const data = await json(parser + target, {headers: {"User-Agent": UA}});
                if (data && data.url) return {parse: 0, jx: 0, url: data.url};
            } catch (_) { }
        }
        return {parse: 1, jx: 1, url: parser + target};
    }
    async function search(keyword) {
        const result = await request("/api/app/videos/search", {keyword, page: "1", page_size: "20"}, true);
        return {list: responseList(result.data).map(card)};
    }
    return {init, home, homeVod, category, detail, search, play};
}

function createGz360() {
    const fixedKey = "aaaabbbbccccdddd";
    const fixedIv = "1111222233334444";
    const publicKey = "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCWJafJAdhTPWMrNpbmlk672o06smRwxe1LoHjy2XbLRaKIXfQJWgJTBhLH4qUIPMmpnIKQYqjMLTrJhwG5Bwsd3/15YHdL7eWad7lpomF5doOQmmexK2+gSBHmCOhXeumhrOD63vx8ERepxR6UCxTi5b5fZmqMdbLk45IW39mn6wIDAQAB";
    const privateKey = "MIICXQIBAAKBgQCM+iJdCeYFydG3DiFG0Ajr6IS0NENW1Bb2MSwrUdvLiI7nXHG+zZZuyqewVUPUPQRdEvhSMCyTKjjX9QajRJ1Uv+xVnsOmxEQQIhAIUa1dsXsN30nLGA+VuNHF7J1SE+Vh/46duR/0Q+Iq+3esSYlb3/PdN4wgK5ab+jKeR0JA2wIDAQABAoGAbst/CkPnRZFRgl5WhMKm4FDDSqTwb2MMELygjAMvjIxsUyRyOJR2r+gRViIMxtaVgViRVHaL8bTzK7ZkWxhn1LEM7RpWB1zjKFvXxE+dzxPrYY/Qw7dobzAAMyQhZ2+7PTO/plUYOxNgZPUzsvcoI44M3HRy1yFxGbF9z9LiMDECQQDTs5eXJnjEN1JmqbBotFw0III0/se/r0oDv4AvJdbxl64t64dZI2tS3BO7NL3OAOzf+WL14Pf2uADFDZz9kzHPAkEAqnn7TBlZXc6L70TnCaggMAN9C+2Iuik2Q2dePfTBI9IyJiC54k4G66iT+kQ5F6T4MGWf6jb7xUuUTk6AHck/NQJBALk+5oAh7v0rt5QUGkSUxjXq2GUNKLbn6Ok8sisPfnVrF8Qg3A+4+ZnI8A8ZSJkxoBUgwWKMWA5w1mOX1O7i1WsCQHV0qgHajUomnx9x18U9gz/Rh3yKYmPxNSPnunTxh4kIr+i5L5mOrRH9CkeqbbOuxBmES1PyIjHjSwFQ8NCU8ekCQQCwb4PirUbcqeHbjN0Nv6vm5pqsgJ29GhA9qiy2l+1Wb637STe9L2mEt7ImUd9FGy7k3Nnsn5eou/t2SV3OkGaU";
    const configUrls = [
        "https://raw.githubusercontent.com/tdopops/jiafeimao/main/0103/jfm-ios-prod.json",
        "https://raw.githubusercontent.com/tdopops/jiafeimao/main/0105/jfm-ios-prod.json",
    ];
    let hosts = ["https://api.xqe4cxu.com", "https://api.syq8gvw.com", "https://api.zjypp7x.com"];
    let host = hosts[0], token = "", tokenId = "", deviceId = "";
    const requestHeaders = {
        "Version": "2026033001", "api-ver": "3.0.6.3", "packagename": "com.jfm202203",
        "code": "GZ0520", "ver": "3.0.6.3", "lang": "zh_cn", "Accept-Encoding": "identity",
        "User-Agent": "Phenomara/1 CFNetwork/3896.200.61 Darwin/27.2.0",
        "Accept": "application/json, text/plain, */*", "Content-Type": "application/json",
    };
    const classes = [["1", "电影"], ["2", "电视剧"], ["3", "综艺"], ["4", "动漫"]];
    const filters = {
        "1": [filter("area", "地区", [["全部", "0"], ["大陆", "1"], ["香港", "2"], ["台湾", "3"], ["美国", "4"], ["韩国", "5"], ["日本", "6"], ["泰国", "7"], ["其它", "8"]]), filter("year", "年份", [["全部", "0"], ...yearValues(2026, 2008)])],
        "2": [filter("area", "地区", [["全部", "0"], ["大陆", "1"], ["香港", "2"], ["台湾", "3"], ["美国", "4"], ["韩国", "5"], ["日本", "6"], ["泰国", "7"], ["其它", "8"]]), filter("year", "年份", [["全部", "0"], ...yearValues(2026, 2008)])],
        "3": [filter("year", "年份", [["全部", "0"], ...yearValues(2026, 2008)])],
        "4": [filter("area", "地区", [["全部", "0"], ["大陆", "1"], ["日本", "2"], ["欧美", "3"], ["其它", "4"]]), filter("year", "年份", [["全部", "0"], ...yearValues(2026, 2008)])],
    };
    async function discoverHosts(options) {
        if (options.api || options.siteUrl) {
            host = String(options.api || options.siteUrl).replace(/\/+$/, "");
            hosts = [host, ...hosts];
        }
        if (options.domain || options.domains) {
            hosts = String(options.domain || options.domains).split("|").map((x) => x.trim().replace(/\/+$/, "")).filter(Boolean);
            host = hosts[0] || host;
        }
        for (const url of configUrls) {
            try {
                const outer = parseResponseJson(await compatHttp(url, {headers: {"User-Agent": "AppleCoreMedia/1.0.0.24A5390f (iPhone; U; CPU OS 27_0 like Mac OS X; zh_cn)"}}), "瓜子配置");
                const encrypted = outer && outer.data && outer.data.response_key;
                if (!encrypted) continue;
                const decoded = JSON.parse(utf8ToString(aesCbcDecrypt(hexBytes(encrypted), utf8("m4nQCskrndxTCULX"), utf8("92ilxgNlcweTTfvG"))));
                if (Array.isArray(decoded.list)) hosts = dedupe(decoded.list.map((x) => String(x).replace(/\/+$/, "")).filter((x) => /^https?:\/\//.test(x)).concat(hosts));
            } catch (e) {}
        }
    }

    async function request(path, requestToken, raw) {
        const requestKey = bytesHex(aesCbcEncrypt(utf8(raw), utf8(fixedKey), utf8(fixedIv))).toLowerCase();
        const encryptedKeys = rsaPublicEncrypt(utf8(`{"key":"${fixedKey}","iv":"${fixedIv}"}`), publicKey);
        const keys = base64Encode(encryptedKeys).replace(/\r|\n|\s/g, "");
        const seconds = Math.floor(Date.now() / 1000);
        const signature = md5(`token_id=${tokenId},token=${requestToken || ""},phone_type=2,request_key=${requestKey},app_id=1,time=${seconds},keys=${keys}*&ffddffujhjhgvdvdvdz4Y!s!2br`).toUpperCase();
        const payload = `{"token":"${jsonEscape(requestToken || "")}","token_id":"${jsonEscape(tokenId)}","time":${seconds},"app_id":"1","phone_type":"2","keys":"${jsonEscape(keys)}","request_key":"${requestKey}","signature":"${signature}","ad_version":1}`;
        let last;
        const ordered = dedupe([host, ...hosts]);
        for (const candidate of ordered) {
            try {
                const response = await compatHttp(candidate + path, {
                    method: "POST", data: payload, postType: "json",
                    headers: Object.assign({}, requestHeaders, {deviceid: deviceId, ip: "", "parent-code": "", identity: ""}),
                });
                assertHttp(response, "瓜子接口");
                const outer = JSON.parse(String(response.content || "{}"));
                if (Number(outer.code || 200) !== 200) throw new Error("瓜子接口 " + (outer.msg || outer.code));
                const data = outer.data;
                if (!data || typeof data !== "object") throw new Error("瓜子响应无 data");
                host = candidate;
                if (!data.response_key || !data.keys) return data;
                const keyInfo = JSON.parse(rsaPrivateDecrypt(data.keys, privateKey));
                const decrypted = aesCbcDecrypt(hexBytes(String(data.response_key).replace(/\\/g, "")),
                    utf8(keyInfo.key), utf8(keyInfo.iv));
                return JSON.parse(utf8ToString(decrypted));
            } catch (error) { last = error; }
        }
        throw last || new Error("瓜子接口请求失败");
    }

    async function authenticate() {
        const body = `{"new_key":"${jsonEscape(deviceId)}","old_key":"${jsonEscape(deviceId)}"}`;
        for (const endpoint of ["/App/User/login", "/App/Authentication/Device/signIn", "/App/Authentication/Device/signUp"]) {
            try {
                const result = await request(endpoint, "", body);
                const nextToken = String(result && result.token || "");
                if (!nextToken) continue;
                token = nextToken;
                tokenId = String(result.token_id || result.app_user_id || "");
                return;
            } catch (e) {}
        }
        return false;
    }

    function card(row) {
        return {
            vod_id: String(row.vod_id || row.id || ""), vod_name: row.vod_name || row.c_name || row.name || "",
            vod_pic: imageUrl(row.vod_pic || row.c_pic || ""), vod_remarks: row.vod_remarks || row.new_continue || row.vod_scroe || "",
            vod_year: String(row.vod_year || ""), vod_area: row.vod_area || "",
            vod_director: row.vod_director || "", vod_actor: row.vod_actor || "",
        };
    }
    function imageUrl(value) {
        value = String(value || "");
        if (!value) return "";
        if (/^https?:/.test(value) && !/^https:/i.test(value)) return value;
        return host + "?do=dnsPic&url=" + encodeURIComponent(value) + "&referer=" + encodeURIComponent(host);
    }
    function bodyForCategory(tid, pg, extend) {
        const sub = {"1": "5", "2": "12", "3": "22", "4": "30"}[tid] || "5";
        return `{"area":"${jsonEscape(extend.area || "0")}","sub":"${sub}","year":"${jsonEscape(extend.year || "0")}","pageSize":"30","sort":"${jsonEscape(extend.sort || "d_id")}","page":"${pg}","tid":"${jsonEscape(tid)}"}`;
    }
    function episodeParam(play) {
        for (const quality of ["1080", "720", "480"]) {
            const row = play && play[quality];
            if (row && row.param && String(row.show_type || "") !== "2") return row.param;
        }
        return "";
    }

    async function init(options) {
        deviceId = String(options.deviceId || uuid().toUpperCase());
        await discoverHosts(options);
        token = String(options.token || "");
        tokenId = String(options.tokenId || options.token_id || "");
        if (!token) await authenticate();
    }
    async function homeVod() {
        const result = await request("/App/IndexList/index", token, `{"pid":"1"}`);
        const list = [];
        for (const section of result.list || []) {
            if (String(section.type || "") !== "热门推荐") continue;
            for (const row of section.list || []) {
                if (String(row.pay_has_paid_episode || "") !== "1") list.push(card(row));
            }
        }
        return {list};
    }
    async function category(tid, pg, extend) {
        const result = await request("/App/IndexList/indexList", token, bodyForCategory(tid, pg, extend));
        return {page: pg, pagecount: (result.list || []).length < 30 ? pg : pg + 1, limit: 30, list: (result.list || []).map(card)};
    }
    async function detail(id) {
        const info = await request("/App/IndexPlay/playInfo", token,
            `{"token_id":"","vod_id":"${jsonEscape(id)}","mobile_time":"${Math.floor(Date.now() / 1000)}","token":"${jsonEscape(token)}"}`);
        const data = info.vodInfo || {};
        const resources = await request("/App/Resource/Vurl/show", token,
            `{"vurl_cloud_id":"2","vod_d_id":"${jsonEscape(id)}"}`);
        const episodes = (resources.list || []).map((row) => {
            if (String(row.pay_playable || "1") === "0" || String(row.pay_playable || "1") === "false") return "";
            const param = episodeParam(row.play);
            return param ? `${row.title || "播放"}$${param}` : "";
        }).filter(Boolean);
        return {list: [Object.assign(card(data), {
            vod_class: "未知", vod_content: "内详", vod_play_from: episodes.length ? "专线播放" : "",
            vod_play_url: episodes.join("#"), vod_remarks: data.vod_title || "",
        })]};
    }
    async function search(keyword) {
        const result = await request("/App/Index/findMoreVod", token,
            `{"keywords":"${jsonEscape(keyword)}","pageSize":"30","sort":"d_id","page":"1"}`);
        return {list: (result.list || []).map(card)};
    }
    async function play(raw) {
        const values = {};
        for (const pair of String(raw).split("&")) {
            const at = pair.indexOf("=");
            if (at > 0) values[pair.slice(0, at)] = decodeURIComponent(pair.slice(at + 1));
        }
        const requestBody = `{"domain_type":"${jsonEscape(values.domain_type || "")}","vod_id":"${jsonEscape(values.vod_d_id || values.vod_id || "")}","resolution":"${jsonEscape(values.resolution || "")}","vurl_id":"${jsonEscape(values.vurl_id || "")}","type":"${jsonEscape(values.type || "")}"}`;
        let result = await request("/App/Resource/VurlDetail/showOne", token, requestBody);
        let url = result && result.url || "";
        if (!/^https?:\/\//i.test(url)) {
            await authenticate();
            result = await request("/App/Resource/VurlDetail/showOne", token, requestBody);
            url = result && result.url || "";
        }
        if (!/^https?:\/\//i.test(url)) throw new Error("瓜子播放接口未返回有效媒体地址");
        return {parse: 0, jx: 0, url, header: {"User-Agent": "AppleCoreMedia/1.0.0.24A5390f (iPhone; U; CPU OS 27_0 like Mac OS X; zh_cn)", Referer: host}};
    }

    return {
        init,
        home: () => ({class: [{type_id: "64", type_name: "短剧"}], filters: {"64": [{key: "sort", name: "排序", value: [{n: "最新", v: "d_id"}, {n: "最热", v: "hits"}, {n: "评分", v: "score"}]}]}}),
        homeVod, category, detail, search, play,
    };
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
function hexBytes(value) {
    value = String(value).replace(/\s/g, "");
    if (value.length % 2) throw new Error("十六进制数据长度错误");
    const out = new Uint8Array(value.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(value.slice(i * 2, i * 2 + 2), 16);
    return out;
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

function derLength(bytes, at) {
    let first = bytes[at++];
    if (first < 128) return {length: first, next: at};
    const count = first & 127; let length = 0;
    for (let i = 0; i < count; i++) length = length * 256 + bytes[at++];
    return {length, next: at};
}
function derRead(bytes, at) {
    const tag = bytes[at++], size = derLength(bytes, at), end = size.next + size.length;
    if (end > bytes.length) throw new Error("DER 数据截断");
    return {tag, value: bytes.slice(size.next, end), next: end};
}
function derChildren(bytes) {
    const result = []; let at = 0;
    while (at < bytes.length) { const item = derRead(bytes, at); result.push(item.value); at = item.next; }
    return result;
}
function bigintBytes(bytes) {
    let value = 0n;
    for (const byte of bytes) value = value << 8n | BigInt(byte);
    return value;
}
function bigintToBytes(value, length) {
    const out = new Uint8Array(length);
    for (let i = length - 1; i >= 0; i--) { out[i] = Number(value & 255n); value >>= 8n; }
    return out;
}
function modPow(base, exponent, modulus) {
    let result = 1n; base %= modulus;
    while (exponent) {
        if (exponent & 1n) result = result * base % modulus;
        exponent >>= 1n; base = base * base % modulus;
    }
    return result;
}
function rsaPublicParts(encoded) {
    const outer = derRead(base64Bytes(encoded), 0);
    const fields = derChildren(outer.value);
    if (fields.length < 2) throw new Error("RSA 公钥 DER 无效");
    const bitString = fields[1]; const key = derRead(bitString.slice(1), 0);
    const integers = derChildren(key.value);
    return {n: bigintBytes(integers[0]), e: bigintBytes(integers[1])};
}
function rsaPrivateParts(encoded) {
    const root = derRead(base64Bytes(encoded), 0);
    const integers = derChildren(root.value);
    if (integers.length < 4) throw new Error("RSA 私钥 DER 无效");
    return {n: bigintBytes(integers[1]), d: bigintBytes(integers[3])};
}
function rsaPublicEncrypt(input, encoded) {
    const {n, e} = rsaPublicParts(encoded);
    const block = Number((n.toString(2).length + 7) / 8 | 0), max = block - 11;
    if (input.length > max) throw new Error("RSA 明文超过单块长度");
    const encodedBlock = new Uint8Array(block); encodedBlock[1] = 2;
    for (let i = 2; i < block - input.length - 1; i++)
        do { encodedBlock[i] = Math.floor(Math.random() * 255) + 1; } while (!encodedBlock[i]);
    encodedBlock.set(input, block - input.length);
    return bigintToBytes(modPow(bigintBytes(encodedBlock), e, n), block);
}
function rsaPrivateDecrypt(encodedCipher, encodedKey) {
    const {n, d} = rsaPrivateParts(encodedKey), cipher = base64Bytes(encodedCipher);
    const block = Number((n.toString(2).length + 7) / 8 | 0), chunks = [];
    if (cipher.length % block) throw new Error("RSA 密文块长度错误");
    for (let offset = 0; offset < cipher.length; offset += block) {
        const decoded = bigintToBytes(modPow(bigintBytes(cipher.slice(offset, offset + block)), d, n), block);
        if (decoded[0] !== 0 || decoded[1] !== 2) throw new Error("RSA PKCS#1 解密格式错误");
        const separator = decoded.indexOf(0, 2);
        if (separator < 10) throw new Error("RSA padding 无效");
        chunks.push(decoded.slice(separator + 1));
    }
    return utf8ToString(concatBytes(...chunks));
}
function words(bytes) {
    const result = Array(Math.ceil(bytes.length / 4)).fill(0);
    for (let i = 0; i < bytes.length; i++) result[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
    return result;
}
function toBytes(words, length) {
    const result = new Uint8Array(length);
    for (let i = 0; i < length; i++) result[i] = words[i >> 2] >>> (24 - (i % 4) * 8);
    return result;
}
function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
function sha256(input) {
    const bytes = input instanceof Uint8Array ? input : utf8(input);
    const bit = bytes.length * 8;
    const padded = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
    padded.set(bytes); padded[bytes.length] = 0x80;
    padded[padded.length - 4] = bit >>> 24; padded[padded.length - 3] = bit >>> 16;
    padded[padded.length - 2] = bit >>> 8; padded[padded.length - 1] = bit;
    const h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const k = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
    for (let offset = 0; offset < padded.length; offset += 64) {
        const w = new Array(64);
        for (let i = 0; i < 16; i++) w[i] = (padded[offset + i * 4] << 24) | (padded[offset + i * 4 + 1] << 16) | (padded[offset + i * 4 + 2] << 8) | padded[offset + i * 4 + 3];
        for (let i = 16; i < 64; i++) {
            const x = w[i - 15], y = w[i - 2], s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3), s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
        }
        let [a,b,c,d,e,f,g,hh] = h;
        for (let i = 0; i < 64; i++) {
            const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25), ch = (e & f) ^ (~e & g);
            const t1 = (hh + s1 + ch + k[i] + w[i]) | 0, s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22), maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (s0 + maj) | 0; hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
        }
        for (let i = 0; i < 8; i++) h[i] = (h[i] + [a,b,c,d,e,f,g,hh][i]) | 0;
    }
    return toBytes(h, 32);
}
function hmacSha256(key, message) {
    if (key.length > 64) key = sha256(key);
    const block = new Uint8Array(64); block.set(key);
    const inner = new Uint8Array(64 + message.length), outer = new Uint8Array(64 + 32);
    for (let i = 0; i < 64; i++) { inner[i] = block[i] ^ 0x36; outer[i] = block[i] ^ 0x5c; }
    inner.set(message, 64); outer.set(sha256(inner), 64);
    return sha256(outer);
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
function bytesToHex(bytes) { return bytesHex(bytes); }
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
function cleanUrl(value) { return String(value || "").trim().replace(/\/+$/, ""); }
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
function attr(markup, name) {
    const match = String(markup || "").match(new RegExp("\\b" + name + "=[\"']([^\"']*)[\"']", "i"));
    return match ? match[1].replace(/&amp;/g, "&") : "";
}
function normalizeHref(value, base) {
    value = String(value || "").trim();
    if (/^https?:/i.test(value)) return value;
    if (value.startsWith("//")) return "https:" + value;
    return base.replace(/\/$/, "/") + value.replace(/^\/+/, "");
}
function capture(value, expression) {
    const match = String(value || "").match(expression);
    return match ? match[1].trim() : "";
}
function extractAll(value, expression) {
    const result = []; let match;
    while ((match = expression.exec(String(value || "")))) result.push(match[1].trim());
    return result;
}
function queryText(markup, selector) {
    return text((queryBlock(markup, selector) || ""));
}
function queryBlock(markup, selector) {
    const parts = String(selector || "").trim().replace(/^\./, "").split(/\s+/);
    const last = parts[parts.length - 1], at = last.indexOf(".");
    const tag = (at >= 0 ? last.slice(0, at) : /^[a-z]/i.test(last) ? last : "[a-z][\\w-]*").replace(/[^\w-]/g, "") || "[a-z][\\w-]*";
    const className = at >= 0 ? last.slice(at + 1) : "";
    const expression = new RegExp("<" + tag + "\\b[^>]*" + (className ? "class=[\"'][^\"']*" + escapeRegex(className) + "[^\"']*[\"'][^>]*" : "") + ">([\\s\\S]*?)<\\/" + tag + ">", "i");
    const match = String(markup || "").match(expression);
    return match ? match[1] : "";
}
function queryAttr(markup, selector, name) {
    const match = String(markup || "").match(selector);
    if (!match) return "";
    const block = String(markup).slice(match.index || 0).match(/<[^>]+>/);
    return block ? attr(block[0], name) : "";
}
function allBlocks(markup, tag, className) {
    return arrayFromMatches(markup, new RegExp("<" + tag + "\\b[^>]*class=[\"'][^\"']*" + escapeRegex(className) + "[^\"']*[\"'][^>]*>([\\s\\S]*?)<\\/" + tag + ">", "gi"));
}
function arrayFromMatches(value, expression) {
    const result = [], source = String(value || ""); let match;
    while ((match = expression.exec(source))) result.push(match[1] != null ? match[1] : match[0]);
    return result;
}
function escapeRegex(value) { return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
function yearValues(from, to) {
    const values = [];
    for (let year = from; year >= to; year--) values.push({n: String(year), v: String(year)});
    return values;
}
function filter(key, name, values) {
    return {key, name, value: values.map(([n, v]) => ({n, v}))};
}
function dedupe(values) {
    return Array.from(new Set(array(values).map(String).filter(Boolean)));
}
function jsonEscape(value) {
    return String(value == null ? "" : value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"")
        .replace(/\n/g, "\\n").replace(/\r/g, "\\r");
}
function parseResponseJson(response, label) {
    assertHttp(response, label || "接口");
    const content = response && (response.content != null ? response.content : response.data);
    return typeof content === "object" ? content : parseJson(content);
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
function obfuscateB64(value) {
    const digits = "MUlErYWbdJ", upper = "9saI0oy_HGitgNA8Fk3hfRqC4p", lower = "mBOuc6Kx5T-2zSZ1VvjQ7DwnLe";
    let output = "";
    for (const char of String(value)) {
        if (char === "+") output += "P";
        else if (char === "/") output += "X";
        else if (/[0-9]/.test(char)) output += digits[Number(char)];
        else if (/[A-Z]/.test(char)) output += upper[char.charCodeAt(0) - 65];
        else if (/[a-z]/.test(char)) output += lower[char.charCodeAt(0) - 97];
        else output += char;
    }
    return output;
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


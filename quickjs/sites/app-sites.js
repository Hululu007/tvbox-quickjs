import {compatHttp, compatJson} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const TIMEOUT = 20000;

function createSpider(site) {
    let adapter;

    async function init(ext) {
        const options = parseObject(ext);
        const key = String(options.adapter || options.provider || site && site.key || "").toLowerCase();
        const make = adapters[key];
        if (!make) throw new Error(`app-sites: 不支持的 Site.ext.adapter: ${key || "(空)"}`);
        adapter = make();
        await adapter.init(options);
    }
    async function home(filter) {
        return adapter.home(Boolean(filter));
    }
    async function homeVod() {
        return adapter.homeVod();
    }
    async function category(tid, pg, filter, extend) {
        return adapter.category(String(tid), pageNumber(pg), extend || filter || {});
    }
    async function detail(id) {
        return adapter.detail(String(id).split("$$$")[0]);
    }
    async function search(keyword, quick, pg) {
        keyword = String(keyword || "").trim();
        if (!keyword) throw new Error("搜索关键词不能为空");
        return adapter.search(keyword, pageNumber(pg));
    }
    async function play(flag, id) {
        return adapter.play(String(id), String(flag || ""));
    }
    return {init, home, homeVod, category, detail, search, play};
}

const adapters = {
    guazi: createGuazi,
    huasheng: createHuashu,
    jianpian: createJPJ,
    pidan: createPianDi,
    fengyun: createFy,
    yuemi: createMaiDuiDui,
    hanju: createHanquan,
};

function createGuazi() {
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
                const outer = parseResponseJson(await http(url, {headers: {"User-Agent": "AppleCoreMedia/1.0.0.24A5390f (iPhone; U; CPU OS 27_0 like Mac OS X; zh_cn)"}}), "瓜子配置");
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
                const response = await http(candidate + path, {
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
        return `{"area":"${jsonEscape(extend.area || "0")}","sub":"${sub}","year":"${jsonEscape(extend.year || "0")}","pageSize":"30","sort":"d_id","page":"${pg}","tid":"${jsonEscape(tid)}"}`;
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
        home: () => ({class: classList(classes), filters}),
        homeVod, category, detail, search, play,
    };
}

function createHuashu() {
    const host = "https://www.wasu.cn";
    const suggest = "https://ups.5g.wasu.tv/rmp-user-suggest/1000101/hzhs/searchServlet";
    const appApi = "https://mcspapp.5g.wasu.tv/bvradio_app/hzhs/newsServlet";
    const webHeaders = {
        "User-Agent": UA,
        "Origin": host,
        "Referer": host,
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        "launchchannel": "web_channel",
        "siteid": "1000101",
    };
    const classes = [["961", "电影"], ["962", "剧集"], ["963", "少儿"], ["965", "栏目"], ["966", "新闻"]];
    let secret = "";
    let secretAt = 0;

    async function loadSecret(force) {
        if (!force && secret && Date.now() - secretAt < 600000) return secret;
        const home = await text(host, {headers: {"User-Agent": UA}});
        const jsPath = match(home, /src="(\/[\d.]+\/assets\/js\/index-[\w.-]+\.js)"/, "华数首页 index.js");
        const source = await text(absolute(host, jsPath), {headers: {"User-Agent": UA}});
        secret = match(source, /const \w+="([^"]+)",\w+="([^"]+)",\w+="([^"]+)";/, "华数签名密钥", 2);
        base64Bytes(secret);
        secretAt = Date.now();
        return secret;
    }

    async function signedGet(url, params) {
        let last = null;
        for (let attempt = 0; attempt < 2; attempt++) {
            const key = await loadSecret(attempt > 0);
            const signature = base64Encode(hmacSha256(base64Bytes(key), utf8("{}"))).replace(/=+$/, "");
            const full = url + "?" + query(params);
            const response = await http(full, {headers: Object.assign({"x-sign": signature}, webHeaders)});
            last = parseResponseJson(response, "华数接口");
            if (last.data !== undefined) return last;
        }
        throw new Error("华数接口未返回 data");
    }

    async function listFrom(data, pg) {
        if (!Array.isArray(data)) throw new Error("华数列表格式错误");
        return {
            page: pg,
            pagecount: 9999,
            limit: 40,
            total: 999999,
            list: data.map((row) => ({
                vod_id: `${row.nodeId || ""}@${row.newsId || ""}`,
                vod_name: row.title || "",
                vod_pic: row.hPic || "",
                vod_remarks: row.episodeDesc || "暂无备注",
                vod_year: row.pubTime || "暂无日期",
            })).filter((row) => row.vod_id !== "@"),
        };
    }

    function categoryFilters() {
        const area = options(["全部", "内地", "港台", "欧美", "日韩", "泰国", "其他"]);
        const years = [["全部", ""], ...yearValues(2025, 2010)];
        const movieTypes = "动作 科幻 惊悚 冒险 剧情 励志 爱情 喜剧 家庭 历史 魔幻 恐怖 战争 武侠".split(" ");
        const seriesTypes = "都市 爱情 战争 家庭 悬疑 古装 短剧 谍战 喜剧 农村 刑侦 武侠 历史".split(" ");
        return {
            "961": [filter("地区", "地区", area), filter("类型", "类型", options(["全部", ...movieTypes])), filter("年代", "年代", years)],
            "962": [filter("地区", "地区", area), filter("类型", "类型", options(["全部", ...seriesTypes])), filter("年代", "年代", years)],
            "963": [filter("地区", "地区", options(["全部", "内地", "日韩", "欧美", "港台", "其他"])), filter("类型", "类型", options(["全部", "动作", "冒险", "益智", "亲子", "热血", "剧情", "魔幻", "励志", "机战", "搞笑", "科幻", "治愈", "儿歌", "教育", "校园", "童话", "推理", "怀旧", "宠物", "舞蹈"])), filter("年代", "年代", years)],
            "965": [filter("地区", "地区", options(["全部", "内地", "欧美"])), filter("类型", "类型", options(["全部", "文化", "纪实", "访谈", "历史", "美食", "旅游", "时尚", "情感", "生活", "真人秀"])), filter("年代", "年代", years)],
            "966": [filter("类型", "类型", options(["全部", "国内视野", "国际纵览", "军事话题", "社会百态", "央视频"]))],
        };
    }

    return {
        init() { secret = ""; },
        home: () => ({class: classList(classes), filters: categoryFilters()}),
        homeVod: async () => listFrom((await signedGet(suggest, {
            functionName: "getNewsSearchedByCondition", nodeId: "961", nodeTag: "全部",
            yearTag: "全部", countryTag: "全部", orderType: "0", pageSize: "12",
            page: "1", keyword: "", siteId: "1000101",
        })).data, 1),
        category: async (tid, pg, extend) => listFrom((await signedGet(suggest, {
            functionName: "getNewsSearchedByCondition", nodeId: tid,
            nodeTag: extend["类型"] || "全部", yearTag: extend["年代"] || "全部",
            countryTag: extend["地区"] || "全部", orderType: "0", pageSize: "40",
            page: String(pg), keyword: "", siteId: "1000101",
        })).data, pg),
        detail: async (id) => {
            const parts = id.split("@");
            if (parts.length < 2) throw new Error("华数视频 ID 无效");
            const body = (await signedGet(appApi, {
                siteId: "1000101", functionName: "getCurrentNews", nodeId: parts[0],
                newsId: parts[1], platform: "web",
            })).data;
            if (!body || typeof body !== "object") throw new Error("华数详情未返回 data");
            const episodes = [];
            for (const item of body.vodList || []) {
                const files = item.fileList || [];
                const urls = [files[1] && files[1].playUrl, files[0] && files[0].playUrl].filter(Boolean);
                if (urls.length) episodes.push(`${item.episode ? "第" + item.episode + "集" : body.title || item.title}$${dedupe(urls).join("|")}`);
            }
            return {list: [vodFrom({
                id, name: body.title, pic: body.hPic, actor: body.actor, director: body.director,
                remarks: body.episodeDesc, year: body.pubTime, area: body.countryTag,
                content: "简介" + (body.newsAbstract || ""), from: "专线",
                url: episodes.join("#"),
            })]};
        },
        search: async (keyword, pg) => listFrom((await signedGet(suggest, {
            functionName: "getNewsSearched", searchNewsType: "3,4,5", keyword,
            pageSize: "10", page: String(pg), siteId: "1000101",
        })).data, pg),
        play: async (id) => {
            for (const candidate of id.split("|")) {
                const changed = candidate.replace(".mp4", "/playlist.m3u8");
                const response = await postJson("https://mcspapp.5g.wasu.tv/thirdApiFile/file/getPlayUrl",
                    {playUrl: changed, platform: "web"}, {headers: webHeaders, sign: await loadSecret(false)});
                const url = response && response.data && response.data.playUrl;
                if (url) return {parse: 0, url, header: {"User-Agent": UA, Referer: host, Origin: host}};
            }
            throw new Error("华数播放接口未返回媒体地址");
        },
    };

    async function postJson(url, body, options) {
        const raw = JSON.stringify(body);
        const signature = base64Encode(hmacSha256(base64Bytes(options.sign), utf8(raw))).replace(/=+$/, "");
        const response = await http(url, {method: "POST", data: raw, postType: "json",
            headers: Object.assign({"x-sign": signature, "Content-Type": "application/json"}, webHeaders)});
        return parseResponseJson(response, "华数播放接口");
    }
}

function createJPJ() {
    let base = "http://fan123.cqxkn.com";
    const imageHost = "http://img.cqkgy.com";
    const headers = () => ({"User-Agent": "Mozilla/5.0 (Linux; Android 9; V2196A Build/PQ3A.190705.08211809; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/91.0.4472.114 Mobile Safari/537.36;webank/h5face;webank/1.0;netType:NETWORK_WIFI;appVersion:416;packageName:com.jp3.xg3", Referer: base});
    const classes = [["1", "电影"], ["2", "电视剧"], ["3", "动漫"], ["4", "综艺"], ["50", "纪录片"], ["99", "Netflix"]];
    const image = (value) => absolute(imageHost, value);
    const card = (row) => {
        row = row || {};
        return {
            vod_id: String(row.jump_id || row.id || ""),
            vod_name: row.title || row.name || "",
            vod_pic: image(row.thumbnail || row.path || ""),
            vod_remarks: row.mask || (row.playlist && row.playlist.title) || "",
            vod_year: row.year || "",
            vod_area: row.area || "",
            type_name: names(row.types),
            vod_actor: names(row.actors, true),
            vod_director: names(row.directors, true),
            vod_content: String(row.description || "").replace(/\u3000/g, ""),
        };
    };

    async function init() {
        const dns = await json("http://dns.alidns.com/resolve?name=swrdsfeiujo25sw.cc&type=TXT");
        const answer = dns && dns.Answer && dns.Answer[0] && dns.Answer[0].data;
        if (!answer) throw new Error("荐片动态域名 DNS 记录为空");
        const names = String(answer).replace(/\\"/g, "").replace(/"/g, "").split(",");
        for (const name of names) {
            const candidate = "http://fan123." + name.trim();
            try {
                const response = await http(candidate + "/api/v2/settings/resourceDomainConfig", {headers: Object.assign({}, headers(), {Referer: candidate})});
                if (Number(response.code) === 200) { base = candidate; return; }
            } catch (e) {}
        }
        throw new Error("荐片动态域名均不可用");
    }
    async function rows(url) {
        const body = parseResponseJson(await http(base + url, {headers: headers()}), "荐片接口");
        if (!Array.isArray(body.data)) throw new Error("荐片列表未返回 data 数组");
        return body.data;
    }
    return {
        init,
        home: () => ({class: classList(classes), filters: {"1": [], "2": [], "3": [], "4": [], "50": [], "99": []}}),
        homeVod: async () => ({list: (await rows("/api/slide/list?pos_id=88")).map(card).filter((x) => x.vod_id)}),
        category: async (tid, pg, extend) => {
            const list = [];
            if (tid === "50" || tid === "99") {
                for (const section of await rows(`/api/dyTag/list?category_id=${tid}&page=${pg}`)) {
                    for (const row of section.dataList || []) list.push(card(row));
                }
            } else {
                const path = "/api/crumb/list?fcate_pid=" + encodeURIComponent(tid) +
                    "&area=" + encodeURIComponent(extend.area || "0") +
                    "&year=" + encodeURIComponent(extend.year || "0") +
                    "&type=0&sort=" + encodeURIComponent(extend.by || "updata") +
                    "&page=" + pg + "&category_id=";
                for (const row of await rows(path)) list.push(card(row));
            }
            return {page: pg, pagecount: pg + (list.length ? 1 : 0), limit: list.length, total: 0, list};
        },
        detail: async (id) => {
            const body = parseResponseJson(await http(base + "/api/video/detailv2?id=" + encodeURIComponent(id), {headers: headers()}), "荐片详情");
            const data = body.data || {};
            const title = data.title || "";
            if (names(data.types).includes("伦理") || names(data.types).includes("情色")) throw new Error("荐片已过滤该内容");
            const from = [], urls = [];
            for (const source of data.source_list_source || []) {
                const episodes = (source.source_list || []).map((line) =>
                    `${line.source_name || "播放"}$${String(line.url || "").replace(/^ftp/, "tvbox-xg:ftp")}`);
                from.push(source.name || "线路");
                urls.push(episodes.join("#"));
            }
            const item = card(Object.assign({}, data, {id, thumbnail: data.thumbnail || data.path}));
            item.vod_play_from = from.join("$$$");
            item.vod_play_url = urls.join("$$$");
            if (!item.vod_name) throw new Error("荐片详情缺少标题");
            return {list: [item]};
        },
        search: async (keyword) => {
            const response = await text(base + "/api/v2/search/videoV2?key=" + encodeURIComponent(keyword) +
                "&category_id=88&page=1&pageSize=20", {headers: headers()});
            const body = JSON.parse(response);
            const list = body.data && (body.data.list || body.data);
            if (!Array.isArray(list)) throw new Error("荐片搜索返回格式错误");
            return {list: list.map(card).filter((x) => x.vod_id)};
        },
        play: (id) => {
            if (!id) throw new Error("荐片播放地址为空");
            return {parse: 0, url: id, header: headers()};
        },
    };
}

function createPianDi() {
    let host = "https://dongpian18.com";
    const secret = "8b9a908a05eac640e1ee06f52acaa741bfe4ba9e004eeffdbeb635e532e06666";
    const classes = [["all", "全部"], ["movie", "电影"], ["series", "剧集"], ["anime", "动漫"]];
    const clean = (value) => String(value == null ? "" : value).replace(/\u00a0/g, " ").replace(/\s+/g, " ").replace(/[$#]/g, " ").trim();
    const card = (row) => ({
        vod_id: String(row.id || ""), vod_name: clean(row.title || row.normalized_title),
        vod_pic: absoluteProtocol(row.poster_url || row.backdrop_url), vod_remarks: clean(row.remarks || row.badge),
        vod_year: String(row.year || ""), vod_area: clean(row.area),
    });

    function headers(method, path) {
        const timestamp = String(Date.now());
        const nonce = Array.from({length: 16}, () => Math.floor(Math.random() * 256)).map((x) => x.toString(16).padStart(2, "0")).join("");
        const signature = bytesHex(hmacSha256(utf8(secret), utf8(`${method}\n${path}\n${timestamp}\n${nonce}`)));
        return {
            "User-Agent": UA, "Accept": "application/json",
            "x-ai-movie-client-name": "movie-search-frontend",
            "x-ai-movie-client-version": "1.0.0",
            "x-ai-movie-build-version": "dongpiandi-v2026.10.04.1-episode-resume-efd9a7f2e87e-web",
            "x-ai-movie-protocol-version": "2026-07-05.library-v2.playback-v1",
            "x-ai-movie-timestamp": timestamp, "x-ai-movie-nonce": nonce,
            "x-ai-movie-signature": signature,
        };
    }
    async function request(method, path, body) {
        const response = await http(host + path, {
            method, data: body == null ? undefined : JSON.stringify(body),
            postType: body == null ? undefined : "json", cookie: true, jar: "pian-di",
            headers: Object.assign(headers(method, path), body == null ? {} : {"Content-Type": "application/json"}),
        });
        const value = parseResponseJson(response, "片帝接口");
        if (Number(response.code) === 402 || quotaError(value)) throw new Error("片帝播放配额耗尽或需要新会话");
        return value;
    }
    async function guest() {
        await request("POST", "/v1/users/anonymous", {anonymous_id: "web_" + uuid()});
    }
    async function allEpisodes(id, initial) {
        const result = initial ? initial.slice() : [];
        let offset = result.length;
        for (let i = 0; i < 20; i++) {
            const next = await request("GET", `/v1/catalog/${encodeURIComponent(id)}/episodes?limit=48&offset=${offset}`);
            const episodes = next.episodes || [];
            if (!episodes.length) break;
            result.push(...episodes);
            offset += episodes.length;
            if (!(next.episode_pagination && next.episode_pagination.has_more)) break;
        }
        return result;
    }
    return {
        init: async (options) => {
            if (options.host) host = String(options.host).replace(/\/+$/, "");
            await guest();
        },
        home: () => ({class: classList(classes), filters: Object.fromEntries(classes.map(([id]) =>
            [id, [filter("window", "榜单", [["全部", ""], ["日榜", "day"], ["周榜", "week"], ["月榜", "month"], ["总榜", "total"]])]]))}),
        homeVod: async () => {
            const feed = await request("GET", "/v1/feed/home?scope=public&mode=preview&sections=3&cards=12");
            for (const section of feed.sections || []) {
                const list = (section.cards || []).map(card).filter((x) => x.vod_id);
                if (list.length && (section.id === "feed_sec_everyone_watching" || section.type === "trend")) return {list};
            }
            return {list: ((feed.sections || [])[0] || {}).cards ? ((feed.sections || [])[0]).cards.map(card) : []};
        },
        category: async (tid, pg, extend) => {
            const path = "/v1/browse/catalog?sort=trending&window=" + encodeURIComponent(extend.window || "day") +
                "&page=" + pg + "&limit=20" + (tid && tid !== "all" ? "&kind=" + encodeURIComponent(tid) : "");
            const value = await request("GET", path);
            const list = (value.cards || []).map(card).filter((x) => x.vod_id);
            return {page: pg, pagecount: value.pagination && value.pagination.has_more ? 9999 : pg, limit: 20, total: (pg - 1) * 20 + list.length, list};
        },
        detail: async (id) => {
            let data = await request("GET", "/v1/catalog/" + encodeURIComponent(id));
            data = data.card || data;
            let episodes = data.episodes || [];
            if (Number(data.episode_count || 0) > episodes.length) episodes = await allEpisodes(id, episodes);
            const names = [], tokens = [];
            episodes.forEach((episode, index) => {
                const token = episode.token || "";
                if (token) {
                    names.push(clean(episode.title || episode.display_name) || "第" + (episode.number || index + 1) + "集");
                    tokens.push(token);
                }
            });
            const from = [], urls = [];
            if (tokens.length) {
                const resolved = await request("GET", "/v1/playback/resolve/" + encodeURIComponent(tokens[0]) + "?view=compact");
                for (const line of resolved.line_options || []) {
                    if (officialProvider(line.provider_id)) {
                        from.push(line.label || line.provider_id);
                        urls.push(names.map((name, index) => `${name}$${tokens[index]}|${line.provider_id}`).join("#"));
                    }
                }
            }
            const item = card(data);
            item.type_name = (data.genres || []).slice(0, 3).join("/");
            item.vod_actor = clean(data.actors); item.vod_director = clean(data.directors);
            item.vod_content = clean(data.description || data.summary);
            item.vod_play_from = from.join("$$$"); item.vod_play_url = urls.join("$$$");
            return {list: [item]};
        },
        search: async (keyword, pg) => {
            const value = await request("GET", "/v1/browse/catalog?q=" + encodeURIComponent(keyword) + "&page=" + pg + "&limit=20");
            return {page: pg, pagecount: pg, limit: 20, list: (value.cards || []).map(card).filter((row) => row.vod_name.includes(keyword))};
        },
        play: async (raw) => {
            const split = raw.lastIndexOf("|");
            const provider = split > 0 ? raw.slice(split + 1) : "";
            const token = split > 0 ? raw.slice(0, split) : raw;
            let value;
            try {
                value = await request("GET", "/v1/playback/resolve/" + encodeURIComponent(token) + "?view=compact");
            } catch (error) {
                if (!/HTTP 401|HTTP 400/.test(String(error && error.message || error))) throw error;
                await guest();
                value = await request("GET", "/v1/playback/resolve/" + encodeURIComponent(token) + "?view=compact");
            }
            let selected = (value.line_options || []).find((line) =>
                officialProvider(line.provider_id) && (!provider || provider === line.provider_id) && line.url);
            if (!selected) throw new Error("片帝没有可用官方线路");
            let url = selected.url;
            if (url.startsWith("resolve://")) {
                const resolved = await request("POST", "/v1/playback/resolve-line?view=compact", {ticket: url.slice(10)});
                url = resolved.line && resolved.line.url;
                if (!url || !url.startsWith("http")) {
                    await guest();
                    throw new Error("片帝播放会话配额耗尽，已要求重建会话");
                }
            }
            if (!url || !url.startsWith("http")) throw new Error("片帝播放解析未返回 HTTP 地址");
            return {parse: 0, jx: 0, url, header: {"User-Agent": UA}};
        },
    };
}

function createFy() {
    const host = "https://maihaolian.com";
    const mobileUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1";
    const classes = [["2", "电视剧"], ["1", "电影"], ["4", "动漫"], ["3", "综艺"]];
    let cookie = "";

    const headers = () => Object.assign({"User-Agent": mobileUA, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "zh-CN,zh;q=0.9"}, cookie ? {Cookie: cookie} : {});
    async function getHtml(path) {
        const url = absolute(host, path);
        const response = await http(url, {headers: headers(), cookie: true});
        assertHttp(response, "枫叶请求");
        const html = String(response.content || "");
        if (/captcha\.php\?type=verify|系统安全验证/.test(html)) throw new Error("枫叶需要动态验证码；普通 HTTP 解析不可用");
        return html;
    }
    function cards(html) {
        const parsed = htmlQuery(html, {queries: {cards: {
            selector: ".module-item, .video-list-item, .list-item", all: true,
            fields: {
                href: {selector: "a", attribute: "href"}, name: {selector: ".module-item-title, .title, h3, h4"},
                title: {selector: "a", attribute: "title"}, pic: {selector: "img", attribute: "data-src"},
                src: {selector: "img", attribute: "src"}, remark: {selector: ".module-item-text, .note, .remark"},
            },
        }}});
        return (parsed.cards || []).map((row) => ({
            vod_id: matchOptional(String(row.href || ""), /\/detail\/(\d+)\.html/),
            vod_name: clean(row.name || row.title), vod_pic: absolute(host, row.pic || row.src),
            vod_remarks: clean(row.remark),
        })).filter((row) => row.vod_id);
    }
    return {
        init(options) {
            if (options.cookie) cookie = String(options.cookie);
        },
        home: () => ({class: classList(classes), filters: Object.fromEntries(classes.map(([id]) => [id, []]))}),
        homeVod: async () => ({list: cards(await getHtml("/"))}),
        category: async (tid, pg, extend) => {
            let path;
            if (String(tid).startsWith("/label")) path = tid + (pg > 1 ? "/page/" + pg : "") + ".html";
            else if (!extend.type && !extend.class && !extend.area && !extend.lang && !extend.letter && !extend.year && (!extend.orderBy || extend.orderBy === "time")) {
                const body = parseResponseJson(await http(`${host}/index.php/ajax/data?mid=1&tid=${encodeURIComponent(extend.type || tid)}&page=${pg}`, {headers: headers()}), "枫叶分类接口");
                const list = (body.list || []).map((row) => ({
                    vod_id: String(row.vod_id || ""), vod_name: row.vod_name || "",
                    vod_pic: absolute(host, row.vod_pic || ""), vod_remarks: row.vod_remarks || "",
                    vod_year: row.vod_year || "",
                }));
                return {page: pg, pagecount: Number(body.pagecount || pg), limit: list.length, total: Number(body.total || list.length), list};
            } else {
                path = `/cupfox-list/${extend.type || tid}-${extend.area || ""}--${extend.class || ""}-${extend.lang || ""}-${extend.letter || ""}-${extend.orderBy || ""}--${pg}---${extend.year || ""}.html`;
            }
            const html = await getHtml(path);
            const count = Number((html.match(/\d+\/(\d+)页/) || [])[1] || 1);
            return {page: pg, pagecount: count, limit: 36, total: 9999, list: cards(html)};
        },
        detail: async (id) => {
            id = match(String(id).split(",")[0], /(\d+)/, "枫叶详情 ID");
            const html = await getHtml("/detail/" + id + ".html");
            const parsed = htmlQuery(html, {queries: {
                name: {selector: "h3.slide-info-title"},
                picture: {selector: "img.lazy", attribute: "data-src"},
                actor: {selector: ".detail-info .slide-info:nth-of-type(3)"},
                remarks: {selector: ".detail-info .slide-info:nth-of-type(5)"},
                content: {selector: "#height_limit"},
                tabs: {selector: ".anthology-tab .swiper-slide:not(.swiper-slide-duplicate), .anthology-tab .swiper-slide", all: true},
                lists: {selector: ".anthology-list-box", all: true, fields: {
                    episodes: {selector: "a", all: true, fields: {name: {}, href: {attribute: "href"}, key: {attribute: "data-k"}}},
                }},
            }});
            const tabs = parsed.tabs || [];
            const lists = parsed.lists || [];
            const from = [], urls = [];
            lists.forEach((group, index) => {
                const episodes = (group.episodes || []).filter((x) => x.href).map((x) =>
                    `${clean(x.name) || "第" + (index + 1) + "集"}$${String(x.href).replace(/^\/play\/(.*)\.html$/, "$1")}`);
                if (episodes.length) {
                    from.push(clean(tabs[index]) || "线路" + (index + 1));
                    urls.push(episodes.join("#"));
                }
            });
            if (!from.length) throw new Error("枫叶详情未找到播放列表");
            return {list: [vodFrom({
                id, name: parsed.name, pic: absolute(host, parsed.picture),
                actor: clean(parsed.actor).replace(/演员[：:]\s*/, ""), remarks: clean(parsed.remarks).replace(/连载\s*[：:]\s*/, ""),
                content: parsed.content, from: from.join("$$$"), url: urls.join("$$$"),
            })]};
        },
        search: async (keyword, pg) => {
            if (pg > 1) return {page: pg, pagecount: 1, list: []};
            const html = await getHtml("/search.html?wd=" + encodeURIComponent(keyword));
            return {page: 1, pagecount: 1, limit: 36, list: cards(html)};
        },
        play: async (id) => {
            const page = id.startsWith("http") ? id : host + "/play/" + id + ".html";
            const html = await getHtml(page);
            const parsed = htmlQuery(html, {queries: {
                iframe: {selector: "iframe", attribute: "src"},
                source: {selector: "video, source", attribute: "src"},
                raw: {selector: "script", all: true},
            }});
            const direct = parsed.source || (html.match(/https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)[^\s"'<>]*/i) || [])[0];
            if (!direct) throw new Error("枫叶播放页未暴露可解析媒体地址；播放器 token 动态解析不可用");
            return {parse: 0, url: decodeHtml(direct), header: {"User-Agent": mobileUA, Referer: page}};
        },
    };
}

function createMaiDuiDui() {
    let api = "https://mob.mddcloud.com.cn";
    let privateKey = "e1be6b4cf4021b3d181170d1879a530a9e4130b69032144d5568abfd6cd6c1c2";
    let webPrivateKey = "8a4af424bd714be5b2baacbe3cf5bbbe0131effeb92e99356ef1662884558f28";
    let activity = "https://activity.mddcloud.com.cn";
    let web = "https://m.mddcloud.com.cn";
    let channel = "2250";
    let version = "5.6.01";
    let pageRows = 20;
    let deviceId = "";
    const classes = [["0", "剧集"], ["1", "电影"], ["2", "综艺"]];
    const ua = "Mdd/5.6.01 (Android+31+)";

    function canonical(map) {
        return Object.keys(map).sort().map((key) => key + "=" + valueString(map[key]) + "&").join("");
    }
    async function request(path, map, webMode) {
        path = path.startsWith("/") ? path.slice(1) : path;
        const time = Date.now();
        let payload, headers, endpoint;
        if (webMode) {
            const sign = md5(`time:${time}|privateKey:${webPrivateKey}|data:${canonical(map)}`);
            payload = {time, sign, data: map};
            headers = {
                "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
                "Accept": "application/json, text/plain, */*", "Content-Type": "application/json;charset=UTF-8",
                "Referer": web + "/", Origin: web, "X-Requested-With": "XMLHttpRequest",
            };
            endpoint = activity + "/" + path;
        } else {
            const sign = md5(`os:Android|version:${version}|action:/${path}|time:${time}|appToken:|privateKey:${privateKey}|data:${canonical(map)}`);
            payload = {
                channel, data: map, deviceNum: deviceId, deviceType: 0, jsonSign: 0,
                os: "Android", sign, sourceVersion: 0, terminalType: "APP",
                thirdStatus: 0, time, version, visitorStatus: 0,
            };
            headers = {"User-Agent": ua, "Accept": "application/json, text/plain, */*",
                "Content-Type": "application/json; charset=UTF-8", Referer: "mdd", version};
            endpoint = api + "/" + path;
        }
        return parseResponseJson(await http(endpoint, {method: "POST", data: JSON.stringify(payload), postType: "json", headers}), "麦兜兜接口");
    }
    function imageUrl(row) {
        const value = [row.coverImage, row.sideImage, row.downImage].find(Boolean) || "";
        if (/^https?:/.test(value)) return value;
        return value ? absolute(web, value) : "";
    }
    function card(row) {
        if (!row || !(row.uuid || row.vodUuid)) return null;
        return {
            vod_id: String(row.uuid || row.vodUuid), vod_name: row.name || "",
            vod_pic: imageUrl(row), vod_remarks: row.updateNum ? "更新至" + row.updateNum + "集" : row.updateName || "",
            vod_year: row.yearName || "", type_name: row.materialName || "",
            vod_actor: row.starring || "", vod_director: row.director || "", vod_content: row.introduction || "",
        };
    }
    return {
        init: async (options) => {
            if (typeof options === "string" && /^https?:/.test(options)) options = parseResponseJson(await http(options, {headers: {"User-Agent": ua}}), "麦兜兜配置");
            api = options.api || api; privateKey = options.appKey || privateKey;
            webPrivateKey = options.webKey || webPrivateKey; activity = options.webApi || activity;
            web = options.site || web; channel = String(options.channel || channel);
            version = String(options.appVersion || version); pageRows = Number(options.pageRows || pageRows);
            deviceId = String(options.deviceId || uuid().replace(/-/g, "").toUpperCase());
        },
        home: async () => {
            const filters = {};
            for (const [id] of classes) {
                const body = await request("api/vod/classify/list.action", {vodType: Number(id)}, false);
                const groups = Array.isArray(body.data) ? body.data : [];
                filters[id] = groups.filter((group) => group && Array.isArray(group.list)).map((group) =>
                    filter(group.key || group.type || "filter", group.name || group.type || "分类",
                        group.list.map((x) => [x.name || x.title || x, String(x.uuid || x.id || x.value || x.name || x)])));
            }
            return {class: classList(classes), filters};
        },
        homeVod: async () => {
            const body = await request("api/vod/classify/word/search.action", {
                rows: pageRows, startRow: 0, uuidList: [], vodType: 0, orderType: "默认", isVip: "全部",
            }, false);
            return {list: (body.data || []).map(card).filter(Boolean)};
        },
        category: async (tid, pg, extend) => {
            const uuidList = Object.values(extend).filter((x) => x && x !== "全部" && x !== "默认");
            const body = await request("api/vod/classify/word/search.action", {
                rows: pageRows, startRow: Math.max(0, (pg - 1) * pageRows), uuidList,
                vodType: Number(tid), orderType: extend.orderType || "默认", isVip: extend.isVip || "全部",
            }, false);
            return {page: pg, pagecount: (body.data || []).length < pageRows ? pg : pg + 1,
                limit: pageRows, list: (body.data || []).map(card).filter(Boolean)};
        },
        detail: async (id) => {
            const body = await request("/api/vod/getVodInfo.action/", {vodUuid: id, num: 1}, true);
            const data = body.data || {};
            const episodes = (data.vodSactionList || []).slice().sort((a, b) => Number(a.num || 0) - Number(b.num || 0));
            const play = episodes.map((episode, index) => {
                const num = Number(episode.num || index + 1);
                return `第${num}集$${id}:${num}`;
            }).join("#");
            const item = card(data) || {vod_id: id, vod_name: data.name || ""};
            item.vod_id = id; item.vod_play_from = "粤迷"; item.vod_play_url = play;
            return {list: [item]};
        },
        search: async (keyword) => {
            const body = await request("searchApi/search/getAllSearchResult4820.action", {keyWord: keyword}, false);
            const seen = new Set(), list = [];
            for (const group of body.data || []) {
                for (const row of group.resultList || group.vodList || group.list || []) {
                    const item = card(row);
                    if (item && item.vod_name.includes(keyword) && !seen.has(item.vod_id)) {
                        seen.add(item.vod_id); list.push(item);
                    }
                }
            }
            return {list, page: 1, pagecount: 1};
        },
        play: async (raw) => {
            const colon = raw.lastIndexOf(":");
            if (colon < 1) throw new Error("粤迷集信息格式无效");
            const vodUuid = raw.slice(0, colon), num = Number(raw.slice(colon + 1));
            if (!num) throw new Error("粤迷集号无效");
            const body = await request("/api/vod/getTrySaction.action/", {vodUuid, num}, true);
            const data = body.data || {};
            const url = [data.tryM3u8Url, data.tryUrl, data.tryMp4Url].find(Boolean);
            if (!url) throw new Error("粤迷未获取到播放地址");
            return {parse: 0, url: absolute(web, url), header: {"User-Agent": ua, Referer: web + "/", Origin: web}};
        },
    };
}

function createHanquan() {
    const host = "https://www.jennyhow.com";
    const headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36", Referer: host};
    let cookie = "";
    const classMap = {
        "20": "/hxq/1.html", "1": "/hxq/1.html", "21": "/hxq/2.html", "2": "/hxq/2.html",
        "22": "/hxq/3.html", "3": "/hxq/3.html", "23": "/hxq/4.html", "4": "/hxq/4.html",
    };
    async function html(url) {
        const response = await http(absolute(host, url), {headers: Object.assign({}, headers, cookie ? {Cookie: cookie} : {})});
        assertHttp(response, "韩圈请求");
        return String(response.content || "");
    }
    function cards(source) {
        const parsed = htmlQuery(source, {queries: {cards: {
            selector: "div.module-item", all: true, fields: {
                link: {selector: "a.module-item-title, a.module-item-pic, a", attribute: "href"},
                title: {selector: "a.module-item-title, a.module-item-pic, a", attribute: "title"},
                fallback: {selector: "a.module-item-title, a.module-item-pic, a"},
                alt: {selector: "img", attribute: "alt"}, pic: {selector: "img", attribute: "data-src"},
                original: {selector: "img", attribute: "data-original"}, src: {selector: "img", attribute: "src"},
                note: {selector: ".module-item-text, .module-item-note"},
            },
        }}});
        return (parsed.cards || []).filter((x) => x.link).map((x) => ({
            vod_id: x.link, vod_name: clean(x.title || x.alt || x.fallback),
            vod_pic: absolute(host, x.pic || x.original || x.src), vod_remarks: clean(x.note),
        }));
    }
    async function browserToken() {
        if (cookie) return cookie;
        const source = await html("/search.php?searchword=init");
        const token = (source.match(/idc_search_browser=([0-9a-f]{32})/) || [])[1];
        if (!token) throw new Error("韩圈搜索浏览器验证 token 不可用");
        cookie = "idc_search_browser=" + token;
        return cookie;
    }
    return {
        init() {},
        home: () => ({class: [["/hxq/1.html", "最新韩剧"], ["/hxq/2.html", "韩国电影"], ["/hxq/3.html", "韩国综艺"], ["/hxq/4.html", "韩国动漫"]]}),
        homeVod: async () => ({list: cards(await html("/"))}),
        category: async (tid, pg) => {
            let path = classMap[tid] || String(tid);
            if (pg > 1 && path.endsWith(".html")) path = path.replace(/\.html$/, "-" + pg + ".html");
            const list = cards(await html(path));
            return {page: pg, pagecount: list.length ? pg + 1 : pg, limit: 24, list};
        },
        detail: async (id) => {
            const source = await html(id);
            const parsed = htmlQuery(source, {queries: {
                title: {selector: "h1"}, picture: {selector: "img.lazyload, img.lazy", attribute: "data-src"},
                picture2: {selector: "img.lazyload, img.lazy", attribute: "src"},
                content: {selector: "div.module-info-introduction-content, div.module-info-introduction, div.video-info-content, div.module-info-content"},
                info: {selector: "div.video-info-items", all: true, fields: {
                    key: {selector: ".video-info-itemtitle"}, value: {selector: ".video-info-item, a", all: true},
                }},
                tabs: {selector: "ul.nav-tabs li a", all: true, fields: {name: {}, href: {attribute: "href"}}},
            }});
            const from = [], urls = [];
            for (const tab of parsed.tabs || []) {
                const anchor = String(tab.href || "").replace(/^#/, "");
                if (!anchor) continue;
                const panel = htmlQuery(source, {queries: {links: {
                    selector: "div#" + cssEscape(anchor) + " a", all: true,
                    fields: {href: {attribute: "href"}, name: {attribute: "title"}},
                }}});
                const links = (panel.links || []).filter((x) => x.href);
                if (links.length) {
                    from.push(clean(tab.name) || "默认线路");
                    urls.push(links.map((line, index) => `第${index + 1}集$${absolute(host, line.href)}`).join("#"));
                }
            }
            let director = "", actor = "", year = "";
            for (const row of parsed.info || []) {
                const key = clean(row.key), value = Array.isArray(row.value) ? row.value.map(clean).join("") : clean(row.value);
                if (key.includes("导演")) director = director || value;
                else if (key.includes("主演")) actor = actor || value;
                else if (/上映|年份/.test(key)) year = year || (value.match(/\d{4}/) || [""])[0];
            }
            return {list: [vodFrom({
                id, name: parsed.title || "未知名称", pic: absolute(host, parsed.picture || parsed.picture2),
                director, actor, year, content: parsed.content, from: from.join("$$$"), url: urls.join("$$$"),
            })]};
        },
        search: async (keyword) => {
            await browserToken();
            let url = host + "/search.php?searchword=" + encodeURIComponent(keyword) + "&_idc_pass=" +
                Date.now().toString(36) + "abcdef";
            let source = await html(url);
            if (source.includes("正在验证浏览器")) {
                cookie = ""; await browserToken(); source = await html(url);
            }
            return {list: cards(source)};
        },
        play: async (id) => {
            const source = await html(id);
            let url = (source.match(/var\s+now\s*=\s*['"]([^'"]+)['"]/) || [])[1] || "";
            if (!url) {
                const raw = (source.match(/player_aaaa\s*=\s*(\{[^}]+\})/) || [])[1];
                if (raw) url = JSON.parse(raw).url || "";
            }
            if (!url) throw new Error("韩圈播放页未找到媒体地址");
            return {parse: 0, url, header: headers};
        },
    };
}

function unavailable(name) {
    return async function () {
        throw new Error(`${name}依赖安卓端运行时生成的加密设备身份、RSA/AES 请求信封和动态 token；纯 QuickJS 无等价注入，已拒绝返回伪成功结果`);
    };
}
function filter(key, name, values) {
    return {key, name, value: values.map(([n, v]) => ({n, v}))};
}
function options(values) { return values.map((x) => [x, x === "全部" ? "" : x]); }
function yearValues(from, to) { const result = []; for (let year = from; year >= to; year--) result.push([String(year), String(year)]); return result; }
function classList(rows) { return rows.map(([type_id, type_name]) => ({type_id, type_name})); }
function vodFrom(row) {
    return {
        vod_id: row.id || "", vod_name: clean(row.name), vod_pic: row.pic || "", vod_remarks: clean(row.remarks),
        vod_year: String(row.year || ""), vod_area: clean(row.area), type_name: clean(row.type),
        vod_actor: clean(row.actor), vod_director: clean(row.director), vod_content: clean(row.content),
        vod_play_from: row.from || "", vod_play_url: row.url || "",
    };
}
function names(rows, decorated) {
    return (rows || []).map((row) => row && (row.name || row.title) || "").filter(Boolean).map((name) =>
        decorated ? `[a=cr:{"id":"${name}/{pg}","name":"${name}"}/]${name}[/a]` : name).join(decorated ? " " : "/");
}
function officialProvider(value) {
    value = String(value || "").toLowerCase();
    return value.startsWith("bytedance") || value.startsWith("bytevod") || value.startsWith("official");
}
function quotaError(value) {
    const error = value && value.error || {}, code = String(value && value.code || "").toLowerCase();
    return String(error.category || "").toLowerCase() === "quota" || /quota_exceeded|token_quota_exceeded/.test(code) ||
        /quota_exceeded|token_quota_exceeded/.test(String(error.code || "").toLowerCase());
}
async function text(url, options) {
    const response = await http(url, options);
    assertHttp(response, url);
    return String(response.content || "");
}
async function json(url, options) {
    const response = await http(url, options);
    return parseResponseJson(response, url);
}
async function http(url, options) {
    return compatHttp(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options || {}));
}
function parseResponseJson(response, label) {
    assertHttp(response, label);
    try { return JSON.parse(String(response.content || "{}")); }
    catch (e) { throw new Error(label + " 返回了非 JSON 数据"); }
}
function assertHttp(response, label) {
    if (!response || response.error) throw new Error(label + " 请求失败: " + (response && response.error || "unknown"));
    const code = Number(response.code || 0);
    if (code && (code < 200 || code >= 400)) throw new Error(label + " HTTP " + code);
}
function parseObject(value) {
    if (value == null || value === "") return {};
    value = typeof value === "string" ? JSON.parse(value) : value;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Site.ext 必须是对象");
    return value;
}
function pageNumber(pg) { return Math.max(1, Number(pg) || 1); }
function query(map) { return Object.keys(map).map((key) => encodeURIComponent(key) + "=" + encodeURIComponent(map[key] == null ? "" : map[key])).join("&"); }
function absolute(base, value) {
    if (!value) return "";
    if (/^https?:\/\//i.test(value)) return value;
    if (value.startsWith("//")) return (base.startsWith("https:") ? "https:" : "http:") + value;
    const origin = String(base).match(/^https?:\/\/[^/]+/);
    return (origin ? origin[0] : base.replace(/\/$/, "")) + (value.startsWith("/") ? value : "/" + value);
}
function absoluteProtocol(value) { return String(value || "").startsWith("//") ? "https:" + value : String(value || ""); }
function clean(value) { return decodeHtml(String(value || "").replace(/<[^>]+>/g, "")).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim(); }
function decodeHtml(value) { return String(value || "").replace(/&amp;/g, "&").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " "); }
function match(source, regex, label, group) {
    const found = String(source).match(regex);
    if (!found) throw new Error(label + " 未找到");
    return found[group || 1];
}
function matchOptional(source, regex) { return (String(source).match(regex) || [])[1] || ""; }
function dedupe(values) { return values.filter((item, index) => values.indexOf(item) === index); }
function cssEscape(value) { return String(value).replace(/(["\\#.:()[\]>+~=*^$|/])/g, "\\$1"); }
function uuid() { return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16), v = c === "x" ? r : (r & 3) | 8; return v.toString(16);
}); }
function valueString(value) {
    if (value == null) return "null";
    if (Array.isArray(value)) return JSON.stringify(value);
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
}
function jsonEscape(value) {
    return String(value == null ? "" : value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"")
        .replace(/\n/g, "\\n").replace(/\r/g, "\\r");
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

export default createSpider;

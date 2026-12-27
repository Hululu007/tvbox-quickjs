import {compatHttp, compatJson} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const TIMEOUT = 15000;

export default function createSpider(site) {
    let adapter;
    let options = {};
    function init(ext) {
        options = objectValue(ext);
        const key = String(options.adapter || site && site.key || "");
        const factory = adapters[key];
        if (!factory) throw new Error(`web-classic: unsupported adapter "${key}"`);
        adapter = factory(options);
    }
    return {
        init,
        async home(filter) { ensure(); return adapter.home(filter || {}); },
        async homeVod() { ensure(); return {list: (await adapter.home({})).list || []}; },
        async category(tid, pg, filter, extend) { ensure(); return adapter.category(String(tid || ""), pageNumber(pg), extend || filter || {}); },
        async detail(id) { ensure(); return adapter.detail(String(id || "").split("$$$")[0]); },
        async search(key, quick, pg) { ensure(); return adapter.search(String(key || ""), pageNumber(pg)); },
        async play(flag, id, vipFlags) { ensure(); return adapter.play(String(id || ""), String(flag || ""), vipFlags || []); },
    };
    function ensure() {
        if (!adapter) throw new Error("web-classic: init(ext) has not selected an adapter");
    }
}

const adapters = {
    wencai: createJpys,
    changzhang: createNewCz,
    bttwoo: createBttwoo,
    nmys: createNmyswv,
    libvio: createLibvio,
};

function createJpys(options) {
    let host = String(options.url || options.siteUrl || "https://www.ghw9zwp5.com").replace(/\/+$/, "");
    let deviceId = String(options.deviceId || options.jpDeviceId || makeUuid());
    const key = "cb808529bae6b6be45ecfab29a4889bc";
    const headers = {"User-Agent": UA, "Origin": host, "Referer": host + "/"};
    const classes = [["1", "电影"], ["2", "电视剧"], ["4", "动漫"], ["3", "综艺"]];
    function signature(query) {
        return sha1Hex(md5Hex(query));
    }
    async function request(path) {
        const embedded = path.match(/[?&]t=([^&]+)/);
        const t = embedded ? decodeURIComponent(embedded[1]) : String(Date.now());
        if (!embedded) path += (path.includes("?") ? "&" : "?") + "t=" + t;
        const h = Object.assign({}, headers, {
            sign: signature(path.indexOf("?") < 0 ? "" : path.slice(path.indexOf("?") + 1), t),
            T: t,
            deviceid: deviceId,
        });
        const body = await json(host + path, {headers: h});
        const data = body && body.data;
        if (!body || body.code && Number(body.code) !== 0) {
            throw new Error(`Jpys API failed: ${body && (body.msg || body.message) || "invalid response"}`);
        }
        return data;
    }
    function apiCard(row) {
        return {
            vod_id: string(row.vodId),
            vod_name: clean(row.vodName),
            vod_pic: absolute(host, string(row.vodPic)),
            vod_remarks: clean(row.vodVersion),
        };
    }
    function allowed(row) {
        const kind = string(row.vodClass);
        return !/其它|伦理|情色|剧情,爱情/.test(kind);
    }
    async function home() {
        const data = await request("/api/mw-movie/anonymous/home/hotSearch?key=" + key + "&t=" + Date.now());
        const rows = Array.isArray(data) ? data : [];
        return {class: classes.map(c => ({type_id: c[0], type_name: c[1]})), list: rows.filter(allowed).map(apiCard)};
    }
    async function category(tid, pg, extend) {
        const area = valueOf(extend, "area");
        const year = valueOf(extend, "year");
        const query = `area=${encodeURIComponent(area)}&pageNum=${pg}&type1=${encodeURIComponent(tid)}&year=${encodeURIComponent(year)}&key=${key}`;
        const data = await request(`/api/mw-movie/anonymous/video/list?${query}&t=${Date.now()}`);
        const rows = data && Array.isArray(data.list) ? data.list : [];
        return {list: rows.filter(allowed).map(apiCard), page: pg};
    }
    async function detail(id) {
        const data = await request(`/api/mw-movie/anonymous/video/detail?id=${encodeURIComponent(id)}&key=${key}&t=${Date.now()}`);
        if (!data) return {list: []};
        const episodes = (data.episodeList || []).map(ep =>
            clean(ep.name) + "$" + id + "@" + string(ep.nid)).join("#");
        return {list: [{
            vod_id: id, vod_name: clean(data.vodName), vod_pic: absolute(host, string(data.vodPic)),
            vod_remarks: clean(data.vodRemarks), vod_area: string(data.vodArea), vod_year: string(data.vodYear),
            type_name: string(data.vodClass), vod_actor: string(data.vodActor),
            vod_director: string(data.vodDirector), vod_content: clean(data.vodContent || data.vodBlurb),
            vod_play_from: episodes ? "爱电影" : "", vod_play_url: episodes,
        }]};
    }
    async function play(id) {
        const parts = id.split("@");
        if (parts.length < 2) throw new Error("Jpys playback id is missing episode nid");
        const t = String(Date.now());
        const query = `clientType=3&id=${encodeURIComponent(parts[0])}&nid=${encodeURIComponent(parts[1])}&key=${key}&t=${t}`;
        const h = Object.assign({}, headers, {
            sign: signature(query, t), T: t, deviceid: deviceId,
        });
        const body = await json(`${host}/api/mw-movie/anonymous/v2/video/episode/url?${query}`, {headers: h});
        const rows = body && body.data && body.data.list;
        const url = Array.isArray(rows) && rows[0] && string(rows[0].playUrl);
        if (!url) throw new Error("Jpys playback API returned no playUrl");
        return {parse: 0, jx: 0, url, header: headers};
    }
    async function search(keyword) {
        const encoded = encodeURIComponent(keyword);
        const query = `keyword=${encoded}&pageNum=1&pageSize=8&key=${key}`;
        const data = await request(`/api/mw-movie/anonymous/video/searchByWord?${query}&t=${Date.now()}`);
        const rows = data && data.result && Array.isArray(data.result.list) ? data.result.list : [];
        return {list: rows.filter(allowed).filter(r => string(r.vodName).includes(keyword)).map(apiCard)};
    }
    return {home, category, detail, search, play};
}

function createNewCz(options) {
    let host = String(options.url || options.siteUrl || "https://www.4kcz.com/").replace(/\/+$/, "") + "/";
    const alternate = "https://t02.cz01.org";
    const headers = {
        "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9", "Referer": host,
    };
    if (options.cookie) headers.Cookie = String(options.cookie);
    if (options.jwt) headers.Cookie = joinCookie(headers.Cookie, "sl-challenge-jwt=" + options.jwt);
    const classes = [
        ["movie_bt", "全部"], ["dbtop250", "豆瓣电影Top250"], ["movie_bt_series/dyy", "电影"],
        ["movie_bt_series/guochanju", "国产剧"], ["movie_bt_series/mj", "美剧"], ["movie_bt_series/hj", "韩剧"],
        ["movie_bt_series/rj", "日剧"], ["movie_bt_series/huayudianying", "华语电影"],
        ["movie_bt_series/meiguodianying", "欧美电影"], ["movie_bt_series/hanguodianying", "韩国电影"],
        ["movie_bt_series/ribendianying", "日本电影"],
    ];
    async function fetchPage(url) {
        const source = await text(url, {headers, redirect: "follow"});
        if (/SafeLineChallenge|过盾失败2/.test(source)) {
            throw new Error("NewCz requires dynamic SafeLine login/challenge cookies; set ext.cookie and ext.jwt");
        }
        return source;
    }
    function parseCards(source) {
        const p = query(source, {cards: {
            selector: "div.mi_ne_kd > ul > li", all: true, fields: {
                href: {selector: "a", attribute: "href"}, name: {selector: "a img", attribute: "alt"},
                pic: {selector: "img", attribute: "data-original"}, altPic: {selector: "img", attribute: "src"},
                remark: {selector: "div.hdinfo > span"},
            },
        }});
        return (p.cards || []).filter(x => x.href).map(x => ({
            vod_id: absolute(host, x.href), vod_name: clean(x.name), vod_pic: absolute(host, x.pic || x.altPic),
            vod_remarks: clean(x.remark),
        }));
    }
    async function home() {
        const source = await fetchPage(host);
        return {class: classes.map(c => ({type_id: c[0], type_name: c[1]})), list: parseCards(source)};
    }
    async function category(tid, pg) {
        return {list: parseCards(await fetchPage(absolute(host, tid) + (pg > 1 ? "/page/" + pg : ""))), page: pg};
    }
    async function detail(id) {
        const url = absolute(host, id);
        const source = await fetchPage(url);
        const p = query(source, {
            title: {selector: "div.moviedteail_tt > h1"},
            pic: {selector: "div.dyimg > img", attribute: "src"},
            meta: {selector: "ul.moviedteail_list li", all: true},
            content: {selector: "div.yp_context"},
            episodes: {selector: "div.paly_list_btn > a", all: true, fields: {name: {}, href: {attribute: "href"}}},
        });
        const metadata = (p.meta || []).join("\n");
        const episodes = (p.episodes || []).filter(x => x.href).map(x =>
            clean(x.name) + "$" + absolute(host, x.href)).join("#");
        return {list: [{
            vod_id: url, vod_name: clean(p.title), vod_pic: absolute(host, p.pic),
            type_name: metadataValue(metadata, "类型"), vod_year: metadataValue(metadata, "年份"),
            vod_area: metadataValue(metadata, "地区"), vod_actor: metadataValue(metadata, "主演"),
            vod_director: metadataValue(metadata, "导演"), vod_content: clean(p.content),
            vod_play_from: episodes ? "专线" : "", vod_play_url: episodes,
        }]};
    }
    async function search(keyword) {
        const response = await http(`http://czzy.xn--t75a.eu.org/czzysearch.php?wd=${encodeURIComponent(keyword)}`, {headers});
        assertHttp(response, "NewCz search");
        const rows = [];
        String(response.content || "").split("$$$").forEach(block => {
            const cols = block.split("|");
            if (cols.length >= 2 && cols[0].trim()) rows.push({
                vod_id: absolute(alternate, cols[2] || (cols[0].includes("/") ? cols[0] : "/movie/" + cols[0] + ".html")),
                vod_name: clean(cols[0]), vod_pic: absolute(host, cols[3] || ""),
                vod_remarks: clean(cols[4] || ""),
            });
        });
        return {list: rows};
    }
    async function play(id) {
        if (/\.(m3u8|mp4)(\?|$)/i.test(id)) return media(id, {headers});
        const source = await fetchPage(absolute(host, id));
        let candidate = firstMatch(source, [
            /video\s*:\s*\{\s*url\s*:\s*["']([^"']+)/i,
            /var\s+player\s*=\s*["']([^"']+)/i,
            /var\s+url\s*=\s*['"]([^'"]+)/i,
            /var\s+result_v2\s*=\s*\{\s*"data"\s*:\s*"([^"]+)/i,
            /var\s+rand\s*=\s*["']([^"']+)/i,
            /(?:const\s+)?mysvg\s*=\s*['"]([^'"]+)/i,
        ]);
        candidate = decodeJsString(candidate);
        if (candidate) {
            if (/^(?:https?:)?\/\//.test(candidate)) return media(candidate.replace(/^\/\//, "https://"), {headers});
            if (/iframe|\.html?/i.test(candidate)) return {parse: 1, jx: 1, url: absolute(host, candidate), header: headers};
        }
        const iframe = firstMatch(source, [/<iframe[^>]+src=["']([^"']+)/i, /jx\.yangtu\.top\/\?url=(.*?)(?:"|&quot;)/i, /video\.nowwon\.xyz.*?url=(.*?)(?:"|&quot;)/i]);
        if (iframe) return {parse: 1, jx: 1, url: absolute(host, decodeURIComponent(iframe)), header: headers};
        throw new Error("NewCz playback page contains no reconstructable media URL");
    }
    return {home, category, detail, search, play};
}

function createBttwoo(options) {
    let host = String(options.url || options.siteUrl || "https://www.bttwo.life/").replace(/\/+$/, "") + "/";
    const headers = {"User-Agent": UA, "Referer": host};
    const classes = [["filter?classify=1", "电影"], ["filter?classify=2", "电视剧"], ["filter?classify=3", "动漫"]];
    function parseCards(source, selector, mode) {
        const p = query(source, {cards: {
            selector, all: true, fields: {
                href: {selector: "a[href*=play]", attribute: "href"},
                anyHref: {selector: "a", attribute: "href"},
                pic: {selector: "img.object-cover,img", attribute: "data-src"},
                altPic: {selector: "img.object-cover,img", attribute: "src"},
                name: {selector: "img.object-cover,img", attribute: "alt"},
                fallbackName: {selector: "span.text-right,span.text-text-muted"},
            },
        }});
        return (p.cards || []).map(x => ({
            vod_id: absolute(host, mode === "home" ? x.href : x.anyHref || x.href),
            vod_name: clean(x.name || x.fallbackName),
            vod_pic: absolute(host, x.pic || x.altPic),
            vod_remarks: clean(x.fallbackName),
        })).filter(x => x.vod_id && x.vod_name);
    }
    async function home() {
        const source = await text(host, {headers});
        return {class: classes.map(c => ({type_id: c[0], type_name: c[1]})), list: parseCards(source, "div[data-vod-id]", "home")};
    }
    async function category(tid, pg) {
        const source = await text(absolute(host, tid + "&page=" + pg), {headers});
        return {list: parseCards(source, "div[class*=4xl:grid-cols-8] div[data-vod-id]"), page: pg};
    }
    async function detail(id) {
        const source = await text(absolute(host, id), {headers});
        const p = query(source, {
            title: {selector: "h1"}, picture: {selector: "img.object-cover", attribute: "data-src"},
            altPicture: {selector: "img.object-cover", attribute: "src"},
            content: {selector: "p[class*=leading-relaxed]"},
            meta: {selector: "div.grid div", all: true},
            tab: {selector: "nav[id=navbar]", attribute: "x-data"},
            links: {selector: "div[style] a[href*=play],a[href*=play]", all: true, fields: {
                name: {}, href: {attribute: "href"}, click: {attribute: "@click.prevent"},
            }},
        });
        const groups = [];
        for (const link of p.links || []) {
            const href = absolute(host, link.href);
            const playId = firstMatch(link.click || "", [/handleEpisodeClick\([^,]+,\s*'(\d+)'/]);
            const userlink = match(source, /userlink:\s*['"]([^'"]+)/);
            groups.push(clean(link.name || "自动") + "$playUrl=" + encodeURIComponent(href.replace(/^.*?\/play\//, "play/")) +
                "&play_id=" + encodeURIComponent(playId || "") + "&userlink=" + encodeURIComponent(userlink || ""));
        }
        const meta = (p.meta || []).join("\n");
        return {list: [{
            vod_id: id, vod_name: clean(p.title), vod_pic: absolute(host, p.picture || p.altPicture),
            vod_director: metadataValue(meta, "导演"), vod_writer: metadataValue(meta, "编剧"),
            vod_actor: metadataValue(meta, "主演"), vod_content: clean(p.content),
            vod_play_from: groups.length ? "自动" : "", vod_play_url: groups.join("#"),
        }]};
    }
    async function play(id) {
        const params = formDecode(id);
        const raw = String(id || "");
        const rawPlay = raw.match(/(?:^|\/)play\/([A-Za-z0-9_-]+)/);
        const v = String(params.playUrl || rawPlay && rawPlay[1] || raw.replace(/^play\//, "")).replace(/^.*play\//, "");
        const p = params.play_id || "";
        const user = String(params.userlink || "");
        const t = String(Date.now());
        if (/^https?:\/\/.*\.(?:m3u8|mp4)(?:[?#]|$)/i.test(raw)) return media(raw, {headers});
        if (!v) return {parse: 1, jx: 0, url: raw.startsWith("http") ? raw : absolute(host, raw), header: headers};
        if (!p) {
            const page = absolute(host, v.startsWith("play/") ? v : "play/" + v);
            return {parse: 1, jx: 0, url: page, header: headers};
        }
        const k = hmacSha256Hex(p + ":" + t + ":" + v, v).slice(0, 32);
        const url = `${host}video/play?p=${encodeURIComponent(p)}&v=${encodeURIComponent(v)}&q=1080&s=${encodeURIComponent(t)}&t=${encodeURIComponent(user)}&k=${k}`;
        let body;
        try {
            body = await json(url, {headers});
        } catch (_) {
            return {parse: 1, jx: 0, url: absolute(host, "play/" + v.replace(/^play\//, "")), header: headers};
        }
        const qualities = body && body.data && body.data.quality_urls;
        const result = Array.isArray(qualities) ? qualities[qualities.length - 1] : null;
        if (!result || !result.url) return {parse: 1, jx: 0, url: absolute(host, "play/" + v.replace(/^play\//, "")), header: headers};
        return media(result.url, {headers});
    }
    async function search(keyword) {
        const source = await text(host + "search?q=" + encodeURIComponent(keyword), {headers});
        return {list: parseCards(source, "div.group.relative")};
    }
    return {home, category, detail, search, play};
}

function createNmyswv(options) {
    let host = String(options.url || options.siteUrl || "https://vip.wwgz.cn:5200/").replace(/\/+$/, "") + "/";
    const headers = {"User-Agent": UA, "Referer": host};
    const classes = [["1", "电影"], ["2", "电视剧"], ["3", "综艺"], ["4", "动漫"], ["26", "短剧"]];
    function parseCards(source, selector) {
        const p = query(source, {cards: {
            selector: selector || "ul.resize_list > li,ul[id=data_list] > li", all: true, fields: {
                href: {selector: "a", attribute: "href"}, title: {selector: "a img,a", attribute: "title"},
                name: {selector: "span.sTit"}, pic: {selector: "img", attribute: "data-src"},
                altPic: {selector: "img", attribute: "src"}, remark: {selector: "span.vod_remarks,span.sBottom > span"},
            },
        }});
        return (p.cards || []).map(x => ({
            vod_id: absolute(host, x.href), vod_name: clean(x.title || x.name),
            vod_pic: absolute(host, x.pic || x.altPic), vod_remarks: clean(x.remark),
        })).filter(x => x.vod_id && x.vod_name);
    }
    async function home() {
        const source = await text(host, {headers});
        return {class: classes.map(c => ({type_id: c[0], type_name: c[1]})), list: parseCards(source)};
    }
    async function category(tid, pg, extend) {
        const className = valueOf(extend, "class");
        const year = valueOf(extend, "year");
        const by = valueOf(extend, "by");
        const path = `index.php?m=vod-list-id-${tid}-pg-${pg}-order--by-${encodeURIComponent(by)}-class-${encodeURIComponent(className)}-year-${encodeURIComponent(year)}-letter--area--lang-.html`;
        return {list: parseCards(await text(absolute(host, path), {headers})), page: pg};
    }
    async function detail(id) {
        const url = absolute(host, id);
        const source = await text(url, {headers});
        const p = query(source, {
            title: {selector: "h1.title > a,h1.title"}, picture: {selector: "section.page-hd > a > img", attribute: "src"},
            paragraphs: {selector: "article.detail-con > p", all: true},
            items: {selector: "section.page-bd > div.desc_item", all: true},
            sources: {selector: "div.numList", all: true, fields: {
                title: {selector: "div.id", attribute: "text"}, episodes: {selector: "a", all: true, fields: {
                    name: {}, href: {attribute: "href"},
                }},
            }},
        });
        const items = (p.items || []).join("\n");
        const from = [], plays = [];
        (p.sources || []).forEach((group, index) => {
            if (!group.episodes || !group.episodes.length) return;
            from.push(clean(group.title || "线路" + (index + 1)));
            plays.push(group.episodes.map(e => clean(e.name) + "$" + absolute(host, e.href)).join("#"));
        });
        return {list: [{
            vod_id: url, vod_name: clean(p.title), vod_pic: absolute(host, p.picture),
            vod_content: clean((p.paragraphs || []).join("\n")), vod_actor: metadataValue(items, "主演"),
            vod_director: metadataValue(items, "导演"), vod_year: match(items, /(\d{4})年|(\d{4})/),
            vod_play_from: from.join("$$$"), vod_play_url: plays.join("$$$"),
        }]};
    }
    function decodePacked(value) {
        if (/\.m3u8/i.test(value)) return value;
        if (!value.startsWith("aF")) return value;
        let packed = "";
        for (let i = 0; i < 68 && i < value.length; i += 2) packed += value[i];
        packed += value.slice(67).replace(/oo00o/g, "/").replace(/o000o/g, "+").replace(/O0O0O/g, "=");
        return base64Decode(packed);
    }
    async function play(id) {
        const url = absolute(host, id);
        const source = await text(url, {headers});
        const srcMatch = id.match(/vod-play-id-\d+-src-(\d+)-num-(\d+)/);
        const packed = match(source, /mac_url\s*=\s*['"]([^'"]+)['"]/);
        if (!packed) throw new Error("Nmys playback page returned no mac_url");
        const set = packed.split("$$$")[Math.max(0, Number(srcMatch && srcMatch[1]) - 1)] || packed.split("$$$")[0] || "";
        let encoded = set.split("#")[Math.max(0, Number(srcMatch && srcMatch[2]) - 1)] || set;
        encoded = encoded.split("$").pop();
        const mediaUrl = decodePacked(encoded);
        return media(mediaUrl, {headers});
    }
    async function search(keyword) {
        return {list: parseCards(await text(host + "index.php?m=vod-search&wd=" + encodeURIComponent(keyword), {headers}), "ul[id=data_list] > li")};
    }
    return {home, category, detail, search, play};
}

function createLibvio(options) {
    let host = String(options.url || options.siteUrl || "https://www.libvio.io/").replace(/\/+$/, "") + "/";
    let cookies = String(options.cookie || options.libCk || "");
    const headers = Object.assign({"User-Agent": UA, "Referer": host}, cookies ? {Cookie: cookies} : {});
    const classes = [["电影", "电影"], ["剧集", "剧集"], ["番剧", "番剧"], ["日韩", "日韩"], ["欧美", "欧美"]];
    function cards(source) {
        const p = query(source, {cards: {
            selector: "div.stui-vodlist__box", all: true, fields: {
                href: {selector: "a", attribute: "href"}, name: {selector: "a", attribute: "title"},
                pic: {selector: "a", attribute: "data-original"}, remark: {selector: "a .pic-text"},
            },
        }});
        return (p.cards || []).filter(x => x.href).map(x => ({
            vod_id: absolute(host, x.href), vod_name: clean(x.name), vod_pic: absolute(host, x.pic), vod_remarks: clean(x.remark),
        }));
    }
    async function request(url) {
        let response = await http(url, {headers});
        assertHttp(response, "Libvio " + url);
        let body = String(response.content || "");
        if (/正在验证您的浏览器/.test(body) || /__cdn_pow/.test(body)) {
            const ts = extractVar(body, "TS"), sig = extractVar(body, "SIG"), diff = extractVar(body, "DIFF");
            if (!ts || !sig || !diff) throw new Error("Libvio dynamic browser challenge lacks TS/SIG/DIFF");
            let nonce = "";
            for (let i = 0; i < 100000; i++) {
                if (sha256Hex(sig + i).startsWith(diff)) { nonce = String(i); break; }
            }
            if (!nonce) throw new Error("Libvio dynamic signing could not be solved within the QuickJS work budget");
            cookies = joinCookie(cookies, `__cdn_pow=${ts}_auto_${nonce}_${sig}`);
            headers.Cookie = cookies;
            response = await http(url, {headers});
            assertHttp(response, "Libvio challenge retry");
            body = String(response.content || "");
            if (response.headers && response.headers["set-cookie"]) cookies = joinCookie(cookies, response.headers["set-cookie"]);
        }
        if (/正在验证您的浏览器/.test(body)) throw new Error("Libvio browser challenge retry failed");
        return body;
    }
    async function home() {
        const source = await request(host);
        const nav = query(source, {items: {
            selector: "ul.stui-header__menu li a", all: true, fields: {name: {}, href: {attribute: "href"}},
        }});
        const actual = (nav.items || []).map(x => match(x.href || "", /\/type\/(\d+)/)).filter(Boolean);
        const categories = actual.length ? actual.map((id, i) => ({type_id: id, type_name: clean(nav.items[i].name)})) :
            classes.map((x, i) => ({type_id: String(i + 1), type_name: x[1]}));
        return {class: categories, list: cards(source)};
    }
    async function category(tid, pg, extend) {
        const parts = [tid, "", "", "", "", "", "", "", pg, "", "", ""];
        ["area", "class", "year", "by"].forEach((name, i) => { parts[[1, 2, 3, 4][i]] = valueOf(extend, name); });
        const body = await request(host + "show/" + parts.join("-") + ".html");
        return {list: cards(body), page: pg};
    }
    async function detail(id) {
        const url = absolute(host, id);
        const source = await request(url);
        const p = query(source, {
            picture: {selector: "div.stui-content__thumb a img", attribute: "data-original"},
            title: {selector: "div.stui-content__detail h1"},
            meta: {selector: "span.meta-item", all: true},
            content: {selector: "span.detail-content"},
            panels: {selector: "div.playlist-panel", all: true, fields: {
                title: {selector: "div.panel-head", attribute: "text"},
                sourceName: {attribute: "data-source"},
                episodes: {selector: "a", all: true, fields: {name: {}, href: {attribute: "href"}}},
            }},
            player: {selector: "script", all: true},
        });
        const meta = (p.meta || []).join("\n");
        const names = [], streams = [];
        (p.panels || []).forEach((panel, index) => {
            const entries = (panel.episodes || []).filter(x => x.href).map(x => clean(x.name) + "$" + absolute(host, x.href));
            if (!entries.length) return;
            const name = clean(panel.sourceName || panel.title || "线路" + (index + 1));
            if (/下载/.test(name)) return;
            names.push(name); streams.push(entries.join("#"));
        });
        return {list: [{
            vod_id: url, vod_name: clean(p.title), vod_pic: absolute(host, p.picture),
            type_name: metadataValue(meta, "类型"), vod_area: metadataValue(meta, "地区"),
            vod_year: metadataValue(meta, "年份"), vod_remarks: metadataValue(meta, "更新"),
            vod_actor: metadataValue(meta, "主演"), vod_director: metadataValue(meta, "导演"),
            vod_content: clean(p.content), vod_play_from: names.join("$$$"), vod_play_url: streams.join("$$$"),
        }]};
    }
    async function play(id) {
        if (/\.(?:m3u8|mp4)(?:\?|$)/i.test(id)) return media(id, {headers});
        const source = await request(absolute(host, id));
        const scripts = source.match(/var\s+player_\w*\s*=\s*(\{.*?\})\s*;/s);
        let player = null;
        if (scripts) try { player = JSON.parse(scripts[1]); } catch (e) {}
        let url = player && player.url || firstMatch(source, [
            /["']url["']\s*:\s*["']([^"']+)/i,
            /parseUrl["']?\s*:\s*["']([^"']+)/i,
            /urls\s*:\s*["']([^"']+)/i,
        ]);
        url = decodeJsString(url);
        if (!url) {
            const nested = match(source, /fetch\(['"]([^'"]+)/);
            if (nested) {
                const nestedBody = await request(absolute(host, nested));
                url = match(nestedBody, /(?:https?:)?\/\/[^"' ]+\.(?:m3u8|mp4)[^"' ]*/i);
            }
        }
        if (!url) throw new Error("Libvio episode did not expose a reconstructable player URL");
        return media(absolute(host, url), {headers});
    }
    async function search(keyword) {
        const endpoint = host + "index.php/ajax/suggest?mid=1&wd=" + encodeURIComponent(keyword) + "&limit=10&timestamp=" + Date.now();
        const source = await request(endpoint);
        const body = JSON.parse(source);
        const rows = typeof body.list === "string" ? JSON.parse(body.list) : body.list || [];
        return {list: rows.map(row => ({
            vod_id: host + "detail/" + string(row.id) + ".html", vod_name: clean(row.name || row.vod_name),
            vod_pic: absolute(host, string(row.pic)), vod_remarks: "",
        }))};
    }
    return {home, category, detail, search, play};
}

async function text(url, options) {
    const response = await http(url, options);
    assertHttp(response, "web-classic " + url);
    return String(response.content || "");
}
async function json(url, options) {
    const response = await http(url, options);
    assertHttp(response, "web-classic " + url);
    try { return JSON.parse(String(response.content || "{}")); }
    catch (error) { throw new Error("web-classic invalid JSON from " + url); }
}
async function http(url, options) {
    return compatHttp(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options || {}));
}
function assertHttp(response, label) {
    if (!response || response.error) throw new Error(label + " request failed: " + (response && response.error || "unknown error"));
    const code = Number(response.code || response.status || 0);
    if (code && (code < 200 || code >= 400)) throw new Error(label + " HTTP " + code);
}
function query(html, queries) {
    if (typeof htmlQuery !== "function") throw new Error("web-classic requires global htmlQuery");
    return htmlQuery(String(html || ""), {queries});
}
function objectValue(ext) {
    if (ext == null || ext === "") return {};
    const value = typeof ext === "string" ? JSON.parse(ext) : ext;
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("web-classic ext must be an object");
    return value;
}
function pageNumber(pg) { return Math.max(1, Number(pg) || 1); }
function valueOf(obj, key) { return obj && obj[key] != null ? String(obj[key]) : ""; }
function string(value) { return value == null ? "" : String(value); }
function clean(value) { return string(value).replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim(); }
function absolute(base, path) {
    path = string(path).trim();
    if (!path) return "";
    if (/^https?:\/\//i.test(path)) return path;
    if (path.startsWith("//")) return "https:" + path;
    try { return new URL(path, base).toString(); } catch (error) { return base.replace(/\/?$/, "/") + path.replace(/^\//, ""); }
}
function metadataValue(text, label) {
    const re = new RegExp(label + "\\s*[：:]\\s*([^\\n\\s]+)", "i");
    return match(text, re);
}
function match(text, regex) {
    const m = regex.exec(string(text));
    return m ? String(m[1] || m[2] || "") : "";
}
function firstMatch(text, expressions) {
    for (const regex of expressions) { const value = match(text, regex); if (value) return value; }
    return "";
}
function extractVar(source, name) {
    return decodeJsString(firstMatch(source, [
        new RegExp(`\\b(?:var|let|const)\\s+${name}\\s*=\\s*["']([^"']+)["']`, "i"),
        new RegExp(`["']${name}["']\\s*:\\s*["']([^"']+)["']`, "i"),
    ]));
}
function decodeJsString(value) {
    return string(value).replace(/\\u([0-9a-f]{4})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)))
        .replace(/\\\//g, "/").replace(/\\(['"])/g, "$1");
}
function formDecode(value) {
    const out = {};
    String(value).replace(/^\?/, "").split("&").forEach(pair => {
        const at = pair.indexOf("=");
        const key = at < 0 ? pair : pair.slice(0, at);
        const val = at < 0 ? "" : pair.slice(at + 1);
        if (key) out[decodeURIComponent(key)] = decodeURIComponent(val);
    });
    return out;
}
function joinCookie(a, b) {
    const values = [string(a), string(b)].filter(Boolean).join("; ");
    const out = {};
    values.split(/;\s*/).forEach(part => {
        const i = part.indexOf("=");
        if (i > 0 && !/^(?:path|domain|expires|max-age|secure|httponly|samesite)$/i.test(part.slice(0, i))) out[part.slice(0, i)] = part.slice(i + 1);
    });
    return Object.keys(out).map(k => k + "=" + out[k]).join("; ");
}
function makeUuid() {
    let out = "";
    for (let i = 0; i < 32; i++) out += ((Math.random() * 16) | 0).toString(16);
    return out;
}
function media(url, extra) {
    url = decodeJsString(url);
    if (!url || !/^(?:https?|magnet:)/i.test(url)) throw new Error("web-classic invalid media URL");
    return {parse: 0, jx: 0, url, header: extra && extra.headers || {}};
}

function utf8Bytes(value) {
    const bytes = [];
    const encoded = unescape(encodeURIComponent(String(value)));
    for (let i = 0; i < encoded.length; i++) bytes.push(encoded.charCodeAt(i));
    return bytes;
}
function wordsOf(bytes) {
    const words = [];
    for (let i = 0; i < bytes.length; i++) words[i >>> 2] = (words[i >>> 2] || 0) | bytes[i] << (24 - (i & 3) * 8);
    return words;
}
function bytesHex(words, length) {
    let out = "";
    for (let i = 0; i < length; i++) out += ((words[i >>> 2] >>> (24 - (i & 3) * 8)) & 255).toString(16).padStart(2, "0");
    return out;
}
function rotl(x, n) { return (x << n) | (x >>> (32 - n)); }
function md5Hex(value) {
    const b = utf8Bytes(value), bitLength = b.length * 8;
    b.push(128); while (b.length % 64 !== 56) b.push(0);
    for (let i = 0; i < 8; i++) b.push(Math.floor(bitLength / Math.pow(2, i * 8)) & 255);
    const x = wordsOfLittle(b), state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
    const s = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    const k = [];
    for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000);
    for (let off = 0; off < x.length; off += 16) {
        let a = state[0], bb = state[1], c = state[2], d = state[3];
        for (let i = 0; i < 64; i++) {
            let f, g;
            if (i < 16) { f = (bb & c) | (~bb & d); g = i; }
            else if (i < 32) { f = (d & bb) | (~d & c); g = (5 * i + 1) % 16; }
            else if (i < 48) { f = bb ^ c ^ d; g = (3 * i + 5) % 16; }
            else { f = c ^ (bb | ~d); g = 7 * i % 16; }
            const oldD = d; d = c; c = bb;
            const sum = (a + f + k[i] + x[off + g]) | 0;
            bb = (bb + rotl(sum, s[i])) | 0; a = oldD;
        }
        state[0] = (state[0] + a) | 0; state[1] = (state[1] + bb) | 0;
        state[2] = (state[2] + c) | 0; state[3] = (state[3] + d) | 0;
    }
    let out = "";
    for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 4; j++) out += ((state[i] >>> (j * 8)) & 255).toString(16).padStart(2, "0");
    }
    return out;
}
function wordsOfLittle(bytes) {
    const out = [];
    for (let i = 0; i < bytes.length; i += 4) out[i >>> 2] = (bytes[i] | bytes[i + 1] << 8 | bytes[i + 2] << 16 | bytes[i + 3] << 24);
    return out;
}
function sha1Hex(value) {
    const b = utf8Bytes(value), size = b.length * 8; b.push(128);
    while (b.length % 64 !== 56) b.push(0);
    for (let i = 7; i >= 0; i--) b.push((size / Math.pow(2, i * 8)) & 255);
    const w = new Array(80), h = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
    for (let off = 0; off < b.length; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = b[off + i * 4] << 24 | b[off + i * 4 + 1] << 16 | b[off + i * 4 + 2] << 8 | b[off + i * 4 + 3];
        for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
        let a = h[0], c = h[1], d = h[2], e = h[3], f = h[4];
        for (let i = 0; i < 80; i++) {
            let x, y;
            if (i < 20) { x = (c & d) | (~c & e); y = 0x5a827999; }
            else if (i < 40) { x = c ^ d ^ e; y = 0x6ed9eba1; }
            else if (i < 60) { x = (c & d) | (c & e) | (d & e); y = 0x8f1bbcdc; }
            else { x = c ^ d ^ e; y = 0xca62c1d6; }
            const t = (rotl(a, 5) + x + f + y + w[i]) | 0; f = e; e = d; d = rotl(c, 30); c = a; a = t;
        }
        h[0] = (h[0] + a) | 0; h[1] = (h[1] + c) | 0; h[2] = (h[2] + d) | 0;
        h[3] = (h[3] + e) | 0; h[4] = (h[4] + f) | 0;
    }
    return h.map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
function sha256Bytes(bytes) {
    const input = bytes.slice(), bit = input.length * 8, k = [
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
    ];
    input.push(128); while (input.length % 64 !== 56) input.push(0);
    for (let i = 7; i >= 0; i--) input.push((bit / Math.pow(2, i * 8)) & 255);
    let h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const w = new Array(64);
    for (let off = 0; off < input.length; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = input[off+i*4] << 24 | input[off+i*4+1] << 16 | input[off+i*4+2] << 8 | input[off+i*4+3];
        for (let i = 16; i < 64; i++) {
            const s0 = rotl(w[i-15], 25) ^ rotl(w[i-15], 14) ^ (w[i-15] >>> 3);
            const s1 = rotl(w[i-2], 15) ^ rotl(w[i-2], 13) ^ (w[i-2] >>> 10);
            w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
        }
        let [a,b,c,d,e,f,g,hh] = h;
        for (let i = 0; i < 64; i++) {
            const s1 = rotl(e,26) ^ rotl(e,21) ^ rotl(e,7);
            const ch = (e & f) ^ (~e & g);
            const t1 = (hh + s1 + ch + k[i] + w[i]) | 0;
            const s0 = rotl(a,30) ^ rotl(a,19) ^ rotl(a,10);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const t2 = (s0 + maj) | 0;
            hh=g; g=f; f=e; e=(d+t1)|0; d=c; c=b; b=a; a=(t1+t2)|0;
        }
        h = h.map((x, i) => (x + [a,b,c,d,e,f,g,hh][i]) | 0);
    }
    const bytesOut = [];
    h.forEach(x => { bytesOut.push(x >>> 24, x >>> 16 & 255, x >>> 8 & 255, x & 255); });
    return bytesOut;
}
function sha256Hex(value) {
    return sha256Bytes(utf8Bytes(value)).map(x => x.toString(16).padStart(2, "0")).join("");
}
function hmacSha256Hex(value, key) {
    let kb = utf8Bytes(key);
    if (kb.length > 64) kb = sha256Bytes(kb);
    while (kb.length < 64) kb.push(0);
    const inner = kb.map(x => x ^ 0x36).concat(utf8Bytes(value));
    return sha256Bytes(kb.map(x => x ^ 0x5c).concat(sha256Bytes(inner))).map(x => x.toString(16).padStart(2, "0")).join("");
}
function base64Decode(value) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    value = string(value).replace(/\s/g, "").replace(/-/g, "+").replace(/_/g, "/");
    while (value.length % 4) value += "=";
    const bytes = [];
    for (let i = 0; i < value.length; i += 4) {
        const a = alphabet.indexOf(value[i]), b = alphabet.indexOf(value[i + 1]);
        const c = alphabet.indexOf(value[i + 2]), d = alphabet.indexOf(value[i + 3]);
        bytes.push((a << 2) | (b >>> 4));
        if (c >= 0) bytes.push((b & 15) << 4 | c >>> 2);
        if (d >= 0) bytes.push((c & 3) << 6 | d);
    }
    let out = "", pos = 0;
    while (pos < bytes.length) {
        const c = bytes[pos++];
        if (c < 128) out += String.fromCharCode(c);
        else if (c < 224) out += String.fromCharCode(((c & 31) << 6) | (bytes[pos++] & 63));
        else if (c < 240) out += String.fromCharCode(((c & 15) << 12) | ((bytes[pos++] & 63) << 6) | (bytes[pos++] & 63));
        else {
            const cp = ((c & 7) << 18) | ((bytes[pos++] & 63) << 12) | ((bytes[pos++] & 63) << 6) | (bytes[pos++] & 63);
            out += String.fromCodePoint(cp - 0x10000 >> 10 | 0xd800, cp - 0x10000 & 1023 | 0xdc00);
        }
    }
    return out;
}

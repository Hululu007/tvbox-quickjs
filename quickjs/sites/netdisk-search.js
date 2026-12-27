import createAliSpider from "./netdisk-ali.js";
import createBaiduSpider from "./netdisk-baidu.js";
import createQuarkSpider from "./netdisk-quark-uc.js";
import {compatHttp, compatJson} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const TIMEOUT = 12000;
const PROVIDERS = {
    BDY: "百度网盘",
    QUARK: "夸克网盘",
    UC: "UC网盘",
};
const WOGG_HOSTS = [
    "http://woggpan.888484.xyz/",
    "https://wogg.xxooo.cf/",
    "http://woggpan.333232.xyz/",
    "http://www.wogg.net/",
    "https://www.muou.site/",
    "http://xiaocge.fun/",
    "http://2xiaopan.fun/",
];

export default function createSpider(site) {
    let settings = {};
    let key = "";
    let provider = "";

    function init(ext) {
        settings = parseExt(ext == null || ext === "" ? site && site.ext : ext);
        key = String(settings.key || settings.adapter || site && site.key || "").toLowerCase();
        provider = selectProvider(key, settings);
        if (!["wogg", "esou-baidu", "esou-quark", "esou-uc", "push-agent"].includes(key)) {
            throw new Error(`netdisk-search 不支持 Site.key: ${key}`);
        }
    }

    async function home() {
        ensure();
        return {
            class: [{type_id: "search", type_name: labelForKey()}],
            list: [],
            filters: {},
        };
    }

    async function homeVod() {
        ensure();
        return {list: []};
    }

    async function category() {
        ensure();
        return {list: [], page: 1, pagecount: 1};
    }

    async function search(keyword, quick, pg) {
        ensure();
        const word = String(keyword || "").trim();
        const page = pageNumber(pg);
        if (!word) return {list: []};
        if (key === "push-agent") {
            return {list: isPushId(word) ? [directCard(word)] : []};
        }
        if (key === "wogg") return woggSearch(word, page, settings);
        return esouSearch(word, provider, page);
    }

    async function detail(id) {
        ensure();
        const value = stripPlayPrefix(firstId(id));
        if (!value) return {list: []};
        if (key === "push-agent" || isShareId(value)) return directDetail(value);
        const host = originOf(value);
        const html = await text(value, {headers: headersFor(host, value)});
        const links = extractShareLinks(html);
        const title = clean(firstMatch(html, [
            /<h1[^>]*>([\s\S]*?)<\/h1>/i,
            /<h3[^>]*>\s*<a[^>]*title=["']([^"']+)["']/i,
            /<img[^>]*(?:alt|title)=["']([^"']+)["']/i,
            /<title[^>]*>([\s\S]*?)<\/title>/i,
        ])) || value;
        return detailResult(value, title, "", links);
    }

    async function play(flag, id) {
        ensure();
        const value = stripPlayPrefix(firstId(id));
        if (!value) throw new Error("netdisk-search: 播放 ID 为空");
        const providerModule = providerForShare(value);
        if (!providerModule) return {parse: 0, jx: 0, url: "push://" + value, header: {}};
        const spider = providerModule.factory({key: providerModule.key, ext: settings});
        await spider.init(settings);
        const result = await spider.detail(value);
        const vod = result && result.list && result.list[0];
        if (!vod || !vod.vod_play_url) {
            throw new Error("网盘分享中没有可播放的视频");
        }
        const from = String(vod.vod_play_from || providerModule.label).split("$$$")[0];
        const episode = String(vod.vod_play_url).split("$$$")[0].split("#")[0];
        const separator = episode.indexOf("$");
        const playbackId = separator < 0 ? episode : episode.slice(separator + 1);
        return spider.play(from, playbackId, []);
    }

    function providerForShare(value) {
        const url = String(value || "");
        if (/(?:aliyundrive\.com|alipan\.com)\/s\//i.test(url)) {
            return {factory: createAliSpider, key: "ali", label: "阿里云盘"};
        }
        if (/(?:quark\.cn)\/s\//i.test(url)) {
            return {factory: createQuarkSpider, key: "quark", label: "夸克网盘"};
        }
        if (/(?:uc\.cn)\/s\//i.test(url)) {
            return {factory: createQuarkSpider, key: "uc", label: "UC网盘"};
        }
        if (/(?:baidu|pan\.baidu\.com)\/s\//i.test(url) || /bdlink=/i.test(url)) {
            return {factory: createBaiduSpider, key: "baidu", label: "百度网盘"};
        }
        return null;
    }

    function ensure() {
        if (!key) throw new Error("netdisk-search: createSpider.init 尚未调用");
    }

    function labelForKey() {
        if (key === "wogg") return "玩偶网盘";
        if (key === "push-agent") return "网盘推送";
        return PROVIDERS[provider] || "爱搜";
    }

    return {init, home, homeVod, category, detail, search, play};
}

async function esouSearch(keyword, provider, pg) {
    const esouUrl = "https://www.esoua.com/search?q=" + encodeURIComponent(keyword) +
        "&format=video&type=" + encodeURIComponent(provider) + "&page=" + pg;
    try {
        const html = await text(esouUrl, {headers: headersFor("https://www.esoua.com/", esouUrl)});
        const direct = extractShareRows(html, provider);
        if (direct.length) return {list: direct};
        const cards = parseEsouCards(html, esouUrl, provider);
        if (cards.length) return {list: cards};
    } catch (_) {
        // The public page has changed to a client-rendered app on some mirrors.
    }
    return melostSearch(keyword, provider, pg);
}

async function melostSearch(keyword, provider, pg) {
    const body = JSON.stringify({
        page: pg, q: keyword, user: "", exact: true, distinct: true,
        format: [".mp4", ".mkv", ".flv", ".rmvb", ".wmv", ".mov", ".m3u8", ".avi", ".mpg", ".mpeg"],
        share_time: "", order: "create_desc", size: 15, type: provider,
        exclude_user: [], adv_params: {wechat_pwd: "", platform: "pc"},
    });
    const result = await json("https://www.melost.cn/v1/search/disk", {
        method: "POST", data: body,
        headers: {
            "User-Agent": UA,
            "Content-Type": "application/json",
            "Origin": "https://www.melost.cn",
            "Referer": "https://www.melost.cn/film/" + encodeURIComponent(keyword),
        },
    });
    const rows = result && result.data && Array.isArray(result.data.list) ? result.data.list : [];
    return {list: rows.map(row => {
        const link = String(row.link || "").trim();
        const actualProvider = providerFromUrl(link) || provider;
        return {
            vod_id: link,
            vod_name: clean(row.disk_name || keyword),
            vod_pic: providerImage(actualProvider),
            vod_remarks: [PROVIDERS[actualProvider] || actualProvider, clean(row.shared_time)].filter(Boolean).join(" · "),
            vod_content: clean(row.files || row.disk_name),
        };
    }).filter(row => isPushId(row.vod_id))};
}

async function woggSearch(keyword, pg, options) {
    const configured = String(options && (options.url || options.host || options.siteUrl) || "");
    const hosts = [configured ? ensureSlash(configured) : "", ...WOGG_HOSTS].filter(Boolean);
    let tried = 0;
    for (const host of unique(hosts.filter(Boolean))) {
        if (tried++ >= 5) break;
        try {
            const url = ensureSlash(host) + "vodsearch/-------------.html?wd=" + encodeURIComponent(keyword) + (pg > 1 ? "&page=" + pg : "");
            const html = await text(url, {headers: headersFor(host, url)});
            const rows = parseWoggCards(html, host);
            if (rows.length) return {list: rows};
        } catch (_) {
            try {
                const url = ensureSlash(host) + "index.php/vod/search.html?wd=" + encodeURIComponent(keyword);
                const html = await text(url, {headers: headersFor(host, url)});
                const rows = parseWoggCards(html, host);
                if (rows.length) return {list: rows};
            } catch (_) {}
        }
    }
    return melostSearch(keyword, "QUARK", pg);
}

function parseWoggCards(html, base) {
    const rows = [];
    const blocks = html.match(/<div[^>]+class=["'][^"']*\bmodule-search-item\b[^"']*["'][^>]*>[\s\S]*?(?=<div[^>]+class=["'][^"']*\bmodule-search-item\b|$)/gi) || [];
    for (const block of blocks) {
        let href = attribute(block, /<h3[^>]*>[\s\S]*?<a[^>]+\bhref=["']([^"']+)["']/i);
        if (!href) href = attribute(block, /<a[^>]+\bhref=["']([^"']*vod\/detail[^"']*|[^"']*voddetail[^"']+)["']/i);
        if (!href) continue;
        const name = clean(
            attribute(block, /<h3[^>]*>[\s\S]*?<a[^>]+title=["']([^"']+)["']/i) ||
            firstMatch(block, [/<h3[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i])
        );
        if (!name) continue;
        rows.push({
            vod_id: absolute(base, href),
            vod_name: name,
            vod_pic: absolute(base, attribute(block, /<img[^>]+(?:data-src|src)=["']([^"']+)["']/i)),
            vod_remarks: clean(attribute(block, /<a[^>]+class=["'][^"']*video-serial[^"']*["'][^>]*>([\s\S]*?)<\/a>/i)),
        });
    }
    return uniqueCards(rows);
}

function parseEsouCards(html, base, provider) {
    const rows = [];
    const blocks = html.match(/<[^>]+class=["'][^"']*semi-space-medium-vertical[^"']*["'][^>]*>[\s\S]*?(?=<[^>]+class=["'][^"']*semi-space-medium-vertical|$)/gi) || [];
    for (const block of blocks) {
        const href = attribute(block, /<a[^>]+\bhref=["']([^"']+)["']/i);
        const name = clean(attribute(block, /<a[^>]+title=["']([^"']+)["']/i) ||
            firstMatch(block, [/<a[^>]*>([\s\S]*?)<\/a>/i]));
        if (!href || !name || name.toLowerCase().endsWith(".txt")) continue;
        rows.push({
            vod_id: absolute(base, href),
            vod_name: name,
            vod_pic: providerImage(provider),
            vod_remarks: PROVIDERS[provider] || provider,
        });
    }
    return uniqueCards(rows);
}

function directCard(link) {
    const value = stripPlayPrefix(link);
    const provider = providerFromUrl(value);
    return {
        vod_id: value,
        vod_name: shareName(value),
        vod_pic: providerImage(provider),
        vod_remarks: PROVIDERS[provider] || "网盘推送",
        vod_content: value,
    };
}

function directDetail(link) {
    const card = directCard(link);
    return detailResult(card.vod_id, card.vod_name, card.vod_pic, [card.vod_id], card.vod_remarks);
}

function detailResult(id, name, pic, links, remark) {
    const shareLinks = unique((links || []).filter(isPushId));
    if (!shareLinks.length && isShareId(id)) shareLinks.push(String(id || ""));
    const episodes = shareLinks.map((link, i) =>
        (shareLinks.length === 1 ? name || "网盘资源" : `${name || "网盘资源"} ${i + 1}`) + "$" + link
    ).join("#");
    return {list: [{
        vod_id: String(id || ""),
        vod_name: clean(name) || "网盘资源",
        vod_pic: String(pic || providerImage(providerFromUrl(shareLinks[0]))),
        vod_remarks: String(remark || "网盘推送"),
        vod_content: shareLinks.join("\n"),
        vod_play_from: "网盘推送",
        vod_play_url: episodes,
    }]};
}

function extractShareRows(html, provider) {
    return unique(extractShareLinks(html))
        .map(link => provider === providerFromUrl(link) || !providerFromUrl(link) ?
            directCard(link) : null)
        .filter(Boolean);
}

function extractShareLinks(html) {
    const source = decodeEntities(String(html || "")).replace(/\\\//g, "/");
    const pattern = /https?:\/\/(?:pan\.quark\.cn|pan\.baidu\.com|drive\.uc\.cn|www\.alipan\.com|www\.aliyundrive\.com)\/[^\s"'<>\\)]+/gi;
    const magnet = /magnet:\?xt=urn:[^\s"'<>\\)]+/gi;
    return unique((source.match(pattern) || []).concat(source.match(magnet) || [])
        .map(value => value.replace(/[&],?$/, "")));
}

function selectProvider(key, options) {
    const raw = String(options.provider || options.type || options.cloud || "").toUpperCase();
    if (raw.includes("QUARK") || key === "esou-quark") return "QUARK";
    if (raw.includes("BAIDU") || raw === "BDY" || key === "esou-baidu") return "BDY";
    if (raw === "UC" || key === "esou-uc") return "UC";
    return key === "wogg" ? "QUARK" : "";
}

function providerFromUrl(value) {
    value = String(value || "").toLowerCase();
    if (value.includes("quark")) return "QUARK";
    if (value.includes("baidu")) return "BDY";
    if (value.includes("drive.uc") || value.includes("uc.cn")) return "UC";
    if (value.includes("alipan") || value.includes("aliyundrive")) return "ALI";
    if (value.startsWith("magnet:") || value.startsWith("cili://")) return "MAGNET";
    if (/^https?:/.test(value)) return "HTTP";
    return "";
}

function providerImage(provider) {
    if (provider === "QUARK") return "https://pan.quark.cn/favicon.ico";
    if (provider === "BDY") return "https://pan.baidu.com/favicon.ico";
    if (provider === "UC") return "https://drive.uc.cn/favicon.ico";
    return "";
}

function isPushId(value) {
    value = stripPlayPrefix(String(value || "").trim());
    return /^(?:https?:\/\/|magnet:\?|cili:\/\/|file:\/\/)/i.test(value);
}

function isShareId(value) {
    value = stripPlayPrefix(String(value || "").trim()).toLowerCase();
    return /^(?:magnet:\?|cili:\/\/|file:\/\/)/i.test(value) ||
        /https?:\/\/(?:[^/]+\.)?(?:pan\.quark\.cn|pan\.baidu\.com|drive\.uc\.cn|alipan\.com|aliyundrive\.com)\//i.test(value);
}

function stripPlayPrefix(value) {
    return String(value || "").trim().replace(/^push:\/\//i, "");
}

function shareName(value) {
    try {
        const path = String(value).match(/\/s\/([^/?#]+)/i);
        return path ? "分享 " + path[1] : String(value).slice(0, 80);
    } catch (_) {
        return "网盘资源";
    }
}

function firstId(id) {
    return Array.isArray(id) ? String(id[0] || "") : String(id || "").split("$$$")[0];
}

function parseExt(ext) {
    if (ext == null || ext === "") return {};
    if (typeof ext === "string") {
        if (/^https?:\/\//i.test(ext.trim())) return {url: ext.trim()};
        const value = JSON.parse(ext);
        if (value && typeof value === "object" && !Array.isArray(value)) return value;
        throw new Error("netdisk-search: ext 必须是 JSON 对象或 URL");
    }
    if (typeof ext !== "object" || Array.isArray(ext)) throw new Error("netdisk-search: ext 格式错误");
    return ext;
}

function headersFor(base, referer) {
    return {"User-Agent": UA, Referer: String(referer || base || ""), Accept: "*/*"};
}

async function text(url, options) {
    const response = await compatHttp(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options || {}));
    assertHttp(response, url);
    return String(response.content || "");
}

async function json(url, options) {
    const source = await text(url, options);
    try { return JSON.parse(source); }
    catch (_) { throw new Error(url + " 返回了非 JSON 内容"); }
}

function assertHttp(response, label) {
    if (!response || response.error) throw new Error(label + " 请求失败: " + (response && response.error || "unknown"));
    const code = Number(response.code || response.status || 0);
    if (code && (code < 200 || code >= 400)) throw new Error(label + " HTTP " + code);
}

function firstMatch(text, expressions) {
    for (const regex of expressions) {
        const match = regex.exec(String(text || ""));
        if (match) return match[1] || match[2] || "";
    }
    return "";
}

function attribute(text, regex) {
    const match = regex.exec(String(text || ""));
    return decodeEntities(match ? match[1] || "" : "");
}

function decodeEntities(value) {
    return String(value || "")
        .replace(/&amp;/gi, "&").replace(/&quot;/gi, "\"").replace(/&#39;|&apos;/gi, "'")
        .replace(/&nbsp;/gi, " ").replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
        .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function clean(value) {
    return decodeEntities(String(value || "")).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

function absolute(base, value) {
    value = decodeEntities(String(value || "").trim());
    if (!value) return "";
    if (/^(?:https?:|magnet:|file:|cili:)/i.test(value)) return value;
    if (value.startsWith("//")) return "http:" + value;
    try { return new URL(value, base).toString(); }
    catch (_) { return ensureSlash(base) + value.replace(/^\//, ""); }
}

function ensureSlash(value) {
    return String(value || "").replace(/\/+$/, "") + "/";
}

function originOf(value) {
    const match = String(value || "").match(/^https?:\/\/[^/]+/i);
    return match ? match[0] + "/" : String(value || "");
}

function pageNumber(value) {
    return Math.max(1, Number(value) || 1);
}

function unique(values) {
    const seen = {};
    return (values || []).filter(value => {
        const key = String(value || "");
        if (!key || seen[key]) return false;
        seen[key] = true;
        return true;
    });
}

function uniqueCards(rows) {
    const seen = {};
    return (rows || []).filter(row => {
        const id = String(row && row.vod_id || "");
        if (!id || seen[id]) return false;
        seen[id] = true;
        return true;
    });
}


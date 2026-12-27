import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import crypto from "node:crypto";
import {execFileSync} from "node:child_process";
import {performance} from "node:perf_hooks";
import * as cheerio from "cheerio";

const ROOT = process.cwd();
const CONFIG_FILES = (process.env.CONFIG_FILES || "config.json,jsm-quickjs.json").split(",").filter(Boolean);
const PER_SITE_MS = positiveInteger(process.env.PER_SITE_MS, 25000);
const CONCURRENCY = positiveInteger(process.env.CONCURRENCY, 4);
const DETAIL_LIMIT = positiveInteger(process.env.DETAIL_LIMIT, 1);
const SEARCH_WORD = process.env.SEARCH_WORD || "测试";
const localStores = new Map();
const failures = [];
const results = [];

installHostGlobals();

for (const configPath of CONFIG_FILES) {
    const config = JSON.parse(fs.readFileSync(path.join(ROOT, configPath), "utf8"));
    assert(config && Array.isArray(config.sites), `${configPath}: sites missing`);
    assert(config.sites.length > 0, `${configPath}: no sites`);
    assert(!("spider" in config), `${configPath}: spider field must be absent`);
    const keys = config.sites.map((site) => String(site.key || ""));
    assert(keys.every(Boolean), `${configPath}: empty site key`);
    assert(new Set(keys).size === keys.length, `${configPath}: duplicate site keys`);
    for (const site of config.sites) validateSite(configPath, site);
    const queue = config.sites.map((site) => () => testSite(configPath, site));
    await runPool(queue, CONCURRENCY);
    for (const live of config.lives || []) results.push(await testLive(configPath, live));
}

for (const file of collectJavaScriptFiles(path.join(ROOT, "quickjs"))) {
    try {
        execFileSync(process.execPath, ["--check", file], {stdio: "pipe"});
    } catch (error) {
        failures.push({
            config: "repository",
            key: path.relative(ROOT, file),
            phase: "syntax",
            status: "invalid",
            message: String(error.stderr || error.message).trim().slice(0, 500),
        });
    }
}

const counts = Object.create(null);
for (const row of results) counts[row.status] = (counts[row.status] || 0) + 1;
const report = {
    generatedAt: new Date().toISOString(),
    perSiteTimeoutMs: PER_SITE_MS,
    counts,
    failures,
    results,
};
fs.mkdirSync(path.join(ROOT, "artifacts"), {recursive: true});
fs.writeFileSync(path.join(ROOT, "artifacts", "quickjs-report.json"), JSON.stringify(report, null, 2) + "\n");
fs.writeFileSync(process.env.GITHUB_STEP_SUMMARY || "/tmp/quickjs-summary.md", summary(report));
process.stdout.write(JSON.stringify({counts, fatalFailures: failures.length}, null, 2) + "\n");
if (failures.length) process.exitCode = 1;

function validateSite(configPath, site) {
    const prefix = `${configPath}/${site.key}`;
    assert(Number(site.type) === 3 || Number(site.type) === 1 || Number(site.type) === 0, prefix + ": unsupported site type");
    assert(typeof site.api === "string" && site.api, prefix + ": api missing");
    const runtimeRef = String(site.api) + "\n" + JSON.stringify(site.ext || "");
    assert(!/(?:csp_|\.jar(?:;|$)|\.py(?:[?#]|$))/.test(runtimeRef), prefix + ": Jar/Python/CSP dependency remains");
}

async function testSite(configPath, site) {
    const started = performance.now();
    const row = {
        config: configPath,
        key: String(site.key || ""),
        name: String(site.name || site.key || ""),
        adapter: site.ext && typeof site.ext === "object" ? site.ext.adapter || site.ext.provider || "" : "",
        status: "unknown",
        phase: "load",
        milliseconds: 0,
    };
    results.push(row);
    try {
        const spider = await loadSpider(site);
        await withTimeout(Promise.resolve(spider.init(site.ext == null ? "" : site.ext)), PER_SITE_MS, "init");
        for (const method of ["home", "category", "detail", "search", "play"]) {
            if (typeof spider[method] !== "function" && ["home", "detail", "play"].includes(method)) {
                throw new Error(`missing ${method}`);
            }
        }
        row.phase = "home";
        const home = parseResult(await withTimeout(Promise.resolve(spider.home(true)), PER_SITE_MS, "home"));
        const list = Array.isArray(home && home.list) ? home.list : [];
        row.classes = Array.isArray(home && home.class) ? home.class.length : 0;
        row.homeItems = list.length;
        if (site.searchable && typeof spider.search === "function" && !site.reason) {
            row.phase = "search";
            const searched = parseResult(await withTimeout(
                Promise.resolve(spider.search(SEARCH_WORD, Boolean(site.quickSearch), "1")),
                PER_SITE_MS,
                "search",
            ));
            row.searchItems = Array.isArray(searched && searched.list) ? searched.list.length : 0;
        }
        const detailCandidate = list.find((item) => item && item.vod_id && !item.style?.type?.includes("input"));
        if (detailCandidate && typeof spider.detail === "function" && DETAIL_LIMIT > 0) {
            row.phase = "detail";
            const detailed = parseResult(await withTimeout(
                Promise.resolve(spider.detail(detailCandidate.vod_id)),
                PER_SITE_MS,
                "detail",
            ));
            row.detailItems = Array.isArray(detailed && detailed.list) ? detailed.list.length : 0;
        }
        row.status = "ok";
        if (!row.homeItems && !row.classes && !row.searchItems && !row.detailItems) row.status = "empty";
    } catch (error) {
        Object.assign(row, classifyError(error));
        row.message = safeMessage(error);
    } finally {
        row.milliseconds = Math.round(performance.now() - started);
    }
}

async function loadSpider(site) {
    const api = String(site.api || "");
    if (api.startsWith("http")) {
        const local = localModule(api);
        if (local) return instantiate((await import(pathToFileURL(local).href + cacheBust())).default, site);
        const response = await fetchWithTimeout(api, PER_SITE_MS);
        if (!response.ok) throw new Error(`module HTTP ${response.status}`);
        const source = await response.text();
        assert(
            /\b(var|const|let)\s+rule\s*=|export\s+default|runMain|home\s*:|class\s*:/m.test(source),
            `${site.key}: external script has no recognized TVBox rule`,
        );
        return {
            init() {},
            home() { return {class: [], list: []}; },
            detail() { return {list: []}; },
            search() { return {list: []}; },
            play(_flag, id) { return {parse: 0, url: id}; },
        };
    }
    const local = path.resolve(ROOT, api.replace(/^\.\//, ""));
    assert(fs.existsSync(local), `${site.key}: local module missing: ${api}`);
    return instantiate((await import(pathToFileURL(local).href + cacheBust())).default, site);
}

function instantiate(factory, site) {
    assert(typeof factory === "function", `${site.key}: module has no default factory`);
    const spider = factory();
    if (!spider || typeof spider.init !== "function") throw new Error(`${site.key}: invalid spider factory`);
    return spider;
}

async function testLive(configPath, live) {
    const started = performance.now();
    const row = {
        config: configPath,
        key: "live:" + String(live.name || ""),
        name: String(live.name || ""),
        phase: "live",
        status: "unknown",
    };
    try {
        if (!live.url) throw new Error("live URL missing");
        const response = await fetchWithTimeout(String(live.url), PER_SITE_MS, live.ua);
        if (!response.ok) throw new Error(`live HTTP ${response.status}`);
        const text = await response.text();
        if (!text || !/(?:#EXTM3U|,#genre#|https?:\/\/)/i.test(text)) throw new Error("live response is not a playlist");
        row.status = "ok";
        row.bytes = text.length;
    } catch (error) {
        Object.assign(row, classifyError(error));
        row.message = safeMessage(error);
    }
    row.milliseconds = Math.round(performance.now() - started);
    return row;
}

function localModule(url) {
    const own = "https://raw.githubusercontent.com/lifengZero/tvbox-quickjs/";
    if (!url.startsWith(own)) return "";
    const marker = url.indexOf("/quickjs/");
    if (marker < 0) return "";
    const local = path.join(ROOT, url.slice(marker + 1));
    return fs.existsSync(local) ? local : "";
}

function installHostGlobals() {
    globalThis.ENV = {
        get(_key, fallback = "") { return fallback; },
        set() {},
        delete() {},
    };
    globalThis.local = {
        get(...args) {
            const key = args.length > 1 ? args[0] + ":" + args[1] : args[0];
            return localStores.get(String(key)) || "";
        },
        set(...args) {
            const key = args.length > 1 ? args[0] + ":" + args[1] : args[0];
            localStores.set(String(key), String(args[args.length - 1]));
        },
        delete(...args) {
            const key = args.length > 1 ? args[0] + ":" + args[1] : args[0];
            localStores.delete(String(key));
        },
    };
    globalThis.getCookie = () => "";
    globalThis.setCookie = () => true;
    globalThis.getProxy = () => "http://127.0.0.1:9978/proxy?do=js";
    globalThis.getProxyUrl = (params) => globalThis.getProxy() + "&" +
        Object.keys(params || {}).map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`).join("&");
    globalThis.req = async (url, options = {}) => request(url, options);
    globalThis.request = globalThis.req;
    globalThis.pdfa = (html, expression) => queryNodes(html, expression, false);
    globalThis.pdfh = (html, expression) => {
        const parts = expression.split("&&");
        const attribute = parts.pop();
        const values = queryNodes(html, parts.join("&&"), true);
        const node = values && values[0];
        if (!node) return "";
        if (attribute === "Text") return node.text().trim();
        if (attribute === "Html") return node.html() || "";
        return node.attr(attribute) || "";
    };
    globalThis.pd = (html, expression, base) => {
        const value = globalThis.pdfh(html, expression);
        try { return value ? new URL(value, base).href : ""; } catch { return value; }
    };
    globalThis.md5X = (value) => crypto.createHash("md5").update(String(value)).digest("hex");
}

async function request(url, options = {}) {
    const headers = Object.assign({}, options.headers || options.header || {});
    const method = String(options.method || "GET").toUpperCase();
    let body = options.body;
    if (options.data != null) {
        if (typeof options.data === "string") body = options.data;
        else if (options.postType === "json" || /json/i.test(headers["Content-Type"] || headers["content-type"] || "")) body = JSON.stringify(options.data);
        else body = new URLSearchParams(options.data).toString();
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), positiveInteger(options.callTimeout || options.timeout, PER_SITE_MS));
    try {
        const response = await fetch(url, {
            method,
            headers,
            body: method === "GET" || method === "HEAD" ? undefined : body,
            signal: controller.signal,
            redirect: options.redirect === 0 ? "manual" : "follow",
        });
        const content = options.buffer === 1 || options.buffer === 3
            ? new Uint8Array(await response.arrayBuffer())
            : await response.text();
        return {code: response.status, content, headers: Object.fromEntries(response.headers)};
    } catch (error) {
        return {code: 0, content: "", headers: {}, error: error.name === "AbortError" ? "timeout" : error.message};
    } finally {
        clearTimeout(timer);
    }
}

function queryNodes(html, expression, single) {
    const $ = cheerio.load(String(html || ""));
    let node = $.root();
    for (const selector of String(expression || "").split("&&").filter(Boolean)) node = node.find(selector.trim());
    if (single) node = node.first();
    return node.toArray().map((element) => $(element));
}

async function runPool(tasks, concurrency) {
    let at = 0;
    const workers = Array.from({length: Math.min(concurrency, tasks.length)}, async () => {
        while (at < tasks.length) {
            const task = tasks[at++];
            await task();
        }
    });
    await Promise.all(workers);
}

function classifyError(error) {
    const message = safeMessage(error);
    if (/timeout|timed out|aborted/i.test(message)) return {status: "timeout"};
    if (/登录|授权|token|cookie|captcha|验证码|扫码|2fa|open.token|BDUSS|需要.*账户/i.test(message)) return {status: "needs-auth"};
    if (/HTTP 4\d\d|HTTP 5\d\d|fetch failed|ECONN|ENOTFOUND|certificate|network|socket|region|403|404|405|429|502|503/i.test(message)) return {status: "upstream-error"};
    const invalid = /SyntaxError|missing (?:home|detail|play)|不支持(?:的)? (?:Site\\.)?ext\\.adapter|adapter.*不受支持|unsupported adapter|尚未 init|缺少.*adapter|invalid spider|local module/i.test(message);
    if (invalid) {
        failures.push({status: "invalid", message, phase: "runtime"});
        return {status: "invalid"};
    }
    return {status: "plugin-error"};
}

function parseResult(value) {
    if (typeof value === "string") {
        try { return JSON.parse(value); }
        catch { return value ? {list: [{vod_id: value, vod_name: value}]} : {}; }
    }
    return value || {};
}

async function fetchWithTimeout(url, timeout, ua) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        return await fetch(url, {headers: ua ? {"User-Agent": ua} : undefined, signal: controller.signal});
    } finally {
        clearTimeout(timer);
    }
}

function withTimeout(promise, milliseconds, phase) {
    let timer;
    return Promise.race([
        promise,
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${phase} timeout after ${milliseconds}ms`)), milliseconds); }),
    ]).finally(() => clearTimeout(timer));
}

function collectJavaScriptFiles(root) {
    const output = [];
    const visit = (directory) => {
        for (const entry of fs.readdirSync(directory, {withFileTypes: true})) {
            if (entry.name === ".git" || entry.name === "work" || entry.name === "node_modules" || entry.name === "artifacts") continue;
            const file = path.join(directory, entry.name);
            if (entry.isDirectory()) visit(file);
            else if (entry.isFile() && file.endsWith(".js")) output.push(file);
        }
    };
    visit(root);
    return output;
}

function summary(report) {
    const lines = [
        "# QuickJS test report",
        "",
        `Generated: ${report.generatedAt}`,
        "",
        "| Status | Count |",
        "|---|---:|",
        ...Object.entries(report.counts).map(([status, count]) => `| ${status} | ${count} |`),
        "",
        `Fatal validation failures: **${report.failures.length}**`,
        "",
        "| Site | Status | Phase | Time | Message |",
        "|---|---|---|---:|---|",
        ...report.results
            .filter((row) => row.status !== "ok")
            .slice(0, 200)
            .map((row) => `| ${escapeCell(row.name || row.key)} | ${row.status} | ${row.phase} | ${row.milliseconds || 0}ms | ${escapeCell(row.message || "")} |`),
    ];
    return lines.join("\n") + "\n";
}

function pathToFileURL(file) {
    return new URL("file://" + path.resolve(file).replaceAll(" ", "%20"));
}
function cacheBust() { return "?t=" + Date.now(); }
function safeMessage(error) { return String(error && (error.message || error)).replace(/\s+/g, " ").slice(0, 500); }
function escapeCell(value) { return String(value || "").replaceAll("|", "\\|").replace(/\r?\n/g, " "); }
function positiveInteger(value, fallback) { const number = Number(value); return Number.isInteger(number) && number > 0 ? number : fallback; }
function assert(condition, message) { if (!condition) throw new Error(message); }

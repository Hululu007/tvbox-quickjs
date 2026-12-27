export async function compatHttp(url, options) {
    const opts = Object.assign({}, options || {});
    if (typeof net !== "undefined" && net && typeof net.http === "function") {
        return net.http(url, opts);
    }
    const request = findRequestFunction();
    if (!request) throw new Error("QuickJS 运行时缺少 net.http/req/request/fetch 网络接口");
    const method = String(opts.method || "GET").toUpperCase();
    const body = requestBody(opts);
    const headers = Object.assign({}, opts.headers || {});
    if (body && method !== "GET" && method !== "HEAD" &&
        !Object.keys(headers).some((key) => key.toLowerCase() === "content-type")) {
        headers["Content-Type"] = opts.postType === "json"
            ? "application/json"
            : "application/x-www-form-urlencoded; charset=UTF-8";
    }
    const requestOptions = Object.assign({}, opts, {
        method,
        headers,
        data: body,
        body,
        postType: opts.postType || (opts.data && typeof opts.data === "object" ? "form" : undefined),
    });
    const value = request(url, requestOptions);
    return normalizeResponse(await value);
}

export async function compatJson(url, options) {
    const response = await compatHttp(url, options);
    if (response.error) throw new Error(response.error);
    const code = Number(response.code || 200);
    if (code < 200 || code >= 400) throw new Error("HTTP " + code);
    if (response.content != null && typeof response.content === "object" && !(response.content instanceof ArrayBuffer)) {
        return response.content;
    }
    const text = decodeContent(response.content);
    try { return JSON.parse(text); }
    catch (_) { throw new Error("接口返回的不是 JSON: " + url); }
}

export function compatGetCookie(url) {
    if (typeof net !== "undefined" && net && typeof net.getCookie === "function") {
        return String(net.getCookie(url) || "");
    }
    const getter = globalThis.getCookie;
    if (typeof getter === "function") return String(getter(url) || "");
    return "";
}

export function compatSetCookie(url, cookie) {
    if (typeof net !== "undefined" && net && typeof net.setCookie === "function") {
        return net.setCookie(url, cookie);
    }
    const setter = globalThis.setCookie;
    return typeof setter === "function" ? setter(url, cookie) : false;
}

export async function compatSleep(milliseconds) {
    if (typeof net !== "undefined" && net && typeof net.sleep === "function") {
        return net.sleep(milliseconds);
    }
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function findRequestFunction() {
    if (typeof globalThis.req === "function") return globalThis.req;
    if (typeof globalThis.request === "function") return globalThis.request;
    if (typeof globalThis.fetch === "function") return async (url, options) => {
        const response = await globalThis.fetch(url, {
            method: options.method,
            headers: options.headers,
            body: options.body,
        });
        return {code: response.status, headers: response.headers, content: await response.text()};
    };
    return null;
}

function requestBody(options) {
    if (options.body != null) return options.body;
    if (options.data == null) return "";
    if (typeof options.data === "string") return options.data;
    if (options.postType === "json") return JSON.stringify(options.data);
    const parts = [];
    for (const key of Object.keys(options.data)) {
        parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(options.data[key])));
    }
    return parts.join("&");
}

function normalizeResponse(value) {
    if (typeof value === "string") return {code: 200, content: value, headers: {}};
    if (value instanceof ArrayBuffer) return {code: 200, content: decodeContent(value), headers: {}};
    if (!value || typeof value !== "object") throw new Error("网络请求返回格式无效");
    if (value.content != null || value.body != null) {
        return {
            code: Number(value.code || value.status || value.statusCode || 200),
            content: value.content != null ? value.content : value.body,
            headers: value.headers || {},
            error: value.error || "",
        };
    }
    if (value.data != null) {
        return {code: Number(value.code || value.status || 200), content: value.data, headers: value.headers || {}};
    }
    return {code: Number(value.code || value.status || 200), content: value, headers: value.headers || {}};
}

function decodeContent(value) {
    if (value == null) return "";
    if (value instanceof ArrayBuffer) return new TextDecoder("utf-8").decode(new Uint8Array(value));
    return String(value);
}

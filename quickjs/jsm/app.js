import {compatHttp, compatEnvGet} from "../lib/runtime.js";

const UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Mobile Safari/537.36";
const TIMEOUT = 20000;

export default function createSpider() {
    let impl = null;
    async function init(ext) {
        const options = parseExt(ext);
        const name = canonical(options.adapter || options.provider || options.name || "");
        const factory = ADAPTERS[name];
        if (!factory) throw new Error("app: 不支持的 ext.adapter: " + (name || "(空)"));
        impl = await factory(withEnv(name, options));
        if (impl.init) await impl.init();
    }
    const required = () => {
        if (!impl) throw new Error("app: 适配器尚未初始化");
        return impl;
    };
    return {
        init,
        home: async (filter) => required().home(Boolean(filter)),
        homeVod: async () => required().homeVod ? required().homeVod() : {list: []},
        category: async (tid, pg, filter, extend) =>
            required().category(String(tid || ""), page(pg), extend || filter || {}),
        detail: async (id) =>
            required().detail(Array.isArray(id) ? String(id[0] || "") : String(id || "").split("$$$")[0]),
        search: async (keyword, quick, pg) => required().search(String(keyword || ""), page(pg)),
        play: async (flag, id) => required().play(String(flag || ""), String(id || "")),
    };
}

const ADAPTERS = {
    app99: app99,
    apprj: appRJ, appv7: appV7,
    hxq: hxq, kanjume: kanJuMe, yunduo: yunDuo,
    kanjuai: makeAiMovie("kanjuai", "https://kanju18.com", "557d0e4ae929f438da6bd84412374e6086b8af09b3fed54bf22601d5bf8c54a0"),
    xingchen: xingChen, jpys: jpys,
    jianpian: jianPian,
};

function canonical(value) {
    return String(value || "").replace(/^csp_/i, "").replace(/[^a-z0-9]/gi, "").toLowerCase();
}
function parseExt(value) {
    if (value == null || value === "") return {};
    if (typeof value === "string") {
        try { value = JSON.parse(value); }
        catch (_) { value = {site: value}; }
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("app: ext 必须是对象");
    return value;
}
function withEnv(name, options) {
    const out = Object.assign({}, options);
    for (const key of ["host", "url", "site", "token", "username", "password", "cookie", "dataKey",
        "dataIv", "publicKey", "private_key", "auth-token", "auth_token", "uid", "said", "rpc",
        "deviceId", "buildSignature", "buildNumber", "versionName", "package", "api", "uuid",
        "privateKey", "androidId", "carrier", "x_client", "web_sign", "web-sign"]) {
        const envName = "QIST_" + name.replace(/[^a-z0-9]/gi, "_").toUpperCase() + "_" +
            key.replace(/[^a-z0-9]/gi, "_").toUpperCase();
        if ((out[key] == null || out[key] === "") && compatEnvGet(envName)) out[key] = compatEnvGet(envName);
    }
    return out;
}
function page(value) { return Math.max(1, Number(value) || 1); }
function trimSlash(value) { return String(value || "").replace(/\/+$/, ""); }
function card(row, idKey = "vod_id") {
    const id = row[idKey] ?? row.vod_id ?? row.vodId ?? row.id ?? row.sid ?? row.video_id ??
        row.videoId ?? row.content_id ?? row.contentId ?? row.subject_id ?? row.subjectId ?? "";
    return {
        vod_id: String(id),
        vod_name: String(row.vod_name ?? row.vodName ?? row.name ?? row.title ?? ""),
        vod_pic: String(row.vod_pic ?? row.vodPic ?? row.pic ?? row.coverImg ?? row.poster_url ?? ""),
        vod_remarks: String(row.vod_remarks ?? row.remarks ?? row.remark ?? row.updateRemark ?? ""),
    };
}
function vod(row) {
    return Object.assign(card(row), {
        vod_year: String(row.vod_year ?? row.year ?? ""),
        vod_area: String(row.vod_area ?? row.area ?? ""),
        vod_actor: String(row.vod_actor ?? row.actor ?? ""),
        vod_director: String(row.vod_director ?? row.director ?? ""),
        vod_content: String(row.vod_content ?? row.content ?? row.intro ?? row.description ?? ""),
        vod_class: String(row.vod_class ?? row.class ?? row.tag ?? ""),
    });
}
function clean(value) {
    return String(value || "").replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
        .replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
}
function randomHex(length) { const chars = "0123456789abcdef"; return randomString(length, chars); }
function randomString(length, chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") {
    let out = "";
    for (let i = 0; i < length; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
}
function uuid() { return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c =>
    (c === "x" ? Math.floor(Math.random() * 16) : (Math.floor(Math.random() * 16) & 3) | 8).toString(16)); }
async function http(url, options = {}) {
    return compatHttp(url, Object.assign({timeout: TIMEOUT, callTimeout: TIMEOUT}, options));
}
async function text(url, options = {}) {
    const response = await http(url, options);
    if (response.error) throw new Error(response.error);
    const code = Number(response.code || 200);
    if (code < 200 || code >= 400) throw new Error("HTTP " + code + ": " + url);
    if (response.content instanceof ArrayBuffer) return decodeUtf8(new Uint8Array(response.content));
    if (response.content && typeof response.content === "object") return JSON.stringify(response.content);
    return String(response.content ?? "");
}
async function json(url, options = {}) {
    const raw = await text(url, options);
    try { return JSON.parse(raw); }
    catch (_) { throw new Error("接口未返回 JSON: " + url); }
}
async function bytes(url, options = {}) {
    const response = await http(url, options);
    if (response.error) throw new Error(response.error);
    if (response.content instanceof ArrayBuffer) return new Uint8Array(response.content);
    if (response.content instanceof Uint8Array) return response.content;
    if (Array.isArray(response.content)) return Uint8Array.from(response.content);
    return encodeUtf8(String(response.content || ""));
}
async function postJson(url, body, headers = {}) {
    return json(url, {method: "POST", body: JSON.stringify(body), headers: Object.assign({"Content-Type": "application/json"}, headers)});
}
function direct(url, headers = {}) {
    if (!/^https?:\/\//i.test(String(url || ""))) throw new Error("播放地址不是有效 HTTP URL");
    return {parse: 0, jx: 0, url, header: headers};
}
function encodeUtf8(value) {
    const out = [];
    const text = String(value);
    for (let i = 0; i < text.length; i++) {
        let c = text.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff && i + 1 < text.length) {
            const low = text.charCodeAt(++i);
            c = 0x10000 + ((c - 0xd800) << 10) + low - 0xdc00;
        }
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xc0 | c >> 6, 0x80 | c & 63);
        else if (c < 0x10000) out.push(0xe0 | c >> 12, 0x80 | c >> 6 & 63, 0x80 | c & 63);
        else out.push(0xf0 | c >> 18, 0x80 | c >> 12 & 63, 0x80 | c >> 6 & 63, 0x80 | c & 63);
    }
    return Uint8Array.from(out);
}
function decodeUtf8(bytes) {
    let out = "";
    for (let i = 0; i < bytes.length;) {
        let c = bytes[i++];
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0xe0) out += String.fromCharCode((c & 31) << 6 | bytes[i++] & 63);
        else if (c < 0xf0) out += String.fromCharCode((c & 15) << 12 | (bytes[i++] & 63) << 6 | bytes[i++] & 63);
        else {
            c = (c & 7) << 18 | (bytes[i++] & 63) << 12 | (bytes[i++] & 63) << 6 | bytes[i++] & 63;
            c -= 0x10000; out += String.fromCharCode(0xd800 | c >> 10, 0xdc00 | c & 1023);
        }
    }
    return out;
}
function base64Decode(value) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let source = String(value).replace(/-/g, "+").replace(/_/g, "/").replace(/\s/g, "").replace(/=+$/, "");
    let bits = 0, count = 0;
    const out = [];
    for (const char of source) {
        const n = alphabet.indexOf(char);
        if (n < 0) throw new Error("Base64 数据无效");
        bits = bits << 6 | n; count += 6;
        if (count >= 8) { count -= 8; out.push(bits >>> count & 255); }
    }
    return Uint8Array.from(out);
}
function base64Encode(bytes) {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let bits = 0, count = 0, out = "";
    for (const byte of bytes) {
        bits = bits << 8 | byte; count += 8;
        while (count >= 6) { count -= 6; out += alphabet[bits >>> count & 63]; }
    }
    if (count) out += alphabet[bits << (6 - count) & 63];
    return out + "=".repeat((4 - out.length % 4) % 4);
}
function base64Url(bytes) { return base64Encode(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
function hex(bytes) { return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join(""); }
function hexToBytes(value) {
    const text = String(value).replace(/\s/g, "");
    if (text.length % 2) throw new Error("十六进制长度无效");
    return Uint8Array.from(text.match(/../g) || [], n => Number.parseInt(n, 16));
}
function joinBytes(...parts) {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) { out.set(part, at); at += part.length; }
    return out;
}
function bytesOf(words, length) {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) out[i] = words[i >> 2] >>> (24 - (i & 3) * 8);
    return out;
}
function rotateRight(n, count) { return n >>> count | n << (32 - count); }
function rotateLeft(n, count) { return n << count | n >>> (32 - count); }
function hashSize(value, hash, block) {
    const data = value instanceof Uint8Array ? value : encodeUtf8(value);
    const bits = data.length * 8, size = ((data.length + block + 8) >> Math.log2(block)) << Math.log2(block);
    const padded = new Uint8Array(size);
    padded.set(data); padded[data.length] = 0x80;
    for (let i = 0; i < 8; i++) padded[padded.length - 1 - i] = i < 4 ? bits >>> (i * 8) :
        Math.floor(bits / 0x100000000) >>> ((i - 4) * 8);
    return hash(padded);
}
function sha256(value) {
    return hashSize(value, padded => {
        const h = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
        const k = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
            0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
            0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
            0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
            0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
            0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
            0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
            0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
        for (let off = 0; off < padded.length; off += 64) {
            const w = new Array(64);
            for (let i = 0; i < 16; i++) w[i] = padded[off+i*4] << 24 | padded[off+i*4+1] << 16 |
                padded[off+i*4+2] << 8 | padded[off+i*4+3];
            for (let i = 16; i < 64; i++) {
                const x = w[i-15], y = w[i-2];
                w[i] = (w[i-16] + (rotateRight(x,7)^rotateRight(x,18)^(x>>>3)) + w[i-7] +
                    (rotateRight(y,17)^rotateRight(y,19)^(y>>>10))) | 0;
            }
            let [a,b,c,d,e,f,g,hh] = h;
            for (let i = 0; i < 64; i++) {
                const t1 = (hh + (rotateRight(e,6)^rotateRight(e,11)^rotateRight(e,25)) +
                    ((e & f) ^ (~e & g)) + k[i] + w[i]) | 0;
                const t2 = ((rotateRight(a,2)^rotateRight(a,13)^rotateRight(a,22)) +
                    ((a&b)^(a&c)^(b&c))) | 0;
                hh=g; g=f; f=e; e=(d+t1)|0; d=c; c=b; b=a; a=(t1+t2)|0;
            }
            h[0]=(h[0]+a)|0; h[1]=(h[1]+b)|0; h[2]=(h[2]+c)|0; h[3]=(h[3]+d)|0;
            h[4]=(h[4]+e)|0; h[5]=(h[5]+f)|0; h[6]=(h[6]+g)|0; h[7]=(h[7]+hh)|0;
        }
        return bytesOf(h, 32);
    }, 64);
}
function sha1(value) {
    return hashSize(value, padded => {
        const h = [0x67452301,0xefcdab89,0x98badcfe,0x10325476,0xc3d2e1f0];
        for (let off = 0; off < padded.length; off += 64) {
            const w = Array(80);
            for (let i = 0; i < 16; i++) w[i] = padded[off+i*4]<<24 | padded[off+i*4+1]<<16 |
                padded[off+i*4+2]<<8 | padded[off+i*4+3];
            for (let i = 16; i < 80; i++) w[i] = rotateLeft(w[i-3]^w[i-8]^w[i-14]^w[i-16], 1);
            let [a,b,c,d,e] = h;
            for (let i = 0; i < 80; i++) {
                let f, k;
                if (i < 20) { f=(b&c)|(~b&d); k=0x5a827999; }
                else if (i < 40) { f=b^c^d; k=0x6ed9eba1; }
                else if (i < 60) { f=(b&c)|(b&d)|(c&d); k=0x8f1bbcdc; }
                else { f=b^c^d; k=0xca62c1d6; }
                const t=(rotateLeft(a,5)+f+e+k+w[i])|0;
                e=d; d=c; c=rotateLeft(b,30); b=a; a=t;
            }
            h[0]=(h[0]+a)|0; h[1]=(h[1]+b)|0; h[2]=(h[2]+c)|0; h[3]=(h[3]+d)|0; h[4]=(h[4]+e)|0;
        }
        return bytesOf(h, 20);
    }, 64);
}
function hmac(key, message, hash, outputLength) {
    let k = key instanceof Uint8Array ? key : encodeUtf8(key);
    if (k.length > 64) k = hash(k);
    const block = new Uint8Array(64); block.set(k);
    const inner = new Uint8Array(64), outer = new Uint8Array(64);
    for (let i = 0; i < 64; i++) { inner[i]=block[i]^0x36; outer[i]=block[i]^0x5c; }
    return hash(joinBytes(outer, hash(joinBytes(inner, message instanceof Uint8Array ? message : encodeUtf8(message)))));
}
function md5(value) {
    const data = encodeUtf8(value), padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
    padded.set(data); padded[data.length]=0x80;
    const view=new DataView(padded.buffer), bits=data.length*8;
    view.setUint32(padded.length-8,bits>>>0,true); view.setUint32(padded.length-4,Math.floor(bits/0x100000000),true);
    const h=[0x67452301,0xefcdab89,0x98badcfe,0x10325476];
    const s=[7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
        4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    const k=Array.from({length:64},(_,i)=>Math.floor(Math.abs(Math.sin(i+1))*0x100000000));
    for (let off=0;off<padded.length;off+=64) {
        const m=Array.from({length:16},(_,i)=>view.getUint32(off+i*4,true));
        let [a,b,c,d]=h;
        for(let i=0;i<64;i++){
            let f,g;
            if(i<16){f=(b&c)|(~b&d);g=i;} else if(i<32){f=(d&b)|(~d&c);g=(5*i+1)%16;}
            else if(i<48){f=b^c^d;g=(3*i+5)%16;} else {f=c^(b|~d);g=7*i%16;}
            const old=d; d=c; c=b; const sum=(a+f+k[i]+m[g])|0;
            b=(b+rotateLeft(sum,s[i]))|0; a=old;
        }
        h[0]=(h[0]+a)|0;h[1]=(h[1]+b)|0;h[2]=(h[2]+c)|0;h[3]=(h[3]+d)|0;
    }
    return hex(Uint8Array.from(h.flatMap(w=>[w&255,w>>>8&255,w>>>16&255,w>>>24&255])));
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
const AES_INV_SBOX = (() => { const out = new Uint8Array(256); AES_SBOX.forEach((v,i)=>out[v]=i); return out; })();
function mul(a,b) { let r=0; while(b){if(b&1)r^=a;a=(a<<1)^((a&128)?0x11b:0);b>>=1;} return r; }
function aesExpand(key) {
    if (![16,24,32].includes(key.length)) throw new Error("AES 密钥必须为 16/24/32 字节");
    const nk=key.length/4,nr=nk+6,out=new Uint8Array((nr+1)*16);out.set(key);
    let at=key.length,rcon=1;
    while(at<out.length){
        let t=Array.from(out.slice(at-4,at));
        if(at%key.length===0){t.push(t.shift());for(let i=0;i<4;i++)t[i]=AES_SBOX[t[i]];t[0]^=rcon;rcon=mul(rcon,2);}
        else if(nk>6 && ((at/4)%nk)===4)for(let i=0;i<4;i++)t[i]=AES_SBOX[t[i]];
        for(let i=0;i<4;i++){out[at]=out[at-key.length]^t[i];at++;}
    }
    return out;
}
function aesBlock(input,key,decrypt) {
    const s=input.slice(), rk=aesExpand(key), rounds=key.length/4+6, add=r=>{for(let i=0;i<16;i++)s[i]^=rk[r*16+i];};
    const shift=inv=>{const old=s.slice();for(let row=1;row<4;row++)for(let col=0;col<4;col++)
        s[row+col*4]=old[row+((col+(inv?-row:row)+4)%4)*4];};
    const mix=inv=>{const old=s.slice();for(let col=0;col<4;col++){const a=old.slice(col*4,col*4+4),m=inv?[14,11,13,9]:[2,3,1,1];
        for(let row=0;row<4;row++)s[col*4+row]=m.reduce((v,f,i)=>v^mul(a[(row+i)%4],f),0);}};
    if(!decrypt){add(0);for(let r=1;r<=rounds;r++){for(let i=0;i<16;i++)s[i]=AES_SBOX[s[i]];shift(false);if(r<rounds)mix(false);add(r);}}
    else{add(rounds);for(let r=rounds-1;r>=0;r--){shift(true);for(let i=0;i<16;i++)s[i]=AES_INV_SBOX[s[i]];add(r);if(r)mix(true);}}
    return s;
}
function aesCbcEncrypt(input,key,iv) {
    const pad=16-input.length%16, data=joinBytes(input,Uint8Array.from({length:pad},()=>pad)),out=new Uint8Array(data.length);
    let prev=iv.slice();
    for(let at=0;at<data.length;at+=16){const b=data.slice(at,at+16);for(let i=0;i<16;i++)b[i]^=prev[i];
        prev=aesBlock(b,key,false);out.set(prev,at);}
    return out;
}
function aesCbcDecrypt(input,key,iv) {
    if(!input.length||input.length%16)throw new Error("AES CBC 密文长度无效");
    const out=new Uint8Array(input.length);let prev=iv.slice();
    for(let at=0;at<input.length;at+=16){const cur=input.slice(at,at+16),b=aesBlock(cur,key,true);
        for(let i=0;i<16;i++)b[i]^=prev[i];out.set(b,at);prev=cur;}
    const pad=out[out.length-1];if(!pad||pad>16||out.slice(-pad).some(v=>v!==pad))throw new Error("AES padding 无效");
    return out.slice(0,-pad);
}
function aesCbcDecryptRaw(input,key,iv) {
    if(!input.length||input.length%16)throw new Error("AES CBC 密文长度无效");
    const out=new Uint8Array(input.length);let prev=iv.slice();
    for(let at=0;at<input.length;at+=16){const cur=input.slice(at,at+16),b=aesBlock(cur,key,true);
        for(let i=0;i<16;i++)b[i]^=prev[i];out.set(b,at);prev=cur;}
    let end=out.length;while(end&&out[end-1]===0)end--;return out.slice(0,end);
}
function aesCbcDecryptEither(input,key,iv) {
    try{return aesCbcDecrypt(input,key,iv);}catch(_){return aesCbcDecryptRaw(input,key,iv);}
}
function derLength(bytes, at) {
    let n=bytes[at++];if(n<128)return {length:n,at};const count=n&127;n=0;for(let i=0;i<count;i++)n=n*256+bytes[at++];
    return {length:n,at};
}
function derRead(bytes,at) {const tag=bytes[at++],s=derLength(bytes,at),end=s.at+s.length;
    if(end>bytes.length)throw new Error("DER 截断");return {tag,value:bytes.slice(s.at,end),next:end};}
function derChildren(bytes) {const out=[];let at=0;while(at<bytes.length){const x=derRead(bytes,at);out.push(x.value);at=x.next;}return out;}
function bigint(bytes) {let n=0n;for(const b of bytes)n=n<<8n|BigInt(b);return n;}
function bigintBytes(n,length) {const out=new Uint8Array(length);for(let i=length-1;i>=0;i--){out[i]=Number(n&255n);n>>=8n;}return out;}
function modPow(a,e,m){let out=1n;a%=m;while(e){if(e&1n)out=out*a%m;a=a*a%m;e>>=1n;}return out;}
function publicParts(key) {
    const root=derRead(base64Decode(key),0),parts=derChildren(root.value);
    const bit=parts.length>1?parts[1]:null;
    const ints=bit?derChildren(derRead(bit.slice(1),0).value):parts;
    return {n:bigint(ints[0]),e:bigint(ints[1])};
}
function rsaPublicDecrypt(cipher,key) {
    const {n,e}=publicParts(key),length=Number((n.toString(2).length+7)/8|0),out=[];
    if(cipher.length%length)throw new Error("RSA 密文长度无效");
    for(let at=0;at<cipher.length;at+=length){const b=bigintBytes(modPow(bigint(cipher.slice(at,at+length)),e,n),length);
        if(b[0]!==0||b[1]!==1)throw new Error("RSA 公钥解密 padding 无效");
        let zero=2;while(zero<b.length&&b[zero]===255)zero++;if(zero<10||b[zero]!==0)throw new Error("RSA public padding 无效");out.push(b.slice(zero+1));}
    return joinBytes(...out);
}
function protobufParse(bytes) {
    const fields={};let at=0;
    while(at<bytes.length){let tag=0,shift=0,b;do{b=bytes[at++];tag+= (b&127)*(2**shift);shift+=7;}while(b&128);
        const n=tag>>>3,w=tag&7;let value;
        if(w===0){let x=0n,s=0n;do{b=bytes[at++];x|=BigInt(b&127)<<s;s+=7n;}while(b&128);value=x;}
        else if(w===2){let len=0,s=0;do{b=bytes[at++];len+=(b&127)*(2**s);s+=7;}while(b&128);value=bytes.slice(at,at+len);at+=len;}
        else if(w===1){value=bytes.slice(at,at+8);at+=8;}
        else if(w===5){value=bytes.slice(at,at+4);at+=4;}
        else throw new Error("不支持 protobuf wire type "+w);
        if(fields[n]===undefined)fields[n]=value;else if(Array.isArray(fields[n]))fields[n].push(value);else fields[n]=[fields[n],value];
    }
    return fields;
}
function pbString(fields,n) {const v=fields[n];return v instanceof Uint8Array?decodeUtf8(v):String(v??"");}
function inflateZlib(input) {
    if(input.length<6 || (input[0]&15)!==8 || ((input[0]<<8|input[1])%31)!==0)
        throw new Error("不是 zlib 数据");
    let bit=16,final=false;const out=[];
    const getBits=n=>{let v=0;for(let i=0;i<n;i++){v|=((input[bit>>3]>>>(bit&7))&1)<<i;bit++;}return v;};
    const align=()=>{bit=(bit+7)&~7;};
    function tree(lengths){const count=[];let max=0;for(const n of lengths){if(n){max=Math.max(max,n);count[n]=(count[n]||0)+1;}}
        const next=[];let code=0;for(let bits=1;bits<=max;bits++){code=(code+(count[bits-1]||0))<<1;next[bits]=code;}
        const entries=[];for(let symbol=0;symbol<lengths.length;symbol++){const n=lengths[symbol];if(n)entries.push({code:next[n]++,length:n,symbol});}
        return entries;}
    function decode(table){for(;;){let code=0;for(let n=1;n<=15;n++){code=code|(getBits(1)<<(n-1));
            const found=table.find(x=>x.length===n&&(reverse(code,n)===x.code));if(found)return found.symbol;}}
        return 0;}
    function reverse(n,bits){let out=0;for(let i=0;i<bits;i++){out=(out<<1)|(n&1);n>>=1;}return out;}
    const lengths=[...Array(288).fill(0)],literalBase=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258],
        literalExtra=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0],
        distanceExtra=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
    for(let i=0;i<=143;i++)lengths[i]=8;for(let i=144;i<=255;i++)lengths[i]=9;for(let i=256;i<=279;i++)lengths[i]=7;for(let i=280;i<=287;i++)lengths[i]=8;
    const fixedLiteral=tree(lengths),fixedDistance=tree(Array(32).fill(5));
    while(!final){final=!!getBits(1);const type=getBits(2);
        if(type===0){align();const len=getBits(8)|(getBits(8)<<8),nlen=getBits(8)|(getBits(8)<<8);
            if((len^0xffff)!==nlen)throw new Error("zlib stored block 长度无效");for(let i=0;i<len;i++)out.push(getBits(8));continue;}
        if(type>2)throw new Error("zlib block type 无效");
        let literal=fixedLiteral,distance=fixedDistance;
        if(type===2){const hlit=getBits(5)+257,hdist=getBits(5)+1,hclen=getBits(4)+4,order=[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15],
            codeLengths=Array(19).fill(0);for(let i=0;i<hclen;i++)codeLengths[order[i]]=getBits(3);
            const codeTree=tree(codeLengths),all=[];while(all.length<hlit+hdist){const symbol=decode(codeTree);
                if(symbol<=15)all.push(symbol);else if(symbol===16){const count=getBits(2)+3,v=all[all.length-1];for(let i=0;i<count;i++)all.push(v);}
                else if(symbol===17)for(let i=0,n=getBits(3)+3;i<n;i++)all.push(0);
                else for(let i=0,n=getBits(7)+11;i<n;i++)all.push(0);}
            literal=tree(all.slice(0,hlit));distance=tree(all.slice(hlit));}
        for(;;){const symbol=decode(literal);if(symbol<256){out.push(symbol);continue;}if(symbol===256)break;
            const lenIndex=symbol-257,length=literalBase[lenIndex]+getBits(literalExtra[lenIndex]);
            const distCode=decode(distance);let distanceBase;
            if(distCode<4)distanceBase=distCode+1;
            else distanceBase=[5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577][distCode-4]+getBits(distanceExtra[distCode]);
            for(let i=0;i<length;i++)out.push(out[out.length-distanceBase]);
        }
    }
    return Uint8Array.from(out);
}

async function appRJ(options) {
    const host = trimSlash(options.url || options.host);
    if (!host) throw new Error("AppRJ ext 缺少 url/host");
    const headers = {"User-Agent": "okhttp-okgo/jeasonlzy"};
    async function request(path, data) {
        const stamp = String(Math.floor(Date.now()/1000));
        const params = Object.assign({timestamp: stamp, sign: md5("7gp0bnd2sr85ydii2j32pcypscoc4w6c7g5spl"+stamp)}, data || {});
        const boundary="----QuickJS"+randomHex(24),body=Object.keys(params).map(k=>`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${params[k]}\r\n`).join("")+`--${boundary}--\r\n`;
        const value = await text(host+path,{method:"POST",body,headers:Object.assign({"Content-Type":"multipart/form-data; boundary="+boundary},headers)});
        const parsed=JSON.parse(value); return parsed.data || {};
    }
    const filtersMap={};
    return {
        async home() {
            const rows=(await request("/v3/type/top_type")).list||[],classes=[];
            for(const row of rows){
                classes.push({type_id:String(row.type_id),type_name:row.type_name});
                const fs=[];
                for(const [key,name] of [["extend","类型"],["area","地区"],["year","年份"],["lang","语言"]])
                    if(Array.isArray(row[key])&&row[key].length>1)fs.push({key:key==="extend"?"class":key,name,
                        value:row[key].filter(x=>String(x).length>1).map(x=>({n:x,v:x}))});
                filtersMap[row.type_id]=fs;
            }
            return {class:classes,filters:filtersMap};
        },
        homeVod: async()=>({list:[]}),
        async category(tid,pg,extend) {
            const data=await request("/v3/home/type_search",Object.assign({type_id:tid,limit:"12",page:String(pg)},extend));
            return {page:pg,pagecount:pg+((data.list||[]).length===12?1:0),limit:12,list:(data.list||[]).map(card)};
        },
        async detail(id) {
            const data=await request("/v3/home/vod_details",{vod_id:id});
            const from=[],urls=[];
            for(const source of data.vod_play_list||[]){
                const parsers=(source.parse_urls||[]).filter(Boolean).join("@");
                from.push(source.name);urls.push((source.urls||[]).map(ep=>`${ep.name}$${parsers}|${ep.url}|${source.ua||""}|${data.vod_name||""}|${ep.nid||""}`).join("#"));
            }
            return {list:[Object.assign(vod(data),{vod_id:id,vod_play_from:from.join("$$$"),vod_play_url:urls.join("$$$")})]};
        },
        async search(keyword) {
            const data=await request("/v3/home/search",{keyword,limit:"12",page:"1"});
            return {list:(data.list||[]).map(card)};
        },
        async play(flag,raw) {
            let [parser,url,ua]=String(raw).split("|");
            for(const p of parser.split("@").filter(Boolean)){
                const stamp=String(Math.floor(Date.now()/1000));
                const result=await json(p+url+"&sign="+md5("7gp0bnd2sr85ydii2j32pcypscoc4w6c7g5spl"+stamp)+"&timestamp="+stamp,{headers});
                url=result.url||url;ua=result.UA||ua;if(/^https?:/.test(url))break;
            }
            return direct(url,ua?{"User-Agent":ua}:headers);
        },
    };
}

async function kanJuMe(options) {
    const base="https://yunqiapi.kanju.me",key=encodeUtf8("2hDMEjC1usrfKYrjge9cEaDBZKcUTVvj"),device=options.uuid||uuid();
    function headers(){const iv=randomHex(16),stamp=String(Date.now()),meta=JSON.stringify({version:"3.6.6",appId:"d7123193b285",uuid:device,timestamp:Number(stamp)});
        return {sign:iv+base64Encode(aesCbcEncrypt(encodeUtf8(meta),key,encodeUtf8(iv))),version:"3.6.6",appId:"d7123193b285",
            uuid:device,timestamp:stamp,"User-Agent":UA,"Accept-Language":"zh-CN,zh;q=0.9"};}
    async function request(path,body){const raw=await text(base+path,{method:body?"POST":"GET",body,headers:Object.assign(body?{"Content-Type":"application/json; charset=utf-8"}:{},headers())});
        const outer=JSON.parse(raw);if(outer.status!==200)throw new Error("KanJuMe status "+outer.status);
        const value=String(outer.obj||"");if(value.length<16)return value?JSON.parse(value):null;
        return JSON.parse(decodeUtf8(aesCbcDecrypt(base64Decode(value.slice(16)),key,encodeUtf8(value.slice(0,16)))));
    }
    return {
        home:async()=>({class:(await request("/v1-0/category")).map(x=>({type_id:String(x.typeId),type_name:x.typeName}))}),
        homeVod:async()=>({list:[]}),
        category:async(tid,pg)=>{const x=await request(`/v1-0/vods/by-category?current=${pg}&size=15&category=${encodeURIComponent(tid)}`);return {page:pg,pagecount:x.pages||1,limit:15,total:x.total,list:(x.records||[]).map(x=>({vod_id:String(x.vodId),vod_name:x.vodName,vod_pic:x.vodPic,vod_remarks:x.vodRemarks}))};},
        async detail(id){const x=await request("/v1-0/vods/detail/"+encodeURIComponent(id)),from=[],urls=[];
            for(const p of x.playChannels||[]){if((p.serial||[]).length){from.push(p.name);urls.push(p.serial.map((n,i)=>`${n}$${p.code}|${id}|${i+1}`).join("#"));}}
            return {list:[Object.assign(vod(x),{vod_id:id,vod_play_from:from.join("$$$"),vod_play_url:urls.join("$$$")})]};},
        search:async keyword=>{const x=await request("/v1-0/vods/by-name?current=1&size=15&name="+encodeURIComponent(keyword));return {list:(x.records||[]).map(x=>({vod_id:String(x.vodId),vod_name:x.vodName,vod_pic:x.vodPic,vod_remarks:x.vodRemarks}))};},
        async play(flag,raw){const [code,vodId,index]=raw.split("|"),x=await request("/v2-0/vods/parse",JSON.stringify({code,seriousIndex:Number(index),vodId}));
            if(!x.url)throw new Error("KanJuMe 播放接口未返回 URL");return direct(x.url,{"User-Agent":x.userAgent||UA});},
    };
}

async function jpys(options) {
    const candidates=String(options.site || options.url || options.host || "https://www.sunnafh.com,https://m.sizhengxt.com,https://m.jiabaide.cn")
        .split(",").map(trimSlash).filter(Boolean);
    let host="";
    async function available(url){try{const r=await http(url,{method:"HEAD",headers:{"User-Agent":UA}});return Number(r.code)>=200&&Number(r.code)<400;}catch(_){return false;}}
    for(const candidate of candidates)if(await available(candidate)){host=candidate;break;}
    host ||= candidates[0] || "";
    if(!host)throw new Error("Jpys ext 缺少 site/host");
    function api(path,signSource){
        const stamp=String(Date.now()),source=signSource.replace("{t}",stamp);
        const signature=hex(sha1(encodeUtf8(hex(md5Bytes(source)))));
        return json(host+path,{headers:{"User-Agent":UA,Accept:"application/json, text/plain, */*",deviceId:"63ffad23-a598-4f96-85d7-7bf5f3e4a0a2",
            Referer:host+"/",Origin:host,t:stamp,sign:signature}});
    }
    return {
        home:async()=>({class:["电影","电视剧","综艺","动漫"].map((n,i)=>({type_id:String(i+1),type_name:n}))}),
        homeVod:async()=>{const x=await api("/api/mw-movie/anonymous/home/banner?clientType=3","clientType=3&key=cb808529bae6b6be45ecfab29a4889bc&t={t}");
            return {list:(x.data||[]).filter(v=>v.isAd!==1&&v.videoData).map(v=>card(v.videoData,"vodId"))};},
        async category(tid,pg){const q=`pageNum=${pg}&pageSize=30&sort=1&sortBy=1&type1=${tid}`;
            const x=await api("/api/mw-movie/anonymous/video/list?"+q,q+"&key=cb808529bae6b6be45ecfab29a4889bc&t={t}"),d=x.data||{};
            return {page:pg,pagecount:Math.ceil((d.totalCount||0)/(d.pageSize||30)),limit:d.pageSize||30,total:d.totalCount||0,list:(d.list||[]).map(v=>card(v,"vodId"))};},
        async detail(id){const x=await api("/api/mw-movie/anonymous/video/detail?id="+id,"id="+id+"&key=cb808529bae6b6be45ecfab29a4889bc&t={t}"),d=x.data||{};
            return {list:[Object.assign(vod(d),{vod_id:String(id),vod_play_from:"金牌",vod_play_url:(d.episodeList||[]).map(e=>`${e.name}$${id}|${e.nid}`).join("#")})]};},
        async search(keyword,pg=1){const k=encodeURIComponent(keyword),path="/api/mw-movie/anonymous/video/searchByWordPageable?keyword="+k+"&pageNum="+pg+"&pageSize=12&type=false";
            const d=(await api(path,"keyword="+keyword+"&pageNum="+pg+"&pageSize=12&type=false&key=cb808529bae6b6be45ecfab29a4889bc&t={t}")).data||{};
            return {page:pg,list:(d.list||[]).map(v=>card(v,"vodId"))};},
        async play(flag,raw){const [id,nid]=raw.split("|"),x=await api(`/api/mw-movie/anonymous/v2/video/episode/url?clientType=1&id=${id}&nid=${nid}`,
            `clientType=1&id=${id}&nid=${nid}&key=cb808529bae6b6be45ecfab29a4889bc&t={t}`),rows=(x.data||{}).list||[];
            const values=rows.map(x=>({n:x.resolutionName||"播放",v:x.url}))
                .filter(x=>/^https?:\/\//i.test(x.v));
            if(!values.length)throw new Error("Jpys 播放接口未返回 URL");
            return {parse:0,jx:0,url:values[0].v,quality:{values,position:0},
                header:{"User-Agent":UA,Referer:host+"/",Origin:host}};},
    };
}
function md5Bytes(value){const text=md5(value);return hexToBytes(text);}

async function xingChen() {
    const base="https://www.ixcyy.tv",headers={"User-Agent":UA,Referer:base+"/"};
    function links(html){const out=[];const re=/<div[^>]*class="[^"]*public-list-box[^"]*"[\s\S]*?<a[^>]*class="[^"]*public-list-exp[^"]*"[^>]*href="([^"]+)"[^>]*title="([^"]*)"?[\s\S]*?<img[^>]*class="[^"]*gen-movie-img[^"]*"[^>]*(?:data-src|src)="([^"]+)"/gi;
        let m;while((m=re.exec(html)))out.push({vod_id:m[1],vod_name:clean(m[2]),vod_pic:absolute(base,m[3])});return out;}
    function absolute(base,url){if(/^https?:/.test(url))return url;return base+(url.startsWith("/")?"":"/")+url;}
    return {
        home:async()=>({class:["电影","电视剧","综艺","动漫","短剧"].map((n,i)=>({type_id:String(i+1),type_name:n}))}),
        homeVod:async()=>({list:links(await text(base,{headers}))}),
        category:async(tid,pg)=>({page:pg,list:links(await text(`${base}/vs/${tid}--------${pg}---.html`,{headers}))}),
        async detail(id){const url=absolute(base,id),h=await text(url,{headers});
            const title=(h.match(/<h3[^>]*class="slide-info-title"[^>]*>([\s\S]*?)<\/h3>/i)||[])[1]||"";
            const pic=(h.match(/<div[^>]*class="detail-pic"[\s\S]*?<img[^>]*(?:data-src|src)="([^"]+)/i)||[])[1]||"";
            const from=[],groups=[];const tabs=[...h.matchAll(/<div[^>]*class="anthology-tab"[\s\S]*?<\/div>/gi)];
            const panels=[...h.matchAll(/<ul[^>]*class="[^"]*anthology-list-play[^"]*"[\s\S]*?<\/ul>/gi)];
            let names=[];if(tabs.length)names=[...tabs[0][0].matchAll(/<a[^>]*>([\s\S]*?)<\/a>/gi)].map(m=>clean(m[1]).replace(/\d+$/,""));
            panels.forEach((p,i)=>{const eps=[...p[0].matchAll(/<a[^>]*class="[^"]*this-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map(m=>`${clean(m[2])}$${m[1]}`);
                if(eps.length){from.push(names[i]||"线路"+(i+1));groups.push(eps.join("#"));}});
            return {list:[{vod_id:id,vod_name:clean(title),vod_pic:absolute(base,pic),vod_content:clean((h.match(/id="height_limit"[^>]*>([\s\S]*?)<\/div>/i)||[])[1]),
                vod_play_from:from.join("$$$"),vod_play_url:groups.join("$$$")}]};},
        search:async(keyword)=>({list:links(await text(base+"/s"+encodeURIComponent(keyword)+".html",{headers}))}),
        async play(flag,id){const h=(await text(absolute(base,id),{headers})).replace(/\\\//g,"/"),m=h.match(/"url"\s*:\s*"([^"]+\.m3u8[^"]*)"/);
            if(!m)throw new Error("星辰播放页未找到 m3u8");return direct(m[1],headers);},
    };
}

async function jianPian(options) {
    const sites=Array.isArray(options.site)?options.site:String(options.site||options.host||options.url||"https://www.zxfmj.com").split(",");
    let base="";
    for(const site of sites){try{const r=await http(trimSlash(site),{method:"HEAD"});if(Number(r.code)>=200&&Number(r.code)<400){base=trimSlash(site);break;}}catch(_){}}
    base ||= trimSlash(sites[0]);
    const headers={"User-Agent":"Mozilla/5.0 (Linux; Android 7.1.2; V2049A Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/81.0.4044.117 Mobile Safari/537.36;webank/h5face;webank/1.0;netType:NETWORK_WIFI;appVersion:422;packageName:com.jp3.xg3"};
    const image=x=>x&&x.startsWith("/")?"https://img.cqkgy.com"+x:x;
    const years=["2026","2025","2024","2023","2022","2021","2020","2019","2018","2017","2016"];
    const filters={};
    for(const id of ["1","2","3","4"])filters[id]=[
        {key:"area",name:"地区",value:["",1,3,6,5,18,2].map((v,i)=>({n:["全部","国产","中国香港","中国台湾","美国","韩国","日本"][i],v:String(v)}))},
        {key:"year",name:"年份",value:[{n:"全部",v:""},...years.map((n,i)=>({n,v:["162","107","119","153","101","118","16","7","2","3","22"][i]}))]},
        {key:"sort",name:"排序",value:[{n:"热门",v:"hot"},{n:"更新",v:"update"},{n:"评分",v:"rating"}]}];
    return {
        home:async()=>({class:["电影","电视剧","动漫","综艺","短剧"].map((n,i)=>({type_id:["1","2","3","4","67"][i],type_name:n})),filters}),
        homeVod:async()=>{const x=await json(base+"/api/dyTag/list?category_id=88",{headers}),list=[];
            for(const g of x.data||[])for(const v of g.dataList||[])list.push({vod_id:`${v.id}$$$${v.title}$$$${image(v.path)}$$$1`,vod_name:v.title,vod_pic:image(v.path),vod_remarks:v.mask});return {list};},
        async category(tid,pg,extend){let u=tid==="67"?base+"/api/crumb/shortList?fcate_pid="+tid+"&category_id="+encodeURIComponent(extend.category_id||"")+"&sort=update&page="+pg:
            base+`/api/crumb/list?fcate_pid=${tid}&category_id=${encodeURIComponent(extend.category_id||"")}&area=${encodeURIComponent(extend.area||"")}&year=${encodeURIComponent(extend.year||"")}&type=${encodeURIComponent(extend.type||"")}&sort=${encodeURIComponent(extend.sort||"")}&page=${pg}`;
            const x=await json(u,{headers});return {page:pg,pagecount:2147483647,list:(x.data||[]).map(v=>({vod_id:`${v.id}$$$${v.title}$$$${image(tid==="67"?v.cover_image:v.path)}$$$${tid}`,vod_name:v.title,vod_pic:image(tid==="67"?v.cover_image:v.path),vod_remarks:v.mask||v.score}))};},
        async detail(raw){const [id,name,pic,tid]=raw.split("$$$"),u=tid==="67"?`/api/detail?vid=${id}`:`/api/video/detailv2?id=${id}`,d=(await json(base+u,{headers})).data||{};
            const from=[],urls=[];
            if(tid==="67"){const eps=(d.playlist||[]).filter(x=>x.url).map(x=>`${x.title}$${x.url}`);if(eps.length){from.push("常规线路");urls.push(eps.join("#"));}}
            else for(const source of d.source_list_source||[]){const eps=(source.source_list||[]).filter(x=>x.url).map(x=>`${x.source_name}$${x.url.startsWith("ftp")?"tvbox-xg:"+x.url:x.url}`);
                if(eps.length){from.push(source.name);urls.push(eps.join("#"));}}
            return {list:[{vod_id:raw,vod_name:name,vod_pic:image(pic),vod_content:d.description,vod_year:d.year,vod_area:d.area,
                vod_actor:(d.actors||[]).map(a=>a.name).join(","),vod_play_from:from.join("$$$"),vod_play_url:urls.join("$$$")}]};},
        async search(keyword){const x=await json(base+"/api/v2/search/videoV2?key="+encodeURIComponent(keyword)+"&category_id=88&page=1&pageSize=20",{headers});
            return {list:(x.data||[]).map(v=>({vod_id:`${v.id}$$$${v.title}$$$${image(v.thumbnail)}$$$${(v.top_category||{}).id||0}`,vod_name:v.title,vod_pic:image(v.thumbnail),vod_remarks:v.mask}))};},
        play:async(flag,url)=>{if(url.startsWith("tvbox-xg:")||url.startsWith("ftp"))return {parse:0,jx:0,url};
            return /^https?:\/\//.test(url)?{parse:1,jx:1,url}:direct(url);},
    };
}

function makeAiMovie(name, defaultHost, secret) {
    return async function(options) {
        const sites=[],blocked=new Set(),nameLabel=options.name||(name==="kanjuai"?"看剧AI":"懂片帝");
        for(const value of Array.isArray(options.site)?options.site:String(options.site||options.host||options.url||defaultHost).split(/[,;]/))if(/^https?:/.test(value))sites.push(trimSlash(value));
        if(!sites.length)sites.push(defaultHost);
        let host=sites[0],cookie="";
        const jarName="ai-movie-"+name;
        const addBlocked=x=>{for(const v of Array.isArray(x)?x:String(x||"").split(","))if(v.trim())blocked.add(v.trim().toLowerCase());};
        addBlocked(options.blockedFroms);
        function headers(method,path){const stamp=String(Date.now()),nonce=randomHex(32),sig=hex(hmac(encodeUtf8(secret),encodeUtf8(method.toUpperCase()+"\n"+path+"\n"+stamp+"\n"+nonce),sha256,32));
            const h={"User-Agent":UA,"x-ai-movie-timestamp":stamp,"x-ai-movie-nonce":nonce,"x-ai-movie-signature":sig,
                "x-ai-movie-client-name":"movie-search-frontend","x-ai-movie-client-version":"1.0.0","x-ai-movie-protocol-version":"2026-07-05.library-v2.playback-v1"};
            if(cookie)h.Cookie=cookie;return h;}
        async function request(path,method="GET",body,retried=false){let last;
            for(const candidate of [host,...sites.filter(x=>x!==host)])try{
                const response=await http(candidate+path,{method,body,jar:jarName,headers:Object.assign(method==="POST"?{"Content-Type":"application/json"}:{},headers(method,path))});
                if(Number(response.code)===401&&!retried){cookie="";await session(true);return request(path,method,body,true);}
                const value=JSON.parse(String(response.content||"{}"));
                if(value.error||value.errorCode)continue;host=candidate;return value;
            }catch(e){last=e;}
            throw last||new Error(nameLabel+" API 无可用站点");}
        async function session(force=false){if(cookie&&!force)return;const path="/v1/users/anonymous",response=await http(host+path,{method:"POST",body:"{}",jar:jarName,headers:Object.assign({"Content-Type":"application/json"},headers("POST",path))});
            const value=response.headers||{},raw=value["set-cookie"]||value["Set-Cookie"]||"";
            const cookies=Array.isArray(raw)?raw.join(";"):String(raw),m=cookies.match(/ai_movie_session=[^;]+/);
            if(m)cookie=m[0];if(!cookie&&Number(response.code)>=400)throw new Error(nameLabel+" 匿名播放会话创建失败 HTTP "+response.code);}
        const aiCard=x=>({vod_id:String(x.selected_variant_id||x.id||""),vod_name:x.title||"",vod_pic:x.poster_url||"",vod_remarks:x.remarks||String(x.year||"")});
        return {
            async home(){const x=await request("/v1/feed/home?scope=public&mode=preview&sections=8&cards=12"),list=[],seen=new Set();
                for(const s of x.sections||[])for(const c of s.cards||[])if(c.id&&!seen.has(c.id)){seen.add(c.id);list.push(aiCard(c));}
                return {class:["series","movie","short_drama","anime","variety","documentary","sports"].map((v,i)=>({type_id:v,type_name:["剧集","电影","短剧","动漫","综艺","纪录片","体育"][i]})),list};},
            homeVod:async()=>{const x=await request("/v1/feed/home?scope=public&mode=preview&sections=8&cards=12");return {list:(x.sections||[]).flatMap(s=>s.cards||[]).slice(0,48).map(aiCard)};},
            async category(tid,pg){const x=await request(`/v1/browse/catalog?sort=trending&window=week&kind=${encodeURIComponent(tid)}&page=${pg}&limit=24`);
                return {page:pg,pagecount:Math.ceil(((x.pagination||{}).total||24)/24),limit:24,list:(x.cards||[]).map(aiCard)};},
            async detail(id){const x=await request(`/v1/catalog/${encodeURIComponent(id)}/detail`);let eps=x.episodes;
                if(!eps||!eps.length)eps=((await request(`/v1/catalog/${encodeURIComponent(id)}/episodes?limit=500&offset=0`)).episodes||[]);
                const episodes=(eps||[]).filter(x=>x.token).map((e,i)=>`${e.title||"第"+(e.number||i+1)+"集"}$${e.token}`);
                const labels=[];if(episodes.length){const r=await request("/v1/playback/resolve/"+episodes[0].split("$").pop()+"?view=compact");
                    for(const line of (r.line_options||[]).slice().sort((a,b)=>(a.priority||0)-(b.priority||0))){const n=line.label||line.id;if(n&&!blocked.has(n.toLowerCase())&&!labels.includes(n))labels.push(n);}}
                return {list:[{vod_id:id,vod_name:x.title,vod_pic:x.poster_url,vod_remarks:x.remarks,vod_content:x.description,vod_year:x.year,vod_area:x.area,
                    vod_actor:(x.actors||[]).slice(0,6).join("/"),vod_director:(x.directors||[]).slice(0,6).join("/"),vod_play_from:(labels.length?labels:[nameLabel]).join("$$$"),
                    vod_play_url:(labels.length?labels.map(()=>episodes.join("#")):[episodes.join("#")]).join("$$$")}]};},
            async search(keyword){const x=await request("/v1/browse/catalog?page=1&limit=20&intent=catalog_search&search_fields=all&query_mode=fast_v3&q="+encodeURIComponent(keyword));
                return {list:(x.cards||[]).map(aiCard).filter(x=>x.vod_id)};},
            async play(flag,token){await session();const x=await request("/v1/playback/resolve/"+token+"?view=compact");let options=(x.line_options||[]).slice().sort((a,b)=>(a.priority||0)-(b.priority||0));
                if(flag){const at=options.findIndex(x=>x.label===flag);if(at>0)options.unshift(options.splice(at,1)[0]);}
                for(const line of options.slice(0,6)){if(blocked.has(String(line.label||"").toLowerCase()))continue;let u=line.url;
                    if(String(u).startsWith("resolve://")){const r=await request("/v1/playback/resolve-line?view=compact","POST",JSON.stringify({ticket:u.slice(10)}));u=(r.line||{}).url;}
                    if(/^https?:/.test(String(u))&&!/\\.(jpg|png)(?:\\?|$)/i.test(u))return direct(u);}
                throw new Error(nameLabel+" 未返回可播放线路");},
        };
    };
}

async function yunDuo(options) {
    let host=trimSlash(options.host||"https://dduotv.com"),api=trimSlash(options.api||host+"/api.php/web"),cookie=options.cookie||"";
    const ua=options.ua||UA,client=options.x_client||options["x-client"]||"8f3d2a1c7b6e5d4c9a0b1f2e3d4c5b6a",
        websign=options.web_sign||options["web-sign"]||"ddtvf65f3a83d8d9ad6f",dev=options.dev||"com.web.player",
        finger=options.id||"WF-2c064bc5b3400788f31b848849bc3a60f835423ba2dfe69d7ea93974c216e4f2",
        sk=options.sk||"WEB-50a8e9c84a1dc05669a692ded99a2dac46527229e607a7be15db88dbc59059d1";
    const headers={"User-Agent":ua,Accept:"application/json","X-Client":client,"web-sign":websign};
    async function login(){if(!options.need_login)return;if(cookie)return;
        const accounts=options.accounts;if(!options.username&&accounts&&accounts.length){options.username=accounts[0].username;options.password=accounts[0].password;}
        if(!options.username||!options.password)throw new Error("YunDuo need_login=true 但缺少 username/password（可由 ENV 提供）");
        const r=await http(api+"/account/login",{method:"POST",body:JSON.stringify({username:options.username,password:options.password}),headers});
        const raw=r.headers&& (r.headers["set-cookie"]||r.headers["Set-Cookie"])||"";const m=String(raw).match(/(?:yunduo_web_session|session)=[^;]+/);if(m)cookie=m[0];}
    async function get(path){await login();const x=await json(path.startsWith("http")?path:api+path,{headers:Object.assign({},headers,cookie?{Cookie:cookie}:{})});
        if(Number(x.code)===401)cookie="",await login();return x;}
    function varint(n){n=BigInt(n);const out=[];do{let b=Number(n&127n);n>>=7n;if(n)b|=128;out.push(b);}while(n);return Uint8Array.from(out);}
    function fieldBytes(n,b){return joinBytes(varint(n*8+2),varint(b.length),b);}
    function fieldInt(n,v){return joinBytes(varint(n*8),varint(v));}
    async function decodeUrl(token,source){const time=Date.now(),nonce=randomHex(16),signature=hex(sha256(`finger=${finger}&id=${dev}&nonce=${nonce}&sk=${sk}&time=${time}&v=1`)).toUpperCase();
        const body=joinBytes(fieldBytes(1,encodeUtf8(token)),fieldBytes(2,encodeUtf8(source)),fieldInt(3,time),fieldBytes(4,encodeUtf8(nonce)),
            fieldBytes(5,encodeUtf8(signature)),fieldBytes(6,encodeUtf8(dev)),fieldInt(7,1));
        const r=await bytes(api+"/decode/url",{method:"POST",body,headers:Object.assign({"Content-Type":"application/x-protobuf",Accept:"application/x-protobuf"},headers,cookie?{Cookie:cookie}:{})});
        const p=protobufParse(r);const u=pbString(p,3);if(!u.startsWith("http"))throw new Error("YunDuo 解码接口未返回 URL");return u;}
    return {
        async home(){const x=await get("/index/home"),classes=[],list=[],seen=new Set();
            for(const c of ((x.data||{}).categories||[])){classes.push({type_id:c.type_name,type_name:c.type_name});for(const v of c.videos||[]){
                const item=card(v);if(item.vod_id&&!seen.has(item.vod_id)){seen.add(item.vod_id);list.push(item);}}}
            return {class:classes,list};},
        homeVod:async()=>{const x=(await get("/index/home")).data||{};return {list:((x.categories||[]).flatMap(c=>c.videos||[])).map(card)};},
        async category(tid,pg,extend){let u="/filter/vod?type_name="+encodeURIComponent(tid)+"&page="+pg+"&sort=hits";for(const [k,v]of Object.entries(extend||{}))if(v&&v!=="全部")u+="&"+encodeURIComponent(k)+"="+encodeURIComponent(v);
            const x=await get(u);return {page:pg,pagecount:x.pageCount||pg+1,total:x.total||0,limit:24,list:(x.data||[]).map(card)};},
        async detail(id){let x=await get("/vod/get_detail?vod_id="+id),d=Array.isArray(x.data)?x.data[0]:x.data;
            if(!d||!d.vod_play_from)x=(await get("/vod/detail_v2?vod_id="+id)).data,d=x&&x.detail||{};
            const from=[],urls=[];if(x&&x.playback&&Array.isArray(x.playback.sources)){for(const s of x.playback.sources){const eps=s.episodes||[];
                from.push(s.display_name||s.from);urls.push(eps.map((e,i)=>`${e.title||"第"+(i+1)+"集"}$v2@${id}@${i+1}@${x.playback.sources.indexOf(s)}`).join("#"));}}
            else{const fs=String(d.vod_play_from||"").split("$$$"),us=String(d.vod_play_url||"").split("$$$");for(let i=0;i<fs.length;i++){if(!us[i])continue;
                from.push(fs[i]);urls.push(us[i].split("#").map(v=>{const [name,url]=v.split("$");return name+"$token@"+url+"@"+fs[i];}).join("#"));}}
            return {list:[Object.assign(vod(d),{vod_id:id,vod_play_from:from.join("$$$"),vod_play_url:urls.join("$$$")})]};},
        async search(keyword){const x=await get("/search/index?wd="+encodeURIComponent(keyword)+"&pg=1"),lower=keyword.toLowerCase();
            return {list:(x.data||[]).map(card).filter(v=>v.vod_id&&v.vod_name.toLowerCase().includes(lower)&&!/https?:|\.com/i.test(v.vod_name))};},
        async play(flag,raw){if(raw.startsWith("token@")){const [,token,source]=raw.split("@");try{const url=await decodeUrl(token,source);
            return direct(url,{"User-Agent":ua,Referer:host});}catch(_){return {parse:1,jx:1,url:host+"/play/unknown?source="+encodeURIComponent(source),header:{"User-Agent":ua,Referer:host}};}}
            if(raw.startsWith("v2@")){const [,id,ep,si]=raw.split("@"),x=await get(`/vod/playback_v2?vod_id=${id}`),source=((x.data||{}).sources||[])[Number(si)||0];
                let e=(source.episodes||[])[(Number(ep)||1)-1]||{},url=e.url;if(url&&!/^https?:/.test(url))url=await decodeUrl(url,source.from);
                if(!url)throw new Error("YunDuo v2 未返回播放地址");return /^https?:/.test(url)&&!/\.(m3u8|mp4|flv|ts|mkv|webm|m4s)(?:[?#]|$)/i.test(url)?
                    {parse:1,jx:1,url,header:{"User-Agent":ua,Referer:host}}:direct(url,{"User-Agent":ua,Referer:host});}
            return direct(raw,{"User-Agent":ua,Referer:host});},
    };
}

async function app99(options) {
    const host=trimSlash(options.host||options.url),user=options.name,signature=options.buildSignature,build=options.buildNumber,
        versionName=options.versionName,packageName=options.package,ua=options.ua||UA,device=encodeUtf8((options.uuid||uuid()).replace(/-/g,"")),version=options.version||versionName;
    if(!host||!user||!signature||!build||!versionName||!packageName)throw new Error("App99 ext 缺少 host/name/buildSignature/buildNumber/versionName/package");
    let token=options.token||"",config={};
    const nonce=()=>base64Encode(Uint8Array.from({length:16},()=>Math.floor(Math.random()*256)));
    const keyText=options.uuid?String(options.uuid).replace(/-/g,""):uuid().replace(/-/g,"");
    const key=encodeUtf8(keyText);if(![16,24,32].includes(key.length))throw new Error("App99 uuid 去除连字符后必须为 16/24/32 字节 AES 密钥");
    async function decode(response){const bytes=base64Decode(response),plain=aesCbcDecrypt(bytes.slice(16),key,bytes.slice(0,16));
        let raw;try{raw=decodeUtf8(plain);JSON.parse(raw);}catch(e){
            try{raw=decodeUtf8(inflateZlib(plain));}catch(inflateError){
                throw new Error("App99 AES 响应既不是 JSON 也不是有效 zlib: "+inflateError.message);}
        }
        return JSON.parse(raw);}
    async function call(path,body){const n=nonce(),stamp=String(Date.now()),iv=Uint8Array.from({length:16},()=>Math.floor(Math.random()*256)),
        data=Object.assign({},body,{timestamp:stamp,nonce:n}),encrypted=base64Encode(joinBytes(iv,aesCbcEncrypt(encodeUtf8(JSON.stringify(data)),key,iv)));
        const sign=hex(sha256(encrypted+":"+stamp+":"+n+":"+token));const headers={"User-Agent":ua,Accept:"application/json","Content-Type":"application/json",client_type:"android",
            uuid:keyText,timestamp:stamp,sign,nonce:n,version,api_version:"v1"};
        return decode(await text(host+path,{method:"POST",body:encrypted,headers}));}
    async function login(){const stamp=Date.now();config=await call("/app/systemInit",{v:versionName,n:user,s:signature,pl:"1",apiVersion:"v2",token:"",timestamp:String(stamp),nonce:nonce()});
        if(!token){const now=Date.now(),deviceId=uuid(),out=await call(options.LoginPath||"/app/userInfo",{os:"android",name:"xiaomi",version:"15",sdkInt:32,device:"xiaomi",brand:"xiaomi",
            manufacturer:"xiaomi",product:"b0q",hardware:"xiaomi",isPhysicalDevice:true,androidId:"V417IR",bootloader:"unknown",display:"V417IR release-keys",host:"a11-gz01-test",tags:"release-keys",
            type:"user",finger:"xiaomi/b0q/b0q:15/V619IR/613:user/release-keys",app:{version:versionName,name:user,package:packageName,buildNumber:build,buildSignature:signature,install:now,update:now},
            did:deviceId,apiVersion:"v2",channel:"",token:"",timestamp:String(now),nonce:nonce()});token=((out.userInfo||{}).user_token)||"";}}
    await login();
    return {
        home:async()=>{const categories=((config.categorys||{}).data)||[],filters={};for(const c of categories){filters[c.id]=[];
            for(const [key,name,arr] of [["class","类型",(c.type_extend||{}).class],["area","地区",(c.type_extend||{}).areas],["lang","语言",(c.type_extend||{}).lang],["year","年份",(c.type_extend||{}).years]])
                if(arr)filters[c.id].push({key,name,value:arr.map(v=>({n:v,v}))});}
            return {class:categories.map(c=>({type_id:c.id,type_name:c.name})),filters};},
        homeVod:async()=>{const now=Date.now(),x=await call("/vod/search",{kw:"",page:"1",limit:21,pid:"1",orderBy:"time",isCategory:1,token:"",timestamp:String(now),nonce:nonce()});return {list:(x.data||[]).map(vod)};},
        async category(tid,pg){const now=Date.now(),x=await call("/vod/search",{kw:"",page:String(pg),limit:21,pid:tid,orderBy:"time",isCategory:1,token,timestamp:String(now),nonce:nonce()});
            return {page:pg,pagecount:x.page_count||1,list:(x.data||[]).map(v=>vod(v))};},
        async detail(id){const now=Date.now(),x=(await call("/vod/detail",{id,eps:"1",v:"2.0.0",pl:1,token,timestamp:String(now),nonce:nonce()})).data||{};
            const names=String(x.play_from||"").split("$$$"),urls=String(x.play_url||"").split("$$$"),players=config.player||{};
            return {list:[Object.assign(vod(x),{vod_id:id,vod_play_from:names.map(n=>(Object.values(players).find(p=>p.code===n)||{}).name||n).join("$$$"),
                vod_play_url:urls.map((group,i)=>group.split("#").map(v=>v+"@"+(names[i]||"")).join("#")).join("$$$")})]};},
        async search(keyword){const now=Date.now(),x=await call("/vod/search",{kw:keyword,page:"1",limit:21,pid:"",orderBy:"time",isCategory:0,token,timestamp:String(now),nonce:nonce()});
            return {list:(x.data||[]).map(vod)};},
        async play(flag,raw){const [url,code]=raw.split("@"),players=config.player||{},player=players[code]||{};if(Number(player.type||0)===0&&/^https?:/.test(url))return direct(url,{"User-Agent":ua});
            const parsers=(config.parser_api||[]);for(const parser of parsers){
            if(player.parseUrl&&!String(player.parseUrl).split(",").includes(String(parser.id)))continue;
            const x=(await call("/app/vodParser",{id:parser.id,url,token,timestamp:String(Date.now()),nonce:nonce()})).data;if(/^https?:/.test(String(x)))return direct(x);}
            if(/^https?:/.test(url))return direct(url,{"User-Agent":ua});throw new Error("App99 没有可用解析器");},
    };
}

async function appV7(options) {
    const host=trimSlash(options.host),required=["version","version_number","pk_id","build_time","sign_md5","apk_length","user_agent"];
    if(!host||required.some(k=>!options[k]&&options[k]!==0))throw new Error("AppV7 ext 缺少 host/version/version_number/pk_id/build_time/sign_md5/apk_length/user_agent");
    const key=hexToBytes(md5(options.build_time+"^~!@#[-"+options.pk_id)),privateKey=options.private_key||"",routes={};
    const headers={"User-Agent":options.user_agent,"Content-Type":"text/plain",version:options.version,"version-number":options.version_number,
        "pk-id":options.pk_id,"build-time":options.build_time,platform:options.platform||"", "platform-version":options.platform_version||""};
    function body(method,data){const payload=JSON.stringify({method,data:Object.assign({},data,{token:""}),csrf:Date.now()}),iv=Uint8Array.from({length:16},()=>Math.floor(Math.random()*256));
        return base64Url(joinBytes(iv,aesCbcEncrypt(encodeUtf8(payload),key,iv)));}
    async function api(method,data){const raw=await text(host+"/v7/logs",{method:"POST",body:body(method,data),headers});
        let source=raw.trim();if(!/^[{[]/.test(source)){if(!privateKey)throw new Error("AppV7 返回 RSA 密文，但 ext.private_key/ENV 未提供，无法精确解密");
            source=decodeUtf8(rsaPublicDecrypt(hexToBytes(source),privateKey));}
        const x=JSON.parse(source);if(String(x.code)!=="1")throw new Error("AppV7 code="+x.code);return x;}
    const cards=x=>(x||[]).filter(v=>v.vod_id&&v.vod_name).map(v=>({vod_id:v.vod_id,vod_name:v.vod_name,vod_pic:v.vod_pic,vod_remarks:v.vod_remarks||v.vod_year}));
    async function search(text,pg,tid){const data={text,pg};if(tid)data.tid=tid;return api("search",data);}
    return {
        home:async()=>({class:["电影","电视剧","综艺","动漫"].map((n,i)=>({type_id:String(i+1),type_name:n})),filters:{}}),
        homeVod:async()=>({list:cards((await search(" ",1)).data)}),
        async category(tid,pg){const x=await search(" ",pg,tid);return {page:x.page||pg,pagecount:x.pagecount||pg,limit:x.limit||20,total:x.total||0,list:cards(x.data)};},
        async detail(id){const x=await api("video_detail",{id,sign_md5:options.sign_md5,apk_path:"",apk_length:options.apk_length}),v=((x.data||{}).vod_info)||{};
            const from=[],urls=[],counter={};
            for(const p of v.vod_url_with_player||[]){const base=p.name||p.code||"线路",index=(counter[base]=(counter[base]||0)+1),route=base+(index>1?"_"+index:"");
                const episodes=String(p.url||p.urls||"").split("#").filter(x=>x.includes("$"));if(!episodes.length)continue;
                routes[route]={code:p.code||"",parse_api:p.parse_api||"",extra_parse_api:p.extra_parse_api||"",parse_secret:!!p.parse_secret};from.push(route);urls.push(episodes.join("#"));}
            return {list:[Object.assign(vod(v),{vod_id:id,vod_play_from:from.join("$$$"),vod_play_url:urls.join("$$$")})]};},
        async search(keyword,pg){return {list:cards((await search(keyword,pg)).data)};},
        async play(flag,raw){if(/\.(m3u8|mp4|mkv|mov|flv|avi|ts)(?:[?#]|$)/i.test(raw))return direct(raw,{"User-Agent":options.user_agent});
            const route=routes[flag],tryUrl=async value=>{try{const source=await text(value,{headers:{"User-Agent":options.user_agent}}),x=JSON.parse(source);return x.url||(x.data||{}).url||"";}catch(_){return "";}}
            if(!route)throw new Error("AppV7 播放线路信息不存在，请先访问详情");
            if(route.parse_secret){const x=await api("secret_parse_api_url",{url:raw,player_code:route.code});const u=x.data&&x.data.url;if(u)return direct(u,{"User-Agent":options.user_agent});throw new Error("AppV7 secret parser 未返回 URL");}
            const parsers=[route.parse_api,route.extra_parse_api].join("\n").split("\n").filter(x=>/^https?:/.test(x)).slice(0,3);
            for(const p of parsers){const url=p.includes("{url}")?p.replace("{url}",encodeURIComponent(raw)):p+encodeURIComponent(raw),u=await tryUrl(url);if(u)return direct(u,{"User-Agent":options.user_agent});}
            throw new Error("AppV7 解析器无法精确解析该资源");},
    };
}

async function hxq(options) {
    const host=trimSlash(options.host||options.url||"https://hxqapi.hiyun.tv"),channel=["npHKizhZnQPBj4i_b07o","MexJZ4EcjqR8Yn1uw_i3","PIeNuuJuDVVutWUwycHi"];
    if(options.carrier&&!channel.includes(options.carrier))channel.unshift(options.carrier);
    let uid=options.uid||randomString(20),said=options.said||randomHex(16),oa=randomHex(16),refer=options.refer||"rSwCIIUMYCiHZXIVfgxlxylE9eGqfmwMg5V8mRSBB55vN8P3bNpXkUrv9MFhYOvm",
        authToken=options["auth-token"]||options.auth_token||"",authUid=options["auth-uid"]||options.auth_uid||"",rpc=trimSlash(options.rpc||""),install=Date.now()-1209600000;
    let booted=false;
    const digest=md5(uid),aesKey=encodeUtf8("f349wghhe784tqwh"),aesIv=encodeUtf8("d3w8hf94fidk38lk");
    const headers={
        vc:"a_8350",vn:"6.9",ch:"qq","User-Agent":"HanjuTV/6.9 (25128PNA1C; Android 17; Scale/2.00)","Accept-Encoding":"gzip",Connection:"Keep-Alive",app:"hj"
    };
    const signed=()=>{const signBody=`{"emu":0,"ou":0,"it":${install},"iit":${install},"bs":0,"uid":"${uid}","pc":0,"tm":81,"d8m":"0,0,0,0,0,0,0,4","md":"25128PNA1C","maker":"Xiaomi","osv":"17","br":95,"rpc":0,"scc":2,"plc":6,"toc":19,"tsc":10,"ts":${Date.now()},"pa":1,"crec":0,"nw":2,"px":"0","isp":"","ai":"${said}","oa":"${oa}","dpc":0,"dsc":0,"qpc":0,"apad":0,"pk":"com.babycloud.hanju"}`;
        const sign=base64Encode(aesCbcEncrypt(encodeUtf8(signBody),encodeUtf8(digest.slice(0,16)),encodeUtf8(digest.slice(16,32)))),
            uk=base64Encode(aesCbcEncrypt(encodeUtf8(uid),aesKey,aesIv));
        const h=Object.assign({},headers,{said,uk,sign});if(authToken)h["auth-token"]=authToken;if(authUid)h["auth-uid"]=authUid;return h;};
    function decryptEnvelope(x){if(typeof x.data!=="string")return x;let keyText=x.key;if(!keyText&&x.ts)keyText=md5(uid+x.ts);if(!keyText)return x;
        const hash=md5(keyText+"34F9Q53w/HJW8E6Q"),encrypted=base64Decode(x.data),key=encodeUtf8(hash.slice(0,16)),iv=encodeUtf8(hash.slice(16,32));let plainBytes;
        plainBytes=aesCbcDecryptEither(encrypted,key,iv);
        const plain=decodeUtf8(plainBytes);
        return JSON.parse(plain.replace(/[\x00-\x1f\x7f-\x9f]/g,""));}
    async function api(path,needsSign=false,decrypt=true){if(needsSign&&!booted){booted=true;try{await text(host+"/api/common/configs",{headers:signed()});}catch(_){}}const h=needsSign?signed():headers;
        const raw=await text(host+path,{headers:h});const x=JSON.parse(raw||"{}");return decrypt?decryptEnvelope(x):x;}
    function first(...values){return values.find(v=>v!=null&&String(v)!=="null"&&String(v)!=="")||"";}
    function hxPic(x){return first(x.cover,x.coverUrl,x.thumb,x.poster,x.image,x.pic);}
    function hxCard(x){return {vod_id:String(first(x.sid,x.seriesId,x.id)),vod_name:first(x.name,x.title),
        vod_pic:hxPic(x),vod_remarks:[({1:"韩剧",2:"综艺",3:"电影"})[Number(x.category)],x.count?x.count+"集":"",x.isFinished===true?"完结":x.isFinished===false?"更新中":""].filter(Boolean).join(" · ")};}
    function categoryFilters(type){const cates={ "1":[["青春校园","5"],["都市爱情","6"],["偶像恋爱","7"],["科幻异能","10"],["奇幻穿越","11"],["悬疑刑侦","14"],["家庭情感","16"],["恐怖惊悚","82"],["成长治愈","98"]],
        "2":[["娱乐搞笑","20"],["真人秀","21"],["脱口秀","29"],["旅游冒险","22"],["Idol团综","25"],["音乐放送","28"]],"3":[["动作","53"],["喜剧","54"],["爱情","55"]] }[type]||[];
        return [{key:"cid",name:"类型",value:[{n:"全部",v:"-1"},...cates.map(([n,v])=>({n,v}))]},
            {key:"sort",name:"排序",value:["new","hot","score"].map((v,i)=>({n:["最新","最热","好评"][i],v}))},
            {key:"year",name:"年份",value:["-1","2027","2026","2025","2024","2023","2022","2021","2020","2015-2019","1-2014"].map(v=>({n:v==="-1"?"全部":v,v}))}];}
    async function categoryRows(tid,pg,extend){const type=["new","c1","jx","精选","热门推荐"].includes(tid)?"1":tid==="2"||tid==="variety"||tid==="热播综艺"?"2":tid==="3"?"3":"1",
        cid=extend.cid||"-1",sort=extend.sort||(tid==="2"||tid==="variety"?"hot":"new"),year=extend.year||"-1";
        let q=`stype=${type}&sort=${encodeURIComponent(sort)}&page=${pg}`;if(year!=="-1")q+=`&year=${encodeURIComponent(year)}&${cid!=="-1"?"cate":"cid"}=${encodeURIComponent(cid)}`;
        else if(cid!=="-1")q+="&cid="+encodeURIComponent(cid);
        const rows=(await api("/api/series/cate?"+q,false,false)).seriesList||[];return rows.map(hxCard);}
    async function normalDetail(sid){const response=await api("/api/series2/detail/normal?sid="+encodeURIComponent(sid)+"&refer="+encodeURIComponent(refer),true,true),items=response.buckets||[];
        return items.length?items:[{sid,title:"正片"}];}
    async function episodes(sid,detail){let rows=(detail||{}).playItems;if(!rows||!rows.length)rows=((await api("/api/series2/detail/normal?sid="+encodeURIComponent(sid)+"&refer="+encodeURIComponent(refer),true,true)).playItems||[]);
        if(!rows.length)rows=(await api("/api/series2/episodes?sid="+encodeURIComponent(sid),true,true)).playItems||[];
        return rows.map((e,i)=>({pid:first(e.pid,e.programId,e.id),title:first(e.title,e.name,"第"+(i+1)+"集"),number:Number(e.serialNo||e.sort||i+1)})).filter(e=>e.pid).sort((a,b)=>a.number-b.number);}
    async function episodeSecret(pid){const x=await api("/api/series2/episode/detail?pid="+encodeURIComponent(pid)+"&refer="+encodeURIComponent(refer),true,true);
        const play=(x.playItem||{}),source=((play.sources||[])[0]||{}),scid=source.scid;let smid=digest;if(source.data){
            const data=JSON.parse(decodeUtf8(aesCbcDecryptEither(base64Decode(source.data),encodeUtf8("e2320a0c5c7320a9"),encodeUtf8("cf99167f1f087475"))));
            smid=((data||[])[0]||{}).smid||smid;}
        return [scid,smid,source.page||play.srcUrl||""];}
    async function localRpcSign(qs){if(!rpc)return "";try{const x=await postJson(rpc+"/sign",{qs,uid,said},headers);
        const value=x.sign||x.result?.sign||x.result||x.data?.sign||x.data||"";return typeof value==="string"?value:"";}catch(_){return "";}}
    function fallbackSign(query){const map={};for(const part of query.split("&"))if(part){const [k,v]=part.split("=");if(k!=="sign")map[k]=decodeURIComponent(v||"");}
        const keys=Object.keys(map).sort().reverse();return md5(keys.map(k=>"&"+k+"="+map[k]).join("")+"&2E159Q/Z8979WckQ");}
    async function resolved(pid){const [scid,smid,webUrl]=await episodeSecret(pid);if(!scid)return webUrl?[webUrl]:[];
        for(const pidAttempt of [pid,...channel.filter(x=>x!==pid)]){const stamp=Math.floor(Date.now()/1000),values={t:String(stamp),dt:"android",version:"6.9",uuid:randomString(32),pid:pidAttempt,scid,re:"1",sq:options.sq||"10",udid:digest};
            const qs=["t","dt","version","uuid","udid","pid","scid","re","sq"].map(k=>k+"="+values[k]).join("&"),sign=(await localRpcSign(qs))||fallbackSign(qs);
            const q=`t=${stamp}&dt=android&version=6.9&uuid=${values.uuid}&pid=${encodeURIComponent(pidAttempt)}&scid=${encodeURIComponent(scid)}&re=1&sq=${encodeURIComponent(options.sq||"10")}&sign=${encodeURIComponent(sign)}`;
            const result=await api("/api/series/rslvV4?"+q,true,false);const urls=[];
            for(const row of result.datas||[]){let data=String(row.data||""),plain="",extra=smid||digest;
                try{const hash=md5(extra+"34F9Q53w/HJW8E6Q");if(rpc){const out=await postJson(rpc+"/dec",{data,extra,smid:extra,uid},headers),
                    value=out.result?.plain||out.result?.data||out.result||out.data?.plain||out.data||out.plain||"";plain=typeof value==="string"?value:"";}
                    if(!plain)plain=decodeUtf8(aesCbcDecryptEither(base64Decode(data),encodeUtf8(hash.slice(0,16)),encodeUtf8(hash.slice(16,32))));
                    const obj=JSON.parse(plain),url=obj.playUrl||obj.url||obj.page||obj.m3u8; if(url)urls.push(url);
                }catch(_){const m=data.match(/https?:\/\/[^\s"']+/);if(m)urls.push(m[0]);}}
            if(urls.length)return [...new Set(urls)];
        }
        return [];}
    return {
        async home(){return {class:[["rank","排行榜"],["1","韩剧"],["2","综艺"],["3","电影"],["star","明星"]].map(([id,n])=>({type_id:id,type_name:n})),filters:{1:categoryFilters("1"),2:categoryFilters("2"),3:categoryFilters("3")}};},
        async homeVod(){const x=await api("/api/series/index?offset=0",false,false);return {list:(x.seriesList||[]).slice(0,48).map(hxCard)};},
        async category(tid,pg,extend){if(tid==="star"){const x=await api("/api/search/s5?k="+encodeURIComponent(extend.smode&&extend.smode.replace(/^name:/,"")||"金")+"&srefer=star&type=0&page="+pg,true,true);
            return {page:pg,list:(x.starList||[]).map(s=>({vod_id:"star|"+first(s.sid,s.id)+"|"+s.name,vod_name:s.name,vod_pic:hxPic(s),vod_remarks:"明星"}))};}
            if(tid==="rank"){const x=await api("/api/series/rank?rid="+encodeURIComponent(extend.rid||"1")+"&page="+pg,false,false);return {page:pg,list:(x.seriesList||[]).map(hxCard)};}
            return {page:pg,pagecount:pg+1,list:await categoryRows(tid,pg,extend)};},
        async detail(id){if(id.startsWith("star|")){const [,starId,name]=id.split("|"),x=await api("/api/search/s5?k="+encodeURIComponent(name)+"&srefer=star&type=0&page=1",true,true);
            const episodes=[];for(const v of x.seriesList||[])episodes.push(v.name+"$"+v.sid);
            return {list:[{vod_id:id,vod_name:name,vod_play_from:"韩小圈明星",vod_play_url:episodes.join("#")}]};}
            const d=(await api("/api/series/detail?sid="+encodeURIComponent(id),false,false)).series||{},from=[],urls=[],buckets=await normalDetail(id);
            for(const bucket of buckets){const eps=await episodes(bucket.sid,id===bucket.sid?d:null),values=eps.map(e=>`${e.title}$${e.pid}`);if(values.length){from.push(bucket.title||"正片");urls.push(values.join("#"));}}
            return {list:[{vod_id:id,vod_name:first(d.name,id),vod_pic:hxPic(d),vod_year:String(d.publishTime||"").slice(0,4),vod_content:clean(first(d.intro,d.shorthand)),
                vod_remarks:first(d.score,d.rankScore,d.remark),vod_play_from:from.join("$$$"),vod_play_url:urls.join("$$$")}]};},
        async search(keyword,pg){const x=await api(`/api/search/s5?k=${encodeURIComponent(keyword)}&srefer=search_input&type=0&page=${pg}`,true,true);
            const rows=(x.seriesList||[]).concat((x.seriesData||{}).seriesList||[]);return {page:pg,list:rows.map(hxCard)};},
        async play(flag,raw){if(/^https?:/.test(raw))return direct(raw,{"User-Agent":"tdc.8350"});
            let pid=raw,index=0;if(raw.includes("~~")){index=Number(raw.slice(raw.lastIndexOf("~~")+2))||0;pid=raw.slice(0,raw.lastIndexOf("~~"));}
            const urls=await resolved(pid);if(!urls.length)throw new Error("Hxq 未能获取播放地址（服务器签名/RPC 解密可能需要 ext.rpc）");
            const values=urls.map((url,i)=>({n:"线路"+(i+1),v:url}));
            const position=Math.min(index,values.length-1);
            const target=values[position].v;
            if(!/\.(?:m3u8|mp4|flv|mkv|mpd|ts)(?:[?#]|$)/i.test(target)) return {parse:1,jx:0,url:target,header:{"User-Agent":UA,Referer:host}};
            return Object.assign(direct(target,{"User-Agent":"tdc.8350"}),values.length>1?{quality:{values,position}}:{});},
    };
}

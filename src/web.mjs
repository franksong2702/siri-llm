import { PERSONAL, PANEL_ORIGIN, personalPanelRequest } from "./personal-policy.mjs";
import { ENTRY_PATH, OAUTH_HOST, PANEL_PATH } from "./constants.mjs";
import { complete, log, setLogLevel } from "./log.mjs";
import { headerOf } from "./headers.mjs";
import { loadArgs } from "./settings.mjs";
import { ApiError, handleApi } from "./web-api.mjs";
import { checkToken, issueToken, randomToken, redeemPanelLaunch, readPanelChannel, consumePanelNonce } from "./web-auth.mjs";
import { createScriptCipher } from "./panel-script-crypto.mjs";
import { pageHeaders, renderNoticePage, renderPanelPage } from "./web-page.mjs";

/** 面板页面调用接口时，在这个请求头里带访问令牌（自定义请求头会让别的网页无法跨站发请求） */
const TOKEN_HEADER = "x-siri-token";
const EXPIRED = ["回到 iOS 设置，点千问的「反馈与申诉」。", "会重新打开设置面板。"];

const reasonOf = error => error?.message ?? String(error);

/**
 * 看请求落在哪个地址上。
 * @param {string} url 请求地址
 * @returns {{kind:"entry"|"page"|"api"|"missing",token?:string,action?:string}} entry 是「反馈与申诉」页面；page 是面板页面（token 是地址里带的令牌）；api 是面板接口（action 是操作名）
 */
export function route(url) {
	if (PERSONAL && !url.startsWith(PANEL_ORIGIN + "/") && !url.startsWith(`https://${OAUTH_HOST}${ENTRY_PATH}`)) return { kind: "missing" };
	const match = /^https:\/\/[^/?#]+(\/[^?#]*)(?:\?([^#]*))?/.exec(url);
	if (!match) return { kind: "missing" };
	const [, path, query = ""] = match;
	if (path === ENTRY_PATH && (!PERSONAL || url.startsWith(`https://${OAUTH_HOST}/`))) return { kind: "entry" };
	if (PERSONAL && !url.startsWith(PANEL_ORIGIN + "/")) return { kind: "missing" };
	if (path === PANEL_PATH) return { kind: "page", token: /(?:^|&)t=([0-9a-f]+)(?:&|$)/.exec(query)?.[1] ?? "" };
	if (PERSONAL && path === `${PANEL_PATH}diagnostics`) return { kind: "diagnostics" };
	if (path.startsWith(`${PANEL_PATH}api/`)) return { kind: "api", action: path.slice(PANEL_PATH.length + 4) };
	return { kind: "missing" };
}

const respond = (status, headers, body) => ({ response: { status, headers, body } });
const html = (status, nonce, body, script = false) => respond(status, pageHeaders(nonce, { script }), body);
const json = (status, data) => respond(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }, JSON.stringify(data));
/** 每个页面响应用一个新的随机数（内容安全策略要用） */
const newNonce = () => randomToken(16);
const plainPage = (status, title, detail) => respond(status, { "Content-Type":"text/html; charset=utf-8", "Cache-Control":"no-store", "Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'", "Referrer-Policy":"no-referrer" }, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Siri LLM Personal</title><h1>${title}</h1><p>${detail}</p>`);
function personalDiagnostic(){
 const yes=x=>x?"YES":"NO";
 return plainPage(200,"Siri LLM Personal 1.7.0-personal.3","Local script reached. Secure random: "+yes(typeof globalThis.crypto?.getRandomValues==="function")+"; SubtleCrypto: "+yes(!!globalThis.crypto?.subtle)+"; TextEncoder: "+yes(typeof globalThis.TextEncoder==="function")+"; Script AES-GCM: bundled. No credentials collected.");
}

// 在 iOS 设置里点「反馈与申诉」：直接跳到带令牌的面板地址（不缓存，旧令牌不会被浏览器记住）
function entry() {
	const url = `${PERSONAL ? PANEL_ORIGIN : `https://${OAUTH_HOST}`}${PANEL_PATH}?t=${issueToken()}`;
	log.info("已跳转到设置面板");
	return respond(302, { Location: url, "Cache-Control": "no-store", ...(PERSONAL && { "Referrer-Policy": "no-referrer" }) }, "");
}

/**
 * 打开面板页面。令牌不对或过期时给提示页。
 * @param {string} token 地址里带的令牌
 * @returns {object} 交给 `$done` 的内容
 */
function panel(token) {
	const nonce = newNonce();
	if (PERSONAL) {
		const channel=redeemPanelLaunch(token);
		if (!channel) return html(403,nonce,renderNoticePage({heading:"链接已过期",lines:EXPIRED,nonce}));
		return html(200,nonce,renderPanelPage({token:channel.token,channelKey:channel.secret,nonce}),true);
	}
	if (!checkToken(token)) {
		log.warn("面板链接已过期或令牌不对");
		return html(403, nonce, renderNoticePage({ heading: "链接已过期", lines: EXPIRED, nonce }));
	}
	return html(200, nonce, renderPanelPage({ token, nonce }), true);
}

/**
 * 处理面板接口请求：必须是同站的 POST，并带着正确的令牌。
 * @param {{method?:string,headers?:Record<string,string>,body?:string}} request 请求
 * @param {string} action 操作名
 * @returns {Promise<object>} 交给 `$done` 的内容
 */
async function api(request, action) {
	if (request.method !== "POST") return json(405, { ok: false, error: "只支持 POST。" });
	if (PERSONAL && !personalPanelRequest(request.headers)) return json(403, { ok: false, error: "Origin rejected" });
	// 浏览器会标明请求从哪里发起；不是面板自己发的（比如别的网页），一律拒绝
	const site = headerOf(request.headers, "sec-fetch-site");
	if (site && site !== "same-origin") return json(403, { ok: false, error: "不允许从别的网页调用。" });
	if (PERSONAL) return encryptedApi(request,action);
	if (!checkToken(headerOf(request.headers, TOKEN_HEADER))) return json(401, { ok: false, error: "链接已过期，请回到设置里重新打开。" });
	try {
		return json(200, await handleApi(action, request.body));
	} catch (error) {
		if (error instanceof ApiError) return json(error.status, { ok: false, error: error.message });
		throw error;
	}
}

async function encryptedApi(request,action) {
	const token=headerOf(request.headers,TOKEN_HEADER);
	const channel=readPanelChannel(token);
	if(!channel) return json(401,{ok:false,error:"Reopen from iOS Settings"});
	let envelope,decoded,cipher;
	try {
		if(typeof request.body!=="string" || request.body.length>240000) throw new Error("Invalid body");
		envelope=JSON.parse(request.body);
		cipher=createScriptCipher(channel.secret,token);
		decoded=await cipher.open("request",action,envelope);
	} catch { return json(400,{ok:false,error:"Encrypted local channel required"}); }
	if(!consumePanelNonce(token,envelope.iv)) return json(401,{ok:false,error:"Reopen from iOS Settings"});
	let status=200,data;
	try { data=await handleApi(action,JSON.stringify(decoded)); }
	catch(error) { status=error instanceof ApiError?error.status:500; data={ok:false,error:error instanceof ApiError?error.message:"Local operation failed"}; }
	return json(status,await cipher.seal("response",action,data,envelope.iv));
}

/**
 * http-request 脚本入口：负责两个地址 ——
 * 「反馈与申诉」页面（跳到设置面板）和设置面板（页面 + 接口）。这些地址都不会真的访问千问。
 * @returns {Promise<void>} `$done` 被调用后结束
 */
export async function run() {
	let target = { kind: "missing" };
	try {
		setLogLevel(loadArgs().LogLevel);
		const request = globalThis.$request ?? {};
		target = route(request.url ?? "");
		log.debug(`设置面板请求：${request.method} ${target.kind}`);
		if (target.kind === "entry") {
			if (PERSONAL && (request.method !== "GET" || headerOf(request.headers, "origin") || !["", "none"].includes(headerOf(request.headers, "sec-fetch-site")))) return complete(json(403, { ok: false, error: "Open from iOS Settings" }));
			return complete(entry());
		}
		if (target.kind === "page") {
			if(PERSONAL && request.method!=="GET") return complete(json(405,{ok:false,error:"GET only"}));
			return complete(panel(target.token));
		}
		if (target.kind === "diagnostics") return complete(request.method==="GET"?personalDiagnostic():json(405,{ok:false,error:"GET only"}));
		if (target.kind === "api") return complete(await api(request, target.action));
		complete(respond(404, { "Content-Type": "text/plain; charset=utf-8" }, "Not Found"));
	} catch (error) {
		if (PERSONAL) {
			const code = error?.message==="Secure randomness unavailable"?"P03-RANDOM":error?.message==="Token storage unavailable"||error?.message==="Channel storage unavailable"?"P03-STORAGE":target.kind==="page"?"P03-PAGE":target.kind==="api"?"P03-API":"P03-ENTRY";
			return complete(target.kind==="api"?json(503,{ok:false,error:code}):plainPage(503,"Siri LLM Personal: "+code,"Local panel unavailable. Do not enter credentials. Reopen from iOS Settings."));
		}
		log.error(reasonOf(error));
		const message = `面板出错了：${reasonOf(error)}`;
		const nonce = newNonce();
		complete(target.kind === "api" ? json(500, { ok: false, error: message }) : html(500, nonce, renderNoticePage({ heading: "出错了", lines: [message], nonce })));
	}
}

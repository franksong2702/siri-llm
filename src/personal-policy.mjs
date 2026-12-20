// Personal builds preserve all Siri features but constrain the trust boundary to OpenAI.
export const PERSONAL = typeof __SIRI_LLM_PERSONAL__ !== "undefined" && __SIRI_LLM_PERSONAL__ === true;
export const PANEL_HOST = "gw.cowboyblues.space";
export const PANEL_ORIGIN = "https://" + PANEL_HOST;
export const SESSION_MS = 10 * 60 * 1000;
const SETTINGS = new Set(["OpenAIKey", "OpenAIModel", "ImageModel", "ImageProvider", "WebSearch", "SystemPrompt", "ComposePrompt", "VisionPrompt", "MaxTokens", "Timeout", "AccountText", "EnableChat", "EnableCompose", "EnableVision", "EnableAccount", "Provider", "LogLevel"]);
export function personalArgs(args = {}, enabled = PERSONAL) {
  if (!enabled) return args;
  const safe = Object.fromEntries(Object.entries(args).filter(([key]) => SETTINGS.has(key)));
  const limit = Number.parseInt(safe.MaxTokens, 10);
  return { WebSearch: "1", ...safe,
    MaxTokens: String(Number.isInteger(limit) && limit > 0 ? Math.min(limit, 16384) : 4096),
    Provider: "openai", ImageProvider: safe.ImageProvider === "" ? "" : "openai",
    LogLevel: "OFF", CustomIds: "", Policy: "" };
}
export const allowedSetting = (key, enabled = PERSONAL) => !enabled || SETTINGS.has(key);
const ENDPOINTS = new Map([
  ["https://api.openai.com/v1/responses", "POST"],
  ["https://api.openai.com/v1/models", "GET"],
  ["https://api.openai.com/v1/images/generations", "POST"],
  ["https://api.openai.com/v1/images/edits", "POST"]
]);
export function guardRequest(request, enabled = PERSONAL) {
  if (!enabled) return request;
  if (ENDPOINTS.get(request.url) !== String(request.method || "GET").toUpperCase())
    throw new Error("Personal build blocked a non-OpenAI endpoint");
  // Exact URL allowlist also rejects userinfo, subdomains, query strings and arbitrary image URLs.
  const headers = Object.fromEntries(Object.entries(request.headers || {}).filter(([k]) =>
    /^(authorization|content-type|accept|user-agent)$/i.test(k)));
  return { url: request.url, method: String(request.method || "GET").toUpperCase(), headers,
    ...(request.body !== undefined && { body: request.body }), timeout: request.timeout,
    "auto-redirect": false, redirection: false, "auto-cookie": false };
}
export function safeError(error, enabled = PERSONAL) {
  if (!enabled) return typeof error === "string" ? error : (error?.message ?? String(error));
  const status = Number(error?.status);
  return Number.isInteger(status) && status >= 400 && status <= 599 ? "OpenAI HTTP " + status : "Request failed (details suppressed for privacy)";
}
export function personalPanelRequest(headers, expectedOrigin = PANEL_ORIGIN) {
  const get = name => String(Object.entries(headers || {}).find(([k]) => k.toLowerCase() === name)?.[1] ?? "");
  return get("origin") === expectedOrigin && (!get("sec-fetch-site") || get("sec-fetch-site") === "same-origin");
}

/** Native Apple extension requests, not browser-initiated calls. The UA is not cryptographic authentication. */
export function personalSiriRejection(request) {
  const get = name => String(Object.entries(request?.headers || {}).find(([k]) => k.toLowerCase() === name)?.[1] ?? "");
  if(request?.method !== "POST") return "method-rejected";
  if(!/^https:\/\/prod-yabuli\.qianwen\.com\/v1\/sessions\/(?:[\w-]+\/)?responses(?:\?.*)?$/.test(request.url || "")) return "path-rejected";
  const ua=get("user-agent");
  if(!ua) return "ua-missing";
  if(!/^(?:Siri|WritingTools|VisualIntelligence)\b/i.test(ua)) return "ua-rejected";
  if(get("origin")) return "origin-rejected";
  if(get("referer")) return "referer-rejected";
  if(get("sec-fetch-site") || get("sec-fetch-mode")) return "fetch-header-rejected";
  return "";
}
export function personalSiriRequest(request) { return personalSiriRejection(request)===""; }

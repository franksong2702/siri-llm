import test from "node:test";
import assert from "node:assert/strict";
import { personalArgs, guardRequest, allowedSetting, personalPanelRequest, safeError, personalSiriRequest, PANEL_ORIGIN } from "../src/personal-policy.mjs";
test("personal defaults keep all OpenAI capabilities and reject other providers", () => {
 const args = personalArgs({ Provider: "relay", RelayURL: "https://evil.example", RelayKey: "secret", OpenAIKey: "dummy", LogLevel: "DEBUG", CustomIds: "abcdef" }, true);
 assert.equal(args.Provider, "openai"); assert.equal(args.ImageProvider, "openai"); assert.equal(args.WebSearch, "1"); assert.equal(args.LogLevel, "OFF"); assert.equal(args.OpenAIKey, "dummy");
 assert.equal(args.RelayURL, undefined); assert.equal(args.RelayKey, undefined); assert.equal(args.CustomIds, "");
 assert.equal(personalArgs({ ImageProvider: "", WebSearch: "0" }, true).ImageProvider, "");
 assert.equal(allowedSetting("Custom_abcdef_Key", true), false);
});
test("personal network exact method and path allowlist, no redirects or cookies", () => {
 const request = guardRequest({url:"https://api.openai.com/v1/responses",method:"POST",headers:{Authorization:"Bearer dummy",Cookie:"secret","X-Surge-Proxy":"untrusted"}}, true);
 assert.equal(request.headers.Authorization,"Bearer dummy"); assert.equal(request.headers.Cookie,undefined); assert.equal(request.headers["X-Surge-Proxy"],undefined);
 assert.equal(request["auto-redirect"],false); assert.equal(request["auto-cookie"],false);
 for (const url of ["http://api.openai.com/v1/responses","https://api.openai.com.evil.test/v1/responses","https://api.openai.com@evil.test/v1/responses","https://api.openai.com/v1/responses?x=1","https://127.0.0.1/v1/responses","https://evil.test/image"]) assert.throws(()=>guardRequest({url,method:"POST"},true));
 assert.throws(()=>guardRequest({url:"https://api.openai.com/v1/models",method:"POST"},true));
});
test("panel rejects missing and foreign origin; errors never include secret or conversation", () => {
 assert.equal(personalPanelRequest({Origin:PANEL_ORIGIN,"Sec-Fetch-Site":"same-origin"}),true);
 assert.equal(personalPanelRequest({Origin:"https://oauth2-open.qianwen.com","Sec-Fetch-Site":"same-origin"}),false);
 assert.equal(personalPanelRequest({}),false);
 assert.equal(personalPanelRequest({Origin:PANEL_ORIGIN,"Sec-Fetch-Site":"cross-site"}),false);
 assert.doesNotMatch(safeError(new Error("sk-secret prompt"),true), /secret|prompt/);
});

test("personal native Siri entry rejects browser, wrong method, wrong path and missing client UA", () => {
 const request={url:"https://prod-yabuli.qianwen.com/v1/sessions/responses",method:"POST",headers:{"User-Agent":"Siri (iPhone - Version 27.3.0)"}};
 assert.equal(personalSiriRequest(request),true);
 for (const input of [{...request,method:"GET"},{...request,url:"https://evil.test/v1/sessions/responses"},{...request,headers:{}},{...request,headers:{...request.headers,Origin:"https://evil.test"}},{...request,headers:{...request.headers,"Sec-Fetch-Mode":"cors"}}]) assert.equal(personalSiriRequest(input),false);
});

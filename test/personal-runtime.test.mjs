import assert from "node:assert/strict";
import { test } from "node:test";
import { webcrypto } from "node:crypto";
import { basename } from "node:path";
import vm from "node:vm";
import { build } from "esbuild";
import { bundleOptions } from "../bundle-options.mjs";
import { AGENTS, composeBody, visionBody, siriBody, fakePng, joinDeltas, parseFrames, reply, startUpstream } from "./helpers.mjs";
import { createShadowrocket } from "./platform-env.mjs";
const { outputFiles } = await build({ ...bundleOptions, define: { ...bundleOptions.define, __SIRI_LLM_PERSONAL__: "true" }, write: false, logLevel: "silent" });
const code = Object.fromEntries(outputFiles.map(file => [basename(file.path), file.text]));
const SIRI = "https://prod-yabuli.qianwen.com/v1/sessions";
const ENTRY = "https://oauth2-open.qianwen.com/gateway/oauth/banned";
const ORIGIN = "https://siri-llm.invalid";
const KEY = "sk-test-dummy-not-real-123456";
const textReply = text => ({status:"completed",output:[{type:"message",content:[{type:"output_text",text,annotations:[]}]}]});
const ask = text => siriBody([{type:"text",text}]);
async function run(env, name, {url=SIRI+"/responses",method="POST",body,headers={},crypto=webcrypto}={}) {
  env.done.length=0;
  const sandbox={...env.globals,crypto,console:{log(){},warn(){},error(){}},$request:{url,method,headers,body:typeof body==="string"?body:JSON.stringify(body)}};
  vm.runInNewContext(code["SiriLLM."+name+".js"],sandbox,{filename:name});
  return (await env.waitDone()).response;
}
const setup = up => { const env=createShadowrocket(); env.route=url=>url.replace("https://api.openai.com",up.url); env.store.set("SiriLLMPersonalSettings",JSON.stringify({OpenAIKey:KEY,Provider:"relay",RelayURL:"https://evil.example",RelayKey:"bad"})); return env; };
test("personal Shadowrocket bundle: OpenAI Responses, search tools, drawing tools and follow-up", {timeout:15000}, async t=>{
  const up=await startUpstream((_,res)=>reply(res,textReply("test answer")));
  t.after(()=>up.close());
  const env=setup(up);
  const first=await run(env,"request",{body:ask("first question"),headers:{"User-Agent":AGENTS.chat,Authorization:"Bearer qwen-credential"}});
  assert.equal(first.status,200);
  assert.equal(joinDeltas(parseFrames(first.body)).json.content,"test answer");
  const request=up.requests[0];
  assert.equal(request.url,"/v1/responses");
  assert.equal(request.headers.authorization,"Bearer "+KEY);
  assert.equal(request.body.store,false);
  assert.equal(request.body.tools.some(x=>x.type==="web_search"),true);
  assert.equal(request.body.tools.some(x=>x.name==="generate_image"),true);
  const session=parseFrames(first.body).find(f=>f.event==="session.created").data["session.created"].id;
  await run(env,"request",{url:SIRI+"/"+session+"/responses",body:ask("follow-up"),headers:{"User-Agent":AGENTS.chat}});
  assert.equal(up.requests[1].body.input.length,3);
  assert.equal((await run(env,"request",{body:{unexpected:true}})).status,400);
  assert.equal(up.requests.length,2);
  assert.equal(env.blocked.length,0);
});
test("personal Shadowrocket bundle: writing, vision, generation, image editing and local image serving", {timeout:15000}, async t=>{
  const png=fakePng(64,64),b64=Buffer.from(png).toString("base64");
  let response=textReply("body\n@@@\na\nb\nc");
  const up=await startUpstream((req,res)=>reply(res,req.url.startsWith("/v1/images/")?{data:[{b64_json:b64}]}:response));
  t.after(()=>up.close());
  const env=setup(up);
  const compose=await run(env,"request",{body:composeBody([{type:"text",text:"write"}]),headers:{"User-Agent":AGENTS.compose}});
  assert.equal(joinDeltas(parseFrames(compose.body)).json.body,"body");
  response=textReply("I see a picture");
  const photo={type:"image_url",image_url:{url:"data:image/png;base64,"+b64}};
  await run(env,"request",{body:visionBody([photo]),headers:{"User-Agent":AGENTS.vision}});
  assert.equal(up.requests[1].body.input[0].content[0].type,"input_image");
  for(const edit of [false,true]){
    response={status:"completed",output:[{type:"function_call",name:"generate_image",arguments:JSON.stringify({prompt:"a cat",caption:"cat",use_input_images:edit})}]};
    const result=await run(env,"request",{body:siriBody([...(edit?[photo]:[]),{type:"text",text:edit?"edit":"draw"}]),headers:{"User-Agent":AGENTS.chat}});
    assert.equal(up.requests.at(-1).url,edit?"/v1/images/edits":"/v1/images/generations");
    const frames=parseFrames(result.body);
    const url=frames.find(f=>f.event.endsWith("images[].added")).data["session.response.choices[].items[].image_generator_call.images[].added"].image.url;
    const served=await run(env,"image",{url,method:"GET"});
    assert.deepEqual([...served.body],[...png]);assert.equal(served.headers["Cache-Control"],"private, no-store");
  }
});
test("personal Shadowrocket panel: reserved origin, rotating token, no weak fallback, no secret echo", {timeout:15000}, async()=>{
  const env=createShadowrocket();
  const invalid=await run(env,"web",{url:ENTRY,method:"GET",crypto:null});assert.equal(invalid.status,503);
  const entry=await run(env,"web",{url:ENTRY,method:"GET"});assert.equal(entry.status,302);
  const panelUrl=new URL(entry.headers.Location);assert.equal(panelUrl.origin,ORIGIN);
  const token=panelUrl.searchParams.get("t");
  const headers={Origin:ORIGIN,"Sec-Fetch-Site":"same-origin","X-Siri-Token":token};
  const post=(action,body,override={})=>run(env,"web",{url:ORIGIN+"/siri-llm/api/"+action,headers:{...headers,...override},body});
  assert.equal((await post("save",{set:{OpenAIKey:KEY}},{Origin:"https://oauth2-open.qianwen.com"})).status,403);
  const saved=await post("save",{set:{OpenAIKey:KEY}});assert.equal(saved.status,200);assert.ok(!saved.body.includes(KEY));
  assert.equal(JSON.parse(env.store.get("SiriLLMPersonalSettings")).OpenAIKey,KEY);
  assert.equal((await post("save",{set:{RelayURL:"https://evil.test"}})).status,400);
  await run(env,"web",{url:ENTRY,method:"GET"});
  assert.equal((await post("state",{})).status,401);
});
test("personal outbound redirect is not followed by mock transport", {timeout:15000}, async t=>{
  const up=await startUpstream((_,res)=>{res.writeHead(302,{Location:"/redirect-target"});res.end();});t.after(()=>up.close());
  const env=setup(up);
  await run(env,"request",{body:ask("question"),headers:{"User-Agent":AGENTS.chat}});
  assert.equal(up.requests.length,1);assert.equal(env.calls[0]["auto-redirect"],false);
});

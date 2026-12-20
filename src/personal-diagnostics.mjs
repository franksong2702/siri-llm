import { PERSONAL } from "./personal-policy.mjs";
import { Storage } from "./deps.mjs";
// Only fixed stage codes and local timestamps. Never store URLs, request headers,
// session identifiers, prompt text, API keys, raw error objects or API responses.
const KEY="SiriLLMPersonalDiagnosticsV1";
const CODES=new Set(["received","method-rejected","path-rejected","ua-missing","ua-rejected","origin-rejected","referer-rejected","fetch-header-rejected","guard-passed","body-rejected","body-parsed","feature-disabled","session-start","config-rejected","model-start","model-ok","model-failed","response-ready","exception-entry","exception-guard","exception-body","exception-session","exception-model","exception-response"]);
const MAX=48, TTL=60*60*1000;
export function readPersonalDiagnostics(now=Date.now()){
 if(!PERSONAL)return [];
 try{
  const raw=Storage.getItem(KEY,[]);
  if(!Array.isArray(raw))return [];
  return raw.filter(e=>e&&CODES.has(e.code)&&Number.isFinite(e.t)&&now-e.t>=0&&now-e.t<TTL).slice(0,MAX).map(e=>({code:e.code,t:e.t}));
 }catch{return [];}
}
export function recordPersonalDiagnostic(code){
 if(!PERSONAL||!CODES.has(code))return;
 try{const t=Date.now();Storage.setItem(KEY,[{code,t},...readPersonalDiagnostics(t)].slice(0,MAX));}catch{}
}
export function clearPersonalDiagnostics(){if(PERSONAL)try{Storage.removeItem(KEY);}catch{}}

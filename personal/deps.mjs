// Minimal native Shadowrocket adapter; no third-party runtime dependency.
// This file is substituted only in the personal bundle.
import { guardRequest } from "../src/personal-policy.mjs";
export const $app = "Shadowrocket";
export const Console = { logLevel: "OFF", log() {} };
export const done = payload => globalThis.$done(payload);
export const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
export const time = (_format, timestamp) => {
 const d = new Date(timestamp);
 const pad = n => String(n).padStart(2, "0");
 return pad(d.getMonth()+1)+"-"+pad(d.getDate())+" "+pad(d.getHours())+":"+pad(d.getMinutes());
};
export class Storage {
 static getItem(key, fallback) {
  const raw = globalThis.$persistentStore.read(key);
  if (raw === null || raw === undefined || raw === "") return fallback;
  try { return JSON.parse(raw); } catch { return raw; }
 }
 static setItem(key,value) { return globalThis.$persistentStore.write(typeof value === "string" ? value : JSON.stringify(value),key) !== false; }
 static removeItem(key) { return globalThis.$persistentStore.write("",key) !== false; }
}
export async function fetch(request) {
 const safe = guardRequest(request,true);
 const method = safe.method.toLowerCase();
 const client = globalThis.$httpClient;
 if (!client || typeof client[method] !== "function") throw new Error("Native HTTP client unavailable");
 const seconds = Math.min(110,Math.max(1,Number(safe.timeout)||5));
 return new Promise((resolve,reject) => {
  let settled = false;
  let timer;
  const finish = (error, value) => {
   if (settled) return;
   settled = true;
   if (timer !== undefined) clearTimeout(timer);
   if (error) reject(new Error("Native HTTP transport failed")); else resolve(value);
  };
  timer=setTimeout(()=>finish(true),seconds*1000);
  try {
   client[method]({ ...safe, timeout:seconds, "auto-redirect":false, "auto-cookie":false },(error,response,body)=>{
    if(error) return finish(true);
    const status = Number(response?.status ?? response?.statusCode);
    if (!Number.isInteger(status) || status < 100 || status > 599) return finish(true);
    // Do not handle Location or issue another request. The native auto-redirect flag is verified on device.
    finish(false,{ok:status>=200&&status<300,status,headers:response?.headers||{},body:typeof body==="string"?body:""});
   });
  } catch { finish(true); }
 });
}

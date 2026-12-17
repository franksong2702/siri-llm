// Personal Shadowrocket script adapter. AES-GCM primitive from the signed, pinned
// noble-ciphers v2.4.0 release. Never fall back to plaintext or weak randomness.
import { gcm } from "./vendor/noble-ciphers/aes.ts";
import { bytesToBase64, base64ToBytes } from "../src/bytes.mjs";
const fromHex = s => Uint8Array.from(s.match(/../g), x => parseInt(x,16));
const toHex = b => Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
// Some Shadowrocket WebView script contexts provide getRandomValues but not
// SubtleCrypto, TextEncoder/Decoder or base64 browser globals.
function encode(text) {
 if (typeof globalThis.TextEncoder==="function") return new globalThis.TextEncoder().encode(text);
 let size=0;
 for(const ch of text){const n=ch.codePointAt(0);size+=n<128?1:n<2048?2:n<65536?3:4;}
 const out=new Uint8Array(size);let i=0;
 for(const ch of text){
  const n=ch.codePointAt(0);
  if(n<128)out[i++]=n;
  else if(n<2048){out[i++]=192|(n>>6);out[i++]=128|(n&63);}
  else if(n<65536){out[i++]=224|(n>>12);out[i++]=128|((n>>6)&63);out[i++]=128|(n&63);}
  else{out[i++]=240|(n>>18);out[i++]=128|((n>>12)&63);out[i++]=128|((n>>6)&63);out[i++]=128|(n&63);}
 }
 return out;
}
function decode(bytes) {
 if(typeof globalThis.TextDecoder==="function")return new globalThis.TextDecoder("utf-8",{fatal:true}).decode(bytes);
 const parts=[];
 for(let i=0;i<bytes.length;i+=4096){
  let part="";
  for(let j=i;j<Math.min(i+4096,bytes.length);j++)part+="%"+bytes[j].toString(16).padStart(2,"0");
  parts.push(part);
 }
 return decodeURIComponent(parts.join(""));
}
export function createScriptCipher(secret,token) {
 if(!/^[a-f0-9]{64}$/.test(secret||"")||!/^[a-f0-9]{32}$/.test(token||"")||typeof globalThis.crypto?.getRandomValues!=="function")throw new Error("Secure panel unavailable");
 const key=fromHex(secret);
 const aad=(direction,action,binding)=>encode(JSON.stringify(["SiriLLM-panel-v2",token,direction,action,binding]));
 return {
  async seal(direction,action,value,binding=""){
   const iv=new Uint8Array(12);
   globalThis.crypto.getRandomValues(iv);
   const plain=encode(JSON.stringify(value));
   if(plain.length>(direction==="request"?160000:16*1024*1024))throw new Error("Panel message too large");
   return {v:2,iv:toHex(iv),data:bytesToBase64(gcm(key,iv,aad(direction,action,binding)).encrypt(plain))};
  },
  async open(direction,action,envelope,binding=""){
   if(envelope?.v!==2||!/^[a-f0-9]{24}$/.test(envelope.iv||"")||typeof envelope.data!=="string"||envelope.data.length>(direction==="request"?220000:24*1024*1024)||envelope.data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(envelope.data))throw new Error("Invalid encrypted panel message");
   const encrypted=base64ToBytes(envelope.data);
   if(encrypted.length<16||bytesToBase64(encrypted)!==envelope.data)throw new Error("Invalid encrypted panel message");
   return JSON.parse(decode(gcm(key,fromHex(envelope.iv),aad(direction,action,binding)).decrypt(encrypted)));
  }
 };
}

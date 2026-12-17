// Self-contained WebCrypto factory: the exact same function is embedded into the local page.
// No network access, no plaintext fallback. Separate AAD for direction/action/session/request.
export function createPanelCipher(secret,token) {
 if (!/^[a-f0-9]{64}$/.test(secret||"") || !/^[a-f0-9]{32}$/.test(token||"") || !globalThis.crypto?.subtle) throw new Error("Secure panel unavailable");
 const encoder=new TextEncoder(),decoder=new TextDecoder("utf-8",{fatal:true});
 const fromHex=s=>Uint8Array.from(s.match(/../g),x=>parseInt(x,16));
 const toHex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
 const toB64=bytes=>{
  const parts=[];
  for(let i=0;i<bytes.length;i+=24576) parts.push(String.fromCharCode(...bytes.subarray(i,i+24576)));
  return btoa(parts.join(""));
 };
 const fromB64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 const key=globalThis.crypto.subtle.importKey("raw",fromHex(secret),"AES-GCM",false,["encrypt","decrypt"]);
 const params=(iv,direction,action,binding)=>({name:"AES-GCM",iv,additionalData:encoder.encode(JSON.stringify(["SiriLLM-panel-v2",token,direction,action,binding])),tagLength:128});
 return {
  async seal(direction,action,value,binding="") {
   const iv=globalThis.crypto.getRandomValues(new Uint8Array(12));
   const plain=encoder.encode(JSON.stringify(value));
   if(plain.length>(direction==="request"?160000:16*1024*1024)) throw new Error("Panel message too large");
   const encrypted=await globalThis.crypto.subtle.encrypt(params(iv,direction,action,binding),await key,plain);
   return {v:2,iv:toHex(iv),data:toB64(new Uint8Array(encrypted))};
  },
  async open(direction,action,envelope,binding="") {
   if(envelope?.v!==2 || !/^[a-f0-9]{24}$/.test(envelope.iv||"") || typeof envelope.data!=="string" || envelope.data.length>(direction==="request"?220000:24*1024*1024)) throw new Error("Invalid encrypted panel message");
   const decrypted=await globalThis.crypto.subtle.decrypt(params(fromHex(envelope.iv),direction,action,binding),await key,fromB64(envelope.data));
   return JSON.parse(decoder.decode(decrypted));
  }
 };
}

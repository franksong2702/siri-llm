import { renderShadowrocket } from "../src/module.mjs";
import { writeFileSync } from "node:fs";
const sha = process.argv[2];
if (!/^[a-f0-9]{40}$/.test(sha || "")) throw new Error("Provide the full reviewed artifact commit SHA");
const base = "https://raw.githubusercontent.com/franksong2702/siri-llm/" + sha + "/personal/dist";
const upstream = renderShadowrocket({ version: "1.7.0-personal.1", date: "2026-12-17", scriptBase: base });
const lines = upstream.split("\n").filter(line => !line.startsWith("#!icon=")).map(line => {
  if (line.startsWith("#!name=")) return "#!name=Siri LLM Personal";
  if (line.startsWith("#!desc=")) return "#!desc=OpenAI only; all Siri features. Local settings at siri-llm.invalid.";
  if (line.startsWith("SiriLLM.web =")) return line.replace(/pattern=.*?,script-path=/, () => String.raw`pattern=^https:\/\/(?:oauth2-open\.qianwen\.com\/gateway\/oauth\/banned(?:\?.*)?|siri-llm\.invalid\/siri-llm\/.*)$,script-path=`);
  if (line.startsWith("[MITM]")) return "[Host]\nsiri-llm.invalid = 127.0.0.1\n\n[MITM]";
  if (line.startsWith("hostname =")) return line + ", siri-llm.invalid";
  return line;
});
writeFileSync("personal/Siri.LLM.shadowrocket.sgmodule", lines.join("\n"));

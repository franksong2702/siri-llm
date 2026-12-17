import { fileURLToPath } from "node:url";
import { bundleOptions } from "../bundle-options.mjs";
const { entryPoints, define, ...options } = bundleOptions;
const adapter = fileURLToPath(new URL("./deps.mjs", import.meta.url));
const cryptoAdapter=fileURLToPath(new URL("./panel-script-crypto.mjs",import.meta.url));
export const personalOptions = {
 ...options, outdir: "personal/dist",
 entryPoints: Object.fromEntries(Object.entries(entryPoints).filter(([name]) => name !== "SiriLLM.panel")),
 define: { ...define, __SIRI_LLM_PERSONAL__: "true", __SIRI_LLM_VERSION__: JSON.stringify("1.7.0-personal.3") },
 plugins: [{ name: "personal-native-adapter", setup(build) {
  build.onResolve({filter:/^\.\/deps\.mjs$/},()=>({path:adapter}));
  build.onResolve({filter:/^\.\/panel-script-crypto\.mjs$/},()=>({path:cryptoAdapter}));
 }}],
 metafile:true
};
export function assertPersonalInputs(result) {
 const inputs=Object.keys(result.metafile.inputs);
 if (!inputs.some(path=>path.endsWith("personal/deps.mjs"))) throw new Error("Native adapter missing");
 if (inputs.some(path=>path.includes("node_modules"))) throw new Error("Unpinned npm runtime dependency in personal bundle");
 if (!inputs.some(path=>path.endsWith("personal/vendor/noble-ciphers/aes.ts"))) throw new Error("Pinned AES backend missing");
 const approved=new Set(["aes.ts","_polyval.ts","utils.ts"]);
 if(inputs.some(path=>path.includes("personal/vendor/") && (!path.includes("personal/vendor/noble-ciphers/")||!approved.has(path.split("/").at(-1))))) throw new Error("Unexpected vendor input");
}

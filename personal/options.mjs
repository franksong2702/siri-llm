import { fileURLToPath } from "node:url";
import { bundleOptions } from "../bundle-options.mjs";
const { entryPoints, define, ...options } = bundleOptions;
const adapter = fileURLToPath(new URL("./deps.mjs", import.meta.url));
export const personalOptions = {
 ...options, outdir: "personal/dist",
 entryPoints: Object.fromEntries(Object.entries(entryPoints).filter(([name]) => name !== "SiriLLM.panel")),
 define: { ...define, __SIRI_LLM_PERSONAL__: "true", __SIRI_LLM_VERSION__: JSON.stringify("1.7.0-personal.2") },
 plugins: [{ name: "personal-native-adapter", setup(build) {
  build.onResolve({filter:/^\.\/deps\.mjs$/},()=>({path:adapter}));
 }}],
 metafile:true
};
export function assertPersonalInputs(result) {
 const inputs=Object.keys(result.metafile.inputs);
 if (!inputs.some(path=>path.endsWith("personal/deps.mjs"))) throw new Error("Native adapter missing");
 if (inputs.some(path=>path.includes("node_modules"))) throw new Error("Third-party runtime dependency in personal bundle");
}

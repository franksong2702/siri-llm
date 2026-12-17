import { build } from "esbuild";
import { bundleOptions } from "../bundle-options.mjs";
import { mkdirSync } from "node:fs";
mkdirSync("personal/dist", { recursive: true });
const { entryPoints, define, ...options } = bundleOptions;
await build({ ...options, outdir: "personal/dist", entryPoints: Object.fromEntries(Object.entries(entryPoints).filter(([name]) => name !== "SiriLLM.panel")), define: { ...define, __SIRI_LLM_PERSONAL__: "true" } });

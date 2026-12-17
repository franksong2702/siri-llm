import { build } from "esbuild";
import { personalOptions, assertPersonalInputs } from "./options.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("personal/dist", { recursive: true });
const result=await build(personalOptions);
assertPersonalInputs(result);
writeFileSync("personal/dist/build-metafile.json", JSON.stringify(result.metafile,null,2)+"\n");

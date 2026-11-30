// Empacota cada handler em dist/<nome>/index.js (CommonJS, Node 20) para o Terraform zipar.
import { build } from "esbuild";
import { rmSync } from "node:fs";

rmSync("dist", { recursive: true, force: true });
for (const nome of ["ingest", "classify", "read", "notify"]) {
  await build({
    entryPoints: [`src/handlers/${nome}.ts`],
    outfile: `dist/${nome}/index.js`,
    bundle: true,
    platform: "node",
    target: "node20",
    format: "cjs",
    sourcemap: true,
    minify: false,
    external: ["@aws-sdk/*"], // o runtime nodejs20.x já inclui o AWS SDK v3
  });
  console.log(`ok dist/${nome}/index.js`);
}

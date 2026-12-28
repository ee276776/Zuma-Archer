// Builds the standalone static site into the repo root so GitHub Pages can
// serve it directly: index.html + assets/ (all relative paths, no server).
//
//   bun install
//   bun run build
import { cp, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";

const TMP = "./.build-tmp";
await rm(TMP, { force: true, recursive: true });

const result = await Bun.build({
  entrypoints: ["./src/index.html"],
  outdir: TMP,
  minify: true,
  define: {
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  naming: {
    asset: "assets/[name]-[hash].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    entry: "[name].[ext]",
  },
  plugins: [tailwindPlugin],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("build failed");
}

// Bun emits imported-asset URLs as bare ./<name>-<hash>.<ext> while writing
// the files under assets/; re-prefix them so relative paths resolve.
const assetFiles = result.outputs
  .filter((output) => output.kind === "asset")
  .map((output) => basename(output.path));
for (const output of result.outputs) {
  if (!/\.(js|css|html)$/.test(output.path)) continue;
  let text = await output.text();
  let changed = false;
  for (const name of assetFiles) {
    const bare = `./${name}`;
    if (text.includes(bare)) {
      text = text.split(bare).join(`./assets/${name}`);
      changed = true;
    }
  }
  if (changed) await Bun.write(output.path, text);
}

// Publish into the repo root: index.html + assets/
await rm("./assets", { force: true, recursive: true });
await cp(join(TMP, "index.html"), "./index.html");
await cp(join(TMP, "assets"), "./assets", { recursive: true });
await rm(TMP, { force: true, recursive: true });
console.log("Built index.html + assets/ at repo root.");

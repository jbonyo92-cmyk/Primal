import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const dir = "standalone/dist";
const html = readFileSync(`${dir}/index.html`, "utf8");
const js = readFileSync(`${dir}/primal.js`, "utf8");
const cssName = readdirSync(dir).find((file) => file.endsWith(".css"));
if (!cssName) throw new Error("build did not emit css");
const css = readFileSync(`${dir}/${cssName}`, "utf8");
if (js.includes("</script>")) throw new Error("refusing to inline a script that closes itself");

const withoutAssets = html
  .replace(/<script type="module"[^>]*><\/script>\s*/, "")
  .replace(/<link rel="stylesheet"[^>]*>\s*/, "");
const head = withoutAssets.indexOf("</head>");
const body = withoutAssets.lastIndexOf("</body>");
if (head < 0 || body < 0) throw new Error("built html is missing head or body");

const page =
  withoutAssets.slice(0, head) +
  `<style>${css}</style>` +
  withoutAssets.slice(head, body) +
  `<script>${js}</script>` +
  withoutAssets.slice(body);

writeFileSync("index.html", page);
console.log(`wrote index.html (${page.length} bytes)`);

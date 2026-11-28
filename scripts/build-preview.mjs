import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "public-preview");
let basePath = process.env.PUBLIC_BASE_PATH || "/";
if (!basePath.startsWith("/") || basePath.split("/").includes("..")) throw new Error("PUBLIC_BASE_PATH must be a safe absolute path.");
basePath = `/${basePath.split("/").filter(Boolean).join("/")}${basePath === "/" ? "" : "/"}`;
await mkdir(path.join(out,"src"),{recursive:true});
await mkdir(path.join(out,"images"),{recursive:true});
const html = await readFile(path.join(root,"index.html"),"utf8");
const htmlWithBase = html.replace(/\s*<base\s+href=["'][^"']*["']\s*\/?\s*>/i,"").replace("<head>",`<head>\n  <base href="${basePath}" />`);
await writeFile(path.join(out,"index.html"),htmlWithBase,"utf8");
await writeFile(path.join(out,"404.html"),htmlWithBase,"utf8");
await writeFile(path.join(out,".nojekyll"),"","utf8");
await cp(path.join(root,"firebase-config.js"),path.join(out,"firebase-config.js"));
for (const file of ["main.js","styles.css"]) await cp(path.join(root,"src",file),path.join(out,"src",file));
for (const file of ["robots.txt","sitemap.xml"]) {
  try { await cp(path.join(root,"public",file),path.join(out,file)); } catch (error) { if(error.code!=="ENOENT")throw error; }
}
for (const file of await readdir(path.join(root,"public","images"))) {
  if(file.endsWith(".webp")) await cp(path.join(root,"public","images",file),path.join(out,"images",file));
}
console.log(`Built public website bundle in public-preview/ with base ${basePath}`);

import { writeFile } from "node:fs/promises";

const base = process.argv[2]?.replace(/\/$/, "");
if (!base || !/^https:\/\//.test(base)) {
  console.error("Usage: node scripts/generate-sitemap.mjs https://your-production-domain");
  process.exit(1);
}
const paths = ["/","/about","/about/founder","/impact","/leadership","/chapters","/chapters/india","/chapters/bangladesh","/chapters/indonesia","/volunteer","/country-representative","/contact","/support","/privacy-policy","/terms"];
const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map(path=>`<url><loc>${base}${path}</loc></url>`).join("")}\n</urlset>\n`;
await writeFile(new URL("../public/sitemap.xml", import.meta.url), xml, "utf8");
await writeFile(new URL("../public/robots.txt", import.meta.url), `User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${base}/sitemap.xml\n`, "utf8");
console.log("Wrote public/sitemap.xml");

import { createHash } from "node:crypto";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";

const bucket = process.env.R2_URL || "https://pub-d67d03737e7a4a24a4c9c9dea3878bdf.r2.dev";
const site = process.env.SITE_URL || "https://onfilm.audran.net";
const out = "_site";
const request = (url, options) => fetch(url, { signal: AbortSignal.timeout(15000), ...options });
const json = async (path) => {
  const response = await request(`${bucket}/${path}`, { cache: "no-store" });
  if (!response.ok) throw Error(`${path}: HTTP ${response.status}`);
  return response.json();
};
const hash = (value) => createHash("sha256").update(value).digest("hex");
const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[c]);
const attribute = (name, value) => `${name}="${escape(value)}"`;
const image = async (...paths) => {
  for (const path of new Set(paths)) {
    const url = `${bucket}/${path}`;
    const response = await request(url, { method: "HEAD", cache: "no-store" });
    if (response.status === 404) continue;
    if (!response.ok) throw Error(`${path}: HTTP ${response.status}`);
    const version = response.headers.get("etag") || response.headers.get("last-modified");
    if (!version) throw Error(`${path}: impossible de vérifier la version de l’image`);
    return `${url}?v=${hash(version).slice(0, 16)}`;
  }
  throw Error(`Image introuvable : ${paths.join(" ou ")}`);
};
const slots = ["one", "two", "three", "four", "five", "six", "seven"];
const home = await readFile("index.html", "utf8");
const template = await readFile("egypte/index.html", "utf8");
const { galleries: indexSlugs, schemaVersion } = await json("index.json");
let slugs = indexSlugs;
if (schemaVersion !== 1 || !Array.isArray(slugs) || slugs.length !== new Set(slugs).size ||
    !slugs.every((slug) => typeof slug === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug !== "egypt")) {
  throw Error("index.json : liste de slugs invalide");
}

let deployed;
if (!process.env.SKIP_LIVE_CHECK) {
  const response = await request(`${site}/r2-release.json`, { cache: "no-store" });
  if (response.ok) deployed = await response.json();
  else if (response.status !== 404) throw Error(`Site en ligne : HTTP ${response.status}`);
}

// The old R2 index predates several live galleries. Never unpublish them on first sync.
const initialSlugs = [...home.matchAll(/data-href="([a-z0-9-]+)\/"/g)].map((match) => match[1]);
const bootstrap = (!deployed || deployed.bootstrap === true) &&
  indexSlugs.join(",") === "coree,egypte,espagne";
if (bootstrap) slugs = initialSlugs;
if (!deployed && initialSlugs.some((slug) => !slugs.includes(slug))) {
  throw Error(`Premier déploiement : ajoute les galeries manquantes à index.json : ${initialSlugs.filter((slug) => !slugs.includes(slug)).join(", ")}`);
}

const galleries = [];
for (const slug of slugs) {
  const root = `galleries/${slug}`;
  const data = await json(`${root}/gallery.json`);
  if (data.published === false) continue;
  const { title, subtitle, stamp = "stamp.png" } = data;
  const count = data.photoCount ?? data.photos?.length;
  if (data.slug !== slug || typeof title !== "string" || !title.trim() ||
      typeof subtitle !== "string" || !/^[\w-]+\.(png|webp|jpe?g)$/i.test(stamp) ||
      !Number.isInteger(count) || count < 1 || count > 300) {
    throw Error(`${root}/gallery.json : métadonnées invalides`);
  }
  const stampUrl = await image(`${root}/${stamp}`);
  const photos = [];
  // Batch HEAD requests; never download the original photos at build time.
  for (let start = 1; start <= count; start += 8) {
    photos.push(...await Promise.all(Array.from({ length: Math.min(8, count - start + 1) }, (_, i) => {
      const n = start + i;
      return image(`${root}/photos/${String(n).padStart(2, "0")}.jpg`, `${root}/photos/${n}.jpg`);
    })));
  }
  galleries.push({ slug, title, subtitle, stampUrl, photos });
}

if (!deployed && initialSlugs.some((slug) => !galleries.some((gallery) => gallery.slug === slug))) {
  throw Error("Premier déploiement : toutes les galeries actuellement en ligne doivent être publiées dans R2.");
}
const revision = hash(JSON.stringify([process.env.GITHUB_SHA, bootstrap, galleries]));
const changed = revision !== deployed?.revision;
if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, `changed=${changed}\n`, { flag: "a" });
if (!changed) {
  console.log("Aucun changement depuis le dernier déploiement.");
  process.exit(0);
}

await mkdir(out, { recursive: true });
for (const file of ["CNAME", "styles.css", "script.js", "egypt"]) {
  await cp(file, `${out}/${file}`, { recursive: true });
}
const primary = galleries.slice(0, slots.length);
const overflow = galleries.slice(slots.length);
const stampHtml = (gallery, i) => {
  const { slug, title, subtitle, stampUrl, photos } = gallery;
  const slot = slots[i] ? ` stamp--${slots[i]}` : " stamp--extra";
  return `<figure class="stamp${slot} stamp--collection" tabindex="0" role="link" data-href="${slug}/" ${attribute("data-preview-urls", JSON.stringify(photos.slice(0, 5)))} ${attribute("aria-label", `Ouvrir la collection ${title}, ${subtitle}`)}>
          <img ${attribute("src", stampUrl)} ${attribute("alt", `Timbre de la collection ${title}`)} draggable="false" />
        </figure>`;
};
const marker = /<figure class="stamp[^"]*"[^>]*>[\s\S]*?<\/figure>(?:\s*<figure class="stamp[^"]*"[^>]*>[\s\S]*?<\/figure>)*/;
if (!marker.test(home)) throw Error("Emplacement des timbres introuvable");
await writeFile(`${out}/index.html`, home.replace(marker, () =>
  [primary.map(stampHtml).join("\n        "), overflow.length ?
    overflow.map((gallery, i) => stampHtml(gallery, -1).replace("<figure ",
      `<figure style="--extra-row:${Math.floor(i / 2)};--extra-x:${i % 2 ? 53 : 13}%;" `)).join("\n") : ""].join("\n")
).replace(/<body>/, overflow.length ?
  `<body class="has-extra-stamps" style="--extra-rows:${Math.ceil(overflow.length / 2)}">` : "<body>"
).replace(/(script\.js|styles\.css)\?v=\d+/g, "$1?v=sync1"));

for (const { slug, title, subtitle, photos } of galleries) {
  const heading = subtitle ? `${title} — ${subtitle}` : title;
  const description = `${heading}, une collection photographique par Audran.`;
  const html = template
    .replace(/(<meta (?:name|property)="(?:description|og:description|twitter:description)" content=")[^"]*/g, (_, prefix) => prefix + escape(description))
    .replace(/(<meta (?:name|property)="(?:og:title|twitter:title)" content=")[^"]*/g, (_, prefix) => prefix + escape(heading))
    .replace(/<title>[^<]*<\/title>/, () => `<title>${escape(heading)}</title>`)
    .replace(/<h1>[^<]*<\/h1>/, () => `<h1>${escape(title)}</h1>`)
    .replace(/<p>[^<]*<\/p>/, () => `<p>${escape(subtitle)}</p>`)
    .replace(/<section class="gallery-grid"[^>]*>[\s\S]*?<\/section>/, () =>
      `<section class="gallery-grid" data-photo-count="${photos.length}" ${attribute("data-photo-alt", heading)} ${attribute("aria-label", `Photographies de la collection ${title}`)}>
        ${photos.map((url) => `<button class="gallery-photo" type="button"><img ${attribute("data-src", url)} alt="" draggable="false" /></button>`).join("\n        ")}
      </section>`)
    .replace(/gallery\.js\?v=\d+/, "gallery.js?v=sync1");
  await mkdir(`${out}/${slug}`, { recursive: true });
  await writeFile(`${out}/${slug}/index.html`, html);
}
await writeFile(`${out}/r2-release.json`, JSON.stringify({ revision, bootstrap }));
console.log(`${galleries.length} galeries prêtes à publier.`);

#!/usr/bin/env node
/*
 * Turns approved photos and videos in uploads/ into small web files for the gallery.
 *
 *   uploads/<event-folder>/<files>   (put there by the Drive script, or by hand)
 *        |
 *        v
 *   gallery/<event-slug>/<name>.webp        photo, at most 1600 px wide
 *   gallery/<event-slug>/<name>-640.webp    small copy for the grid
 *   gallery/<event-slug>/<name>.mp4         video, 720p H.264, no sound metadata/location
 *   gallery/<event-slug>/<name>-poster.webp still for the video
 *   gallery/gallery-list.js                 the list the Gallery page reads
 *
 * Location and camera data are removed from every file. The originals in uploads/
 * are deleted once they are converted.
 *
 * Optional files next to the photos:
 *   _event.json          {"title": "Pongal 2027"}  (otherwise the folder name is the title)
 *   <photo-file>.txt     a short description of that photo, used as its caption and alt text
 *
 * Needs ImageMagick (convert or magick) and ffmpeg. Run from the repository root:
 *   node tools/process-uploads.js
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const UPLOADS = path.join(ROOT, "uploads");
const GALLERY = path.join(ROOT, "gallery");
const LIST_FILE = path.join(GALLERY, "gallery-list.js");

const PHOTO_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".avif", ".gif", ".tif", ".tiff"]);
const VIDEO_EXT = new Set([".mp4", ".mov", ".m4v", ".3gp", ".webm", ".mkv", ".avi"]);
const KEEP_FILES = new Set(["README.md", ".gitkeep"]);

const PHOTO_MAX = 1600;
const THUMB_MAX = 640;
const PHOTO_QUALITY = 78;
const VIDEO_HEIGHT = 720;

function magickCmd() {
  for (const cmd of ["magick", "convert"]) {
    try { execFileSync(cmd, ["-version"], { stdio: "ignore" }); return cmd; } catch (e) { /* try next */ }
  }
  throw new Error("ImageMagick is not installed (need 'magick' or 'convert').");
}

function slugify(text) {
  const slug = String(text)
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  if (slug) return slug;
  // a name with no Latin letters (for example Tamil): use a short code made from it
  return "item-" + require("crypto").createHash("md5").update(String(text)).digest("hex").slice(0, 8);
}

function titleFromFolder(name) {
  const clean = name.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function readList() {
  if (!fs.existsSync(LIST_FILE)) return [];
  const text = fs.readFileSync(LIST_FILE, "utf8");
  const marker = text.indexOf("window.STK_GALLERY");
  const start = text.indexOf("[", marker);
  const end = text.lastIndexOf("]");
  if (start < 0 || end < start) return [];
  return JSON.parse(text.slice(start, end + 1));
}

function writeList(albums) {
  const header =
`// Photo and video albums on the Gallery page, newest first.
// Written by tools/process-uploads.js when new photos arrive. You can edit it by hand:
// change a "title", reorder albums, or delete an item (also delete its files in gallery/).
// Keep it valid JSON between the [ and the ] (double quotes, no trailing commas).
window.STK_GALLERY = `;
  fs.writeFileSync(LIST_FILE, header + JSON.stringify(albums, null, 2) + ";\n");
}

function uniqueBase(dir, wanted) {
  let base = wanted;
  let n = 2;
  while (fs.existsSync(path.join(dir, base + ".webp")) || fs.existsSync(path.join(dir, base + ".mp4"))) {
    base = `${wanted}-${n++}`;
  }
  return base;
}

function imageSize(magick, file) {
  const out = execFileSync(magick === "magick" ? "magick" : "identify",
    magick === "magick" ? ["identify", "-format", "%w %h", file + "[0]"] : ["-format", "%w %h", file + "[0]"]).toString().trim();
  const [w, h] = out.split(/\s+/).map(Number);
  return { w, h };
}

function convertPhoto(magick, src, dest, max) {
  execFileSync(magick, [
    src + "[0]",
    "-auto-orient",
    "-resize", `${max}x${max}>`,
    "-strip",
    "-quality", String(PHOTO_QUALITY),
    "-define", "webp:method=6",
    dest,
  ], { stdio: ["ignore", "ignore", "inherit"] });
}

function convertVideo(src, dest, poster, magick) {
  execFileSync("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-y",
    "-i", src,
    "-map", "0:v:0", "-map", "0:a:0?",
    "-map_metadata", "-1", "-map_chapters", "-1",
    "-vf", `scale=-2:'min(${VIDEO_HEIGHT},ih)'`,
    "-c:v", "libx264", "-preset", "slow", "-crf", "28", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "96k", "-ac", "2",
    "-movflags", "+faststart",
    dest,
  ], { stdio: ["ignore", "inherit", "inherit"] });
  const tmp = poster + ".png";
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-ss", "1", "-i", dest, "-frames:v", "1", tmp],
    { stdio: ["ignore", "inherit", "inherit"] });
  if (!fs.existsSync(tmp)) {
    execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", dest, "-frames:v", "1", tmp],
      { stdio: ["ignore", "inherit", "inherit"] });
  }
  convertPhoto(magick, tmp, poster, 1280);
  fs.unlinkSync(tmp);
}

function videoSize(file) {
  const out = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", file]).toString().trim();
  const [w, h] = out.split("x").map(Number);
  return { w, h };
}

function readCaption(file) {
  const txt = file + ".txt";
  if (!fs.existsSync(txt)) return "";
  return fs.readFileSync(txt, "utf8").replace(/\s+/g, " ").trim().slice(0, 200);
}

function main() {
  if (!fs.existsSync(UPLOADS)) { console.log("No uploads folder. Nothing to do."); return; }
  const folders = fs.readdirSync(UPLOADS, { withFileTypes: true }).filter((d) => d.isDirectory());
  if (!folders.length) { console.log("No new uploads."); return; }

  const magick = magickCmd();
  const albums = readList();
  const today = new Date().toISOString().slice(0, 10);
  let added = 0;
  const problems = [];

  for (const folder of folders) {
    const dir = path.join(UPLOADS, folder.name);
    let title = titleFromFolder(folder.name);
    const eventFile = path.join(dir, "_event.json");
    if (fs.existsSync(eventFile)) {
      try { const ev = JSON.parse(fs.readFileSync(eventFile, "utf8")); if (ev.title) title = String(ev.title).trim(); }
      catch (e) { problems.push(`${folder.name}/_event.json is not valid JSON; used the folder name.`); }
    }
    const slug = slugify(title);
    const outDir = path.join(GALLERY, slug);
    fs.mkdirSync(outDir, { recursive: true });

    let album = albums.find((a) => a.slug === slug);
    if (!album) { album = { slug, title, added: today, items: [] }; albums.unshift(album); }

    const files = fs.readdirSync(dir).filter((f) => !f.startsWith("_") && !f.endsWith(".txt") && !KEEP_FILES.has(f)).sort();
    for (const name of files) {
      const src = path.join(dir, name);
      if (!fs.statSync(src).isFile()) continue;
      const ext = path.extname(name).toLowerCase();
      const caption = readCaption(src);
      const base = uniqueBase(outDir, slugify(path.basename(name, path.extname(name))));
      const rel = (f) => `gallery/${slug}/${f}`;
      try {
        if (PHOTO_EXT.has(ext)) {
          convertPhoto(magick, src, path.join(outDir, base + ".webp"), PHOTO_MAX);
          convertPhoto(magick, src, path.join(outDir, base + "-640.webp"), THUMB_MAX);
          const { w, h } = imageSize(magick, path.join(outDir, base + ".webp"));
          album.items.push({ type: "photo", src: rel(base + ".webp"), thumb: rel(base + "-640.webp"), w, h, caption });
        } else if (VIDEO_EXT.has(ext)) {
          convertVideo(src, path.join(outDir, base + ".mp4"), path.join(outDir, base + "-poster.webp"), magick);
          const { w, h } = videoSize(path.join(outDir, base + ".mp4"));
          album.items.push({ type: "video", src: rel(base + ".mp4"), poster: rel(base + "-poster.webp"), w, h, caption });
        } else {
          problems.push(`${folder.name}/${name}: not a photo or video, left out.`);
          continue;
        }
        added++;
        const kb = (f) => Math.round(fs.statSync(path.join(outDir, f)).size / 1024);
        const outName = PHOTO_EXT.has(ext) ? base + ".webp" : base + ".mp4";
        console.log(`${folder.name}/${name}: ${Math.round(fs.statSync(src).size / 1024)} KB -> ${outName} ${kb(outName)} KB`);
      } catch (e) {
        problems.push(`${folder.name}/${name}: could not convert (${e.message.split("\n")[0]}).`);
        for (const f of [base + ".webp", base + "-640.webp", base + ".mp4", base + "-poster.webp"]) {
          const p = path.join(outDir, f); if (fs.existsSync(p)) fs.unlinkSync(p);
        }
      }
    }
    fs.rmSync(dir, { recursive: true, force: true });
    if (!album.items.length) albums.splice(albums.indexOf(album), 1);
    if (fs.existsSync(outDir) && !fs.readdirSync(outDir).length) fs.rmdirSync(outDir);
  }

  writeList(albums);
  console.log(`\nAdded ${added} item(s) to the gallery.`);
  if (problems.length) {
    console.log("\nProblems:\n- " + problems.join("\n- "));
    if (process.env.GITHUB_STEP_SUMMARY) {
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "### Files that were left out\n\n- " + problems.join("\n- ") + "\n");
    }
  }
}

main();

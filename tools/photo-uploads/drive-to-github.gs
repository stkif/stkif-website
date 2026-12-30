/**
 * STK IF website photos: Google Drive -> stkif.se gallery
 *
 * Team members drop photos and videos in "1 Upload here/<event name>/" in Google Drive.
 * An approver moves the ones that may be shown into "2 Approved/<event name>/".
 * Every hour this script sends the approved files to the website repository
 * (stkif/stkif-website, folder uploads/), then moves them to "3 Published".
 * On GitHub, the "Add photos to gallery" action turns them into WebP photos and
 * 720p videos and puts them on the Gallery page within a few minutes.
 *
 * Privacy:
 *  - Nothing in "1 Upload here" ever leaves Google Drive. Only "2 Approved" is sent.
 *  - Photos are sent as Google's own re-drawn copy (at most 2000 px), never the original
 *    file, so camera and location data in the original are not sent.
 *  - Videos are sent as they are (location data is removed on GitHub before they go
 *    on the site). Videos over 30 MB go to "4 Needs attention" instead.
 *
 * Setup: see tools/photo-uploads/SETUP.md in the website repository.
 * Run setupFolders once, add the GITHUB_TOKEN script property, run testConnection,
 * then installHourlyTrigger.
 */

var CONFIG = {
  REPO: "stkif/stkif-website",
  BRANCH: "main",
  ROOT_NAME: "STK website photos",
  FOLDERS: { upload: "1 Upload here", approved: "2 Approved", published: "3 Published", attention: "4 Needs attention" },
  PHOTO_SIZE: 2000,          // longest side of the copy sent to GitHub, in pixels
  MAX_VIDEO_MB: 30,          // bigger videos go to "4 Needs attention"
  MAX_RUN_MB: 40,            // send at most this much per run; the rest goes next hour
  MAX_RUN_FILES: 40,
  EMAIL_SUMMARY: true        // email the script owner after each run that did something
};

var PHOTO_TYPES = /^image\//;
var VIDEO_TYPES = /^video\//;

// ---------------------------------------------------------------- setup

/** Creates the four folders (once) and logs their links. Safe to run again. */
function setupFolders() {
  var props = PropertiesService.getScriptProperties();
  var root = folderById_(props.getProperty("ROOT_ID"));
  if (!root) {
    root = DriveApp.createFolder(CONFIG.ROOT_NAME);
    props.setProperty("ROOT_ID", root.getId());
  }
  Object.keys(CONFIG.FOLDERS).forEach(function (key) {
    var f = folderById_(props.getProperty(key.toUpperCase() + "_ID")) || childFolder_(root, CONFIG.FOLDERS[key]);
    props.setProperty(key.toUpperCase() + "_ID", f.getId());
  });
  Logger.log("Main folder: " + root.getUrl());
  Logger.log('Share ONLY "' + CONFIG.FOLDERS.upload + '" with the team (Editor): ' + folders_().upload.getUrl());
  Logger.log('Share "' + CONFIG.FOLDERS.approved + '" only with approvers (Editor): ' + folders_().approved.getUrl());
}

/** Checks that the token can write to the website repository. */
function testConnection() {
  var repo = github_("GET", "/repos/" + CONFIG.REPO);
  if (!repo.permissions || !repo.permissions.push) throw new Error("The token can read " + CONFIG.REPO + " but cannot write to it. Give it Contents: Read and write.");
  var ref = github_("GET", "/repos/" + CONFIG.REPO + "/git/ref/heads/" + CONFIG.BRANCH);
  Logger.log("OK: the token can write to " + CONFIG.REPO + " (" + CONFIG.BRANCH + " is at " + ref.object.sha.slice(0, 7) + ").");
}

/**
 * Makes the web copy of the first photo in "1 Upload here" (any event folder) and saves it
 * in the main folder as "test copy ...", so you can check its size and quality. Sends nothing.
 */
function testPhotoCopy() {
  var f = folders_();
  var events = f.upload.getFolders();
  while (events.hasNext()) {
    var files = events.next().getFiles();
    while (files.hasNext()) {
      var file = files.next();
      if (!PHOTO_TYPES.test(file.getMimeType())) continue;
      var blob = photoCopy_(file);
      if (!blob) { Logger.log("No preview yet for " + file.getName() + ". Wait a few minutes and try again."); return; }
      var root = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty("ROOT_ID"));
      var copy = root.createFile(blob.setName("test copy of " + file.getName() + "." + extFor_(blob.getContentType(), "jpg")));
      Logger.log("Original " + Math.round(file.getSize() / 1024) + " KB, web copy " + Math.round(copy.getSize() / 1024) + " KB: " + copy.getUrl());
      return;
    }
  }
  Logger.log('Put a test photo in an event folder inside "' + CONFIG.FOLDERS.upload + '" first.');
}

/** Runs publishApproved every hour. Run once. */
function installHourlyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "publishApproved") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("publishApproved").timeBased().everyHours(1).create();
  Logger.log("publishApproved will now run every hour.");
}

/** Stops the hourly run. */
function removeTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "publishApproved") ScriptApp.deleteTrigger(t);
  });
  Logger.log("Hourly run removed.");
}

// ---------------------------------------------------------------- main

/** Sends everything in "2 Approved" to the website. Runs hourly; you can also run it by hand. */
function publishApproved() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) { Logger.log("Another run is busy. Skipping."); return; }
  try {
    var f = folders_();
    var batch = [];          // { path, bytes, file, event, kind }
    var notes = [];
    var waiting = 0;
    var totalBytes = 0;

    var events = f.approved.getFolders();
    while (events.hasNext()) {
      var eventFolder = events.next();
      var title = eventFolder.getName().trim();
      var dir = "uploads/" + safeName_(title);
      var files = eventFolder.getFiles();
      var sentForEvent = 0;
      while (files.hasNext()) {
        var file = files.next();
        var mime = file.getMimeType();
        var isPhoto = PHOTO_TYPES.test(mime);
        var isVideo = VIDEO_TYPES.test(mime);
        if (!isPhoto && !isVideo) {
          moveTo_(file, f.attention, title);
          notes.push(title + ": " + file.getName() + " is not a photo or video. Moved to " + CONFIG.FOLDERS.attention + ".");
          continue;
        }
        if (isVideo && file.getSize() > CONFIG.MAX_VIDEO_MB * 1024 * 1024) {
          moveTo_(file, f.attention, title);
          notes.push(title + ": " + file.getName() + " is " + Math.round(file.getSize() / 1048576) + " MB, over the " +
            CONFIG.MAX_VIDEO_MB + " MB limit. Moved to " + CONFIG.FOLDERS.attention + ". Trim it, or post it on YouTube.");
          continue;
        }
        if (batch.length >= CONFIG.MAX_RUN_FILES || totalBytes > CONFIG.MAX_RUN_MB * 1048576) { waiting++; continue; }

        var blob = isPhoto ? photoCopy_(file) : file.getBlob();
        if (!blob) {
          waiting++;
          notes.push(title + ": " + file.getName() + " has no preview from Google yet. It will be tried again next hour.");
          continue;
        }
        var bytes = blob.getBytes();
        var base = safeName_(file.getName().replace(/\.[^.]+$/, "")) + "-" + file.getId().slice(-6);
        var ext = isPhoto ? extFor_(blob.getContentType(), "jpg") : (file.getName().match(/\.([a-z0-9]+)$/i) || [0, "mp4"])[1].toLowerCase();
        var path = dir + "/" + base + "." + ext;
        batch.push({ path: path, bytes: bytes, file: file, event: title });
        totalBytes += bytes.length;
        var caption = (file.getDescription() || "").trim();
        if (caption) batch.push({ path: path + ".txt", bytes: Utilities.newBlob(caption).getBytes() });
        sentForEvent++;
      }
      if (sentForEvent) {
        batch.push({ path: dir + "/_event.json", bytes: Utilities.newBlob(JSON.stringify({ title: title })).getBytes() });
      }
    }

    var media = batch.filter(function (b) { return b.file; });
    if (media.length) {
      var eventsSent = unique_(media.map(function (b) { return b.event; }));
      commit_(batch, "Photos for the gallery: " + media.length + " file(s) from " + eventsSent.join(", "));
      media.forEach(function (b) { moveTo_(b.file, f.published, b.event); });
      notes.unshift("Sent " + media.length + " photo(s)/video(s) to the website: " + eventsSent.join(", ") +
        ". They appear on https://www.stkif.se/gallery.html in about 5 to 10 minutes.");
    }
    if (waiting) notes.push(waiting + " file(s) are waiting for the next run.");
    if (notes.length) {
      Logger.log(notes.join("\n"));
      if (CONFIG.EMAIL_SUMMARY) {
        MailApp.sendEmail(Session.getEffectiveUser().getEmail(), "STK website photos: " + (media.length ? media.length + " sent" : "needs a look"),
          notes.join("\n\n") + "\n\nFolders: " + DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty("ROOT_ID")).getUrl());
      }
    } else {
      Logger.log("Nothing approved to send.");
    }
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------- Drive helpers

function folders_() {
  var props = PropertiesService.getScriptProperties();
  var out = {};
  Object.keys(CONFIG.FOLDERS).forEach(function (key) {
    var f = folderById_(props.getProperty(key.toUpperCase() + "_ID"));
    if (!f) throw new Error("Folders are not set up. Run setupFolders first.");
    out[key] = f;
  });
  return out;
}

function folderById_(id) {
  if (!id) return null;
  try { var f = DriveApp.getFolderById(id); return f.isTrashed() ? null : f; } catch (e) { return null; }
}

function childFolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function moveTo_(file, parent, eventName) {
  file.moveTo(childFolder_(parent, eventName));
}

/**
 * Google's own re-drawn copy of a photo, at most PHOTO_SIZE px. It carries no camera
 * or location data, and it also turns iPhone HEIC photos into JPEG.
 * Returns null when Google has not made a preview yet.
 */
function photoCopy_(file) {
  var token = ScriptApp.getOAuthToken();
  var meta = UrlFetchApp.fetch("https://www.googleapis.com/drive/v3/files/" + file.getId() + "?fields=thumbnailLink",
    { headers: { Authorization: "Bearer " + token }, muteHttpExceptions: true });
  if (meta.getResponseCode() !== 200) return null;
  var link = JSON.parse(meta.getContentText()).thumbnailLink;
  if (!link) return null;
  link = link.replace(/=s\d+(-[a-z0-9-]+)?$/i, "") + "=s" + CONFIG.PHOTO_SIZE;
  var img = UrlFetchApp.fetch(link, { headers: { Authorization: "Bearer " + token }, muteHttpExceptions: true });
  if (img.getResponseCode() !== 200) return null;
  var blob = img.getBlob();
  if (!/^image\//.test(blob.getContentType()) || blob.getBytes().length < 2000) return null;
  return blob;
}

// ---------------------------------------------------------------- GitHub helpers

/** One commit with all files, on top of the branch. */
function commit_(items, message) {
  var repo = "/repos/" + CONFIG.REPO;
  for (var attempt = 1; attempt <= 3; attempt++) {
    var head = github_("GET", repo + "/git/ref/heads/" + CONFIG.BRANCH).object.sha;
    var baseTree = github_("GET", repo + "/git/commits/" + head).tree.sha;
    var tree = items.map(function (it) {
      if (!it.blobSha) {
        it.blobSha = github_("POST", repo + "/git/blobs", { content: Utilities.base64Encode(it.bytes), encoding: "base64" }).sha;
      }
      return { path: it.path, mode: "100644", type: "blob", sha: it.blobSha };
    });
    var newTree = github_("POST", repo + "/git/trees", { base_tree: baseTree, tree: tree }).sha;
    var commit = github_("POST", repo + "/git/commits", { message: message, tree: newTree, parents: [head] }).sha;
    try {
      github_("PATCH", repo + "/git/refs/heads/" + CONFIG.BRANCH, { sha: commit, force: false });
      return commit;
    } catch (e) {
      if (attempt === 3) throw e;
      Utilities.sleep(3000);   // someone else pushed in between; try again on top of theirs
    }
  }
}

function github_(method, path, body) {
  var token = PropertiesService.getScriptProperties().getProperty("GITHUB_TOKEN");
  if (!token) throw new Error("Add the GITHUB_TOKEN script property first (Project Settings > Script properties).");
  var opts = {
    method: method.toLowerCase(),
    headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    muteHttpExceptions: true
  };
  if (body) { opts.contentType = "application/json"; opts.payload = JSON.stringify(body); }
  var res = UrlFetchApp.fetch("https://api.github.com" + path, opts);
  var code = res.getResponseCode();
  if (code >= 300) throw new Error("GitHub " + method + " " + path + " failed (" + code + "): " + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText() || "{}");
}

// ---------------------------------------------------------------- small helpers

function safeName_(text) {
  var name = String(text).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  if (name) return name;
  // a name with no Latin letters (for example Tamil): use a short code made from it
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(text), Utilities.Charset.UTF_8);
  return "item-" + digest.slice(0, 4).map(function (b) { return ((b + 256) % 256).toString(16); }).join("");
}

function extFor_(contentType, fallback) {
  var map = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic" };
  return map[(contentType || "").split(";")[0]] || fallback;
}

function unique_(list) {
  return list.filter(function (v, i) { return list.indexOf(v) === i; });
}

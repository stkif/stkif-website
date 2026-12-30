# Gallery: how the team adds photos and videos

Photos and videos reach the Gallery page (`gallery.html`) without anyone touching code.
They are made small automatically: photos become WebP (at most 1600 px, usually 50 to 250 KB)
and videos become 720p MP4. Location and camera data are removed.

```
 Team member            Approver                  Every hour (automatic)        A few minutes later
 ───────────            ────────                  ──────────────────────        ───────────────────
 Google Drive:          Moves the good ones       Script sends "2 Approved"      GitHub makes WebP/MP4,
 "1 Upload here"   ──►  into "2 Approved"    ──►  to the website, moves    ──►   adds them to the Gallery
 /<event name>/         /<event name>/            them to "3 Published"          page, site updates
```

Nothing in "1 Upload here" is ever shown on the website. Only what an approver moves into
"2 Approved" goes public.

## For team members: add photos (2 minutes, works on a phone)

1. Open the **1 Upload here** folder link you were given (Google Drive app or browser).
2. Open the folder for the event, for example `Pongal 2027`. If there is none, create it:
   **+ New → Folder**, named the way it should appear on the website.
3. Tap **+ → Upload** and choose the photos and videos. iPhone photos (HEIC) are fine.
4. Optional: add a caption. Open a photo's **Details** and write a short **Description**,
   for example "Kids' relay race at Pongal". It becomes the caption and the text read aloud
   to blind visitors. Never write children's names.

That's it. An approver checks them before anything goes on the website.

**Videos:** up to 30 MB each (about 1 minute from a phone). Longer videos: trim them first, or
post them on YouTube and send the link to the website team.

## For approvers: approve photos (before they go public)

Open **1 Upload here/<event>**, pick the photos to show, and move them to
**2 Approved/<event>** (select → **⋮ → Move**). Use the same event folder name on both sides.
Within the hour they are sent to the website; you get an email when they are.

Check each photo before moving it:

- Everyone in it has agreed to be on the website. **Children only with their parents' OK.**
- No names, addresses, car plates or screens with personal details.
- It is a good photo: sharp, not a near copy of another one. Pick the best 10 to 20 per event.
- STK or SSK branding in it is right for the event.

**Too big or wrong file?** It lands in **4 Needs attention/<event>**, and the email says why.

**Remove something from the website:** tell the website team. They delete the item from
`gallery/gallery-list.js` and its files from the `gallery/<event>/` folder (both can be done in
the GitHub website). The site updates in a few minutes.

## For the website team

- `gallery/gallery-list.js` lists the albums, newest first. Change an album `title`, reorder
  albums, or delete an item here. Keep it valid JSON.
- `gallery/<event>/` holds the web files: `name.webp` (full), `name-640.webp` (grid),
  `name.mp4` and `name-poster.webp` for videos.
- `uploads/` is where the Drive script puts approved files. The **Add photos to gallery**
  action (`.github/workflows/gallery-uploads.yml`, using `tools/process-uploads.js`) converts
  them and empties it. On a computer you can also skip Drive for photos that are already
  approved: in GitHub open `uploads/`, choose **Add file → Upload files**, and drag in a whole
  folder named after the event. Only approved photos: this repository is public.
- If a run fails, open the **Actions** tab, then **Add photos to gallery**, to see why. A run
  can be started by hand from there with **Run workflow**.
- One-time setup of the Drive side: `tools/photo-uploads/SETUP.md`.

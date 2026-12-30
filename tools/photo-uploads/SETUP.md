# Photo uploads: one-time setup (about 20 minutes)

This connects a Google Drive folder to the website, so the team can add photos without
GitHub. How the team uses it: `gallery/README.md`.

Everything is free. Do the Google steps signed in as the account that should own the
folders, ideally a shared STK account rather than a personal one, so it keeps working when
people change roles.

## 1. Make a GitHub token (5 minutes)

The Drive script uses this to put approved photos in the repository. It can only touch this
one repository.

1. Signed in to GitHub, open <https://github.com/settings/personal-access-tokens/new>.
2. **Token name:** `STK website photos (Drive)`. **Expiration:** 1 year (put a reminder in
   your calendar to renew it).
3. **Resource owner:** `stkif`. **Repository access:** Only select repositories →
   `stkif/stkif-website`.
4. **Permissions → Repository permissions → Contents:** Read and write. Leave everything else.
5. **Generate token** and copy it. You only see it once.

If GitHub says the organisation must approve the token, approve it as an owner of `stkif`
under the organisation's **Settings → Personal access tokens → Pending requests**.

## 2. Create the script and the folders (10 minutes)

1. Go to <https://script.google.com>, click **New project**, and name it
   `STK website photos`.
2. Delete the sample code, paste all of `drive-to-github.gs`, and click **Save**.
3. **Project Settings** (gear icon) → **Script properties** → **Add script property**:
   property `GITHUB_TOKEN`, value: the token from step 1. **Save**.
4. Back in **Editor**, choose **setupFolders** in the function menu and click **Run**.
   Google asks for permissions (Drive, sending email as you, connecting to GitHub).
   Click **Review permissions**, choose the account, then **Advanced → Go to STK website
   photos (unsafe) → Allow**. "Unsafe" only means Google hasn't reviewed your own script.
5. The **Execution log** shows the folder links. A folder **STK website photos** now exists
   in Drive with:
   - `1 Upload here`: the team uploads here
   - `2 Approved`: approvers move photos here
   - `3 Published`: the script moves sent files here (your archive of originals)
   - `4 Needs attention`: files that could not be sent, with the reason in the email
6. Run **testConnection**. The log should say `OK: the token can write to stkif/stkif-website`.

## 3. Share the folders

- `1 Upload here`: share with the team as **Editor** (Share → add their emails, or
  "Anyone in the group" if you use a Google Group).
- `2 Approved`: share **only** with approvers, as **Editor**. Approvers also need Editor on
  `1 Upload here` to move files out of it.
- Don't share `STK website photos` itself, `3 Published` or `4 Needs attention` with the team.

## 4. Test with one photo, then switch it on

1. Create `1 Upload here/Test` and upload one photo.
2. Run **testPhotoCopy**. The log shows the original size and the web copy size, and a
   `test copy of ...` file appears in the main folder. Open it to check it looks right.
3. Move the photo to `2 Approved/Test` and run **publishApproved**. The log says
   `Sent 1 photo(s)/video(s)`.
4. In GitHub, the **Actions** tab shows **Add photos to gallery** running. When it is green,
   <https://www.stkif.se/gallery.html> shows a **Test** album within a few minutes.
5. Remove the test: delete the Test album from `gallery/gallery-list.js` and the
   `gallery/test/` folder in GitHub (or ask Claude to).
6. Run **installHourlyTrigger**. From now on approved photos go out every hour.

## When something goes wrong

- **You get an email "STK website photos: needs a look"**: it lists the files and why
  (too big, not a photo, no preview yet). Files with no preview yet are retried every hour.
- **Google emails "Summary of failures for Google Apps Script"**: usually the GitHub token
  expired. Make a new one (step 1) and replace the `GITHUB_TOKEN` script property.
- **The action fails on GitHub**: open Actions → Add photos to gallery → the failed run.
  The step summary lists any file it could not convert.
- **Stop it**: run **removeTrigger**.

## Limits

- Videos over 30 MB are not sent (Apps Script can't send bigger files). Trim them, or post
  them on YouTube.
- At most 40 files or about 40 MB per hourly run. More waits for the next hour.
- GitHub Pages sites should stay under 1 GB. With 15 photos per event at about 150 KB plus
  a few short videos, that is room for many years of events; check the repository size
  once a year.

// Gallery albums, built from gallery/gallery-list.js (see gallery/README.md).
// Each album gets a heading and a grid in the same style as the photos below it.
// Newest albums come first, above the older hand-placed photos.

(function () {
    "use strict";
    var albums = (window.STK_GALLERY || []).filter(function (a) { return a && a.items && a.items.length; });
    var holder = document.getElementById("gallery-albums");
    if (!holder || !albums.length) return;

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function photo(item, title) {
        var box = el("div", "gallery-image-container");
        var link = el("a", "gallery-full-link");
        link.href = item.src;
        link.target = "_blank";
        link.rel = "noopener";
        var img = el("img", "gallery-image");
        img.src = item.thumb || item.src;
        if (item.thumb) {
            img.srcset = item.thumb + " 640w, " + item.src + " " + (item.w || 1600) + "w";
            img.sizes = "(max-width: 700px) 92vw, 400px";
        }
        if (item.w && item.h) { img.width = item.w; img.height = item.h; }
        img.alt = item.caption || ("Photo from " + title);
        img.loading = "lazy";
        img.decoding = "async";
        link.appendChild(img);
        box.appendChild(link);
        if (item.caption) box.appendChild(el("p", null, item.caption));
        return box;
    }

    function video(item, title) {
        var box = el("div", "gallery-image-container gallery-video");
        var v = el("video", "gallery-image");
        v.controls = true;
        v.preload = "none";
        v.playsInline = true;
        if (item.poster) v.poster = item.poster;
        if (item.w && item.h) { v.width = item.w; v.height = item.h; }
        v.setAttribute("aria-label", item.caption || ("Video from " + title));
        var source = el("source");
        source.src = item.src;
        source.type = "video/mp4";
        v.appendChild(source);
        box.appendChild(v);
        if (item.caption) box.appendChild(el("p", null, item.caption));
        return box;
    }

    albums.forEach(function (album) {
        var section = el("section", "gallery-album");
        section.id = "album-" + album.slug;
        section.setAttribute("data-no-translate", "");   // album titles and captions stay as written
        section.appendChild(el("h2", "gallery-album-title", album.title));
        var grid = el("div", "gallery-grid-container");
        album.items.forEach(function (item) {
            grid.appendChild(item.type === "video" ? video(item, album.title) : photo(item, album.title));
        });
        section.appendChild(grid);
        holder.appendChild(section);
    });
})();

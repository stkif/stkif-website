// Home page: Lyca Mobile spotlight band (see css/lyca-spotlight.css).
// Adds the drifting hearts and plays the animation once, when the band comes into view.
(function () {
    "use strict";
    var band = document.getElementById("lyca-spotlight");
    if (!band) return;

    var HEART = "M10 17C4 12 1 9 1 5.5 1 3 3 1 5.5 1 7.5 1 9 2.5 10 4 11 2.5 12.5 1 14.5 1 17 1 19 3 19 5.5 19 9 16 12 10 17Z";
    var seed = 7;
    function rnd() { seed = seed * 16807 % 2147483647; return seed / 2147483647; }
    for (var i = 0; i < 14; i++) {
        var size = Math.round(10 + rnd() * 12);
        var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("class", "ls-heart");
        svg.setAttribute("viewBox", "0 0 20 18");
        svg.setAttribute("aria-hidden", "true");
        svg.style.left = (4 + rnd() * 92).toFixed(1) + "%";
        svg.style.width = size + "px";
        svg.style.height = size + "px";
        svg.style.setProperty("--d", (2 + rnd() * 5).toFixed(2) + "s");
        var path = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path.setAttribute("d", HEART);
        svg.appendChild(path);
        band.appendChild(svg);
    }

    if (!("IntersectionObserver" in window)) return;   // older browsers: just the final picture
    band.classList.add("ls-armed");
    var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
            if (en.isIntersecting) {
                band.classList.add("ls-play");
                io.disconnect();
            }
        });
    }, { threshold: 0.35 });
    io.observe(band);
})();

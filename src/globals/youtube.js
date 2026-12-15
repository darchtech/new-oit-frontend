// Thumbnail-first YouTube embeds: an iframe shows only the video thumbnail
// and a play button (via srcdoc) and loads the real player when clicked.

const YOUTUBE_EMBED = /^https?:\/\/(?:www\.)?(?:youtube\.com|youtube-nocookie\.com)\/embed\/([\w-]{6,})/i;

const escapeAttr = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

// Lightweight preview shown inside the iframe until the visitor clicks play:
// just the video thumbnail, so the YouTube player (~0.5-1 MB of scripts per
// video) only loads for videos someone actually wants to watch.
export const youtubePreviewDoc = (videoId, title) => {
  const id = encodeURIComponent(videoId);
  return (
    "<style>*{margin:0;padding:0;overflow:hidden}html,body{height:100%;background:#000}" +
    "a{position:absolute;inset:0;display:block;cursor:pointer}" +
    "img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}" +
    "span{position:absolute;top:50%;left:50%;width:68px;height:48px;margin:-24px 0 0 -34px;" +
    "background:rgba(255,0,0,.9);border-radius:12px}" +
    "span:after{content:'';position:absolute;left:27px;top:14px;border-style:solid;" +
    "border-width:10px 0 10px 18px;border-color:transparent transparent transparent #fff}" +
    "a:hover span{background:#f00}</style>" +
    `<a href="https://www.youtube.com/embed/${id}?autoplay=1&rel=0" title="${escapeAttr(title)}">` +
    `<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="${escapeAttr(title)}" loading="lazy">` +
    "<span></span></a>"
  );
};

// Rewrites the admin-supplied embed HTML: YouTube iframes keep all their
// attributes/styles (same layout) but start as a thumbnail preview; every
// iframe is lazy-loaded.
export const lazyEmbedHtml = (html) => {
  if (!html || typeof DOMParser === "undefined") return html;
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll("iframe").forEach((iframe) => {
      iframe.setAttribute("loading", "lazy");
      const match = (iframe.getAttribute("src") || "").match(YOUTUBE_EMBED);
      if (!match) return;
      const title = iframe.getAttribute("title") || "Student video review";
      iframe.setAttribute("title", title);
      iframe.setAttribute("srcdoc", youtubePreviewDoc(match[1], title));
      const allow = iframe.getAttribute("allow") || "";
      if (!/\bautoplay\b/.test(allow)) {
        iframe.setAttribute(
          "allow",
          [allow, "autoplay; encrypted-media; picture-in-picture; fullscreen"]
            .filter(Boolean)
            .join("; "),
        );
      }
    });
    return doc.body.innerHTML;
  } catch {
    return html;
  }
};

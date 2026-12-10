/*! SlotFlow website chat. Usage: <script src="https://YOUR-SLOTFLOW/widget.js" data-key="PUBLIC_KEY" async></script> */
(function () {
  var script = document.currentScript || document.querySelector('script[data-key][src*="widget.js"]');
  if (!script || window.__slotflowWidget) return;
  var key = script.getAttribute("data-key");
  if (!key) return;
  window.__slotflowWidget = true;
  var origin = new URL(script.src, location.href).origin;

  fetch(origin + "/api/widget/" + encodeURIComponent(key))
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { if (d && d.config) start(d.config); })
    .catch(function () {});

  function start(cfg) {
    var color = /^#[0-9a-f]{6}$/i.test(cfg.color) ? cfg.color : "#0f7b63";
    var side = cfg.position === "left" ? "left" : "right";
    var n = parseInt(color.slice(1), 16);
    var lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
    var fg = lum > 0.62 ? "#0f172a" : "#ffffff";
    var labels = { en: ["Open chat", "Close chat"], ru: ["Открыть чат", "Закрыть чат"], kk: ["Чатты ашу", "Чатты жабу"] }[cfg.locale] || ["Open chat", "Close chat"];

    var style = document.createElement("style");
    style.textContent =
      ".sfw-btn{position:fixed;bottom:20px;" + side + ":20px;width:58px;height:58px;border-radius:50%;border:0;cursor:pointer;z-index:2147483000;display:grid;place-items:center;" +
      "background:" + color + ";color:" + fg + ";box-shadow:0 6px 20px rgba(15,23,42,.28);transition:transform .15s ease}" +
      ".sfw-btn:hover{transform:scale(1.06)}.sfw-btn:focus-visible{outline:3px solid #fff;outline-offset:-6px}" +
      ".sfw-box{position:fixed;bottom:90px;" + side + ":20px;width:380px;height:min(620px,calc(100vh - 110px));max-height:calc(100vh - 110px);border-radius:16px;overflow:hidden;z-index:2147483000;" +
      "background:#fff;box-shadow:0 12px 40px rgba(15,23,42,.3);opacity:0;transform:translateY(12px) scale(.98);pointer-events:none;transition:opacity .18s ease,transform .18s ease}" +
      ".sfw-box.sfw-open{opacity:1;transform:none;pointer-events:auto}" +
      ".sfw-box iframe{width:100%;height:100%;border:0;display:block}" +
      "@media(max-width:480px){.sfw-box{inset:0;width:100%;height:100%;max-height:none;border-radius:0}.sfw-box.sfw-open~.sfw-btn{display:none}}" +
      "@media(prefers-reduced-motion:reduce){.sfw-btn,.sfw-box{transition:none}}";
    document.head.appendChild(style);

    var box = document.createElement("div");
    box.className = "sfw-box";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", cfg.title || "Chat");
    var btn = document.createElement("button");
    btn.className = "sfw-btn";
    btn.type = "button";
    btn.setAttribute("aria-label", labels[0]);
    btn.setAttribute("aria-expanded", "false");
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>';

    var frame = null;
    function setOpen(open) {
      if (open && !frame) {
        frame = document.createElement("iframe");
        frame.src = origin + "/widget/" + encodeURIComponent(key);
        frame.title = cfg.title || "Chat";
        frame.setAttribute("allow", "");
        box.appendChild(frame);
      }
      box.classList.toggle("sfw-open", open);
      btn.setAttribute("aria-expanded", String(open));
      btn.setAttribute("aria-label", open ? labels[1] : labels[0]);
      if (!open) btn.focus();
    }
    btn.addEventListener("click", function () { setOpen(!box.classList.contains("sfw-open")); });
    window.addEventListener("message", function (e) {
      if (e.origin === origin && e.data && e.data.type === "slotflow:close") setOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && box.classList.contains("sfw-open")) setOpen(false);
    });
    document.body.appendChild(box);
    document.body.appendChild(btn);
  }
})();

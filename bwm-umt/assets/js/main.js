/* BWM Umweltmesstechnik – Interaktionen */
(function () {
  "use strict";
  var doc = document.documentElement;
  doc.classList.remove("no-js");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Mobile-Menü ---------- */
  var menuBtn = document.querySelector(".menu-btn");
  if (menuBtn) {
    var setMenu = function (open) {
      document.body.classList.toggle("menu-open", open);
      menuBtn.setAttribute("aria-expanded", String(open));
      menuBtn.querySelector(".menu-btn__label").textContent = open ? "Schließen" : "Menü";
    };
    menuBtn.addEventListener("click", function () { setMenu(!document.body.classList.contains("menu-open")); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") setMenu(false); });
    document.querySelectorAll(".mobile-menu a").forEach(function (a) { a.addEventListener("click", function () { setMenu(false); }); });
    document.querySelectorAll(".mobile-menu nav a").forEach(function (a, i) { a.style.transitionDelay = (0.05 + i * 0.04) + "s"; });
  }

  /* ---------- Wort-für-Wort-Animation ---------- */
  function splitWords(el) {
    var i = 0;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) {
          var frag = document.createDocumentFragment();
          child.textContent.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
            var s = document.createElement("span");
            s.className = "w"; s.style.setProperty("--i", i++); s.textContent = part;
            frag.appendChild(s);
          });
          child.parentNode.replaceChild(frag, child);
        } else if (child.nodeType === 1 && child.tagName !== "BR") {
          walk(child);
        }
      });
    })(el);
  }
  document.querySelectorAll("[data-split]").forEach(function (el) {
    el.classList.add("split");
    splitWords(el);
  });

  /* ---------- Einblenden beim Scrollen ---------- */
  var revealEls = document.querySelectorAll(".reveal, .split");
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    revealEls.forEach(function (el) { io.observe(el); });
  } else {
    revealEls.forEach(function (el) { el.classList.add("is-in"); });
  }

  /* ---------- Parallax für Bilder ---------- */
  var para = Array.prototype.slice.call(document.querySelectorAll("[data-parallax]"));
  if (para.length && !reduce) {
    var ticking = false;
    var update = function () {
      var vh = window.innerHeight;
      para.forEach(function (img) {
        var box = img.parentElement.getBoundingClientRect();
        if (box.bottom < -100 || box.top > vh + 100) return;
        var speed = parseFloat(img.getAttribute("data-parallax")) || 0.12;
        var progress = (box.top + box.height / 2 - vh / 2) / vh;
        var extra = img.hasAttribute("data-zoom") ? " scale(1.08)" : "";
        img.style.transform = "translate3d(0," + (progress * speed * -100).toFixed(2) + "px,0)" + extra;
      });
      ticking = false;
    };
    window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener("resize", update);
    update();
  }

  /* ---------- Zahlen hochzählen ---------- */
  var counters = document.querySelectorAll("[data-count]");
  if (counters.length && "IntersectionObserver" in window && !reduce) {
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target, end = parseFloat(el.getAttribute("data-count")), start = null, dur = 1400;
        var from = parseFloat(el.getAttribute("data-from") || "0");
        var step = function (ts) {
          if (!start) start = ts;
          var p = Math.min((ts - start) / dur, 1);
          var eased = 1 - Math.pow(1 - p, 3);
          el.textContent = Math.round(from + (end - from) * eased);
          if (p < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        cio.unobserve(el);
      });
    }, { threshold: 0.4 });
    counters.forEach(function (el) { cio.observe(el); });
  }

  /* ---------- Akkordeon ---------- */
  document.querySelectorAll(".acc__item").forEach(function (item, idx) {
    var btn = item.querySelector(".acc__btn");
    var panel = item.querySelector(".acc__panel");
    var id = "acc-" + idx + "-" + Math.random().toString(36).slice(2, 7);
    panel.id = id; btn.setAttribute("aria-controls", id);
    btn.setAttribute("aria-expanded", item.classList.contains("is-open") ? "true" : "false");
    btn.addEventListener("click", function () {
      var open = !item.classList.contains("is-open");
      item.parentElement.querySelectorAll(".acc__item.is-open").forEach(function (o) {
        if (o !== item) { o.classList.remove("is-open"); o.querySelector(".acc__btn").setAttribute("aria-expanded", "false"); }
      });
      item.classList.toggle("is-open", open);
      btn.setAttribute("aria-expanded", String(open));
    });
  });

  /* ---------- Timeline ---------- */
  document.querySelectorAll("[data-timeline]").forEach(function (tl) {
    var data = JSON.parse(tl.querySelector("script[type='application/json']").textContent);
    var panel = tl.querySelector(".timeline__panel");
    var year = tl.querySelector(".timeline__year"), title = tl.querySelector(".timeline__title"), text = tl.querySelector(".timeline__text");
    var img = tl.querySelector(".timeline__img img"), count = tl.querySelector(".timeline__count");
    var buttons = tl.querySelectorAll(".timeline__nav button");
    var current = 0, timer = null;
    var show = function (i, user) {
      if (i === current && !user) return;
      current = i;
      buttons.forEach(function (b, j) { b.setAttribute("aria-selected", String(j === i)); b.tabIndex = j === i ? 0 : -1; });
      panel.classList.add("is-swapping");
      setTimeout(function () {
        var d = data[i];
        year.textContent = d.year; title.textContent = d.title; text.textContent = d.text;
        img.src = d.img; img.alt = d.alt || "";
        count.textContent = String(i + 1).padStart(2, "0") + " / " + String(data.length).padStart(2, "0");
        panel.classList.remove("is-swapping");
      }, reduce ? 0 : 280);
    };
    buttons.forEach(function (b, i) {
      b.addEventListener("click", function () { stop(); show(i, true); });
      b.addEventListener("keydown", function (e) {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          var n = (i + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
          stop(); show(n, true); buttons[n].focus();
        }
      });
    });
    var stop = function () { if (timer) { clearInterval(timer); timer = null; } };
    if (!reduce) timer = setInterval(function () { show((current + 1) % data.length); }, 5500);
  });

  /* ---------- News-Filter ---------- */
  document.querySelectorAll("[data-filter-group]").forEach(function (group) {
    var target = document.querySelector(group.getAttribute("data-filter-group"));
    group.querySelectorAll(".chip").forEach(function (chip) {
      chip.addEventListener("click", function () {
        var f = chip.getAttribute("data-filter");
        group.querySelectorAll(".chip").forEach(function (c) { c.setAttribute("aria-pressed", String(c === chip)); });
        target.querySelectorAll("[data-cat]").forEach(function (card) {
          card.hidden = !(f === "alle" || card.getAttribute("data-cat").split(" ").indexOf(f) > -1);
        });
      });
    });
  });

  /* ---------- Formulare ----------
     Ohne Server: öffnet das E-Mail-Programm mit vorausgefüllter Nachricht.
     Mit data-endpoint (z. B. Formspree-URL) wird per fetch gesendet. */
  document.querySelectorAll("form[data-mail]").forEach(function (form) {
    var status = form.querySelector(".form__status");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!form.checkValidity()) {
        form.reportValidity();
        if (status) { status.textContent = "Bitte füllen Sie alle Pflichtfelder aus."; status.classList.add("is-error"); }
        return;
      }
      var fd = new FormData(form);
      var endpoint = form.getAttribute("data-endpoint");
      if (endpoint) {
        fetch(endpoint, { method: "POST", body: fd, headers: { Accept: "application/json" } })
          .then(function (r) { if (!r.ok) throw new Error(); form.reset(); ok("Vielen Dank! Wir melden uns zeitnah bei Ihnen."); })
          .catch(function () { fail("Senden fehlgeschlagen. Bitte schreiben Sie uns an info@bwm-umt.com."); });
        return;
      }
      var lines = [];
      fd.forEach(function (v, k) { if (k !== "datenschutz" && String(v).trim()) lines.push(k + ": " + v); });
      var subject = form.getAttribute("data-subject") || "Anfrage über die Website";
      window.location.href = "mailto:" + form.getAttribute("data-mail") +
        "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(lines.join("\n"));
      ok("Ihr E-Mail-Programm wurde geöffnet – bitte senden Sie die Nachricht dort ab.");
    });
    function ok(msg) { if (status) { status.textContent = msg; status.classList.remove("is-error"); } }
    function fail(msg) { if (status) { status.textContent = msg; status.classList.add("is-error"); } }
  });

  /* ---------- Nach oben ---------- */
  document.querySelectorAll("[data-top]").forEach(function (a) {
    a.addEventListener("click", function (e) { e.preventDefault(); window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" }); });
  });

  /* ---------- Jahr ---------- */
  document.querySelectorAll("[data-year]").forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();

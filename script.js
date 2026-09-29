/* ============================================================
   LUNMINA · script.js V3
   Entrée du hero · ciel étoilé · reveals · avant/après ·
   cartes interactives · formulaires · bulle de devis
   Règle perf : lectures DOM groupées puis écritures, tout en rAF,
   écouteurs passifs, et seulement transform / opacity animés.
   ============================================================ */
(function () {
  "use strict";

  var root = document.documentElement;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---------- 1. Entrée du hero ---------- */
  function ready() {
    root.classList.add("is-loaded");
    // entrée terminée : le titre peut déborder (lettres soulevées au survol)
    setTimeout(function () { root.classList.add("is-settled"); }, 1800);
  }
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise(function (r) { setTimeout(r, 900); })]).then(function () {
      requestAnimationFrame(ready);
    });
  } else {
    requestAnimationFrame(ready);
  }

  /* ---------- 2. Nav : menu mobile ---------- */
  var nav = document.getElementById("nav");
  var burger = document.getElementById("navBurger");
  var navLinks = document.getElementById("navLinks");

  function setMenu(open) {
    burger.classList.toggle("is-open", open);
    navLinks.classList.toggle("is-open", open);
    nav.classList.toggle("menu-open", open);
    burger.setAttribute("aria-expanded", open ? "true" : "false");
    burger.setAttribute("aria-label", open ? "Fermer le menu" : "Ouvrir le menu");
    document.body.style.overflow = open ? "hidden" : "";
  }
  burger.addEventListener("click", function () { setMenu(!navLinks.classList.contains("is-open")); });
  navLinks.querySelectorAll("a").forEach(function (a) { a.addEventListener("click", function () { setMenu(false); }); });

  /* ---------- 3. Ciel étoilé (canvas, 30 fps suffisent pour un scintillement) ---------- */
  var canvas = document.getElementById("stars");
  var hero = document.getElementById("hero");
  var ctx = canvas.getContext("2d");
  var stars = [];
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  var heroVisible = true;
  var skyW = 0, skyH = 0;

  function buildStars() {
    skyW = hero.clientWidth; skyH = hero.clientHeight;
    canvas.width = skyW * dpr; canvas.height = skyH * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var count = Math.round((skyW * skyH) / (finePointer ? 5200 : 8000));
    stars = [];
    for (var i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * skyW,
        y: Math.random() * skyH,
        r: Math.random() * 1.2 + 0.2,
        z: Math.random() * 0.8 + 0.2,          // profondeur pour la parallaxe
        a: Math.random() * 0.6 + 0.2,
        s: Math.random() * 0.02 + 0.004,       // vitesse de scintillement
        p: Math.random() * Math.PI * 2,
        gold: Math.random() < 0.12
      });
    }
  }

  function drawStars(t) {
    ctx.clearRect(0, 0, skyW, skyH);
    mouse.x += (mouse.tx - mouse.x) * 0.1;
    mouse.y += (mouse.ty - mouse.y) * 0.1;
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = reduceMotion ? 1 : 0.55 + 0.45 * Math.sin(t * s.s + s.p);
      ctx.globalAlpha = s.a * tw;
      ctx.fillStyle = s.gold ? "#f7e2a6" : "#ffffff";
      // carrés plutôt que des arcs : identiques à cette taille, beaucoup moins chers
      var d = s.r * 1.7;
      ctx.fillRect(s.x + mouse.x * s.z * 18 - d / 2, s.y + mouse.y * s.z * 18 - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
  }

  var shooting = null;
  function drawShooting() {
    if (!shooting && Math.random() < 0.008) {
      shooting = { x: Math.random() * skyW * 0.8, y: Math.random() * skyH * 0.4, life: 0 };
    }
    if (!shooting) return;
    shooting.life += 1;
    var len = 120, px = shooting.x + shooting.life * 18, py = shooting.y + shooting.life * 8;
    var g = ctx.createLinearGradient(px, py, px - len, py - len * 0.45);
    g.addColorStop(0, "rgba(247,226,166," + Math.max(0, 1 - shooting.life / 23) + ")");
    g.addColorStop(1, "rgba(247,226,166,0)");
    ctx.strokeStyle = g; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - len, py - len * 0.45); ctx.stroke();
    if (shooting.life > 23) shooting = null;
  }

  var skyRaf = 0, lastSky = 0;
  function skyLoop(t) {
    skyRaf = 0;
    if (!heroVisible || document.hidden) return;       // relancé par l'observer / visibilitychange
    if (t - lastSky >= 32) {
      lastSky = t;
      drawStars(t);
      if (!reduceMotion) drawShooting();
    }
    if (!reduceMotion) skyRaf = requestAnimationFrame(skyLoop);
  }
  function startSky() { if (!skyRaf) skyRaf = requestAnimationFrame(skyLoop); }

  buildStars();
  startSky();
  // Sur mobile, la barre d'adresse qui apparaît/disparaît déclenche des « resize » en plein scroll :
  // on ne reconstruit le ciel que si la largeur change vraiment.
  var resizeTimer, lastW = window.innerWidth;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (window.innerWidth === lastW && Math.abs(hero.clientHeight - skyH) < 160) return;
      lastW = window.innerWidth;
      buildStars(); lastSky = 0; startSky();
    }, 200);
  }, { passive: true });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (e) {
      heroVisible = e[0].isIntersecting;
      if (heroVisible) startSky();
    }).observe(hero);
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden) startSky(); });

  /* ---------- 4. Souris : projecteur + parallaxe (un seul écouteur, en rAF) ---------- */
  var spot = document.getElementById("spotlight");
  var moon = document.getElementById("moon");

  // Filet de sécurité : si la lune 3D (moon.js) n'a pas démarré (module bloqué,
  // CDN injoignable, ouverture en file://…), on affiche l'image statique.
  setTimeout(function () {
    if (moon.classList.contains("is-ready") || moon.classList.contains("moon--fallback")) return;
    moon.classList.add("moon--fallback");
    var img = moon.querySelector(".moon__fallback");
    if (img && !img.getAttribute("src")) img.src = img.getAttribute("data-src");
  }, 4000);

  if (finePointer && !reduceMotion) {
    var px = 0, py = 0, pointerQueued = false;
    window.addEventListener("pointermove", function (e) {
      px = e.clientX; py = e.clientY;
      if (!pointerQueued) { pointerQueued = true; requestAnimationFrame(applyPointer); }
    }, { passive: true });
    function applyPointer() {
      pointerQueued = false;
      spot.style.setProperty("--sx", px + "px");
      spot.style.setProperty("--sy", py + "px");
      mouse.tx = px / window.innerWidth - 0.5;
      mouse.ty = py / window.innerHeight - 0.5;
      if (heroVisible) moon.style.setProperty("--moon-x", (mouse.tx * -24) + "px");
    }
  }

  /* ---------- 5. Scroll : lectures d'abord, écritures ensuite ---------- */
  var stepsEl = document.getElementById("steps");
  var stepsFill = document.getElementById("stepsFill");
  var stepItems = stepsEl ? Array.prototype.slice.call(stepsEl.querySelectorAll(".step")) : [];
  var ticking = false;
  var state = { scrolled: null, moonY: null, fill: null, active: [], lit: -1 };

  function onScroll() {
    ticking = false;
    // --- lectures ---
    var y = window.scrollY, vh = window.innerHeight;
    var stepsRect = stepsEl ? stepsEl.getBoundingClientRect() : null;
    var stepTops = stepItems.map(function (li) { return li.getBoundingClientRect().top; });
    var wordsRect = wordBlocks.length ? wordBlocks[0].getBoundingClientRect() : null;

    // --- écritures (uniquement si la valeur change) ---
    var scrolled = y > 30;
    if (scrolled !== state.scrolled) { nav.classList.toggle("is-scrolled", scrolled); state.scrolled = scrolled; }

    if (!reduceMotion && y < vh * 1.4) {
      var my = Math.round(y * 0.25);
      if (my !== state.moonY) { moon.style.setProperty("--moon-y", my + "px"); state.moonY = my; }
    }

    if (stepsRect && stepsRect.top < vh && stepsRect.bottom > 0 || state.fill === null) {
      var prog = stepsRect ? Math.min(1, Math.max(0, (vh * 0.6 - stepsRect.top) / stepsRect.height)) : 0;
      prog = Math.round(prog * 500) / 500;
      if (prog !== state.fill) { stepsFill.style.setProperty("--fill", prog); state.fill = prog; }
      stepTops.forEach(function (top, i) {
        var on = top < vh * 0.6;
        if (on !== state.active[i]) { stepItems[i].classList.toggle("is-active", on); state.active[i] = on; }
      });
    }

    if (wordsRect) litWords(wordsRect, vh);
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });

  /* ---------- 6. Texte révélé mot à mot ---------- */
  var wordBlocks = document.querySelectorAll(".reveal-words");
  var words = [];
  wordBlocks.forEach(function (block) {
    wrapWords(block);
    words = words.concat(Array.prototype.slice.call(block.querySelectorAll(".w")));
  });
  function wrapWords(node) {
    Array.prototype.slice.call(node.childNodes).forEach(function (child) {
      if (child.nodeType === 3) {
        var frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach(function (part) {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
          var span = document.createElement("span");
          span.className = "w"; span.textContent = part;
          frag.appendChild(span);
        });
        node.replaceChild(frag, child);
      } else if (child.nodeType === 1) {
        wrapWords(child);
      }
    });
  }
  function litWords(rect, vh) {
    if (!words.length) return;
    var prog = (vh * 0.85 - rect.top) / (rect.height + vh * 0.35);
    var n = reduceMotion ? words.length : Math.round(Math.min(1, Math.max(0, prog)) * words.length);
    if (n === state.lit) return;
    // ne touche que les mots dont l'état change
    var from = Math.min(n, Math.max(state.lit, 0)), to = Math.max(n, Math.max(state.lit, 0));
    if (state.lit === -1) { from = 0; to = words.length; }
    for (var i = from; i < to; i++) words[i].classList.toggle("is-lit", i < n);
    state.lit = n;
  }

  /* ---------- 7. Apparition au scroll ---------- */
  var reveals = document.querySelectorAll(".reveal");
  reveals.forEach(function (el) {
    var sibs = Array.prototype.filter.call(el.parentNode.children, function (c) { return c.classList.contains("reveal"); });
    var idx = sibs.indexOf(el);
    if (sibs.length > 1 && idx > 0) el.style.setProperty("--d", (idx * 0.09) + "s");
  });
  if ("IntersectionObserver" in window) {
    // pas de unobserve : l'élément se rejoue à chaque retour à l'écran (réinitialisé par replayIo, section 8 ter)
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) e.target.classList.add("is-visible");
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("is-visible"); });
  }

  /* ---------- 8. Animations de texte + compteurs (un seul observer, une fois par élément) ----------
     Rien n'est découpé ni caché si « réduire les animations » est actif : le HTML reste tel quel. */
  var TITLES = ".section__title, .project__title, .bento__title, .plan__name, .step__title";
  var PARAS = ".section__lead, .project__text, .bento__text, .step__text, .plan__desc";

  // Enveloppe chaque mot des nœuds texte dans <span class="tw">, en gardant <em>, <mark>, <br>…
  function splitWords(el) {
    var out = [];
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (child) {
        if (child.nodeType === 3) {
          if (!child.textContent.trim()) return;
          var frag = document.createDocumentFragment();
          // espaces « normaux » seulement : un espace insécable (« vous ? ») reste dans le mot
          child.textContent.split(/([ \t\n\r]+)/).forEach(function (part) {
            if (!part) return;
            if (/^[ \t\n\r]+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
            var s = document.createElement("span");
            s.className = "tw"; s.textContent = part;
            frag.appendChild(s); out.push(s);
          });
          node.replaceChild(frag, child);
        } else if (child.nodeType === 1 && child.tagName !== "BR" && !child.classList.contains("count")) {
          walk(child);
        }
      });
    })(el);
    return out;
  }

  // Compteur 0 → valeur, easeOutCubic, format d'origine conservé (espaces de milliers, décimales)
  var easeOutCubic = function (t) { return 1 - Math.pow(1 - t, 3); };
  function runCounter(el, delay) {
    var raw = el.dataset.raw || el.textContent.trim();
    el.textContent = raw;                                        // valeur finale le temps de mesurer
    var target = parseFloat(raw.replace(/[\s  ]/g, "").replace(",", "."));
    if (isNaN(target)) return;
    var decimals = (raw.split(/[,.]/)[1] || "").length;
    var grouped = /[\s  ]/.test(raw);
    var fmt = function (v) {
      var s = grouped ? v.toLocaleString("fr-FR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
                      : v.toFixed(decimals).replace(".", ",");
      return s;
    };
    el.style.width = el.getBoundingClientRect().width + "px";   // largeur finale figée : aucun décalage autour
    el.textContent = fmt(0);
    var run = el._run = (el._run || 0) + 1;                     // un nouveau passage annule le précédent
    setTimeout(function () {
      var t0 = null, DUR = 1500;
      (function step(t) {
        if (run !== el._run) return;
        if (!t0) t0 = t;
        var p = Math.min(1, (t - t0) / DUR);
        el.textContent = p < 1 ? fmt(Math.round(target * easeOutCubic(p) * Math.pow(10, decimals)) / Math.pow(10, decimals)) : raw;
        if (p < 1) requestAnimationFrame(step);
        else el.style.width = "";
      })(performance.now());
    }, delay || 0);
  }

  var animTargets = [];
  if (!reduceMotion) {
    document.querySelectorAll(TITLES).forEach(function (el) {
      var words = splitWords(el);
      words.forEach(function (w, i) { w.style.setProperty("--i", i); });
      el.classList.add("split-words");
      el.dataset.anim = "title";
      animTargets.push(el);
    });
    document.querySelectorAll(PARAS).forEach(function (el) {
      splitWords(el);
      el.classList.add("split-lines");
      el.dataset.anim = "lines";
      animTargets.push(el);
    });
    // les surlignages hors paragraphes découpés (ex. sous-titre du hero) ont leur propre déclencheur
    document.querySelectorAll("mark.hl").forEach(function (el) {
      if (el.closest(".split-lines")) return;
      el.dataset.anim = "hl"; animTargets.push(el);
    });
    // La vraie valeur reste dans le HTML (SEO, sans JS) ; avec JS on part de 0 dès le chargement.
    document.querySelectorAll("[data-count]").forEach(function (el) {
      el.dataset.raw = el.textContent.trim();
      el.textContent = "0";
      el.dataset.anim = "count"; animTargets.push(el);
    });
  } else {
    document.querySelectorAll("mark.hl").forEach(function (el) { el.classList.add("is-in"); });
  }

  function playAnim(el) {
    var kind = el.dataset.anim;
    if (kind === "lines") {
      // lecture : numéro de ligne de chaque mot…
      var words = Array.prototype.slice.call(el.querySelectorAll(".tw"));
      var tops = words.map(function (w) { return Math.round(w.getBoundingClientRect().top); });
      // lignes = hauteurs distinctes, à quelques pixels près (italiques, <mark>…)
      var lines = tops.slice().sort(function (a, b) { return a - b; }).reduce(function (acc, v) {
        if (!acc.length || v - acc[acc.length - 1] >= 6) acc.push(v);
        return acc;
      }, []);
      var lineOf = function (top) {
        for (var k = lines.length - 1; k >= 0; k--) if (top >= lines[k] - 5) return k;
        return 0;
      };
      var marks = el.querySelectorAll("mark.hl");
      // en remontant la page, le paragraphe arrive par le haut : on révèle depuis la dernière ligne
      var fromTop = el.classList.contains("from-top");
      var order = function (k) { return fromTop ? lines.length - 1 - k : k; };
      // …puis écritures
      words.forEach(function (w, i) { w.style.setProperty("--l", order(lineOf(tops[i]))); });
      Array.prototype.forEach.call(marks, function (m) {
        var first = words.indexOf(m.querySelector(".tw"));
        m.style.setProperty("--hl-delay", (0.55 + (first >= 0 ? order(lineOf(tops[first])) : 0) * 0.09) + "s");
      });
      requestAnimationFrame(function () {
        el.classList.add("is-in");
        Array.prototype.forEach.call(marks, function (m) { m.classList.add("is-in"); });
      });
    } else if (kind === "count") {
      // au tout premier passage dans le hero : synchro avec l'entrée du texte
      runCounter(el, hero.contains(el) && !el._run ? 900 : 150);
    } else {
      el.classList.add("is-in");
    }
  }

  if ("IntersectionObserver" in window && animTargets.length) {
    var onEnter = function (io) {
      return function (entries) {
        entries.forEach(function (e) {
          if (!e.isIntersecting || e.target._played) return;
          e.target._played = true;
          playAnim(e.target);
        });
      };
    };
    // textes : un peu avant d'atteindre le bas de l'écran ; compteurs : dès que le chiffre est bien visible
    var textIo = new IntersectionObserver(onEnter(function () { return textIo; }), { threshold: 0.2, rootMargin: "0px 0px -8% 0px" });
    var countIo = new IntersectionObserver(onEnter(function () { return countIo; }), { threshold: 0.9 });
    animTargets.forEach(function (el) { (el.dataset.anim === "count" ? countIo : textIo).observe(el); });
  } else {
    animTargets.forEach(function (el) {
      if (el.dataset.anim === "count") el.textContent = el.dataset.raw;
      else el.classList.add("is-in");
    });
  }

  /* ---------- 8 bis. Mobile : la bordure lumineuse fait un tour quand la carte apparaît ---------- */
  if (!finePointer && !reduceMotion && "IntersectionObserver" in window) {
    var glowIo = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting || e.target._glowed) return;
        e.target._glowed = true;
        setTimeout(function () { if (e.target._glowed) e.target.classList.add("glow-once"); }, 250);
      });
    }, { threshold: 0.6 });
    document.querySelectorAll(".card-glow").forEach(function (el) { glowIo.observe(el); });
  }

  /* ---------- 8 ter. Rejouer dans les deux sens ----------
     Quand un élément sort entièrement de l'écran, on le remet (instantanément, hors champ)
     dans son état de départ, en notant par où il est sorti : s'il est sorti par le haut,
     il reviendra par le haut quand on remontera, et s'anime alors vers le bas. */
  function resetAnim(el, exitedTop) {
    if (el.classList.contains("reveal")) {
      el.classList.remove("is-visible");
      el.classList.toggle("from-top", exitedTop);
    }
    if (el.dataset.anim) {
      el._played = false;
      el.classList.remove("is-in");
      el.classList.toggle("from-top", exitedTop);
      el.querySelectorAll("mark.hl").forEach(function (m) { m.classList.remove("is-in"); });
      if (el.dataset.anim === "count") {
        el._run = (el._run || 0) + 1;       // annule un comptage en cours
        el.style.width = "";
        el.textContent = "0";
      }
    }
    if (el._glowed) { el._glowed = false; el.classList.remove("glow-once"); }
  }
  if ("IntersectionObserver" in window && !reduceMotion) {
    var replayIo = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) return;
        resetAnim(e.target, e.boundingClientRect.top < 0);
      });
    }, { threshold: 0 });
    var watched = new Set(Array.prototype.slice.call(reveals).concat(animTargets));
    if (!finePointer) document.querySelectorAll(".card-glow").forEach(function (el) { watched.add(el); });
    watched.forEach(function (el) { replayIo.observe(el); });
  }

  /* ---------- 8 quater. Lettres qui réagissent au curseur (souris uniquement) ----------
     Les lettres proches du curseur se soulèvent, grossissent un peu et s'écartent de lui,
     puis reviennent en place avec un ressort. Tous les textes du site sont concernés :
     - les grands titres (dégradés) sont découpés en lettres dès le chargement ;
     - les autres blocs le sont à la demande, la première fois que la souris s'en approche
       (évite de créer ~6 000 spans d'un coup).
     Une seule boucle rAF, qui ne tourne que tant que des lettres bougent ;
     lectures (rects) puis écritures (transform). */
  if (finePointer && !reduceMotion) (function () {
    var PRESPLIT = ".hero__title, .section__title, .footer__word";
    var TEXT = [
      "h1", "h2", "h3", "h4", "p", "li", "summary", ".eyebrow", ".tag",
      ".bento__kicker", ".project__place", ".footer__col span"
    ].join(", ");
    // pas d'effet : contrôles et formulaires, bandeau défilant, faux sites de l'avant/après,
    // prix en dégradé (le découpage casserait le background-clip:text)
    var EXCLUDE = "a, button, label, input, select, textarea, .nav, .quote, .marquee, .ba, .plan__price, .form";

    // Espaces « normaux » seulement : les espaces insécables restent dans le mot (« vous ? »)
    var SPACE = /([ \t\n\r]+)/;

    function splitLetters(root) {
      if (root._split) return;
      root._split = true;
      // copie lisible pour les lecteurs d'écran, les lettres étant masquées pour eux
      var sr = document.createElement("span");
      sr.className = "sr-only"; sr.textContent = root.textContent.replace(/\s+/g, " ").trim();
      (function walk(node) {
        Array.prototype.slice.call(node.childNodes).forEach(function (child) {
          if (child.nodeType === 1) {
            if (child.tagName !== "BR" && !child.classList.contains("count") && !child.classList.contains("sr-only")) walk(child);
            return;
          }
          if (child.nodeType !== 3 || !child.textContent.trim()) return;
          var inWord = child.parentNode.classList && child.parentNode.classList.contains("tw");
          var frag = document.createDocumentFragment();
          child.textContent.split(SPACE).forEach(function (part) {
            if (!part) return;
            if (SPACE.test(part) && !part.trim()) { frag.appendChild(document.createTextNode(part)); return; }
            // mot déjà enveloppé (.tw) : les lettres vont directement dedans ; sinon on crée un .lw
            var holder = inWord ? frag : document.createElement("span");
            if (!inWord) { holder.className = "lw"; holder.setAttribute("aria-hidden", "true"); }
            Array.from(part).forEach(function (ch) {
              var s = document.createElement("span");
              s.className = "tl"; s.textContent = ch;
              if (inWord) s.setAttribute("aria-hidden", "true");
              holder.appendChild(s);
            });
            if (!inWord) frag.appendChild(holder);
          });
          child.parentNode.replaceChild(frag, child);
        });
      })(root);
      root.insertBefore(sr, root.firstChild);
      root._letters = Array.prototype.slice.call(root.querySelectorAll(".tl")).map(function (el) {
        return { el: el, cx: 0, cy: 0, ly: 0, s: 1, r: 0, key: "" };
      });
    }

    // Recale le dégradé de chaque lettre sur sa position dans le bloc à dégradé
    var gradBlocks = [];
    function alignGradients() {
      var reads = gradBlocks.map(function (g) {
        var r = g.getBoundingClientRect();
        return { g: g, w: r.width, xs: Array.prototype.map.call(g.querySelectorAll(".tl"), function (l) {
          return { l: l, x: l.getBoundingClientRect().left - r.left }; }) };
      });
      reads.forEach(function (d) {
        d.g.style.setProperty("--gw", d.w + "px");
        d.xs.forEach(function (o) { o.l.style.setProperty("--gx", o.x + "px"); });
      });
    }

    // Blocs de texte : feuilles uniquement (pas un <li> ET son <p> intérieur), hors exclusions
    var blocks = Array.prototype.slice.call(document.querySelectorAll(PRESPLIT + ", " + TEXT)).filter(function (el) {
      if (el.closest(EXCLUDE)) return false;
      if (!el.textContent.trim()) return false;
      var parent = el.parentElement && el.parentElement.closest(PRESPLIT + ", " + TEXT);
      return !parent || parent.closest(EXCLUDE);
    });

    blocks.forEach(function (b) {
      if (!b.matches(PRESPLIT)) return;
      splitLetters(b);
      var grads = b.matches(".footer__word") ? [b] : Array.prototype.slice.call(b.querySelectorAll("em"));
      grads.forEach(function (g) { g.classList.add("grad-letters"); gradBlocks.push(g); });
    });
    alignGradients();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () {
      blocks.forEach(function (b) { if (b._split) b._fs = parseFloat(getComputedStyle(b).fontSize); });
      alignGradients();
    });
    var alignTimer;
    window.addEventListener("resize", function () {
      clearTimeout(alignTimer);
      alignTimer = setTimeout(function () {
        blocks.forEach(function (b) {
          if (b._split) b._fs = parseFloat(getComputedStyle(b).fontSize);
          b._measured = false;                       // les lettres ont pu changer de ligne
        });
        alignGradients();
      }, 200);
    }, { passive: true });

    // seuls les blocs à l'écran sont testés
    var visible = new Set();
    var blockIo = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) visible.add(e.target); else visible.delete(e.target); });
    });
    blocks.forEach(function (b) { blockIo.observe(b); });

    // Tout est découpé ici, au chargement et avant le premier affichage : le DOM ne change
    // plus jamais pendant le scroll ou le survol (un découpage en cours de navigation
    // provoquait des recalculs de mise en page et des saccades).
    blocks.forEach(function (b) { splitLetters(b); });
    // lectures groupées après toutes les écritures : un seul recalcul de style
    blocks.forEach(function (b) { b._fs = parseFloat(getComputedStyle(b).fontSize); });

    // Positions des lettres dans le bloc : mesurées une seule fois, quand le bloc est
    // au repos (pas en pleine animation d'apparition), puis réutilisées pendant le scroll.
    function settled(b) {
      if ((b.classList.contains("split-lines") || b.classList.contains("split-words")) && !b.classList.contains("is-in")) return false;
      var rev = b.closest(".reveal");
      return !rev || rev.classList.contains("is-visible");
    }

    var mx = -9999, my = -9999, raf = 0, live = new Set();
    window.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      mx = e.clientX; my = e.clientY;
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
    document.addEventListener("pointerleave", function () { mx = my = -9999; if (!raf) raf = requestAnimationFrame(tick); });
    window.addEventListener("scroll", function () { if (live.size && !raf) raf = requestAnimationFrame(tick); }, { passive: true });

    var radius = function (fs) { return Math.min(200, Math.max(70, fs * 1.6)); };

    function tick() {
      raf = 0;
      // --- lectures : quels blocs sont près du curseur ? ---
      var entering = [];
      visible.forEach(function (b) {
        var r = b.getBoundingClientRect();
        var R = radius(b._fs || 17);
        var near = mx > r.left - R && mx < r.right + R && my > r.top - R && my < r.bottom + R;
        if (near && !b._near) entering.push(b);
        b._near = near; b._rect = r;
        if (near) live.add(b);
      });
      // blocs pas encore découpés par le travail en tâche de fond : on le fait maintenant
      var toMeasure = entering.filter(function (b) { splitLetters(b); return !b._measured; });
      // mesure des centres de lettres (lecture groupée), une seule fois par bloc
      toMeasure.forEach(function (b) {
        var r = b._rect = b.getBoundingClientRect();
        b._letters.forEach(function (L) {
          var lr = L.el.getBoundingClientRect();
          L.cx = lr.left + lr.width / 2 - r.left;
          L.cy = lr.top + lr.height / 2 - r.top - L.ly;
        });
        b._measured = settled(b);   // si le bloc était encore en train d'apparaître, on remesurera
      });
      // --- calcul + écritures ---
      live.forEach(function (b) {
        var moving = false, r = b._rect, fs = b._fs || 17, R = radius(fs);
        var active = b._near && visible.has(b);
        b._letters.forEach(function (L) {
          var tly = 0, ts = 1, tr = 0;
          if (active) {
            var dx = mx - (r.left + L.cx), dy = my - (r.top + L.cy);
            if (dx < R && dx > -R && dy < R && dy > -R) {
              var d = Math.sqrt(dx * dx + dy * dy);
              var f = Math.max(0, 1 - d / R);
              f = f * f * (3 - 2 * f);                            // smoothstep : bord d'influence tout doux
              tly = -f * fs * 0.22;                                // se soulève
              ts = 1 + f * 0.18;                                   // grossit un peu
              tr = f * Math.max(-1, Math.min(1, -dx / R)) * 10;    // s'incline en s'écartant du curseur
            }
          }
          // ressort amorti vers la cible
          L.ly += (tly - L.ly) * 0.22;
          L.s += (ts - L.s) * 0.22;
          L.r += (tr - L.r) * 0.22;
          if (Math.abs(L.ly - tly) > 0.05 || Math.abs(L.s - ts) > 0.001 || Math.abs(L.r - tr) > 0.05) moving = true;
          else { L.ly = tly; L.s = ts; L.r = tr; }
          var key = L.ly.toFixed(2) + L.s.toFixed(3) + L.r.toFixed(2);
          if (key !== L.key) {
            L.key = key;
            L.el.style.transform = "translate(0," + L.ly.toFixed(2) + "px) rotate(" + L.r.toFixed(2) + "deg) scale(" + L.s.toFixed(3) + ")"; // jamais "none" : basculer none <-> transform forcerait une mise en page
          }
        });
        if (!moving && !b._near) live.delete(b);
      });
      if (live.size) raf = requestAnimationFrame(tick);
    }
  })();

  /* ---------- 9. Avant / Après (plusieurs comparateurs + onglets) ---------- */
  function initCompare(ba) {
    var range = ba.querySelector(".ba__range");
    var queued = false;
    function apply() { queued = false; ba.style.setProperty("--pos", range.value + "%"); }
    range.addEventListener("input", function () {
      range.dataset.touched = "1";
      ba.classList.remove("is-hinting");
      if (!queued) { queued = true; requestAnimationFrame(apply); }
    });
    ba.demo = function () {
      if (reduceMotion || ba.dataset.demoed) return;
      ba.dataset.demoed = "1";
      var t0 = null;
      function demo(t) {
        if (!t0) t0 = t;
        var k = (t - t0) / 2200;
        if (k >= 1 || range.dataset.touched) { ba.style.setProperty("--pos", range.value + "%"); return; }
        ba.style.setProperty("--pos", (50 + Math.sin(k * Math.PI * 2) * 28 * (1 - k)) + "%");
        requestAnimationFrame(demo);
      }
      setTimeout(function () { requestAnimationFrame(demo); ba.classList.add("is-hinting"); }, 400);
    };
  }
  var comparers = Array.prototype.slice.call(document.querySelectorAll("[data-ba]"));
  comparers.forEach(initCompare);
  if ("IntersectionObserver" in window && comparers.length) {
    var baIo = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { e.target.demo(); baIo.unobserve(e.target); } });
    }, { threshold: 0.5 });
    comparers.forEach(function (ba) { baIo.observe(ba); });
  }

  var tabs = Array.prototype.slice.call(document.querySelectorAll(".ba-tab"));
  function selectTab(tab, focus) {
    tabs.forEach(function (t) {
      var on = t === tab;
      t.classList.toggle("is-active", on);
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    });
    if (focus) tab.focus();
    var panelBa = document.getElementById(tab.getAttribute("aria-controls")).querySelector("[data-ba]");
    if (panelBa && panelBa.demo) panelBa.demo();
  }
  tabs.forEach(function (tab, i) {
    tab.addEventListener("click", function () { selectTab(tab, false); });
    tab.addEventListener("keydown", function (e) {
      var dir = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!dir) return;
      e.preventDefault();
      selectTab(tabs[(i + dir + tabs.length) % tabs.length], true);
    });
  });

  /* ---------- 10. Cartes interactives : lueur, inclinaison, ombre ---------- */
  var fxCards = document.querySelectorAll("[data-fx]");
  fxCards.forEach(function (card) {
    var fx = document.createElement("span");
    fx.className = "fx"; fx.setAttribute("aria-hidden", "true");
    fx.innerHTML = '<span class="fx__glow"></span>';
    card.insertBefore(fx, card.firstChild);
  });

  if (finePointer && !reduceMotion) {
    var active = null, cx = 0, cy = 0, fxQueued = false;
    function applyFx() {
      fxQueued = false;
      if (!active) return;
      var r = active.getBoundingClientRect();              // lecture…
      var x = cx - r.left, y = cy - r.top;
      active.style.setProperty("--gx", x + "px");          // …puis écritures
      active.style.setProperty("--gy", y + "px");
      if (active.classList.contains("tilt")) {
        active.style.setProperty("--ry", ((x / r.width - 0.5) * 6).toFixed(2) + "deg");
        active.style.setProperty("--rx", ((0.5 - y / r.height) * 6).toFixed(2) + "deg");
      }
    }
    fxCards.forEach(function (card) {
      card.addEventListener("pointerenter", function () { active = card; });
      card.addEventListener("pointermove", function (e) {
        active = card; cx = e.clientX; cy = e.clientY;
        if (!fxQueued) { fxQueued = true; requestAnimationFrame(applyFx); }
      }, { passive: true });
      card.addEventListener("pointerleave", function () {
        if (active === card) active = null;
        card.style.removeProperty("--rx");
        card.style.removeProperty("--ry");
      });
    });

    // Boutons magnétiques : --tx/--ty se composent avec le survol et le clic
    document.querySelectorAll(".magnetic").forEach(function (btn) {
      var queued = false, mx = 0, my = 0;
      function apply() {
        queued = false;
        var r = btn.getBoundingClientRect();
        btn.style.setProperty("--tx", ((mx - r.left - r.width / 2) * 0.18).toFixed(1) + "px");
        btn.style.setProperty("--ty", ((my - r.top - r.height / 2) * 0.3).toFixed(1) + "px");
      }
      btn.addEventListener("pointermove", function (e) {
        mx = e.clientX; my = e.clientY;
        if (!queued) { queued = true; requestAnimationFrame(apply); }
      }, { passive: true });
      btn.addEventListener("pointerleave", function () {
        btn.style.removeProperty("--tx");
        btn.style.removeProperty("--ty");
      });
    });
  }

  /* ---------- 11. Formulaires (Formspree), partagés par la section contact et la bulle ---------- */
  function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }
  function setError(field, msg) {
    var wrap = field.closest(".field");
    wrap.classList.add("is-error");
    var span = wrap.querySelector(".field__error");
    if (span) span.textContent = msg;
    var input = wrap.querySelector("input:not([type=checkbox]), select, textarea");
    if (input) input.setAttribute("aria-invalid", "true");
  }
  function clearError(field) {
    var wrap = field.closest(".field");
    if (!wrap) return;
    wrap.classList.remove("is-error");
    var span = wrap.querySelector(".field__error");
    if (span) span.textContent = "";
    var input = wrap.querySelector("[aria-invalid]");
    if (input) input.removeAttribute("aria-invalid");
  }

  function validate(form) {
    var ok = true, el = form.elements;
    if (!el.name.value.trim()) { setError(el.name, "Merci d'indiquer votre nom."); ok = false; }
    if (!el.email.value.trim()) { setError(el.email, "Merci d'indiquer votre email."); ok = false; }
    else if (!isEmail(el.email.value.trim())) { setError(el.email, "Cette adresse email semble invalide."); ok = false; }
    var project = el.project;
    if (project && project.tagName === "SELECT") {
      if (!project.value) { setError(project, "Choisissez un type de projet."); ok = false; }
    } else if (!form.querySelectorAll('input[name="project"]:checked').length) {
      setError(form.querySelector('input[name="project"]'), "Choisissez au moins une option.");
      ok = false;
    }
    if (el.message.value.trim().length < 10) { setError(el.message, "Quelques mots de plus nous aideraient (10 caractères min)."); ok = false; }
    if (!ok) {
      var first = form.querySelector(".field.is-error input, .field.is-error select, .field.is-error textarea");
      if (first) first.focus();
    }
    return ok;
  }

  // Envoi : { ok } ou { error } avec un message lisible
  function send(form) {
    if (navigator.onLine === false) return Promise.resolve({ error: "Pas de connexion internet. Vérifiez votre réseau et réessayez." });
    return fetch(form.action, {
      method: "POST",
      body: new FormData(form),
      headers: { Accept: "application/json" }
    }).then(function (res) {
      if (res.ok) return { ok: true };
      return res.json().catch(function () { return {}; }).then(function (data) {
        var msg = data && data.errors && data.errors.length ? data.errors.map(function (x) { return x.message; }).join(" ") : "";
        return { error: msg || "L'envoi a échoué. Réessayez, ou écrivez-nous à contact@lunmina.com." };
      });
    }).catch(function () {
      return { error: "Impossible de joindre le serveur. Réessayez dans un instant, ou écrivez-nous à contact@lunmina.com." };
    });
  }

  function bindForm(form, handlers) {
    form.querySelectorAll("input, select, textarea").forEach(function (el) {
      el.addEventListener("input", function () { clearError(el); });
      el.addEventListener("change", function () { clearError(el); });
    });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!validate(form)) return;
      var btn = form.querySelector('button[type="submit"]');
      var label = btn.querySelector("span");
      var initial = label.textContent;
      label.textContent = "Envoi en cours…";
      btn.disabled = true;
      handlers.pending && handlers.pending();
      send(form).then(function (r) {
        btn.disabled = false;
        label.textContent = initial;
        if (r.ok) { form.reset(); handlers.success(); }
        else handlers.error(r.error);
      });
    });
  }

  // Section contact
  var form = document.getElementById("contactForm");
  var success = document.getElementById("formSuccess");
  var formStatus = document.createElement("p");
  formStatus.className = "quote__status"; formStatus.setAttribute("role", "alert");
  success.parentNode.insertBefore(formStatus, success);
  bindForm(form, {
    pending: function () { formStatus.textContent = ""; success.hidden = true; },
    success: function () { success.hidden = false; },
    error: function (msg) { formStatus.textContent = msg; }
  });

  // Les boutons des offres pré-cochent la formule dans le formulaire de contact
  document.querySelectorAll("[data-plan]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var box = form.querySelector('input[name="project"][value="' + btn.getAttribute("data-plan") + '"]');
      if (box) { box.checked = true; clearError(box); }
    });
  });

  /* ---------- 12. Bulle « Demande de devis » ---------- */
  var quote = document.getElementById("quote");
  var bubble = document.getElementById("quoteBubble");
  var panel = document.getElementById("quotePanel");
  var qForm = document.getElementById("quoteForm");
  var qDone = document.getElementById("quoteDone");
  var qStatus = qForm.querySelector(".quote__status");
  var mobileQuery = window.matchMedia("(max-width: 640px)");

  function setQuote(open) {
    if (open === quote.classList.contains("is-open")) return;
    quote.classList.toggle("is-open", open);
    panel.inert = !open;
    bubble.setAttribute("aria-expanded", open ? "true" : "false");
    bubble.setAttribute("aria-label", open ? "Fermer la demande de devis" : "Demander un devis gratuit");
    if (mobileQuery.matches) document.body.style.overflow = open ? "hidden" : "";
    if (open) {
      setMenu(false);
      setTimeout(function () {
        var target = qDone.hidden ? qForm.querySelector("input:not([type=hidden]):not(.quote__trap)") : document.getElementById("quoteAgain");
        if (target) target.focus({ preventScroll: true });
      }, 60);
    } else {
      document.body.style.overflow = "";
      if (panel.contains(document.activeElement)) bubble.focus({ preventScroll: true });
      // après un envoi réussi, la prochaine ouverture repart d'un formulaire vierge
      if (!qDone.hidden) setTimeout(function () { qDone.hidden = true; qForm.hidden = false; }, 320);
    }
  }
  bubble.setAttribute("aria-label", "Demander un devis gratuit");
  bubble.addEventListener("click", function () { setQuote(!quote.classList.contains("is-open")); });
  document.getElementById("quoteClose").addEventListener("click", function () { setQuote(false); });
  document.getElementById("quoteAgain").addEventListener("click", function () { setQuote(false); });

  // Fermeture : clic extérieur
  document.addEventListener("pointerdown", function (e) {
    if (quote.classList.contains("is-open") && !quote.contains(e.target)) setQuote(false);
  });

  // Échap ferme la bulle (ou le menu) ; Tab reste piégé dans le panneau ouvert
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (quote.classList.contains("is-open")) { setQuote(false); return; }
      setMenu(false);
      return;
    }
    if (e.key !== "Tab" || !quote.classList.contains("is-open")) return;
    var focusables = Array.prototype.filter.call(
      panel.querySelectorAll("button, input:not([type=hidden]):not(.quote__trap), select, textarea, a[href]"),
      function (el) { return !el.disabled && el.offsetParent !== null; }
    );
    if (!mobileQuery.matches) focusables.push(bubble);
    var first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  bindForm(qForm, {
    pending: function () { qStatus.textContent = ""; },
    success: function () {
      qForm.hidden = true; qDone.hidden = false;
      document.getElementById("quoteAgain").focus({ preventScroll: true });
    },
    error: function (msg) { qStatus.textContent = msg; }
  });

  /* ---------- 13. Année dynamique ---------- */
  var copyright = document.getElementById("copyright");
  if (copyright) copyright.textContent = "© " + new Date().getFullYear() + " Lunmina. Tous droits réservés.";

  onScroll();
})();

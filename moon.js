/* ============================================================
   LUNMINA · moon.js
   Lune 3D (Three.js) : textures NASA CGI Moon Kit, terminateur,
   halo, rotation auto, drag avec inertie, parallaxe, phase au scroll.
   Fallback image statique si WebGL indisponible.
   ============================================================ */
import * as THREE from "three";

var wrap = document.getElementById("moon");
var canvas = document.getElementById("moonCanvas");
var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function fallback() {
  wrap.classList.add("moon--fallback");
  var img = wrap.querySelector(".moon__fallback");
  if (img && !img.getAttribute("src")) img.src = img.getAttribute("data-src");
}

function hasWebGL() {
  try {
    var c = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
  } catch (e) { return false; }
}

if (!wrap || !canvas || !hasWebGL()) {
  fallback();
} else {
  try { init(); } catch (e) { fallback(); }
}

function init() {
  /* ---------- Rendu ---------- */
  // Mobile : résolution plafonnée à 1.5 et pas de MSAA quand l'écran est déjà très dense.
  var coarse = window.matchMedia("(pointer: coarse)").matches;
  var dpr = window.devicePixelRatio || 1;
  var renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: dpr < 2, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(dpr, coarse ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  var scene = new THREE.Scene();
  var FOV = 30;
  // Le canvas déborde de 15% de chaque côté de .moon pour laisser respirer le halo :
  // la sphère doit occuper 1 / 1.3 du cadre.
  var FILL = 1 / 1.3;
  var camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.z = 1 / (FILL * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));

  /* ---------- Textures ---------- */
  var loader = new THREE.TextureLoader();
  var maxAniso = renderer.capabilities.getMaxAnisotropy();
  var pending = 2;
  function loaded() { if (--pending === 0) { wrap.classList.add("is-ready"); requestRender(); } }
  var dead = false;
  function onError() { dead = true; renderer.dispose(); fallback(); }

  var colorMap = loader.load("assets/moon/moon-color.jpg", loaded, undefined, onError);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = Math.min(8, maxAniso);
  var heightMap = loader.load("assets/moon/moon-displacement.jpg", loaded, undefined, onError);
  heightMap.anisotropy = Math.min(4, maxAniso);

  /* ---------- Lune ---------- */
  var geometry = coarse ? new THREE.SphereGeometry(1, 112, 56) : new THREE.SphereGeometry(1, 160, 80);
  var material = new THREE.MeshStandardMaterial({
    map: colorMap,
    displacementMap: heightMap,
    displacementScale: 0.018,
    displacementBias: -0.009,
    bumpMap: heightMap,
    bumpScale: 3,
    roughness: 1,
    metalness: 0
  });
  var moon = new THREE.Mesh(geometry, material);
  moon.rotation.y = -Math.PI / 2; // face visible (longitude 0) vers la caméra

  // Pivot pour la parallaxe du curseur, séparé de la rotation propre.
  var pivot = new THREE.Group();
  pivot.add(moon);
  scene.add(pivot);

  /* ---------- Halo (fresnel additif) ---------- */
  var glowMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xe9c46a) },
      uLight: { value: new THREE.Vector3(1, 0, 0) },
      uHover: { value: 0 }
    },
    vertexShader: [
      "varying vec3 vNormal;",
      "varying vec3 vWorldNormal;",
      "void main() {",
      "  vNormal = normalize(normalMatrix * normal);",
      "  vWorldNormal = normalize(mat3(modelMatrix) * normal);",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform vec3 uColor;",
      "uniform vec3 uLight;",
      "uniform float uHover;",
      "varying vec3 vNormal;",
      "varying vec3 vWorldNormal;",
      "void main() {",
      // Face arrière de la sphère de halo : 0 au bord extérieur, max contre la lune.
      "  float rim = pow(clamp(-dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 2.2);",
      "  float lit = 0.2 + 0.8 * smoothstep(-0.5, 0.9, dot(vWorldNormal, uLight));",
      // Au survol, le halo s'intensifie et s'étend aussi un peu côté ombre.
      "  lit = mix(lit, max(lit, 0.55), uHover);",
      "  float a = rim * lit * (0.9 + 0.8 * uHover);",
      "  gl_FragColor = vec4(uColor * a, a);",
      "}"
    ].join("\n"),
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false
  });
  var glow = new THREE.Mesh(new THREE.SphereGeometry(1.22, 64, 32), glowMat);
  scene.add(glow);

  /* ---------- Lumière : le terminateur ---------- */
  var sun = new THREE.DirectionalLight(0xfff3dc, 3.4);
  scene.add(sun);
  // Lueur cendrée très faible, teintée violet pour la charte.
  scene.add(new THREE.AmbientLight(0x6d5bd0, 0.14));

  // Angle soleil/caméra : 80° = demi-lune bombée, 15° = presque pleine lune.
  var PHASE_START = 80, PHASE_END = 15;
  var phase = PHASE_START, phaseTarget = PHASE_START;
  function setSun(deg) {
    var a = THREE.MathUtils.degToRad(deg);
    sun.position.set(Math.sin(a) * 5, 1.2, Math.cos(a) * 5);
    glowMat.uniforms.uLight.value.copy(sun.position).normalize();
  }
  setSun(phase);

  /* ---------- Lumière de survol ----------
     Rayon caméra → curseur, intersecté analytiquement avec la sphère (centrée en 0,
     rayon 1 : les rotations n'y changent rien). Bien moins cher qu'un raycast sur
     les ~25 000 triangles. La lumière se place juste au-dessus du point touché et
     fait ressortir le relief des cratères via la bump map. */
  var HOVER_INTENSITY = 0.65;
  var hoverLight = new THREE.PointLight(0xffd79a, 0, 2.2, 2);
  hoverLight.position.set(0, 0, 2);
  scene.add(hoverLight);
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();
  var hitSphere = new THREE.Sphere(new THREE.Vector3(), 1);
  var hitPoint = new THREE.Vector3();
  var lightTarget = new THREE.Vector3(0, 0, 2);
  var hover = 0, hoverTarget = 0;
  var pointer = { x: 0, y: 0, dirty: false, inside: false };

  function updateHover() {
    pointer.dirty = false;
    var hit = false;
    if (pointer.inside) {
      var r = canvas.getBoundingClientRect();
      ndc.set(((pointer.x - r.left) / r.width) * 2 - 1, -((pointer.y - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      hit = !!raycaster.ray.intersectSphere(hitSphere, hitPoint);
      if (hit) lightTarget.copy(hitPoint).multiplyScalar(1.38); // ~0.38 au-dessus de la surface
    }
    hoverTarget = hit ? 1 : 0;
    wrap.classList.toggle("is-hover", hit);
  }

  /* ---------- Taille ---------- */
  function resize() {
    var w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    requestRender();
  }
  if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener("resize", resize);
  resize();

  /* ---------- Interactions ---------- */
  var AUTO_SPEED = reduceMotion ? 0 : 0.06;     // rad/s
  var velX = 0, velY = 0;                       // inertie du drag (rad/frame à 60 fps)
  var tiltX = 0.12;                             // inclinaison propre (axe X)
  var dragging = false, lastX = 0, lastY = 0, lastT = 0;
  var parallax = { x: 0, y: 0, tx: 0, ty: 0 };
  var scrollSpin = 0, scrollSpinTarget = 0;

  function onSphere(e) {
    var r = canvas.getBoundingClientRect();
    var dx = e.clientX - (r.left + r.width / 2);
    var dy = e.clientY - (r.top + r.height / 2);
    return Math.sqrt(dx * dx + dy * dy) < (r.width / 2) * FILL * 1.02;
  }

  canvas.addEventListener("pointerdown", function (e) {
    if (!onSphere(e)) return;
    dragging = true;
    lastX = e.clientX; lastY = e.clientY; lastT = performance.now();
    velX = velY = 0;
    canvas.setPointerCapture(e.pointerId);
    wrap.classList.add("is-dragging");
    requestRender();
  });
  canvas.addEventListener("pointermove", function (e) {
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true; pointer.dirty = true;
    requestRender();
    if (!dragging) {
      canvas.style.cursor = onSphere(e) ? "grab" : "";
      return;
    }
    var now = performance.now();
    var dt = Math.max(1, now - lastT) / 16.67;
    var dx = (e.clientX - lastX) * 0.006;
    var dy = (e.clientY - lastY) * 0.006;
    moon.rotation.y += dx;
    tiltX = THREE.MathUtils.clamp(tiltX + dy, -0.7, 0.7);
    velY = dx / dt; velX = dy / dt;
    lastX = e.clientX; lastY = e.clientY; lastT = now;
    requestRender();
  });
  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    wrap.classList.remove("is-dragging");
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (reduceMotion) { velX = velY = 0; }
    // au doigt, la lumière s'éteint quand on relâche
    if (e.pointerType !== "mouse") { pointer.inside = false; pointer.dirty = true; }
    requestRender();
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", function () {
    if (dragging) return;
    pointer.inside = false; pointer.dirty = true;
    requestRender();
  });

  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches && !reduceMotion) {
    window.addEventListener("pointermove", function (e) {
      parallax.tx = (e.clientY / window.innerHeight - 0.5) * 0.16;
      parallax.ty = (e.clientX / window.innerWidth - 0.5) * 0.22;
      requestRender();
    }, { passive: true });
  }

  function onScroll() {
    var vh = window.innerHeight;
    var p = Math.min(1, Math.max(0, window.scrollY / (vh * 0.9)));
    phaseTarget = PHASE_START + (PHASE_END - PHASE_START) * p;
    scrollSpinTarget = p * 0.5;
    if (reduceMotion) { phase = phaseTarget; scrollSpin = scrollSpinTarget; }
    requestRender();
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- Boucle (en pause hors écran) ---------- */
  var visible = true, pageVisible = !document.hidden, rafId = 0, lastFrame = 0;

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) requestRender();
    }, { rootMargin: "100px" }).observe(wrap);
  }
  document.addEventListener("visibilitychange", function () {
    pageVisible = !document.hidden;
    if (pageVisible) requestRender();
  });

  function needsAnimation() {
    return AUTO_SPEED > 0 || dragging ||
      Math.abs(velX) > 1e-4 || Math.abs(velY) > 1e-4 ||
      Math.abs(phase - phaseTarget) > 0.05 ||
      Math.abs(scrollSpin - scrollSpinTarget) > 1e-4 ||
      Math.abs(parallax.x - parallax.tx) > 1e-4 || Math.abs(parallax.y - parallax.ty) > 1e-4 ||
      Math.abs(hover - hoverTarget) > 1e-3 ||
      (hover > 1e-3 && hoverLight.position.distanceToSquared(lightTarget) > 1e-6);
  }

  function requestRender() {
    if (!rafId && !dead && visible && pageVisible) {
      lastFrame = performance.now();
      rafId = requestAnimationFrame(frame);
    }
  }

  function frame(now) {
    rafId = 0;
    var dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    var k = dt * 60;

    if (!dragging) {
      moon.rotation.y += AUTO_SPEED * dt + velY * k;
      tiltX = THREE.MathUtils.clamp(tiltX + velX * k, -0.7, 0.7);
      var damp = Math.pow(0.94, k);
      velX *= damp; velY *= damp;
      // l'inclinaison revient doucement vers sa position de repos
      if (Math.abs(velX) < 0.002) tiltX += (0.12 - tiltX) * (1 - Math.pow(0.97, k));
    }

    var ease = 1 - Math.pow(0.9, k);
    phase += (phaseTarget - phase) * ease;
    scrollSpin += (scrollSpinTarget - scrollSpin) * ease;
    parallax.x += (parallax.tx - parallax.x) * ease;
    parallax.y += (parallax.ty - parallax.y) * ease;

    setSun(phase);
    moon.rotation.x = tiltX;
    pivot.rotation.x = parallax.x;
    pivot.rotation.y = parallax.y + scrollSpin;

    // Lumière de survol : un seul calcul d'intersection par image, puis lissage (lerp)
    if (pointer.dirty) updateHover();
    var follow = 1 - Math.pow(0.8, k);   // la lumière suit vite le curseur…
    var fade = 1 - Math.pow(0.93, k);    // …et s'allume / s'éteint en douceur
    if (hover < 1e-3 && hoverTarget) hoverLight.position.copy(lightTarget); // pas de glissement depuis l'ancienne position
    hoverLight.position.lerp(lightTarget, follow);
    hover += (hoverTarget - hover) * fade;
    if (Math.abs(hover - hoverTarget) < 1e-3) hover = hoverTarget;
    hoverLight.intensity = hover * HOVER_INTENSITY;
    glowMat.uniforms.uHover.value = hover;

    renderer.render(scene, camera);
    if (needsAnimation()) requestRender();
  }
}

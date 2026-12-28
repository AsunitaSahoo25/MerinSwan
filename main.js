/* MerenSwan — interactions (vanilla, no dependencies) */
(() => {
  "use strict";

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const root = document.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const hasIO = "IntersectionObserver" in window;

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
  const motionOn = () => root.classList.contains("motion-on");

  function syncMotionClass() {
    root.classList.toggle("motion-on", !reduceMotion.matches && hasIO);
  }

  function restartClass(el, cls) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  }

  /* ---------- Header state + mobile menu ---------- */

  const header = $(".site-header");
  const navToggle = $(".nav-toggle");
  const navMenu = $("#nav-menu");
  let menuOpen = false;

  function syncHeader() {
    if (!header) return;
    header.classList.toggle("is-stuck", window.scrollY > 24 || menuOpen);
  }

  function setMenu(open) {
    menuOpen = open;
    header.classList.toggle("menu-open", open);
    navToggle.setAttribute("aria-expanded", String(open));
    navToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    syncHeader();
  }

  if (header && navToggle && navMenu) {
    navToggle.addEventListener("click", () => setMenu(!menuOpen));
    $$("a", navMenu).forEach((link) => link.addEventListener("click", () => setMenu(false)));
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menuOpen) {
        setMenu(false);
        navToggle.focus();
      }
    });
    document.addEventListener("pointerdown", (event) => {
      if (menuOpen && !header.contains(event.target)) setMenu(false);
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth >= 900 && menuOpen) setMenu(false);
    });
  }

  /* ---------- Word splitting for masked entrances ---------- */

  function splitMask(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    let index = 0;
    nodes.forEach((node) => {
      if (!node.nodeValue.trim()) return;
      const frag = document.createDocumentFragment();
      node.nodeValue.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (!part.trim()) {
          frag.append(document.createTextNode(" "));
          return;
        }
        const w = document.createElement("span");
        w.className = "w";
        const inner = document.createElement("span");
        inner.className = "w__i";
        inner.style.setProperty("--w", String(index++));
        inner.textContent = part;
        w.append(inner);
        frag.append(w);
      });
      node.parentNode.replaceChild(frag, node);
    });
  }

  const splitEls = $$("[data-split]");
  splitEls.forEach((el) => splitMask(el));
  const heroTitle = $(".hero-title");
  if (heroTitle) {
    if (!motionOn()) heroTitle.classList.add("is-in");
    else requestAnimationFrame(() => requestAnimationFrame(() => heroTitle.classList.add("is-in")));
  }

  const statement = $("[data-statement]");
  let statementWords = [];

  function splitStatement() {
    if (!statement) return;
    const walker = document.createTreeWalker(statement, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach((node) => {
      if (!node.nodeValue.trim()) return;
      const frag = document.createDocumentFragment();
      node.nodeValue.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (!part.trim()) {
          frag.append(document.createTextNode(" "));
          return;
        }
        const w = document.createElement("span");
        w.className = "word";
        w.textContent = part;
        frag.append(w);
      });
      node.parentNode.replaceChild(frag, node);
    });
    statementWords = $$(".word", statement);
  }
  splitStatement();

  /* ---------- Scroll reveals ---------- */

  const revealEls = $$("[data-reveal], [data-card]");

  function showAllReveals() {
    revealEls.forEach((el) => el.classList.add("is-in"));
    splitEls.forEach((el) => el.classList.add("is-in"));
    statementWords.forEach((w) => w.classList.add("is-lit"));
  }

  if (!hasIO || !motionOn()) {
    showAllReveals();
  } else {
    const revealObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-in");
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
    );
    revealEls.forEach((el) => revealObserver.observe(el));
  }

  /* ---------- Count-up facts ---------- */

  const counters = $$("[data-count]");

  function counterFinal(el) {
    const pad = Number(el.dataset.pad) || 0;
    el.textContent = String(Number(el.dataset.count) || 0).padStart(pad, "0");
  }

  function animateCounter(el) {
    const target = Number(el.dataset.count) || 0;
    const pad = Number(el.dataset.pad) || 0;
    const duration = 1400;
    const t0 = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / duration);
      el.textContent = String(Math.round(target * easeOutCubic(p))).padStart(pad, "0");
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  if (counters.length) {
    if (!hasIO || !motionOn()) counters.forEach(counterFinal);
    else {
      const counterObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              animateCounter(entry.target);
              counterObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.6 }
      );
      counters.forEach((el) => counterObserver.observe(el));
    }
  }

  /* ---------- Scroll spy for nav ---------- */

  const navLinks = $$(".nav-link");
  const spySections = navLinks
    .map((link) => document.getElementById(link.getAttribute("href").slice(1)))
    .filter(Boolean);

  function updateScrollSpy() {
    if (!spySections.length) return;
    const line = window.innerHeight * 0.45;
    let activeId = null;

    spySections.forEach((section) => {
      const rect = section.getBoundingClientRect();
      if (rect.top <= line && rect.bottom > line) activeId = section.id;
    });

    navLinks.forEach((link) => {
      if (activeId && link.getAttribute("href") === `#${activeId}`) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  /* ---------- Hero: pointer parallax + scroll fade ---------- */

  const hero = $(".hero");

  if (hero && finePointer.matches) {
    let raf = null;
    let tx = 0;
    let ty = 0;

    const apply = () => {
      raf = null;
      hero.style.setProperty("--px", tx.toFixed(3));
      hero.style.setProperty("--py", ty.toFixed(3));
    };

    hero.addEventListener("pointermove", (event) => {
      if (!motionOn()) return;
      const rect = hero.getBoundingClientRect();
      tx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
      ty = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
      if (!raf) raf = requestAnimationFrame(apply);
    });

    hero.addEventListener("pointerleave", () => {
      tx = 0;
      ty = 0;
      if (!raf) raf = requestAnimationFrame(apply);
    });
  }

  function syncHero() {
    if (!hero) return;
    if (!motionOn()) {
      hero.style.removeProperty("--hero-p");
      return;
    }
    const h = hero.offsetHeight || window.innerHeight;
    const p = clamp(window.scrollY / Math.max(h * 0.82, 1), 0, 1);
    hero.style.setProperty("--hero-p", p.toFixed(4));
  }

  /* ---------- Hero: swan typing bubble ---------- */

  const swanBubble = $("[data-swan-bubble]");
  const swanBubbleText = swanBubble ? $(".bubble-text", swanBubble) : null;
  const heroLines = ["Hello. I am your guide.", "The work is just below.", "Have a project? Let’s talk."];
  let heroVisible = true;
  let typer = null;

  function runTyping() {
    clearTimeout(typer);
    if (!swanBubble || !swanBubbleText) return;
    if (!motionOn()) {
      swanBubble.classList.remove("is-typing");
      swanBubbleText.textContent = heroLines[0];
      return;
    }
    let line = 0;
    let ch = 0;
    let phase = "wait";
    swanBubbleText.textContent = "";
    const step = () => {
      if (!motionOn()) return;
      if (!heroVisible) {
        typer = setTimeout(step, 320);
        return;
      }
      const full = heroLines[line];
      if (phase === "wait") {
        swanBubble.classList.add("is-typing");
        phase = "type";
        typer = setTimeout(step, 800);
        return;
      }
      swanBubble.classList.remove("is-typing");
      if (phase === "type") {
        ch += 1;
        swanBubbleText.textContent = full.slice(0, ch);
        if (ch >= full.length) {
          phase = "hold";
          typer = setTimeout(step, 2800);
        } else {
          typer = setTimeout(step, 44);
        }
      } else if (phase === "hold") {
        phase = "delete";
        typer = setTimeout(step, 0);
      } else {
        ch -= 1;
        swanBubbleText.textContent = full.slice(0, ch);
        if (ch <= 0) {
          line = (line + 1) % heroLines.length;
          phase = "wait";
          typer = setTimeout(step, 260);
        } else {
          typer = setTimeout(step, 22);
        }
      }
    };
    typer = setTimeout(step, 700);
  }

  if (hero && heroVisible && hasIO) {
    const heroObserver = new IntersectionObserver(
      (entries) => {
        heroVisible = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.12 }
    );
    heroObserver.observe(hero);
  }
  runTyping();

  /* ---------- Services: accordion list + sticky scene ---------- */

  const svcData = [
    { bubble: "Let us shape the pages.", label: "Website design", chips: ["Strategy", "Wireframes", "Design system"] },
    { bubble: "Now I build it, line by line.", label: "Web development", chips: ["Clean code", "Fast pages", "Any screen"] },
    { bubble: "Words first, then the look.", label: "Brand & content", chips: ["Voice", "Words", "Look & feel"] },
    { bubble: "I keep watch after launch.", label: "Care after launch", chips: ["Checks", "Fixes", "Quiet months"] },
  ];

  const svcList = $("[data-svc-list]");
  const svcScene = $("[data-svc-scene]");
  const svcSticky = $(".svc-sticky");
  const svcItems = svcList ? $$(".svc-item", svcList) : [];
  const svcArt = svcScene ? $$("[data-svc-art]", svcScene) : [];
  const svcBubble = $("[data-svc-bubble]");
  const svcBubbleText = $("[data-svc-bubble-text]");
  const svcLabel = $("[data-svc-label]");
  const svcChips = svcScene ? $$(".svc-chip", svcScene) : [];

  function setService(index) {
    if (!svcItems.length || !svcData[index]) return;
    svcItems.forEach((item, i) => {
      const active = i === index;
      item.classList.toggle("is-active", active);
      const head = $(".svc-item-head", item);
      if (head) head.setAttribute("aria-expanded", String(active));
    });
    const data = svcData[index];
    if (svcBubbleText) svcBubbleText.textContent = data.bubble;
    if (svcLabel) svcLabel.textContent = data.label;
    svcChips.forEach((chip, i) => {
      const span = chip.querySelector("span");
      if (span && data.chips[i]) span.textContent = data.chips[i];
      restartClass(chip, "is-pop");
    });
    restartClass(svcBubble, "is-pop");
    restartClass(svcScene, "is-hop");
    svcArt.forEach((art, i) => art.classList.toggle("is-active", i === index));
  }

  svcItems.forEach((item, i) => {
    const head = $(".svc-item-head", item);
    if (head) head.addEventListener("click", () => setService(i));
    item.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "touch") return;
      if (finePointer.matches && window.innerWidth >= 1024 && motionOn()) setService(i);
    });
  });

  /* ---------- Work: sticky stack pointer tilt ---------- */

  const tiltHosts = $$("[data-tilt]");

  function resetTilt() {
    tiltHosts.forEach((host) => {
      host.style.removeProperty("--rx");
      host.style.removeProperty("--ry");
    });
  }

  tiltHosts.forEach((host) => {
    const hostEl = host;
    const btn = hostEl.closest(".work-btn");
    if (!btn) return;
    btn.addEventListener("pointermove", (event) => {
      if (!motionOn() || !finePointer.matches) return;
      const rect = hostEl.getBoundingClientRect();
      const dx = clamp((event.clientX - rect.left) / rect.width - 0.5, -0.5, 0.5);
      const dy = clamp((event.clientY - rect.top) / rect.height - 0.5, -0.5, 0.5);
      hostEl.style.setProperty("--ry", (dx * 10).toFixed(2) + "deg");
      hostEl.style.setProperty("--rx", (-dy * 7).toFixed(2) + "deg");
    });
    btn.addEventListener("pointerleave", () => {
      hostEl.style.removeProperty("--rx");
      hostEl.style.removeProperty("--ry");
    });
  });

  /* ---------- Approach: pinned horizontal process + swan lane ---------- */

  const approach = $(".approach");
  const processPin = $(".process-pin");
  const processSticky = $(".process-sticky");
  const processViewport = $("[data-process-viewport]");
  const processTrack = $("[data-process-track]");
  const processHead = $(".process-head");
  const processCards = $$(".process-card", processTrack || document);
  const processLabels = processCards.map((card) => card.dataset.label || "");
  const laneBuoys = $$(".lane-buoy", processTrack ? processTrack.closest(".process-sticky") : document);
  const swimmer = $("[data-swimmer]");
  const laneBubble = $(".lane-bubble");
  const laneNum = $("[data-lane-num]");
  const laneText = $("[data-lane-text]");
  const progressBar = $("[data-process-progress]");

  let procPinned = false;
  let procMaxX = 0;
  let procActive = -1;

  function setProcActive(active) {
    if (active < 0 || active >= processCards.length) return;
    processCards.forEach((card, i) => {
      card.classList.toggle("is-current", i === active);
      card.classList.toggle("is-reached", i <= active);
    });
    laneBuoys.forEach((buoy, i) => {
      buoy.classList.toggle("is-reached", i <= active);
      buoy.classList.toggle("is-current", i === active);
    });
    if (laneNum) laneNum.textContent = String(active + 1).padStart(2, "0");
    if (laneText) laneText.textContent = processLabels[active] || "";
    if (active !== procActive) {
      procActive = active;
      if (procPinned) restartClass(laneBubble, "is-pop");
    }
  }

  function resetProcess() {
    procPinned = false;
    procActive = -1;
    if (approach) approach.classList.remove("is-pinned");
    if (processPin) processPin.style.height = "";
    if (processTrack) processTrack.style.transform = "";
    processCards.forEach((card) => card.classList.remove("is-current", "is-reached"));
    laneBuoys.forEach((buoy) => buoy.classList.remove("is-current", "is-reached"));
    if (swimmer) swimmer.style.setProperty("--progress", "0");
    if (progressBar) progressBar.style.transform = "scaleX(0)";
  }

  function updateProcessLoose() {
    if (!processCards.length) return;
    const line = window.innerHeight * 0.58;
    let current = 0;
    let best = Infinity;
    processCards.forEach((card, i) => {
      const rect = card.getBoundingClientRect();
      const d = Math.abs((rect.top + rect.bottom) / 2 - line);
      if (d < best) {
        best = d;
        current = i;
      }
    });
    setProcActive(current);
  }

  function updateProcess() {
    if (!processPin || !processTrack || !processViewport) return;
    if (!procPinned) {
      updateProcessLoose();
      return;
    }
    const pinTop = processPin.getBoundingClientRect().top + window.scrollY;
    const travel = clamp((window.scrollY - pinTop) / Math.max(procMaxX, 1), 0, 1);
    processTrack.style.transform = `translate3d(${(-travel * procMaxX).toFixed(2)}px, 0, 0)`;
    setProcActive(Math.round(travel * (processCards.length - 1)));
    if (swimmer) swimmer.style.setProperty("--progress", travel.toFixed(4));
    if (progressBar) progressBar.style.transform = `scaleX(${travel.toFixed(4)})`;
  }

  function layoutProcess() {
    if (!approach || !processPin || !processSticky || !processTrack || !processViewport) return;
    const shouldPin = motionOn() && window.innerWidth >= 960;
    if (!shouldPin) {
      if (procPinned || processPin.style.height) resetProcess();
      updateProcessLoose();
      return;
    }
    if (!procPinned) resetProcess();
    approach.classList.add("is-pinned");
    procPinned = true;
    const gutterPx = processHead ? parseFloat(getComputedStyle(processHead).paddingLeft) || 20 : 20;
    const maxX = Math.max(0, processTrack.scrollWidth - processViewport.clientWidth + gutterPx);
    procMaxX = maxX;
    processPin.style.height = `${Math.round(processSticky.offsetHeight + maxX + 160)}px`;
    updateProcess();
  }

  /* ---------- Footer: giant wordmark, swan + bubble, wave ---------- */

  const giant = $("[data-footer-giant]");
  const letters = giant ? $$(".gl", giant) : [];
  const footerSwan = $("[data-footer-swan]");
  const footerBubble = $("[data-footer-bubble]");
  const footerLines = ["Glide back soon!", "Oh! You found me.", "Round the lake again?", "You are good at this.", "Race you to the top?"];
  const footerSpots = [0.38, 0.46, 0.54, 0.62, 0.7];
  let footerSpot = 3;
  let footerLine = 0;
  let swanBusy = false;

  if (giant) {
    if (!hasIO || !motionOn()) giant.classList.add("is-in");
    else {
      const giantObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              giant.classList.add("is-in");
              giantObserver.disconnect();
            }
          });
        },
        { threshold: 0.18, rootMargin: "0px 0px -8% 0px" }
      );
      giantObserver.observe(giant);
    }
  }

  function placeFooterSwan() {
    if (!giant || !footerSwan) return;
    const gw = giant.clientWidth || 1;
    const sw = footerSwan.offsetWidth || 120;
    const margin = Math.min(110, gw / 2);
    const center = clamp(gw * footerSpots[footerSpot], margin, gw - margin);
    footerSwan.style.left = `${Math.round(clamp(center - sw / 2, 8, Math.max(8, gw - sw - 8)))}px`;
  }

  function syncFooter() {
    if (!giant) return;
    if (!motionOn()) {
      letters.forEach((letter) => letter.style.removeProperty("transform"));
      return;
    }
    const rect = giant.getBoundingClientRect();
    const raw = clamp((window.innerHeight - rect.top) / (rect.height + window.innerHeight * 0.35), 0, 1);
    const spread = 0.055;
    const total = spread * (letters.length - 1);
    letters.forEach((letter, i) => {
      const p = clamp((raw - i * spread) / Math.max(1 - total, 0.01), 0, 1);
      const y = (1 - easeOutCubic(p)) * 118;
      letter.style.transform = `translate3d(0, ${y.toFixed(2)}%, 0)`;
    });
  }

  if (footerSwan) {
    footerSwan.addEventListener("click", () => {
      if (swanBusy) return;
      swanBusy = true;
      const animated = motionOn();
      if (animated) footerSwan.classList.add("is-ducking");
      window.setTimeout(
        () => {
          footerLine = (footerLine + 1) % footerLines.length;
          if (footerBubble) footerBubble.textContent = footerLines[footerLine];
          const step = 1 + Math.floor(Math.random() * (footerSpots.length - 1));
          footerSpot = (footerSpot + step) % footerSpots.length;
          placeFooterSwan();
          footerSwan.classList.remove("is-ducking");
          restartClass(footerBubble, "is-pop");
          window.setTimeout(() => {
            swanBusy = false;
          }, 480);
        },
        animated ? 330 : 0
      );
    });
  }

  /* ---------- Swan guide: always-on 3D companion ---------- */

  const pal = $("[data-swan-pal]");
  const palBtn = $("[data-swan-pal-btn]");
  const palBubble = $("[data-pal-bubble]");
  const palProgress = $("[data-pal-progress]");
  const palTop = $("[data-pal-top]");
  const heroStage = $(".hero-stage");
  const palR = palProgress ? palProgress.r.baseVal.value : 46;
  const palC = 2 * Math.PI * palR;

  if (palProgress) {
    palProgress.style.strokeDasharray = palC.toFixed(2);
    palProgress.style.strokeDashoffset = palC.toFixed(2);
  }

  const palLines = {
    hero: "Hello! I am your swan guide. Click me!",
    work: "Four concept studies. Open a card to look inside.",
    services: "Pick a service. I will sketch it on the board.",
    approach: "Follow me along the lake. Five calm steps.",
    about: "Calm on top, busy underneath. Like me!",
    contact: "Say hello below. I will wait right here.",
    footer: "You found my lake! Click me again.",
  };
  const palFun = [
    "Honk! That tickles.",
    "I am made of clay and good lighting.",
    "Now, where shall we glide next?",
    "Calm on the surface. Busy underneath.",
    "I will keep an eye on the scroll for you.",
  ];
  let palFunIdx = 0;
  let palTimer = null;
  let palPinned = false;

  function palSay(text, opts = {}) {
    if (!palBubble || !text) return;
    palBubble.textContent = text;
    palBubble.classList.add("is-show");
    if (opts.pop && motionOn()) restartClass(palBubble, "is-pop");
    clearTimeout(palTimer);
    if (!palPinned) {
      palTimer = setTimeout(() => palBubble.classList.remove("is-show"), opts.stay || 6200);
    }
  }

  if (pal && hasIO) {
    const palObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          const key = el.id || (el.classList.contains("site-footer") ? "footer" : "");
          const line = palLines[key];
          if (line && palBubble && palBubble.textContent !== line) palSay(line, { pop: true });
        });
      },
      { rootMargin: "-42% 0px -50% 0px", threshold: 0 }
    );
    ["hero", "work", "services", "approach", "about", "contact"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) palObserver.observe(el);
    });
    const footerEl = $(".site-footer");
    if (footerEl) palObserver.observe(footerEl);
  }

  if (palBtn) {
    palBtn.addEventListener("click", () => {
      palSay(palFun[palFunIdx % palFun.length], { pop: true });
      palFunIdx = (palFunIdx + 1) % palFun.length;
      if (pal && motionOn()) restartClass(pal, "is-hopping");
    });
    const pinBubble = () => {
      palPinned = true;
      clearTimeout(palTimer);
      if (palBubble) palBubble.classList.add("is-show");
    };
    const unpinBubble = () => {
      palPinned = false;
      clearTimeout(palTimer);
      palTimer = setTimeout(() => {
        if (palBubble) palBubble.classList.remove("is-show");
      }, 1500);
    };
    palBtn.addEventListener("pointerenter", pinBubble);
    palBtn.addEventListener("pointerleave", unpinBubble);
    palBtn.addEventListener("focus", pinBubble);
    palBtn.addEventListener("blur", unpinBubble);
  }

  if (palTop) {
    palTop.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: motionOn() ? "smooth" : "auto" });
      const brand = $(".site-header .brand");
      if (brand) brand.focus({ preventScroll: true });
    });
  }

  function syncPal() {
    if (!pal) return;
    const docH = document.documentElement.scrollHeight - window.innerHeight;
    const progress = docH > 0 ? clamp(window.scrollY / docH, 0, 1) : 0;
    if (palProgress) palProgress.style.strokeDashoffset = (palC * (1 - progress)).toFixed(2);
    const showTop = window.scrollY > window.innerHeight * 0.6;
    if (palTop) {
      palTop.classList.toggle("is-show", showTop);
      palTop.tabIndex = showTop ? 0 : -1;
    }
  }

  /* 3D tilt toward the pointer */
  let tiltRaf = null;
  let tiltX = 0;
  let tiltY = 0;

  function resetSwanTilt() {
    if (tiltRaf) {
      cancelAnimationFrame(tiltRaf);
      tiltRaf = null;
    }
    if (hero) {
      hero.style.removeProperty("--tilt-x");
      hero.style.removeProperty("--tilt-y");
    }
    if (pal) {
      pal.style.removeProperty("--pal-tx");
      pal.style.removeProperty("--pal-ty");
    }
  }

  function applySwanTilt() {
    tiltRaf = null;
    if (!motionOn() || !finePointer.matches) return;
    const aim = (host, txVar, tyVar, target, vertical) => {
      if (!host || !target) return;
      const r = target.getBoundingClientRect();
      if (r.width < 2) return;
      const dx = clamp((tiltX - (r.left + r.width / 2)) / (r.width * 0.85), -1, 1);
      const dy = clamp((tiltY - (r.top + r.height * vertical)) / (r.height * 0.8), -1, 1);
      host.style.setProperty(txVar, dx.toFixed(3));
      host.style.setProperty(tyVar, dy.toFixed(3));
    };
    aim(hero, "--tilt-x", "--tilt-y", heroStage, 0.42);
    aim(pal, "--pal-tx", "--pal-ty", pal, 0.55);
  }

  window.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerType === "touch") return;
      tiltX = event.clientX;
      tiltY = event.clientY;
      if (!tiltRaf) tiltRaf = requestAnimationFrame(applySwanTilt);
    },
    { passive: true }
  );
  document.documentElement.addEventListener("pointerleave", resetSwanTilt);
  window.addEventListener("blur", resetSwanTilt);

  /* Blinking eyes */
  $$("img[data-blink]").forEach((img) => {
    const normal = img.getAttribute("src");
    const closed = img.dataset.blink;
    const go = () => {
      if (motionOn() && img.getAttribute("src") !== closed) {
        img.setAttribute("src", closed);
        window.setTimeout(() => img.setAttribute("src", normal), 140);
      }
      window.setTimeout(go, 2800 + Math.random() * 3400);
    };
    window.setTimeout(go, 1600 + Math.random() * 2600);
  });

  /* ---------- Magnetic buttons ---------- */

  $$("[data-magnetic]").forEach((btn) => {
    btn.addEventListener("pointermove", (event) => {
      if (!motionOn() || !finePointer.matches) return;
      const rect = btn.getBoundingClientRect();
      const dx = clamp((event.clientX - (rect.left + rect.width / 2)) / (rect.width / 2), -1, 1);
      const dy = clamp((event.clientY - (rect.top + rect.height / 2)) / (rect.height / 2), -1, 1);
      btn.style.setProperty("--mag-x", (dx * 6).toFixed(1) + "px");
      btn.style.setProperty("--mag-y", (dy * 4).toFixed(1) + "px");
    });
    btn.addEventListener("pointerleave", () => {
      btn.style.removeProperty("--mag-x");
      btn.style.removeProperty("--mag-y");
    });
  });

  /* ---------- Project concept dialog ---------- */

  const projects = {
    alder: {
      name: "Alder & Tide",
      kind: "Concept study · Boutique coastal inn",
      summary:
        "A slow, atmospheric website for a small inn by the sea. Large imagery and quiet type lead the eye, and the booking path stays simple from the first scroll to the final tap.",
      points: [
        "A calm, full-width story that opens with the coastline",
        "A three-tap route from homepage to booking request",
        "Type and colour drawn from sea fog, sand and weathered wood",
      ],
      palette: [
        { name: "Harbor Blue", hex: "#5A9FD0" },
        { name: "Mist", hex: "#E3F0FA" },
        { name: "Foam", hex: "#F4F9FD" },
      ],
    },
    marigold: {
      name: "Marigold Supply",
      kind: "Concept study · Everyday homeware shop",
      summary:
        "A warm storefront for everyday homeware. Calm product grids, generous photography and a short, friendly story that turns browsers into buyers without any noise.",
      points: [
        "A product grid that stays readable on small screens",
        "A simple shop-by-room structure for casual visitors",
        "Playful arch shapes and a clear, cool colour pair",
      ],
      palette: [
        { name: "Sky", hex: "#7FBBE6" },
        { name: "Harbor", hex: "#4A93C7" },
        { name: "Cloud", hex: "#FFFFFF" },
      ],
    },
    northline: {
      name: "Northline Coffee",
      kind: "Concept study · Specialty coffee roastery",
      summary:
        "A subscription-led site for a small roastery. Bold labels meet a clear, fast sign-up flow, so a first-time visitor can pick a roast and start a plan in under a minute.",
      points: [
        "A subscription flow with plain, step-by-step choices",
        "Roast profiles explained in short, friendly notes",
        "Light, open surfaces that let blue accents lead the way",
      ],
      palette: [
        { name: "Slate", hex: "#24506F" },
        { name: "Sky", hex: "#56A8E0" },
        { name: "Mist", hex: "#F4F9FD" },
      ],
    },
    loam: {
      name: "Loam",
      kind: "Concept study · Landscape architecture studio",
      summary:
        "A portfolio for a landscape architecture studio. Drawings, plans and field notes are arranged like a site visit, so each project reads as a story about a place.",
      points: [
        "Project pages built around plans, sections and notes",
        "A quiet editorial grid that lets drawings breathe",
        "Soft mist tones and a single blue mark for wayfinding"
      ],
      palette: [
        { name: "Pale Mist", hex: "#D3E7F6" },
        { name: "Deep Slate", hex: "#1F4661" },
        { name: "Harbor", hex: "#56A8E0" },
      ],
    },
  };

  const dialog = $("#project-dialog");

  if (dialog && typeof dialog.showModal === "function") {
    const titleEl = $("#dialog-title");
    const kindEl = $("#dialog-kind");
    const summaryEl = $("#dialog-summary");
    const pointsEl = $("#dialog-points");
    const paletteEl = $("#dialog-palette");
    const closeBtn = $("[data-dialog-close]", dialog);

    const closeDialog = () => dialog.close();

    $$("[data-project]").forEach((button) => {
      button.addEventListener("click", () => {
        const project = projects[button.dataset.project];
        if (!project) return;

        titleEl.textContent = project.name;
        kindEl.textContent = project.kind;
        summaryEl.textContent = project.summary;

        pointsEl.replaceChildren(
          ...project.points.map((point) => {
            const li = document.createElement("li");
            li.textContent = point;
            return li;
          })
        );

        paletteEl.replaceChildren(
          ...project.palette.map((swatch) => {
            const li = document.createElement("li");
            const chip = document.createElement("i");
            chip.style.background = swatch.hex;
            const label = document.createElement("span");
            label.textContent = swatch.name;
            const hex = document.createElement("small");
            hex.textContent = swatch.hex;
            li.append(chip, label, hex);
            return li;
          })
        );

        dialog.showModal();
        document.body.classList.add("modal-open");
      });
    });

    closeBtn.addEventListener("click", closeDialog);

    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) closeDialog();
      if (event.target.closest("[data-dialog-cta]")) closeDialog();
    });

    dialog.addEventListener("close", () => {
      document.body.classList.remove("modal-open");
    });
  } else {
    // No <dialog> support: send the card action to the contact section.
    $$("[data-project]").forEach((button) => {
      button.addEventListener("click", () => {
        document.getElementById("contact")?.scrollIntoView();
      });
    });
  }

  /* ---------- Contact form: validation + honest success state ---------- */

  const form = $("#inquiry-form");
  const successPanel = $("#form-success");
  const formCard = $(".form-card");
  const peekBubble = $("[data-peek-bubble]");

  function celebrateForm() {
    if (!formCard) return;
    if (peekBubble) peekBubble.textContent = "Thank you!";
    if (motionOn()) restartClass(formCard, "is-celebrating");
  }

  function calmForm() {
    if (!formCard) return;
    formCard.classList.remove("is-celebrating");
    if (peekBubble) peekBubble.textContent = "Say hello.";
  }

  if (form && successPanel) {
    const fields = {
      name: { input: $("#f-name"), error: $("#err-name") },
      email: { input: $("#f-email"), error: $("#err-email") },
      need: { input: $("#f-need"), error: $("#err-need") },
      about: { input: $("#f-about"), error: $("#err-about") },
    };
    const successTitle = $("#success-title");
    const successSummary = $("#success-summary");
    const copyBtn = $("#copy-inquiry");
    const editBtn = $("#edit-inquiry");
    const copyStatus = $("#copy-status");

    const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    const validators = {
      name: (value) => (value.trim().length < 2 ? "Please enter your name." : ""),
      email: (value) => {
        const v = value.trim();
        if (!v) return "Please enter your email address.";
        return EMAIL_RE.test(v) ? "" : "Please enter a valid email, like you@company.com.";
      },
      need: (value) => (value ? "" : "Please choose the option that fits best."),
      about: (value) => {
        const v = value.trim();
        if (!v) return "Please tell us a little about your project.";
        return v.length < 20 ? "A few more words will help — 20 characters or more." : "";
      },
    };

    function setFieldError(key, message) {
      const { input, error } = fields[key];
      const wrap = input.closest(".field");
      error.textContent = message;
      wrap.classList.toggle("has-error", Boolean(message));
      if (message) {
        input.setAttribute("aria-invalid", "true");
      } else {
        input.removeAttribute("aria-invalid");
      }
    }

    function validateField(key) {
      const message = validators[key](fields[key].input.value);
      setFieldError(key, message);
      return !message;
    }

    Object.entries(fields).forEach(([key, { input }]) => {
      input.addEventListener("input", () => {
        if (input.closest(".field").classList.contains("has-error")) validateField(key);
      });
      input.addEventListener("blur", () => {
        if (input.value.trim()) validateField(key);
      });
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();

      let firstInvalid = null;
      Object.keys(fields).forEach((key) => {
        const ok = validateField(key);
        if (!ok && !firstInvalid) firstInvalid = fields[key].input;
      });

      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      const name = fields.name.input.value.trim();
      const email = fields.email.input.value.trim();
      const need = fields.need.input.value;
      const about = fields.about.input.value.trim();

      successTitle.textContent = `Thank you, ${name.split(/\s+/)[0]}.`;
      successSummary.textContent = `Name: ${name}\nEmail: ${email}\nNeed: ${need}\n\nAbout the project:\n${about}`;
      copyStatus.textContent = "";
      copyBtn.textContent = "Copy inquiry";

      form.hidden = true;
      successPanel.hidden = false;
      celebrateForm();
      successPanel.scrollIntoView({ block: "nearest", behavior: reduceMotion.matches ? "auto" : "smooth" });
      successTitle.focus({ preventScroll: true });
    });

    editBtn.addEventListener("click", () => {
      successPanel.hidden = true;
      form.hidden = false;
      calmForm();
      fields.name.input.focus();
    });

    copyBtn.addEventListener("click", async () => {
      const text = successSummary.textContent;
      let copied = false;

      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          copied = true;
        }
      } catch {
        copied = false;
      }

      if (!copied) {
        const range = document.createRange();
        range.selectNodeContents(successSummary);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }

      copyStatus.textContent = copied
        ? "Copied. Keep it safe until a real contact channel is connected."
        : "The summary is selected. Press Ctrl or Cmd + C to copy it.";
      copyBtn.textContent = copied ? "Copied" : "Select again";
      window.setTimeout(() => {
        copyBtn.textContent = "Copy inquiry";
      }, 2200);
    });
  }

  /* ---------- About: statement highlight ---------- */

  function updateStatement() {
    if (!statementWords.length) return;
    if (!motionOn()) {
      statementWords.forEach((w) => w.classList.add("is-lit"));
      return;
    }
    const rect = statement.getBoundingClientRect();
    const start = window.innerHeight * 0.8;
    const end = window.innerHeight * 0.38;
    const p = clamp((start - rect.top) / Math.max(rect.height + start - end, 1), 0, 1);
    const lit = Math.floor(p * statementWords.length + 0.0001);
    statementWords.forEach((w, i) => w.classList.toggle("is-lit", i < lit));
  }

  /* ---------- Scroll orchestration (single rAF loop) ---------- */

  let scrollTicking = false;

  function onScroll() {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(() => {
      scrollTicking = false;
      syncHeader();
      syncHero();
      updateProcess();
      updateStatement();
      syncFooter();
      syncPal();
      updateScrollSpy();
    });
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", () => {
    layoutProcess();
    placeFooterSwan();
    onScroll();
  });
  window.addEventListener("load", () => {
    layoutProcess();
    placeFooterSwan();
    onScroll();
  });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      layoutProcess();
      placeFooterSwan();
      onScroll();
    });
  }

  reduceMotion.addEventListener("change", () => {
    syncMotionClass();
    if (!motionOn()) {
      if (heroTitle) heroTitle.classList.add("is-in");
      if (giant) giant.classList.add("is-in");
      if (form && !form.hidden) calmForm();
      counters.forEach(counterFinal);
    }
    showAllReveals();
    resetTilt();
    resetSwanTilt();
    runTyping();
    layoutProcess();
    updateStatement();
    syncFooter();
    syncHero();
    onScroll();
  });

  /* ---------- Init ---------- */

  syncMotionClass();
  if (!motionOn()) {
    showAllReveals();
    counters.forEach(counterFinal);
  }
  layoutProcess();
  placeFooterSwan();
  updateStatement();
  syncFooter();
  syncHero();
  syncPal();
  onScroll();
})();

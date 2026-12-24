/* ============================================================
   Cyberville — cyberville.tech interactions
   ============================================================ */

(function () {
  "use strict";

  // ---- Current year ----
  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();

  // ---- Header shadow on scroll ----
  const header = document.getElementById("site-header");
  if (header) {
    const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 10);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  // ---- Mobile menu ----
  const hamburger = document.getElementById("hamburger");
  const navLinks = document.getElementById("nav-links");
  if (hamburger && navLinks) {
    hamburger.addEventListener("click", () => {
      const open = navLinks.classList.toggle("open");
      hamburger.setAttribute("aria-expanded", open ? "true" : "false");
    });

    navLinks.querySelectorAll("a").forEach((link) =>
      link.addEventListener("click", () => {
        navLinks.classList.remove("open");
        hamburger.setAttribute("aria-expanded", "false");
      })
    );
  }

  // ---- Scroll reveal ----
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));

  // ---- Animated counters ----
  const counters = document.querySelectorAll(".stat .num");
  if (counters.length) {
    const counterObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          counterObserver.unobserve(el);
          const target = parseInt(el.dataset.count, 10);
          const suffix = el.dataset.suffix || "";
          const duration = 1400;
          const start = performance.now();
          const step = (now) => {
            const progress = Math.min((now - start) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            el.textContent = Math.round(eased * target) + suffix;
            if (progress < 1) requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        });
      },
      { threshold: 0.4 }
    );
    counters.forEach((c) => counterObserver.observe(c));
  }

  // ---- Projects slider ----
  const track = document.getElementById("projects-track");
  if (track) {
    const prevBtn = document.getElementById("projects-prev");
    const nextBtn = document.getElementById("projects-next");
    const thumb = document.getElementById("projects-thumb");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timer = null;

    const stepSize = () => {
      const card = track.querySelector(".proj-card");
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      return card ? card.getBoundingClientRect().width + gap : track.clientWidth;
    };

    const atEnd = () => track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;

    const updateThumb = () => {
      const ratio = track.clientWidth / track.scrollWidth;
      const max = track.scrollWidth - track.clientWidth;
      const pos = max > 0 ? track.scrollLeft / max : 0;
      thumb.style.width = Math.min(ratio, 1) * 100 + "%";
      thumb.style.left = pos * (1 - Math.min(ratio, 1)) * 100 + "%";
    };

    const next = () => {
      if (atEnd()) track.scrollTo({ left: 0, behavior: "smooth" });
      else track.scrollBy({ left: stepSize(), behavior: "smooth" });
    };

    const stop = () => {
      clearInterval(timer);
      timer = null;
    };

    const start = () => {
      if (reduceMotion || timer) return;
      timer = setInterval(next, 4500);
    };

    prevBtn.addEventListener("click", () => {
      if (track.scrollLeft <= 4) track.scrollTo({ left: track.scrollWidth, behavior: "smooth" });
      else track.scrollBy({ left: -stepSize(), behavior: "smooth" });
    });
    nextBtn.addEventListener("click", next);

    track.addEventListener("scroll", updateThumb, { passive: true });
    window.addEventListener("resize", updateThumb);
    track.addEventListener("pointerenter", stop);
    track.addEventListener("pointerleave", start);
    track.addEventListener("focusin", stop);
    track.addEventListener("focusout", start);

    updateThumb();
    start();
  }

  // ---- Spotlight project sliders ----
  document.querySelectorAll("[data-spot]").forEach((card, cardIndex) => {
    const track = card.querySelector("[data-spot-track]");
    if (!track) return;
    const slides = Array.from(track.children);
    const tabs = Array.from(card.querySelectorAll("[data-spot-goto]"));
    const currentEl = card.querySelector("[data-spot-current]");
    const view = card.querySelector(".spot-view");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let index = 0;
    let timer = null;
    let kickoff = null;
    let inView = false;
    let hovered = false;
    let focused = false;
    let eager = false;

    const render = (next) => {
      index = (next + slides.length) % slides.length;
      track.style.transform = "translateX(-" + index * 100 + "%)";
      slides.forEach((slide, i) => {
        const active = i === index;
        slide.classList.toggle("is-active", active);
        slide.setAttribute("aria-hidden", active ? "false" : "true");
      });
      tabs.forEach((tab, i) => {
        const active = i === index;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", active ? "true" : "false");
        tab.tabIndex = active ? 0 : -1;
      });
      if (currentEl) currentEl.textContent = String(index + 1);
    };

    const stop = () => {
      clearTimeout(kickoff);
      clearInterval(timer);
      kickoff = null;
      timer = null;
    };

    const start = () => {
      if (reduceMotion || timer || kickoff || !inView || hovered || focused || document.hidden) return;
      kickoff = setTimeout(() => {
        kickoff = null;
        if (!inView || hovered || focused || document.hidden) return;
        render(index + 1);
        timer = setInterval(() => render(index + 1), 6000);
      }, 4200 + cardIndex * 1400);
    };

    const manual = (next) => {
      render(next);
      stop();
      start();
    };

    tabs.forEach((tab, i) => tab.addEventListener("click", () => manual(i)));
    card.querySelector("[data-spot-prev]").addEventListener("click", () => manual(index - 1));
    card.querySelector("[data-spot-next]").addEventListener("click", () => manual(index + 1));

    const tablist = card.querySelector(".spot-tabs");
    tablist.addEventListener("keydown", (event) => {
      let next = null;
      if (event.key === "ArrowRight") next = index + 1;
      else if (event.key === "ArrowLeft") next = index - 1;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = slides.length - 1;
      if (next === null) return;
      event.preventDefault();
      next = (next + slides.length) % slides.length;
      manual(next);
      tabs[next].focus();
    });

    card.addEventListener("pointerenter", () => { hovered = true; stop(); });
    card.addEventListener("pointerleave", () => { hovered = false; start(); });
    card.addEventListener("focusin", () => { focused = true; stop(); });
    card.addEventListener("focusout", (event) => {
      if (!card.contains(event.relatedTarget)) {
        focused = false;
        start();
      }
    });

    if (view) {
      let startX = 0;
      let startY = 0;
      view.addEventListener("touchstart", (event) => {
        startX = event.touches[0].clientX;
        startY = event.touches[0].clientY;
      }, { passive: true });
      view.addEventListener("touchend", (event) => {
        const dx = event.changedTouches[0].clientX - startX;
        const dy = event.changedTouches[0].clientY - startY;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy)) manual(index + (dx < 0 ? 1 : -1));
      }, { passive: true });
    }

    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          inView = entry.isIntersecting;
          if (inView) {
            if (!eager) {
              eager = true;
              track.querySelectorAll("img").forEach((img) => { img.loading = "eager"; });
            }
            start();
          } else {
            stop();
          }
        });
      }, { threshold: 0.35 });
      observer.observe(card);
    } else {
      inView = true;
      start();
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) stop();
      else start();
    });

    render(0);
  });

  // ---- Quote form -> opens WhatsApp with prefilled message ----
  const quoteForm = document.getElementById("quote-form");
  if (quoteForm) {
    quoteForm.addEventListener("submit", function (e) {
      e.preventDefault();
      const data = new FormData(this);
      const text =
        "Hi Cyberville, I will like to build this software or website." +
        "\n\nName: " + data.get("name") +
        "\nBusiness: " + (data.get("business") || "-") +
        "\nWhat I need: " + data.get("service") +
        "\n\nProject Details:\n" + data.get("message") +
        "\n\nReply to me at: " + data.get("email");
      window.open("https://wa.me/2347070502236?text=" + encodeURIComponent(text), "_blank", "noopener");
    });
  }
})();
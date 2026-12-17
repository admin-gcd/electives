// GCD Electives: floating course dock, category menu, galleries
(function () {
  const mobile = window.matchMedia('(max-width: 768px)');
  const dock = document.getElementById('dock');
  const float = document.getElementById('dock-float');
  const head = document.getElementById('float-head');
  const label = document.getElementById('float-label');
  const closeBtn = document.getElementById('float-close');
  const body = document.getElementById('float-body');
  const scrim = document.getElementById('dock-scrim');

  // 1. Once the dock scrolls out of view, it follows the page as a slim bar
  new IntersectionObserver(([entry]) => {
    const past = !entry.isIntersecting && entry.boundingClientRect.top < 0;
    float.classList.toggle('is-hidden', !past);
    if (!past) close();
  }).observe(dock);

  // 2. The bar names the category on screen
  const arcObserver = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) label.textContent = en.target.dataset.arc; });
  }, { rootMargin: '-120px 0px -65% 0px' });
  document.querySelectorAll('.arc').forEach((a) => arcObserver.observe(a));

  // 3. Tapping the bar opens the full dock in place; the category name dissolves
  function open() {
    float.classList.add('is-open');
    head.setAttribute('aria-expanded', 'true');
    body.inert = false; closeBtn.tabIndex = 0;
    scrim.classList.add('is-on');
    if (mobile.matches) document.body.style.overflow = 'hidden';
    closeBtn.focus({ preventScroll: true });
  }
  function close() {
    if (!float.classList.contains('is-open')) return;
    float.classList.remove('is-open');
    head.setAttribute('aria-expanded', 'false');
    body.inert = true; closeBtn.tabIndex = -1;
    scrim.classList.remove('is-on');
    document.body.style.overflow = '';
  }
  head.addEventListener('click', open);
  closeBtn.addEventListener('click', () => { close(); head.focus({ preventScroll: true }); });
  scrim.addEventListener('click', close);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') close(); });
  body.addEventListener('click', (ev) => { if (ev.target.closest('a')) close(); });

  // 4. On phones, arc names open and close their course lists
  dock.querySelectorAll('.dock-arc-head').forEach((head) => {
    head.addEventListener('click', () => {
      if (!mobile.matches) return;
      const arc = head.parentElement;
      const open = !arc.classList.contains('is-open');
      arc.classList.toggle('is-open', open);
      head.setAttribute('aria-expanded', String(open));
    });
  });

  // 5. Galleries: one image at a time, arrows on desktop, swipe on phones
  document.querySelectorAll('.gallery').forEach((g) => {
    const track = g.querySelector('.gal-track');
    const prev = g.querySelector('.prev');
    const next = g.querySelector('.next');
    if (!prev) return;
    const step = (dir) => track.scrollBy({ left: dir * track.clientWidth, behavior: 'smooth' });
    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    track.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowRight') { ev.preventDefault(); step(1); }
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); step(-1); }
    });
    const update = () => {
      const max = track.scrollWidth - track.clientWidth - 2;
      prev.disabled = track.scrollLeft <= 2;
      next.disabled = track.scrollLeft >= max;
    };
    track.addEventListener('scroll', () => window.requestAnimationFrame(update), { passive: true });
    window.addEventListener('resize', update);
    update();
  });
})();

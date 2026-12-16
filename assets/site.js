// GCD Electives: sticky course bar, arc menu, galleries
(function () {
  const mobile = window.matchMedia('(max-width: 768px)');
  const dock = document.getElementById('dock');
  const bar = document.getElementById('dock-bar');
  const barBtn = bar.querySelector('.dock-bar-btn');
  const barLabel = document.getElementById('dock-bar-label');
  const panel = document.getElementById('dock-panel');
  const scrim = document.getElementById('dock-scrim');

  // 1. Show the slim bar only once the full dock has scrolled out of view
  bar.hidden = false;
  bar.classList.add('is-hidden');
  new IntersectionObserver(([entry]) => {
    const past = !entry.isIntersecting && entry.boundingClientRect.top < 0;
    bar.classList.toggle('is-hidden', !past);
    if (!past) closePanel();
  }).observe(dock);

  // 2. The bar names the arc currently on screen
  const arcs = document.querySelectorAll('.arc');
  const arcObserver = new IntersectionObserver((entries) => {
    entries.forEach((en) => { if (en.isIntersecting) barLabel.textContent = en.target.dataset.arc; });
  }, { rootMargin: '-120px 0px -65% 0px' });
  arcs.forEach((a) => arcObserver.observe(a));

  // 3. Tapping the bar opens the full course menu
  function openPanel() {
    panel.hidden = false; scrim.hidden = false;
    barBtn.setAttribute('aria-expanded', 'true');
    if (mobile.matches) document.body.style.overflow = 'hidden';
  }
  function closePanel() {
    panel.hidden = true; scrim.hidden = true;
    barBtn.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
  }
  barBtn.addEventListener('click', () => (panel.hidden ? openPanel() : closePanel()));
  scrim.addEventListener('click', closePanel);
  document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') closePanel(); });
  panel.addEventListener('click', (ev) => { if (ev.target.closest('a')) closePanel(); });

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

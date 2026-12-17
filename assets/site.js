(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FPS = 25;
  const tc = (sec) => {
    const f = Math.floor(sec * FPS);
    const p = (n) => String(n).padStart(2, '0');
    return `${p(Math.floor(f / (3600 * FPS)))}:${p(Math.floor(f / (60 * FPS)) % 60)}:${p(Math.floor(f / FPS) % 60)}:${p(f % FPS)}`;
  };
  const ytFrame = (id, title) => {
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&playsinline=1`;
    f.title = title || 'Video player';
    f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    f.allowFullscreen = true;
    return f;
  };

  /* ---------- menu ---------- */
  const menuBtn = $('.menu-btn');
  const nav = $('#nav');
  const setMenu = (open) => {
    menuBtn.setAttribute('aria-expanded', String(open));
    nav.classList.toggle('is-open', open);
  };
  menuBtn?.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'));
  nav?.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menuBtn?.getAttribute('aria-expanded') === 'true') { setMenu(false); menuBtn.focus(); }
  });

  /* ---------- header timecode follows scroll ---------- */
  const barTc = $('[data-scroll-tc]');
  const PAGE_SECONDS = 150;
  let tcQueued = false;
  const paintTc = () => {
    tcQueued = false;
    const max = document.documentElement.scrollHeight - innerHeight;
    if (barTc) barTc.textContent = tc((max > 0 ? scrollY / max : 0) * PAGE_SECONDS);
  };
  addEventListener('scroll', () => { if (!tcQueued) { tcQueued = true; requestAnimationFrame(paintTc); } }, { passive: true });
  paintTc();

  /* ---------- featured work: YouTube plays inline ---------- */
  $$('.feat-media[data-yt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const frame = ytFrame(btn.dataset.yt, btn.dataset.title);
      const box = document.createElement('div');
      box.className = 'feat-media';
      box.style.cursor = 'default';
      box.appendChild(frame);
      btn.replaceWith(box);
      frame.focus();
    });
  });

  /* ---------- timeline: scrub the playhead, the monitor cuts to the clip underneath ---------- */
  const tl = $('[data-timeline]');
  if (tl) {
    const inner = $('.tl-inner', tl);
    const head = $('[data-playhead]', tl);
    const screen = $('[data-screen]');
    const img = $('[data-screen-img]');
    const fill = $('[data-screen-fill]');
    const playBtn = $('[data-screen-play]');
    const label = $('[data-screen-label]');
    const monTc = $('[data-monitor-tc]');
    const lanes = $$('.lane', tl); // top track first: V3 wins over V2 over V1, as in an editor
    const SEQ_SECONDS = 45;
    let pos = 0;
    let current = null;
    let auto = !reduce;
    let visible = true;
    let playing = false;
    const screenKids = [...screen.children];
    const unlock = () => { playing = false; screen.replaceChildren(...screenKids); tl.classList.remove('is-locked'); const c = current; current = null; if (c) cut(c); };

    const clipAt = (p) => {
      for (const lane of lanes) {
        const c = $$('.clip', lane).find((el) => p >= +el.dataset.start && p < +el.dataset.end);
        if (c) return c;
      }
      return $('.clip-film', tl);
    };

    const cut = (clip) => {
      if (clip === current) return;
      current?.classList.remove('is-live');
      clip.classList.add('is-live');
      current = clip;
      if (playing) return;
      const vertical = clip.dataset.vertical === 'true';
      screen.classList.add('is-cut');
      const next = new Image();
      next.src = clip.dataset.img;
      const swap = () => {
        img.src = clip.dataset.img;
        fill.src = clip.dataset.img;
        screen.classList.toggle('is-vertical', vertical);
        requestAnimationFrame(() => screen.classList.remove('is-cut'));
      };
      next.decode ? next.decode().then(swap, swap) : swap();
      const t = clip.dataset.title;
      label.textContent = `Play ${t}`;
      head.setAttribute('aria-valuetext', t);
    };

    const setPos = (p) => {
      pos = Math.max(0, Math.min(99.9, p));
      inner.style.setProperty('--p', pos);
      head.setAttribute('aria-valuenow', Math.round(pos));
      if (monTc) monTc.textContent = tc((pos / 100) * SEQ_SECONDS);
      cut(clipAt(pos));
    };

    const stopAuto = () => { auto = false; };
    const pctFromEvent = (e) => {
      const body = $('.lane-body', tl).getBoundingClientRect();
      return ((e.clientX - body.left) / body.width) * 100;
    };

    // a press that barely moves is a tap: play the clip under the finger at once; a drag scrubs
    let dragging = false;
    let downX = 0;
    let moved = false;
    let tapClip = null;
    const onDown = (e) => {
      if (playing) unlock();
      if (e.target.closest('.lane-head')) return;
      stopAuto();
      dragging = true;
      moved = false;
      downX = e.clientX;
      // the playhead line can sit on top of a clip: look through it to the clip underneath
      tapClip = e.target.closest('.clip') || document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.classList.contains('clip')) || null;
      inner.setPointerCapture?.(e.pointerId);
      setPos(pctFromEvent(e));
      if (tapClip) cut(tapClip);
      e.preventDefault();
    };
    inner.addEventListener('pointerdown', onDown);
    inner.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      if (!moved && Math.abs(e.clientX - downX) < 6) return;
      moved = true;
      setPos(pctFromEvent(e));
    });
    inner.addEventListener('pointerup', () => {
      const c = dragging && !moved ? tapClip : null;
      dragging = false;
      tapClip = null;
      if (c) play(c);
    });
    inner.addEventListener('pointercancel', () => { dragging = false; tapClip = null; });

    head.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 10 : 2;
      const k = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step }[e.key];
      if (k !== undefined && playing) unlock();
      if (k !== undefined) { stopAuto(); setPos(pos + k); e.preventDefault(); }
      if (e.key === 'Home') { stopAuto(); setPos(0); e.preventDefault(); }
      if (e.key === 'End') { stopAuto(); setPos(99.9); e.preventDefault(); }
      if (e.key === 'Enter') { playBtn.click(); e.preventDefault(); }
    });

    const play = (c) => {
      stopAuto();
      if (c.dataset.yt) {
        playing = true;
        screen.classList.remove('is-vertical');
        screen.replaceChildren(ytFrame(c.dataset.yt, c.dataset.title));
        tl.classList.add('is-locked');
        // on narrow screens the monitor can sit above the fold of the timeline: bring it into view
        const r = screen.getBoundingClientRect();
        if (r.top < 0 || r.bottom > innerHeight) screen.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      } else if (openPlayer) {
        openPlayer(c.dataset, playBtn);
      } else {
        window.open(c.dataset.href, '_blank', 'noopener');
      }
    };
    playBtn.addEventListener('click', () => play(current || clipAt(pos)));

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([en]) => { visible = en.isIntersecting; }).observe(tl);
    }
    let last = performance.now();
    const tick = (now) => {
      const dt = (now - last) / 1000;
      last = now;
      if (auto && visible && !playing && !document.hidden) {
        let p = pos + (dt / SEQ_SECONDS) * 100;
        if (p >= 99.9) p = 0;
        setPos(p);
      }
      if (auto && !playing) requestAnimationFrame(tick);
    };
    setPos(0);
    if (auto) requestAnimationFrame(tick);
  }

  /* ---------- centred player for services, Instagram and Facebook ---------- */
  const dlg = $('[data-player-dialog]');
  let openPlayer = null;
  if (dlg) {
    const frameBox = $('[data-player-frame]', dlg);
    let opener = null;
    dlg.addEventListener('close', () => { frameBox.replaceChildren(); opener?.focus(); });
    $('[data-player-close]', dlg).addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    openPlayer = (d, from) => {
      opener = from;
      const f = document.createElement('iframe');
      f.src = d.player;
      f.title = d.label;
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.allowFullscreen = true;
      frameBox.replaceChildren(f);
      $('[data-player-title]', dlg).textContent = d.label;
      $('[data-player-plat]', dlg).textContent = `Open on ${d.plat}`;
      $('[data-player-out]', dlg).href = d.href;
      dlg.classList.toggle('is-vertical', d.vertical === 'true');
      dlg.showModal();
    };
    document.addEventListener('click', (e) => {
      const t = e.target.closest('[data-player]');
      if (!t || t.classList.contains('clip')) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey) return; // let modified clicks open the platform
      e.preventDefault();
      openPlayer(t.dataset, t);
    });
  }

  /* ---------- nav: mark the section in view ---------- */
  if ('IntersectionObserver' in window) {
    const links = $$('.nav a');
    const io = new IntersectionObserver((ens) => {
      ens.forEach((en) => {
        if (!en.isIntersecting) return;
        links.forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href') === `#${en.target.id}`));
        links.forEach((a) => { if (a.hasAttribute('aria-current')) a.setAttribute('aria-current', 'true'); });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    ['work', 'services', 'process', 'about', 'contact'].forEach((id) => { const s = document.getElementById(id); if (s) io.observe(s); });
  }
})();

(() => {
  'use strict';

  // Browsers treat adjacent files differently from same-origin web downloads.
  const cv = document.getElementById('cv');
  if (cv && ['https:', 'http:'].includes(location.protocol)) {
    cv.setAttribute('download', '');
    cv.firstChild.nodeValue = 'Download CV ';
    cv.querySelector('use').setAttribute('href', '#download');
  }

  const header = document.querySelector('.masthead');
  const mark = header.querySelector('.brand-mark');
  const orbit = mark?.querySelector('path:last-of-type');
  if (orbit?.animate) {
    // Only the second path moves. Let it finish even if the pointer leaves.
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let trace;
    function drawOrbit() {
      if (reducedMotion.matches) return;
      trace?.cancel();
      const dash = (Math.ceil(orbit.getTotalLength()) + 1) + 'px';
      trace = orbit.animate([
        {strokeDasharray: dash, strokeDashoffset: dash},
        {strokeDasharray: dash, strokeDashoffset: '0px'}
      ], 2800);
    }
    // Start on the first visible frame, including tabs opened in the background.
    requestAnimationFrame(() => {
      if (!trace) drawOrbit();
    });
    mark.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'touch') drawOrbit();
    });
    mark.parentElement.addEventListener('focus', event => {
      if (event.target.matches(':focus-visible')) drawOrbit();
    });
    reducedMotion.addEventListener?.('change', () => trace?.cancel());
  }

  const nav = document.getElementById('navigation');
  const links = [...nav.querySelectorAll('a[href^="#"]')];

  const sections = links.map(link => document.querySelector(link.hash));
  function highlight() {
    let current = -1;
    const line = header.offsetHeight + 0.23*innerHeight;
    sections.forEach((section, i) => {
      const rect = section.getBoundingClientRect();
      if (rect.top <= line && rect.bottom > line) {
        if (current === -1 || location.hash === links[i].hash) current = i;
      }
    });
    if (innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
      const requested = links.findIndex(link => link.hash === location.hash);
      current = requested >= 0 && sections[requested].getBoundingClientRect().top >= 0 ? requested : -1;
    }
    links.forEach((link, i) => {
      if (i === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', highlight, {passive:true});
  window.addEventListener('resize', highlight);
  window.addEventListener('hashchange', highlight);
  highlight();

  // With scripting disabled each link opens the same note via :target.
  // Native dialogs add keyboard containment, Escape and focus restoration.
  if (typeof window.HTMLDialogElement?.prototype.showModal === 'function') {
    document.documentElement.classList.add('dialogs-ready');
    const notes = new Map();
    function asButton(link) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = link.className;
      button.setAttribute('aria-label', link.getAttribute('aria-label'));
      button.append(...link.childNodes);
      link.replaceWith(button);
      return button;
    }
    function setReading(active) {
      document.documentElement.classList.toggle('reading', active);
      document.dispatchEvent(new Event('readingchange'));
    }
    for (const link of document.querySelectorAll('a.info')) {
      const dialog = document.getElementById(link.hash.slice(1));
      const close = asButton(dialog.querySelector('.close-note'));
      const opener = asButton(link);
      opener.setAttribute('aria-controls', dialog.id);
      opener.setAttribute('aria-haspopup', 'dialog');
      close.autofocus = true;
      const open = () => {
        if (dialog.open) return;
        dialog.showModal();
        dialog.querySelector('.note-content').scrollTop = 0;
        setReading(true);
      };
      opener.addEventListener('click', open);
      close.addEventListener('click', () => dialog.close());
      // A drag starting on the text must not dismiss the dialog.
      let onBackdrop = false;
      dialog.addEventListener('pointerdown', e => { onBackdrop = e.target === dialog; });
      dialog.addEventListener('click', e => {
        if (onBackdrop && e.target === dialog) dialog.close();
        onBackdrop = false;
      });
      dialog.addEventListener('close', () => {
        if (document.querySelector('dialog[open]')) return;
        setReading(false);
        opener.focus({preventScroll:true});
      });
      notes.set(dialog.id, {dialog, opener, open});
    }
    // Previous versions linked directly to individual explanations.
    function followNote() {
      const id = location.hash.slice(1);
      const note = notes.get(id === 'explanation' ? 'eigenfunctions' : id);
      const current = document.querySelector('dialog[open]');
      if (current && current !== note?.dialog) current.close();
      if (note) {
        note.opener.scrollIntoView({block:'center'});
        note.open();
      } else if (id === 'notes') document.getElementById('research').scrollIntoView();
    }
    window.addEventListener('hashchange', followNote);
    window.addEventListener('load', followNote, {once:true});
  }

  const copy = document.querySelector('.copy');
  const feedback = document.querySelector('.copy-status');
  const email = document.getElementById('email');
  let reset;
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    clearTimeout(reset);
    let success = false;
    try {
      await navigator.clipboard.writeText(email.textContent.trim());
      success = true;
    } catch {
      const selection = getSelection();
      const range = document.createRange();
      range.selectNodeContents(email);
      selection.removeAllRanges();
      selection.addRange(range);
      try { success = document.execCommand('copy'); } catch { /* leave text selected */ }
      if (success) selection.removeAllRanges();
    }
    feedback.textContent = success ? 'Email address copied' : 'Email selected. Use Copy to save it.';
    copy.querySelector('use').setAttribute('href', success ? '#check' : '#copy');
    reset = setTimeout(() => {
      feedback.textContent = '';
      copy.querySelector('use').setAttribute('href', '#copy');
    }, 2600);
  });
})();

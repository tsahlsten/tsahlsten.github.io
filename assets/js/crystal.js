/* Five one-dimensional propagation models, sampled at intervals of 0.05.
   CrystalWaves.py (included with the download) computes the Fourier evolution
   and the exact odd-hop reference. All charts use a common scale. */
(() => {
  'use strict';

  const panel = document.querySelector('.propagation');
  const data = window.sahlstenCrystals;
  if (!panel || !data) return;

  const slider = panel.querySelector('#time');
  const toggle = panel.querySelector('.playback button');
  const clock = panel.querySelector('output');
  const graph = panel.querySelector('svg.traces');
  const choices = Array.from(panel.querySelectorAll('[data-crystal]'));
  const distances = panel.querySelector('.distances b');
  const message = panel.querySelector('.selected-model');
  const rate = 20, steps = rate * Number(slider.max);
  const radius = 48, stride = radius+3;
  const wave = {};
  const ns = 'http://www.w3.org/2000/svg';
  let selected = '2';
  let running = false, request, origin;

  // Decode explicitly in little-endian order. A row contains the global
  // maximum, its nonnegative site and amplitudes at sites 0 through 48.
  function unpack(text) {
    const bytes = Uint8Array.from(atob(text), char => char.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    return Float32Array.from({length:bytes.length/4}, (_,i) => view.getFloat32(i*4, true));
  }
  function makeShape(name, attrs) {
    const el = document.createElementNS(ns,name);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    return el;
  }

  function makeChoice(button) {
    const id = button.dataset.crystal;
    const name = button.textContent;
    const values = unpack(data[id]);
    const peak = document.createElement('span');
    peak.className = 'peak';
    const chart = makeShape('svg', {viewBox:'0 0 92 32','aria-hidden':'true'});
    const points = [];
    for (let frame=0; frame<=steps; frame++) {
      const x = 4+84*frame/steps;
      const y = 28-24*values[stride*frame];
      points.push(x.toFixed(2)+','+y.toFixed(2));
    }
    const curve = 'M'+points.join(' ');
    const dot = makeShape('circle', {r:2.85, fill:'currentColor'});
    chart.append(
      makeShape('path', {d:curve+' L88,28 H4 Z',fill:'currentColor',opacity:.10}),
      makeShape('path', {d:curve,stroke:'currentColor','stroke-width':1.35,fill:'none'}),
      dot
    );
    button.append(peak,chart);
    const hops = id === 'odd' ? '1, 3, 5, 7, …' :
      [1,2,3,4].map(n => Number(id)**(n-1)).join(', ')+', …';
    button.title = 'Hop lengths '+hops;
    wave[id] = {button,name,values,peak,dot,points,hops};
    button.addEventListener('click', () => {
      selected = id;
      // A change of crystal preserves both the selected time and playback.
      paint();
    });
  }
  choices.forEach(makeChoice);

  // Keep the perspective, amplitude scale and 97-site window fixed.
  const paths = [];
  for (let j=0; j<steps/5; j++) {
    const path = makeShape('path', {fill:'#eef2ff',stroke:'#7794f6','stroke-width':1.05});
    graph.append(path);
    paths.push(path);
  }
  const front = makeShape('path', {fill:'#eef2ff',stroke:'#173be0','stroke-width':2.25});
  graph.append(front);
  function trace(values,frame) {
    const t=frame/rate, points=[];
    for (let j=-radius;j<=radius;j++) {
      const x=306+j*4.68-6.2*t;
      const y=96+t*10.4-values[frame*stride+2+Math.abs(j)]*92;
      points.push(x.toFixed(1)+','+y.toFixed(2));
    }
    return 'M'+points.join(' ');
  }

  let previous;
  function paint() {
    const frame = Math.round(Number(slider.value)*rate);
    const time = (frame/rate).toFixed(2);
    const model = wave[selected];
    for (const [id,entry] of Object.entries(wave)) {
      const value = entry.values[frame*stride].toFixed(3);
      const [x,y] = entry.points[frame].split(',');
      entry.peak.textContent = value;
      entry.dot.setAttribute('cx',x);
      entry.dot.setAttribute('cy',y);
      entry.button.setAttribute('aria-pressed',String(id===selected));
      entry.button.setAttribute('aria-label',entry.name+', peak '+value+' at time '+time);
    }
    const peak = model.peak.textContent;
    const site = model.values[frame*stride+1];
    const location = site === 0 ? 'site 0' : 'sites ±'+site;
    distances.textContent = model.hops;
    clock.textContent = 't = '+time;
    slider.setAttribute('aria-valuetext', 'Time '+time+', '+model.name+', peak amplitude '+peak);
    message.textContent = 'Peak at '+location+(site>radius ? ' (off plot).':'.');
    graph.setAttribute('aria-label',model.name+'. Wave amplitude at sites −48 to 48. At time '+time+
      ' the peak over all sites is '+peak+' at '+location+'.');
    // Each completed row is static until the model changes.
    paths.forEach((path,i) => {
      if (previous!==selected) path.setAttribute('d',trace(model.values,i*5));
      path.style.display = i*5<frame ? '' : 'none';
    });
    front.setAttribute('d',trace(model.values,frame));
    previous = selected;
  }

  function stop() {
    running = false;
    cancelAnimationFrame(request);
    toggle.classList.add('paused');
    toggle.setAttribute('aria-label','Play wave propagation');
  }
  function tick(now) {
    if (!running) return;
    const frame = Math.max(0,Math.min(steps,Math.round((now-origin)*rate/1000)));
    if (frame/rate !== Number(slider.value)) {
      slider.value = frame/rate;
      paint();
    }
    if (frame===steps) stop();
    else request=requestAnimationFrame(tick);
  }
  toggle.addEventListener('click', () => {
    if (running) return stop();
    if (Number(slider.value)===Number(slider.max)) {
      slider.value=0;
      paint();
    }
    origin=performance.now()-1000*Number(slider.value);
    running=true;
    toggle.classList.remove('paused');
    toggle.setAttribute('aria-label','Pause wave propagation');
    request=requestAnimationFrame(tick);
  });
  slider.addEventListener('input', () => { stop(); paint(); });
  document.addEventListener('readingchange', () => {
    if (!running) return;
    cancelAnimationFrame(request);
    if (!document.documentElement.classList.contains('reading')) {
      origin = performance.now() - 1000*Number(slider.value);
      request = requestAnimationFrame(tick);
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => { if (!e.isIntersecting) stop(); }).observe(panel);
  }
  paint();
  panel.querySelector('.playback').hidden=false;
  panel.querySelector('.model-picker').hidden=false;
  panel.querySelector('.still-plot').hidden=true;
})();

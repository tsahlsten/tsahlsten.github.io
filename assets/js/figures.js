/* Signed Laplace eigenfunctions on four closed hyperbolic surfaces.
   Each plot covers a fundamental domain in the Poincaré disk. The mesh and
   camera are independent. Dragging rotates the viewpoint only. */
(() => {
  'use strict';

  const wrap = document.querySelector('.exhibit');
  const canvas = wrap.querySelector('canvas');
  const still = wrap.querySelector('.still');
  const source = window.sahlstenModes;
  if (!source) return;
  const {meshes,eigenvalues,surfaces} = source;
  const scripts = new URL('.', document.currentScript.src);
  const images = new URL('.', still.src);
  const buttons = [...wrap.querySelectorAll('[data-genus]')];
  const status = wrap.querySelector('#wave-status');
  const loading = new Set(), failed = new Set();
  let genus = 65;
  // Load each additional random cover only on demand. Using a classic
  // script also works when the visitor opens index.html directly on disk.
  function loadSurface(g) {
    if (surfaces[g] || loading.has(g) || !eigenvalues[g]) return;
    const script = document.createElement('script');
    script.src = new URL('modes-g' + g + '.js', scripts);
    loading.add(g);
    script.onload = script.onerror = () => {
      loading.delete(g);
      if (!surfaces[g]) failed.add(g);
      script.remove();
      if (genus === g) {
        availability();
        resize();
        run();
      }
    };
    document.head.appendChild(script);
  }

  // Every tile uses the same set of boundary samples. The interior
  // resolution follows its projected size in the Poincaré disk.
  function decode(encoded, signed = true) {
    const raw = atob(encoded);
    const a = new (signed ? Int16Array : Uint16Array)(raw.length / 2);
    for (let i = 0; i < a.length; i++) a[i] = raw.charCodeAt(2*i) + 256 * raw.charCodeAt(2*i+1);
    return a;
  }
  const tiles = new Map();
  const cache = new Map();
  function sample(index) {
    const field = surfaces[genus];
    const key = genus + '-' + index;
    if (cache.has(key)) return cache.get(key);
    if (!field.faces) {
      // Near the rim of the disk, adjacent vertices can be very close.
      // Use full float coordinates so the outer triangles stay distinct.
      const raw = atob(field.points32);
      const view = new DataView(new ArrayBuffer(raw.length));
      for (let i=0; i<raw.length; i++) view.setUint8(i,raw.charCodeAt(i));
      field.points = new Float32Array(raw.length/4);
      for (let i=0; i<field.points.length; i++) field.points[i]=view.getFloat32(4*i,true);
      if (field.deltaFaces) {
        // The genus-65 Dirichlet cut crosses octagons. Its mesh uses explicit
        // vertex indices, stored as signed varint deltas between triangles.
        const bytes = atob(field.deltaFaces);
        const faces = new Uint32Array(3 * field.faceCount);
        for (let i=0, k=0; i<faces.length; i++) {
          let value=0, shift=0, byte;
          do {
            byte=bytes.charCodeAt(k++);
            value|=(byte & 127) << shift;
            shift+=7;
          } while (byte & 128);
          const delta=(value >>> 1) ^ -(value & 1);
          faces[i]=(i<3 ? 0 : faces[i-3]) + delta;
        }
        field.faces=faces;
      } else {
        let total = 0;
        for (const level of field.levels) {
          if (!tiles.has(level)) tiles.set(level,decode(meshes[level].faces,false));
          total += tiles.get(level).length;
        }
        field.faces = new Uint32Array(total);
        let k=0, shift=0;
        for (const level of field.levels) {
          const data = tiles.get(level);
          for (let j=0; j<data.length; j++) field.faces[k++] = shift + data[j];
          shift += meshes[level].count;
        }
      }
    }
    const H=decode(field.heights[index]), xy=field.points, faces=field.faces;
    const vertices=new Float32Array(H.length*5);
    const area=new Float32Array(H.length);
    for (let i=0; i<H.length; i++) {
      vertices[5*i] = xy[2*i];
      vertices[5*i+1] = xy[2*i+1];
      vertices[5*i+2] = H[i]/32767;
    }
    // Average the signed derivatives, weighted by projected triangle area.
    for (let i=0; i<faces.length; i+=3) {
      const a=faces[i], b=faces[i+1], c=faces[i+2];
      const ux=xy[b*2]-xy[a*2], uy=xy[b*2+1]-xy[a*2+1], uz=H[b]-H[a];
      const vx=xy[c*2]-xy[a*2], vy=xy[c*2+1]-xy[a*2+1], vz=H[c]-H[a];
      const d=ux*vy-uy*vx;
      if (!d) continue;
      const dx=(uz*vy-uy*vz)*Math.sign(d), dy=(ux*vz-uz*vx)*Math.sign(d);
      for (let j=i;j<i+3;j++) {
        const v=faces[j];
        vertices[5*v+3]+=dx;
        vertices[5*v+4]+=dy;
        area[v]+=Math.abs(d);
      }
    }
    for (let i=0; i<H.length; i++) if (area[i]) {
      vertices[5*i+3]/=(area[i]*32767);
      vertices[5*i+4]/=(area[i]*32767);
    }
    if(cache.size>=4) cache.delete(cache.keys().next().value);
    const shape={vertices,faces};
    cache.set(key,shape);
    return shape;
  }
  const lines = wrap.querySelector('.tile-lines');
  const topButton = wrap.querySelector('.domain-toggle');
  const choices = [...wrap.querySelectorAll('[data-window]')];
  const domainCaption = wrap.querySelector('.domain-caption');
  let topView=false, drawn=0;
  function outline() {
    if (drawn===genus || !surfaces[genus]) return;
    function path(encoded) {
      const points=decode(encoded);
      let d='';
      for (let j=0; j<points.length; j+=2) {
        d+=(j%34===0?'M':'L')+(points[j]/32767).toFixed(5)+' '+(points[j+1]/32767).toFixed(5);
      }
      return d;
    }
    const joins=path(surfaces[genus].inside);
    lines.querySelector('.tile-underlay').setAttribute('d',joins);
    lines.querySelector('.tile-seams').setAttribute('d',joins);
    lines.querySelector('.tile-boundary').setAttribute('d',path(surfaces[genus].outside));
    drawn=genus;
  }

  const vertexSource = `#version 300 es
    in vec3 vertex;
    in vec2 slope;
    uniform vec4 pose;
    uniform vec2 extent;
    uniform float relief;
    out vec3 pos;
    out vec3 normal;
    void main() {
      vec2 p = mat2(pose.x,pose.y,-pose.y,pose.x)*vertex.xy;
      vec2 n = mat2(pose.x,pose.y,-pose.y,pose.x)*slope.xy;
      float y = p.y*pose.z - vertex.z*relief*pose.w;
      float z = p.y*pose.w + vertex.z*relief*pose.z;
      gl_Position = vec4(extent*vec2(p.x,-y),-.65*z,1.);
      normal = vec3(-n*relief,1.);
      pos = vertex;
    }`;

  const fragmentSource = `#version 300 es
    precision highp float;
    in vec3 pos;
    in vec3 normal;
    uniform float dpr;
    out vec4 colour;
    float contour(float x,float width) {
      float dist = abs(fract(x+.5)-.5);
      float aa = max(.0001,fwidth(x));
      float line = 1.-smoothstep(max(0.,width-.50),width+.5,dist/aa);
      return line*(1.-smoothstep(.26,.52,aa));
    }
    void main() {
      vec3 paper=vec3(.982,.985,1.);
      vec3 blue=vec3(.115,.263,.995);
      vec3 navy=vec3(.02,.052,.52);
      float height=pos.z;
      vec3 n=normalize(normal);
      float light=dot(n,normalize(vec3(-.53,-.58,.58)));
      float tone=clamp(.43+.31*light+.48*height,.0,1.);
      float line=contour(12.*height,.36*dpr);
      float fine=contour(24.*height,.28*dpr);
      float zero=1.-smoothstep(.0,1.1*dpr,abs(height)/max(fwidth(height),.00001));
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
      vec3 ink=mix(navy,blue,smoothstep(.0,.49,tone));
      ink=mix(ink,paper,smoothstep(.27,.99,tone));
      ink=mix(ink,paper,.58*line+.16*fine);
      ink=mix(ink,navy,.37*zero);
      ink+=grain*.105;
      colour=vec4(ink,1.);
    }`;

  function renderer() {
    const gl = canvas.getContext('webgl2', {antialias:true, alpha:true, powerPreference:'low-power'});
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type,src] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader,src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) return null;
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());

    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    for (const [name,offset] of [['vertex',0],['slope',12]]) {
      const i = gl.getAttribLocation(program,name);
      if (i < 0) continue;
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,offset ? 2 : 3,gl.FLOAT,false,20,offset);
    }
    const uniform = name => gl.getUniformLocation(program,name);
    const pose = uniform('pose'), extent = uniform('extent'), relief=uniform('relief');
    const dpr=uniform('dpr');
    gl.enable(gl.DEPTH_TEST);
    gl.clearColor(0,0,0,0);
    let displayed;
    return (shape,angle,tilt,z,scale) => {
      if (gl.isContextLost()) return;
      if (shape !== displayed) {
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,shape.faces,gl.STATIC_DRAW);
        gl.bufferData(gl.ARRAY_BUFFER,shape.vertices,gl.STATIC_DRAW);
        displayed=shape;
      }
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.uniform4f(pose,Math.cos(angle),Math.sin(angle),Math.cos(tilt),Math.sin(tilt));
      gl.uniform2f(extent,scale,scale*canvas.width/canvas.height);
      gl.uniform1f(relief,z);
      gl.uniform1f(dpr,canvas.width/550);
      gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES,shape.faces.length,gl.UNSIGNED_INT,0);
    };
  }

  let render = renderer();
  const interactive = () => !!(render && surfaces[genus]);

  const play = wrap.querySelector('[data-play]');
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  let live = !preference.matches, visible = true;
  let index = 2, time = 0, last = 0, request = null;
  let yaw = 0, tilt = 0, dragging = null;
  function paint() {
    if (!interactive()) return;
    if (topView) {
      outline();
      render(sample(index),0,0,0,.78);
    } else {
      const a = 1.13+yaw+.32*Math.sin(.28*time);
      const b = Math.max(0,Math.min(1.47,.83+tilt+.055*Math.sin(.44*time)));
      const z = [.258,.25,.242,.198][index];
      const size = Math.min(.88,.784/(Math.cos(b)+z*Math.sin(b)));
      render(sample(index),a,b,z,size);
    }
    lines.toggleAttribute('hidden',!topView);
    canvas.classList.add('ready');
  }
  function availability() {
    if (render && !surfaces[genus] && !failed.has(genus)) loadSurface(genus);
    const ready = interactive();
    canvas.hidden = !ready;
    play.hidden = topButton.hidden = !render || failed.has(genus);
    topButton.disabled = !ready;
    play.disabled = !ready || topView;
    lines.toggleAttribute('hidden',!ready || !topView);
    wrap.classList.toggle('overhead',topView && ready);
    canvas.tabIndex=topView ? -1 : 0;
    canvas.title=topView ? 'Fundamental domain in the Poincaré disk' : 'Drag or use arrow keys to rotate. Home resets the view.';
    if (!ready) canvas.classList.remove('ready');
    wrap.setAttribute('aria-busy', String(loading.has(genus)));
    syncCaption();
  }
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    render = null;
    availability();
    run();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    render = renderer();
    availability();
    resize();
    run();
  });

  function frame(now) {
    request = null;
    if (!visible || document.hidden || !live || dragging) return;
    if (!last || now - last >= 1000/25 - 1) {
      time += last ? Math.min(70, now-last)/1000 : 0;
      last = now;
      paint();
    }
    request = requestAnimationFrame(frame);
  }
  function run() {
    if (request) cancelAnimationFrame(request);
    request = null;
    last = 0;
    if (!document.documentElement.classList.contains('reading') && interactive() && !topView && live && visible && !document.hidden && !dragging) request = requestAnimationFrame(frame);
    play.setAttribute('aria-label', live && !topView ? 'Pause animation' : 'Play animation');
    play.title = play.getAttribute('aria-label');
    play.classList.toggle('paused', !live || topView);
  }
  function resize() {
    if (!interactive()) return;
    const ratio = Math.min(2, Math.max(1.55, devicePixelRatio || 1));
    const width = Math.max(1, Math.round(canvas.clientWidth*ratio));
    if (canvas.width !== width) {
      canvas.width = width;
      canvas.height = Math.round(width*.84);
    }
    paint();
  }
  const panel = document.getElementById('eigenfunctions');
  const detail = panel.querySelector('.mode-detail');
  const surfaceDetail = panel.querySelector('.surface-detail');
  const viewing = panel.querySelector('.viewing');
  function syncCaption() {
    const value=eigenvalues[genus][index].toFixed(2);
    const prefix=genus===65?'eigenfunction-':'eigenfunction-g'+genus+'-';
    const url=new URL(prefix+(index+1)+(genus===65?'.webp?d65':'.webp'),images).href;
    if(still.src!==url)still.src=url;
    still.alt='Eigenfunction on a hyperbolic surface of genus '+genus+'. Eigenvalue about '+value+'.';
    canvas.setAttribute('aria-label',still.alt);
    wrap.setAttribute('aria-label','Eigenfunctions on a hyperbolic surface of genus '+genus);
    const tiles=genus-1;
    const label=genus===65?'Dirichlet domain':tiles===1?'One irregular octagon':tiles+' octagons';
    surfaceDetail.textContent=genus===2 ? 'The base surface has two handles. It comes from gluing opposite sides of the irregular octagon studied by Aurich and Steiner.' :
      'This surface has '+genus+' handles. We join '+tiles+' copies of the Aurich–Steiner octagon using a fixed random gluing. Each copy is one sheet of the cover.';
    viewing.textContent=(topView && interactive()?'The outline shows a fundamental domain in the Poincaré disk. Colour shows signed amplitude.':'Height and colour show signed amplitude. The wave stays fixed as the view rotates.')+' Changing genus keeps the same spectral window.';
    detail.textContent='Numerical eigenvalue λ ≈ '+value;
    status.textContent='Genus '+genus+', eigenvalue about '+value+'.';
    domainCaption.hidden=!topView || !interactive();
    canvas.setAttribute('aria-describedby',domainCaption.hidden?'wave-description figure-help':'domain-description');
    wrap.querySelector('#wave-description').hidden=!domainCaption.hidden;
    if(!domainCaption.hidden)domainCaption.textContent=label+' · '+surfaces[genus].edgeCount+' boundary edges. '+(tiles>1?'White lines mark the joins. ':'Opposite edges are paired. ')+'Colour shows signed amplitude.';
    buttons.forEach(button => button.setAttribute('aria-pressed',String(+button.dataset.genus===genus)));
    choices.forEach((b,i)=>{
      const number=eigenvalues[genus][i].toFixed(2);
      b.textContent=number;
      b.setAttribute('aria-label','Eigenvalue approximately '+number);
      b.setAttribute('aria-pressed',String(i===index));
    });
  }
  for (const b of choices) b.addEventListener('click',()=>{
    index=+b.dataset.window;
    syncCaption();
    paint();
  });
  topButton.addEventListener('click',()=>{
    topView=!topView;
    topButton.setAttribute('aria-pressed',String(topView));
    topButton.title=topView?'Return to the 3D view':'View the fundamental domain from above';
    availability();
    paint();
    run();
  });
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const next = +button.dataset.genus;
      if (next === genus && !failed.has(next)) return;
      if (!eigenvalues[next]) return;
      // Compare like spectral windows without resetting the camera or clock.
      genus = next;
      failed.delete(genus);
      availability();
      resize();
      run();
    });
  }
  play.addEventListener('click', () => {
    live = !live;
    // A navigation jump may have queued an older observation of the figure.
    const box = wrap.getBoundingClientRect();
    visible = box.bottom > 0 && box.top < innerHeight;
    run();
  });
  function clamp(delta) {
    const centre = .83;
    return Math.min(1.47-centre, Math.max(-centre,delta));
  }
  canvas.addEventListener('pointerdown', e => {
    if (topView || e.button !== 0 || !e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    dragging = {startX:e.clientX, startY:e.clientY, yaw, tilt, id:e.pointerId};
    run();
  });
  canvas.addEventListener('pointermove', e => {
    if (dragging?.id !== e.pointerId) return;
    yaw = dragging.yaw + (e.clientX - dragging.startX)*4/canvas.clientWidth;
    tilt = clamp(dragging.tilt + (e.clientY - dragging.startY)*3/canvas.clientWidth);
    paint();
  });
  function finishDrag(e) {
    if (dragging?.id !== e.pointerId) return;
    dragging = null;
    run();
  }
  canvas.addEventListener('pointerup', finishDrag);
  canvas.addEventListener('pointercancel', finishDrag);
  canvas.addEventListener('lostpointercapture', finishDrag);
  canvas.addEventListener('keydown', e => {
    if (topView) return;
    switch (e.key) {
      case 'ArrowLeft': yaw -= .12; break;
      case 'ArrowRight': yaw += .12; break;
      case 'ArrowUp': tilt = clamp(tilt - .12); break;
      case 'ArrowDown': tilt = clamp(tilt + .12); break;
      case 'Home': time = yaw = tilt = 0; break;
      default: return;
    }
    e.preventDefault();
    paint();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(entries => {
      const onScreen = entries[entries.length - 1].isIntersecting;
      if (visible === onScreen) return;
      visible = onScreen;
      run();
    }).observe(wrap);
  }
  document.addEventListener('visibilitychange', run);
  document.addEventListener('readingchange', run);
  if (preference.addEventListener) {
    preference.addEventListener('change', () => { live = !preference.matches; run(); });
  }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  else window.addEventListener('resize', resize);
  availability();
  resize();
  wrap.querySelector('.wave-tools').hidden = false;
  wrap.querySelector('.controls').hidden = false;
  run();
})();

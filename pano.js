// תצוגת 360: תמונה פנורמית (equirectangular) שמסתובבים בתוכה בגרירה.
// הנקודות נשמרות באחוזים מהתמונה, ומוטלות למסך לפי כיוון המבט.
const VS = `#version 300 es
in vec2 p; out vec2 v; void main(){ v=p; gl_Position=vec4(p,0.,1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D t; uniform vec2 half_; uniform float f, yaw, pitch;
const float PI=3.14159265359;
void main(){
  vec3 d=normalize(vec3(v.x*half_.x, v.y*half_.y, f));
  float cp=cos(pitch), sp=sin(pitch), cy=cos(yaw), sy=sin(yaw);
  d=vec3(d.x, d.y*cp+d.z*sp, -d.y*sp+d.z*cp);
  d=vec3(d.x*cy+d.z*sy, d.y, -d.x*sy+d.z*cy);
  float lon=atan(d.x,d.z), lat=asin(clamp(d.y,-1.,1.));
  o=textureGrad(t, vec2(lon/(2.*PI)+.5, .5-lat/PI), vec2(1./2048.,0.), vec2(0.,1./1024.));
}`;
const RAD = Math.PI / 180;
export const pano = { ok: false, yaw: 0, pitch: 0, f: 500, w: 1, h: 1 };
let gl, cv, loc = {}, src = '', ready = false, onDraw = () => { };

export function initPano(canvas, draw) {
  cv = canvas; onDraw = draw;
  try {
    gl = cv.getContext('webgl2', { antialias: false });
    if (!gl) return false;
    const sh = (type, code) => { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    ['half_', 'f', 'yaw', 'pitch'].forEach(n => loc[n] = gl.getUniformLocation(pr, n));
    pano.ok = true;
  } catch (e) { console.warn('pano off', e); }
  return pano.ok;
}

export function loadPano(url) {
  if (!pano.ok) return;
  if (url === src) { draw(); return; }
  src = url; ready = false; pano.yaw = 0; pano.pitch = -10 * RAD;
  gl.clear(gl.COLOR_BUFFER_BIT);
  const im = new Image();
  im.onload = () => {
    if (src !== url) return;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    ready = true; draw();
  };
  im.src = url;
}

export function sizePano(w, h) {
  if (!pano.ok) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  pano.w = w; pano.h = h;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  // שדה ראייה: 80 מעלות לגובה, ולא יותר מ-114 לרוחב
  pano.f = Math.max((h / 2) / Math.tan(44 * RAD), (w / 2) / Math.tan(57 * RAD));
  draw();
}

export function turnPano(dx, dy) {
  pano.yaw -= dx / pano.f; pano.pitch += dy / pano.f;
  draw();
}

export function lookAt(x, y) { pano.yaw = (x / 100 - .5) * 2 * Math.PI; pano.pitch = (.5 - y / 100) * Math.PI; draw(); }

// מיקום נקודה (באחוזים מהתמונה) על המסך
export function project(x, y) {
  const lon = (x / 100 - .5) * 2 * Math.PI, lat = (.5 - y / 100) * Math.PI;
  let dx = Math.cos(lat) * Math.sin(lon), dy = Math.sin(lat), dz = Math.cos(lat) * Math.cos(lon);
  const cy = Math.cos(pano.yaw), sy = Math.sin(pano.yaw), cp = Math.cos(pano.pitch), sp = Math.sin(pano.pitch);
  [dx, dz] = [dx * cy - dz * sy, dx * sy + dz * cy];
  [dy, dz] = [dy * cp - dz * sp, dy * sp + dz * cp];
  const front = dz > .15;
  return { front, side: dx >= 0 ? 1 : -1, x: front ? pano.w / 2 + dx / dz * pano.f : 0, y: front ? pano.h / 2 - dy / dz * pano.f : pano.h / 2 };
}

function draw() {
  if (!pano.ok) return;
  const maxP = Math.max(0, 80 * RAD - Math.atan(pano.h / 2 / pano.f));
  pano.pitch = Math.max(-maxP, Math.min(maxP, pano.pitch));
  if (ready) {
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(loc.half_, pano.w / 2, pano.h / 2); gl.uniform1f(loc.f, pano.f); gl.uniform1f(loc.yaw, pano.yaw); gl.uniform1f(loc.pitch, pano.pitch);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  onDraw();
}

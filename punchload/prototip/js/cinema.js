// The camera's own work: depth of field, bloom and colour grading. The scene is drawn into a high-range picture first;
// a few small passes blur what lies behind the fight, let bright things glow and set the final colours.
// A phone that can't do it, or gets slow, draws straight to the screen as before (see engine.js).
import * as THREE from 'three';

const VERT = 'varying vec2 vUv;void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (uniforms, fragmentShader, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
const v2 = () => ({ value: new THREE.Vector2() }), tex = () => ({ value: null });

const DEPTH = `uniform sampler2D depth;uniform vec2 range;uniform vec3 focus;
  float metres(vec2 at) { float z = texture2D(depth, at).x * 2.0 - 1.0; return 2.0 * range.x * range.y / (range.y + range.x - z * (range.y - range.x)); }
  // How far out of focus a place is: 0 sharp, 1 as soft as it gets. x: where the soft part starts, y: where it is full, z: how much.
  float soft(vec2 at) { return smoothstep(focus.x, focus.y, metres(at)) * focus.z; }`;

const half = pass({ map: tex(), depth: tex(), range: v2(), focus: { value: new THREE.Vector3() }, px: v2() }, `varying vec2 vUv;uniform sampler2D map;uniform vec2 px;${DEPTH}
  void main() {
    // Of the four points under this one the soft ones count most, so a sharp shoulder never leaves a halo behind it.
    vec3 c = vec3(0.0); float all = 0.0, a = 0.0;
    for (int i = 0; i < 4; i++) {
      vec2 at = vUv + px * (vec2(mod(float(i), 2.0), float(i / 2)) - 0.5); float s = soft(at), w = 0.03 + s;
      c += min(texture2D(map, at).rgb, vec3(12.0)) * w; all += w; a += s * 0.25;
    }
    gl_FragColor = vec4(c / all, a);
  }`);
// Sixteen taps on a spiral. A sharp neighbour gives nothing, so the fighters never smear into the crowd.
const blur = pass({ map: tex(), px: v2(), size: { value: 6 } }, `varying vec2 vUv;uniform sampler2D map;uniform vec2 px;uniform float size;
  void main() {
    vec4 mid = texture2D(map, vUv); vec3 sum = mid.rgb; float all = 1.0;
    if (mid.a > 0.01) for (int i = 1; i < 17; i++) {
      float r = sqrt(float(i) / 16.0), a = float(i) * 2.39996;
      vec4 s = texture2D(map, vUv + vec2(cos(a), sin(a)) * r * size * mid.a * px);
      float w = smoothstep(0.02, 0.25, s.a) * (1.0 + 0.7 * min(4.0, max(s.r, max(s.g, s.b)))); // bright points open into discs
      sum += s.rgb * w; all += w;
    }
    gl_FragColor = vec4(sum / all, mid.a);
  }`);
const bright = pass({ map: tex() }, `varying vec2 vUv;uniform sampler2D map;
  void main() { vec3 c = texture2D(map, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(1.25, 3.0, l), 1.0); }`);
const line = pass({ map: tex(), step_: v2() }, `varying vec2 vUv;uniform sampler2D map;uniform vec2 step_;
  void main() {
    vec3 c = texture2D(map, vUv).rgb * 0.227;
    c += (texture2D(map, vUv + step_ * 1.385).rgb + texture2D(map, vUv - step_ * 1.385).rgb) * 0.316;
    c += (texture2D(map, vUv + step_ * 3.231).rgb + texture2D(map, vUv - step_ * 3.231).rgb) * 0.0703;
    gl_FragColor = vec4(c, 1.0);
  }`);
const last = pass({ map: tex(), blurred: tex(), glow1: tex(), glow2: tex(), depth: tex(), range: v2(), focus: { value: new THREE.Vector3() }, glow: { value: 0.5 }, time: { value: 0 }, mood: { value: new THREE.Vector4(1, 1, 1, 1) }, hurt: { value: 0 }, ratio: { value: 2 }, px: v2() }, `varying vec2 vUv;
  uniform sampler2D map;uniform sampler2D blurred;uniform sampler2D glow1;uniform sampler2D glow2;uniform float glow;uniform float time;uniform vec4 mood;uniform float hurt;uniform float ratio;uniform vec2 px;${DEPTH}
  vec3 tame(vec3 c) { return c / (1.0 + c); }
  float tone(vec3 c) { return dot(tame(c), vec3(0.333)); }
  void main() {
    // Smooths hard steps along an edge: bright trims in front of the dark hall need it.
    vec3 c = texture2D(map, vUv).rgb; float m = tone(c);
    float ne = tone(texture2D(map, vUv + px * vec2(1.0, 1.0)).rgb), nw = tone(texture2D(map, vUv + px * vec2(-1.0, 1.0)).rgb), se = tone(texture2D(map, vUv + px * vec2(1.0, -1.0)).rgb), sw = tone(texture2D(map, vUv + px * vec2(-1.0, -1.0)).rgb);
    float lo = min(m, min(min(ne, nw), min(se, sw))), hi = max(m, max(max(ne, nw), max(se, sw)));
    if (hi - lo > max(0.05, hi * 0.12)) {
      vec2 d = vec2((sw + se) - (nw + ne), (ne + se) - (nw + sw)); d = clamp(d / (min(abs(d.x), abs(d.y)) + 0.02), -4.0, 4.0) * px;
      vec3 a = tame(texture2D(map, vUv - d / 6.0).rgb) + tame(texture2D(map, vUv + d / 6.0).rgb), b = a * 0.25 + 0.25 * (tame(texture2D(map, vUv - d * 0.5).rgb) + tame(texture2D(map, vUv + d * 0.5).rgb));
      float l = dot(b, vec3(0.333)); vec3 k = l < lo || l > hi ? a * 0.5 : b; c = k / max(vec3(0.04), 1.0 - k);
    }
    float s0 = (soft(vUv + px * vec2(1.0, 0.0)) + soft(vUv - px * vec2(1.0, 0.0)) + soft(vUv + px * vec2(0.0, 1.0)) + soft(vUv - px * vec2(0.0, 1.0))) * 0.25;
    c = mix(c, texture2D(blurred, vUv).rgb, smoothstep(0.04, 0.4, s0));
    c += (texture2D(glow1, vUv).rgb * 0.6 + texture2D(glow2, vUv).rgb) * glow;
    c *= 0.86;
    #ifdef TONE_MAPPING
      c = toneMapping(c);
    #endif
    // Grade: cool shadows against warm light, a firmer contrast and a little more colour. mood: tint and saturation.
    vec3 s = pow(max(c, 0.0), vec3(1.0 / 2.2)); float l = dot(s, vec3(0.299, 0.587, 0.114));
    s = mix(vec3(l), s, 1.1 * mood.w);
    s = mix(s, s * s * (3.0 - 2.0 * s), 0.34);
    s += vec3(-0.012, 0.0, 0.026) * (1.0 - smoothstep(0.0, 0.45, l)) + vec3(0.026, 0.008, -0.02) * smoothstep(0.45, 0.95, l);
    s *= mood.rgb;
    vec2 d = (vUv - 0.5) * vec2(min(ratio, 2.0) * 0.5, 1.0); float edge = smoothstep(0.32, 0.86, length(d));
    s *= 1.0 - 0.36 * edge; s = mix(s, vec3(0.62, 0.02, 0.03), edge * hurt * 0.55);
    s += (fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.018; // film grain; also hides banding
    gl_FragColor = vec4(pow(clamp(s, 0.0, 1.0), vec3(2.2)), 1.0);
    #include <colorspace_fragment>
  }`, { toneMapped: true });

const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), last), stage = new THREE.Scene(), eye = new THREE.Camera();
quad.frustumCulled = false; stage.add(quad);

export class Cinema {
  constructor(renderer) {
    this.r = renderer; const gl = renderer.getContext();
    this.can = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this.size = new THREE.Vector2(); this.t = 0;
  }
  targets(w, h) {
    if (this.w === w && this.h === h) return;
    this.dispose(); this.w = w; this.h = h;
    const at = (k) => { const t = new THREE.WebGLRenderTarget(Math.max(1, w >> k), Math.max(1, h >> k), { type: THREE.HalfFloatType, depthBuffer: false }); t.texture.generateMipmaps = false; return t; };
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    this.scene.depthTexture = new THREE.DepthTexture(w, h);
    this.a = at(1); this.b = at(1); this.c = at(2); this.d = at(2); this.e = at(3); this.f = at(3);
  }
  dispose() { for (const k of ['scene', 'a', 'b', 'c', 'd', 'e', 'f']) if (this[k]) { if (this[k].depthTexture) this[k].depthTexture.dispose(); this[k].dispose(); this[k] = null; } this.w = 0; }
  run(material, target) { quad.material = material; this.r.setRenderTarget(target); this.r.render(stage, eye); }
  // look: { near, far, soft } metres behind which things blur; { glow, mood, hurt }.
  render(scene, camera, look, dt = 0) {
    const r = this.r; r.getDrawingBufferSize(this.size); this.targets(this.size.x, this.size.y); this.t = (this.t + dt * 60) % 997;
    r.setRenderTarget(this.scene); r.clear(); r.render(scene, camera);
    const shadows = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    for (const m of [half, last]) { m.uniforms.depth.value = this.scene.depthTexture; m.uniforms.range.value.set(camera.near, camera.far); m.uniforms.focus.value.set(look.near, look.far, look.soft); }
    half.uniforms.map.value = this.scene.texture; half.uniforms.px.value.set(1 / this.w, 1 / this.h); this.run(half, this.a);
    blur.uniforms.map.value = this.a.texture; blur.uniforms.px.value.set(1 / this.a.width, 1 / this.a.height); blur.uniforms.size.value = this.a.height / 62; this.run(blur, this.b);
    bright.uniforms.map.value = this.a.texture; this.run(bright, this.c);
    const soften = (from, spare, to) => { line.uniforms.map.value = from.texture; line.uniforms.step_.value.set(1 / from.width, 0); this.run(line, spare); line.uniforms.map.value = spare.texture; line.uniforms.step_.value.set(0, 1 / from.height); this.run(line, to); };
    soften(this.c, this.d, this.c); soften(this.c, this.e, this.f); line.uniforms.map.value = this.f.texture; line.uniforms.step_.value.set(2 / this.f.width, 0); this.run(line, this.e);
    const u = last.uniforms;
    u.map.value = this.scene.texture; u.blurred.value = this.b.texture; u.glow1.value = this.c.texture; u.glow2.value = this.e.texture;
    u.glow.value = look.glow; u.time.value = Math.floor(this.t); u.hurt.value = look.hurt || 0; u.ratio.value = this.w / this.h;
    u.mood.value.fromArray(look.mood || [1, 1, 1, 1]);
    u.px.value.set(1 / this.w, 1 / this.h);
    this.run(last, null);
    r.shadowMap.autoUpdate = shadows;
  }
}

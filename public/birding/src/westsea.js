// 2026-12-01 西海岸的外海（使用者：七股式沙洲潟湖、「往外都應該是海」）：
// 沙洲中線（westBarX）往西一直到地平線都是海。靠沙洲那 400 m 用 10 m 一格的網格（每個頂點帶「離沙洲中線幾公尺」），
// 更外面四塊大平面接到 7 km 外。不透明（底下的海底、遠山都蓋掉）；顏色：近岸淺綠藍 → 外海深藍；
// 浪：幾組正弦波疊的法線＋天空反射（菲涅耳）＋太陽閃光；沙洲外側沙灘前一道道往岸上推的白浪。
import * as THREE from 'three'
import { WEST, EAST, westBarX, tideU } from './layout.js'
import { dayLight, duskLight, weatherU } from './structures.js'

export function createWestSea({ scene, sun }) {
  const Y = EAST.W
  const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uTide: tideU, uSun: { value: new THREE.Vector3(0.3, 0.8, 0.2) } }])
  u.uDay = dayLight; u.uDusk = duskLight; u.uHaze = weatherU.haze; u.uRain = weatherU.rain
  const mat = new THREE.ShaderMaterial({
    fog: true, uniforms: u,
    vertexShader: `attribute float aShore; varying float vShore; varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vShore = aShore; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; uniform float uTide; uniform vec3 uSun; uniform float uDay; uniform float uDusk; uniform float uHaze; uniform float uRain; varying float vShore; varying vec3 vW;
      #include <fog_pars_fragment>
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        vec2 p = vW.xz; float t = uTime;
        // 法線：四組方向不同的長浪（主要從西邊來）＋細碎的雜訊
        vec2 g = vec2(0.0);
        g += vec2(0.9, 0.15) * cos(dot(p, vec2(0.16, 0.025)) + t * 1.1) * 0.5;
        g += vec2(0.7, -0.5) * cos(dot(p, vec2(0.11, -0.08)) + t * 0.9) * 0.35;
        g += vec2(0.3, 0.9) * cos(dot(p, vec2(0.05, 0.21)) - t * 1.4) * 0.22;
        g += vec2(1.0, 0.4) * cos(dot(p, vec2(0.37, 0.15)) + t * 2.1) * 0.12;
        float e = 0.4, n0 = vnoise(p * 0.9 + t * 0.35), nx = vnoise(p * 0.9 + vec2(e, 0.0) + t * 0.35), nz = vnoise(p * 0.9 + vec2(0.0, e) + t * 0.35);
        g += vec2(n0 - nx, n0 - nz) * (2.2 + uRain * 2.0);
        vec3 N = normalize(vec3(g.x * 0.09, 1.0, g.y * 0.09));
        vec3 V = normalize(cameraPosition - vW);
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        // 水色：近岸（沙地上的淺水）偏青綠、外海深藍
        float off = (28.0 - uTide / 0.06) * (1.0 - smoothstep(255.0, 290.0, abs(vW.z)));   // 2026-12-13 潮汐：沙灘坡度 6%，漲 0.35 m 水線往岸上推約 6 m   // 沙洲那段：沙灘水線在中線外約 28 m；格子外的海岸線就在 SEA_X
        float ds = max(vShore - off, 0.0);
        vec3 shallow = vec3(0.06, 0.2, 0.18), deep = vec3(0.012, 0.045, 0.085);
        vec3 col = mix(shallow, deep, smoothstep(2.0, 90.0, ds));
        // 天空反射（沒有真的倒影：白天淡藍、黃昏偏橘粉、晚上很暗）
        vec3 sky = mix(vec3(0.42, 0.58, 0.75), vec3(0.75, 0.48, 0.4), uDusk * 0.7);
        sky = mix(sky, vec3(0.42, 0.45, 0.48), uHaze * 0.8);
        vec3 c = mix(col, sky, fres * 0.85);
        // 太陽閃光
        vec3 S = normalize(uSun); vec3 H = normalize(S + V);
        float spec = pow(max(dot(N, H), 0.0), 220.0) * step(0.0, S.y) * (1.0 - uHaze);
        c += vec3(1.0, 0.92, 0.78) * spec * 2.5;
        // 白浪：沙洲外側的沙灘前 0～22 m，一道道往岸上推（每道週期約 7 秒），最靠岸那條一直都在
        float sw = ds;
        float wave = sin(sw * 0.55 + t * 0.9 + vnoise(p * 0.08) * 6.0);
        float band = smoothstep(0.75, 0.98, wave) * smoothstep(24.0, 6.0, sw);
        float edge = smoothstep(4.0, 0.0, sw);
        float foam = max(band, edge) * (0.55 + 0.45 * vnoise(p * 1.7 + t * 0.6));
        c = mix(c, vec3(0.85, 0.88, 0.86), clamp(foam, 0.0, 1.0) * 0.85);
        // 晚上：整片暗下去，留一點天光
        c *= mix(0.05, 1.0, uDay);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  const g = new THREE.Group(); g.name = 'westSea'
  // 近海網格：沙洲中線往西 400 m、南北 ±900 m
  {
    const Z0 = -900, Z1 = 900, CS = 10, NW = 40, P = [], A = [], I = []
    const nz = Math.round((Z1 - Z0) / CS)
    for (let j = 0; j <= nz; j++) {
      const z = Z0 + j * CS, bx = westBarX(z)
      for (let i = 0; i <= NW; i++) { const d = i * i * 0.25; P.push(bx - d, Y, z); A.push(d) }   // 近岸密、往外疏（0, 0.25, 1, 2.25 … 400 m）
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < NW; i++) { const a = j * (NW + 1) + i, b = a + 1, c = a + NW + 1, d = c + 1; I.push(a, b, c, b, d, c) }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('aShore', new THREE.Float32BufferAttribute(A, 1)); geo.setIndex(I); geo.computeBoundingSphere()
    const m = new THREE.Mesh(geo, mat); m.name = 'westSeaNear'; g.add(m)
  }
  // 外海：近海網格西邊（x < SEA_X - 400）一大塊，南北兩頭（|z| > 900）各一塊，都到 7 km 外
  {
    const far = 7000, xw = WEST.SEA_X - 400, xe = WEST.SEA_X
    const quad = (x0, x1, z0, z1) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([x0, Y, z0, x1, Y, z0, x0, Y, z1, x1, Y, z1], 3)); geo.setAttribute('aShore', new THREE.Float32BufferAttribute([400, 400, 400, 400], 1)); geo.setIndex([0, 2, 1, 1, 2, 3]); geo.computeBoundingSphere(); const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; g.add(m) }
    quad(xw - far, xw, -900, 900)
    quad(xw - far, xe, 900, 900 + far)
    quad(xw - far, xe, -900 - far, -900)
  }
  g.traverse((o) => { if (o.isMesh) { o.receiveShadow = false; o.castShadow = false } })
  const _s = new THREE.Vector3()
  g.children[0].onBeforeRender = () => { g.position.y = tideU.value; g.updateMatrixWorld(true); u.uTime.value = performance.now() / 1000; if (sun) u.uSun.value.copy(_s.copy(sun.position).sub(sun.target.position).normalize()) }
  scene.add(g)
  return g
}

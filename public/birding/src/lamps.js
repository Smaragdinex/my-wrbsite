// 2026-11-17 從 walkway.js 搬出來（花園螺旋步道 structures.js 也要用；structures ↔ walkway ↔ alpine 會循環引用）
// 2026-11-11 使用者：木棧道的燈光要更好、更寫實。以前借公園夜燈的白色點光源：木板上一圈圈過曝的白光、邊緣硬。
// 改成在材質裡自己算每盞矮燈的光：琥珀色（2200 K）、照度照距離平方衰減（近的亮、慢慢淡到 4 m 外）、燈上面有遮罩所以只往下往外照、
// 木板的法線貼圖吃得到光（木紋、板縫有明暗），欄杆柱朝燈的那面亮、背面暗。不加真的光源，全公園其他材質不受影響
import * as THREE from 'three'
export const LAMP_MAX = 40
export const LAMP_U = { uLampP: { value: Array.from({ length: LAMP_MAX }, () => new THREE.Vector4(0, -999, 0, 0))   /* w＝這盞是不是紅燈籠（2026-12-18） */ }, uLampOn: { value: 0 } }
export function lampLit(mat) {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.bind(mat)
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r)
    sh.uniforms.uLampP = LAMP_U.uLampP; sh.uniforms.uLampOn = LAMP_U.uLampOn
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLampW;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 lw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          lw = instanceMatrix * lw;
        #endif
        vLampW = (modelMatrix * lw).xyz; }`)
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vLampW; uniform vec4 uLampP[${LAMP_MAX}]; uniform float uLampOn;`).replace('#include <opaque_fragment>', `
      if (uLampOn > 0.003) {
        float lampE = 0.0, lampR = 0.0;
        for (int i = 0; i < ${LAMP_MAX}; i++) {
          vec3 d = uLampP[i].xyz - vLampW; float r2 = dot(d, d);
          if (r2 > 49.0) continue;
          float r = sqrt(r2); vec3 l = (viewMatrix * vec4(d / r, 0.0)).xyz;
          // 2026-12-18 使用者「每個🏮 光影不夠漂亮」：光圈太小（4 m 就沒了）、邊緣硬，減面過的地面一個三角形一個亮度。
          // → 照到 7 m、慢慢淡掉；朝向的影響減半（半包覆），地面不再一塊一塊；燈的高度以上也照得到一點（紙燈籠是整顆在發光）
          float nl = max(dot(normal, l), 0.0) * 0.55 + 0.45;
          float att = 0.2 / (0.09 + r2) * smoothstep(7.0, 1.5, r);
          float shield = mix(0.3, 1.0, smoothstep(-0.5, 0.3, d.y));
          lampE += nl * att * shield; lampR += nl * att * shield * uLampP[i].w;
        }
        float lampRed = lampR / max(lampE, 1e-5);   // 2026-12-18 使用者「🏮應該光會比較像 九分」：紅燈籠照出來的是暖紅橘（路燈、矮燈維持琥珀色）
        lampE = lampE / (1.0 + 0.55 * lampE);                               // 燈正下方不要過曝成一片白
        outgoingLight += diffuseColor.rgb * mix(mix(vec3(1.0, 0.42, 0.13), vec3(1.0, 0.6, 0.27), clamp(lampE * 1.4, 0.0, 1.0)), mix(vec3(1.0, 0.13, 0.045), vec3(1.0, 0.3, 0.1), clamp(lampE * 1.4, 0.0, 1.0)) * 1.25, lampRed) * lampE * uLampOn * 5.5;   // 近的地方偏黃白、遠的地方偏橘紅
      }
      #include <opaque_fragment>`)
  }
  mat.customProgramCacheKey = () => (prevKey?.() ?? '') + 'lampLit3'
  return mat
}
// 別的地方的燈（[x, y, z, nx, nz, red]：光源點、燈面朝向的反方向、red＝1 是紅燈籠）登記在這裡，walkway.js 挑離鏡頭最近的 LAMP_MAX 盞時一起算
export const EXTRA_LAMPS = []

// 2026-12-18 燈籠的光暈：每盞一張會發光的柔邊圓片（加色混合、不寫深度、不是真的光源，平板也不吃力）。晚上才出現（跟 uLampOn 一起亮）
let _haloT = null
export function lampHalo(list, size = 3.0, dy = 0) {
  if (!_haloT) { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,170,100,0.9)'); g.addColorStop(0.14, 'rgba(255,96,44,0.52)'); g.addColorStop(0.32, 'rgba(255,52,22,0.27)'); g.addColorStop(0.58, 'rgba(240,30,14,0.09)'); g.addColorStop(1, 'rgba(220,20,10,0)')   // 中間那一塊被燈籠本體擋住，看得到的是外面那一圈
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); _haloT = new THREE.CanvasTexture(c); _haloT.colorSpace = THREE.SRGBColorSpace }
  const p = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([x, y, z]) => [x, y + dy, z]), 3)),
    new THREE.PointsMaterial({ map: _haloT, size, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
  p.name = 'lampHalo'; p.userData.noMerge = true; p.geometry.computeBoundingSphere()
  p.frustumCulled = false; p.visible = false
  p.userData.night = (day) => { const t = Math.min(1, Math.max(0, (0.6 - day) / 0.5)), k = t * t * (3 - 2 * t); p.material.opacity = 0.85 * k; p.visible = k > 0.01 }   // day＝白天亮度（1 白天、0 晚上）；每一格由擁有它的那一區呼叫
  return p
}

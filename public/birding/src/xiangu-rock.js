// 由 tools/xiangu-web 從 UE Tools/twrock/rock.hlsl、wall.hlsl 轉來，不要手改
export const TW_ROCK = `
#define sat(x) clamp(x, 0.0, 1.0)

float tw_h1(float x) { x = fract(x * 0.1031); x *= x + 33.33; x *= x + x; return fract(x); }   
float tw_n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(tw_h1(i), tw_h1(i + 1.0), f); }
float tw_n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float k = dot(i, vec2(1.0, 57.0)); return mix(mix(tw_h1(k), tw_h1(k + 1.0), f.x), mix(tw_h1(k + 57.0), tw_h1(k + 58.0), f.x), f.y); }

float tw_bed(vec3 p) { return p.y + 0.075 * p.x + 0.03 * p.z + 1.3 * tw_n2(p.xz * 0.035) + 0.35 * tw_n2(p.xz * 0.17 + 5.0); }

float tw_ledge(float b) { float a = tw_n1(b * 0.23 + 7.0), c = tw_n1(b * 0.71 + 2.0), d = tw_n1(b * 2.3); return smoothstep(0.3, 0.5, a * 0.62 + c * 0.38) * 0.75 + 0.18 * smoothstep(0.35, 0.6, c) + 0.07 * d; }

vec4 tw_rock(sampler2D T, vec3 p, vec3 n, float dist) {
  vec2 w = pow(abs(n.xz), vec2(4.0)); w /= (w.x + w.y + 1e-4); float b = tw_bed(p), L = tw_ledge(b); float kf = smoothstep(0.45, 0.7, abs(n.y)); float s = w.x > 0.5 ? p.z : p.x + 31.0; if (kf > 0.5) s = p.x;   
   L = mix(L, 0.35 + 0.5 * tw_n2(p.xz * 0.4), kf);   
  float bq = kf > 0.5 ? p.z : b;
  vec2 ux = vec2(p.z, b), uz = vec2(p.x, b); vec3 G = vec3(0.3, 0.5, 0.2);
  float la = dot(texture2D(T, ux * 0.19).rgb * w.x + texture2D(T, uz * 0.19).rgb * w.y, G), lb = dot(texture2D(T, ux * vec2(0.051, 0.063) + 0.37).rgb * w.x + texture2D(T, uz * vec2(0.051, 0.063) + 0.61).rgb * w.y, G), lc = dot(texture2D(T, ux * 0.63 + 0.2).rgb * w.x + texture2D(T, uz * 0.63 + 0.4).rgb * w.y, G);
  { float ta = dot(texture2D(T, p.xz * 0.19).rgb, G), tb = dot(texture2D(T, p.zx * 0.057 + 0.3).rgb, G), tc = dot(texture2D(T, p.xz * 0.63).rgb, G); la = mix(la, ta, kf); lb = mix(lb, tb, kf); lc = mix(lc, tc, kf); }
  float det = sat(la / 0.2) * 0.75 + 0.35 * sat(lb / 0.2) + 0.25 * (sat(lc / 0.2) - 0.5) * sat(1.0 - dist / 60.0);
  float v = tw_n2(vec2(s * 0.05, bq * 0.09)), v2 = tw_n2(vec2(s * 0.21 + 9.0, bq * 0.3));
  vec3 sand = mix(vec3(0.25, 0.22, 0.175), vec3(0.345, 0.32, 0.27), mix(tw_n1(b * 0.23 + 7.0), tw_n2(p.xz * 0.23), kf) * 0.6 + v * 0.5);
  vec3 shale = mix(vec3(0.105, 0.105, 0.1), vec3(0.17, 0.16, 0.14), v2);
  vec3 c = mix(shale, sand, smoothstep(0.15, 0.6, L));
  c = mix(c, vec3(0.34, 0.19, 0.085), smoothstep(0.56, 0.8, tw_n2(vec2(s * 0.09 + 3.0, bq * 0.22))) * 0.5 * L);   
  c *= mix(0.6, 1.14, sat(det)); 
  
  float id = floor(b / 3.1), js = s / mix(3.5, 8.0, tw_h1(id)) + tw_h1(id + 4.0) * 7.0, jf = abs(fract(js + 0.12 * tw_n1(b * 1.3)) - 0.5); c *= 1.0 - 0.5 * smoothstep(0.485, 0.5, jf) * L * (1.0 - kf) * smoothstep(160.0, 30.0, dist);
  
  float st = tw_n2(vec2(s * 0.33, p.y * 0.014)) * 0.62 + tw_n2(vec2(s * 1.15, p.y * 0.035 + 3.0)) * 0.38; float fall = smoothstep(34.0, 6.0, length(vec2(p.x - 200.0, p.z - 90.0)));
    
  fall = max(fall, step(144.0, p.z) * smoothstep(9.0, 3.0, min(length(p.xz - vec2(217.2, 149.1)), min(length(p.xz - vec2(209.9, 183.7)), length(p.xz - vec2(181.4, 168.0))))));
  float cv = smoothstep(17.0, 13.0, abs(p.x - 202.0)) * smoothstep(101.5, 105.0, p.z) * smoothstep(147.0, 142.0, p.z) * smoothstep(47.0, 44.0, p.y) * step(28.0, p.y);
  c = mix(c, mix(vec3(0.2, 0.165, 0.12), vec3(0.4, 0.35, 0.27), sat(det * 0.7 + 0.3 * v2)), cv * 0.85);
  float wet = sat(smoothstep(0.55, 0.78, st) * (1.0 - kf) + fall * 0.75 * smoothstep(0.25, 0.6, st + 0.2 * v2)); c *= mix(1.0, 0.46, wet * 0.85);
  
  float mk = tw_n2(vec2(s * 0.14 + 20.0, (kf > 0.5 ? p.z : p.y) * 0.11)) * 0.6 + tw_n2(vec2(s * 0.9, (kf > 0.5 ? p.z : p.y) * 0.8)) * 0.4; float m = smoothstep(0.54, 0.78, mk + 0.2 * wet + 0.12 * (1.0 - L) + 0.1 * smoothstep(60.0, 20.0, p.y) + 0.16 * smoothstep(0.1, 0.45, n.y));
  c = mix(c, mix(vec3(0.035, 0.06, 0.018), vec3(0.1, 0.135, 0.04), v2) * mix(0.6, 1.2, sat(det)), m * 0.74 * (1.0 - 0.92 * cv));
  c = mix(c, vec3(0.42, 0.43, 0.39), smoothstep(0.7, 0.84, tw_n2(vec2(s * 1.7, (kf > 0.5 ? p.z : p.y) * 1.7))) * 0.18 * (1.0 - wet) * L);
  return vec4(max(c, vec3(0.0)), wet * (1.0 - 0.6 * m));
}
`
export const TW_WALL = `float vl = dot(VC.rgb, vec3(0.3, 0.55, 0.15)); float isWall = uWall, wallK = 1.0 - smoothstep(0.55, 0.85, abs(nw.y));
float nn = tw_n2(pw.xz * 0.35), n3 = tw_n2(pw.xz * 1.9);
vec3 soil = mix(vec3(0.1, 0.125, 0.04), vec3(0.17, 0.14, 0.085), smoothstep(0.45, 0.75, nn * 0.7 + n3 * 0.3)) * (0.75 + 0.5 * n3);
{ float pit = smoothstep(1.4, 1.2, length(vec2((pw.x - 204.0) / 23.0, (pw.z - 165.0) / 19.5))) * step(30.0, pw.y) * isWall, cv = smoothstep(17.0, 13.0, abs(pw.x - 202.0)) * smoothstep(101.5, 105.0, pw.z) * smoothstep(147.0, 142.0, pw.z) * smoothstep(47.0, 44.0, pw.y) * step(28.0, pw.y) * isWall; soil = mix(soil, mix(vec3(0.028, 0.05, 0.014), vec3(0.085, 0.1, 0.035), n3) * (0.7 + 0.6 * nn), pit); soil = mix(soil, rk * 0.8, cv); }
vec3 rkv = rk * mix(1.0, mix(clamp(vl * 1.4, 0.45, 1.2), 1.0, wallK), isWall);
float up = smoothstep(0.62, 0.9, nw.y); vec3 col = mix(rkv, soil, up * mix(1.0, smoothstep(0.42, 0.6, nn) * 0.9, isWall));

`

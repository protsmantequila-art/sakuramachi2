// Sky dome, Mount Fuji, the river and the sea (ports of the web shaders; water gets screen-space reflections).
#include "Common.h"

constexpr sampler sRep(filter::linear, mip_filter::linear, address::repeat);
constexpr sampler sCl(filter::linear, address::clamp_to_edge);
constexpr sampler sClN(filter::nearest, address::clamp_to_edge);

inline float fbmC(texture2d<float> nz, float2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * nz.sample(sRep, p, level(0.0)).r; p = p * 2.07 + float2(0.131, 0.217); a *= 0.5; } return s / 0.97; }
inline float hash3(float3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }

struct SkyOut { float4 pos [[position]]; float2 ndc; };
vertex SkyOut vs_fullscreen(uint vid [[vertex_id]]) {
    float2 p = float2((vid << 1) & 2, vid & 2) * 2.0 - 1.0;
    SkyOut o; o.pos = float4(p, 0.0, 1.0); o.ndc = p; return o;   // depth 0 = far plane (reversed Z)
}

fragment GOut fs_sky(SkyOut in [[stage_in]], constant FrameU& F [[buffer(10)]], texture2d<float> nz [[texture(0)]]) {
    float4 w = F.invViewProj * float4(in.ndc, 0.5, 1.0);
    float3 d = normalize(w.xyz / w.w - F.camPos.xyz);
    float t = F.camPos.w, night = F.lightCol.w, cover = 0.56, cover2 = 0.85;
    float3 sunDir = F.sunDir.xyz, moonDir = F.moonDir.xyz;
    float y = d.y, yy = max(y, 0.0), sd = max(dot(d, sunDir), 0.0);
    float2 dh = normalize(d.xz + float2(1e-5)), sh = normalize(sunDir.xz + float2(1e-5));
    float sideK = pow(clamp(dot(dh, sh) * 0.5 + 0.5, 0.0, 1.0), 2.5);
    float3 hor = mix(F.hor.rgb, F.horS.rgb, sideK);
    float3 col = mix(hor, F.zen.rgb, pow(yy, 0.45));
    col = mix(col, hor * 1.1, exp(-yy * 16.0) * 0.55);
    if (y < 0.0) col = mix(hor, F.ground.rgb, smoothstep(0.0, -0.25, y));
    float day = 1.0 - night;
    col += F.sunC.rgb * (0.09 * pow(sd, 5.0) + 0.5 * pow(sd, 60.0)) * day;
    col += F.sunC.rgb * smoothstep(0.99955, 0.9998, sd) * 22.0 * step(-0.03, y);
    if (night > 0.01 && y > 0.0) {
        float3 sp = d * 230.0, cell = floor(sp); float h = hash3(cell);
        float star = smoothstep(0.14, 0.0, length(fract(sp) - 0.5)) * step(0.982, h);
        float tw = 0.6 + 0.4 * sin(t * 2.5 + h * 120.0);
        float bd = dot(d, normalize(float3(0.55, 0.3, -0.78))), band = exp(-bd * bd * 9.0);
        float mw = smoothstep(0.45, 0.85, nz.sample(sRep, d.xz / (y + 0.5) * 0.7 + 0.3, level(0.0)).r) * band;
        col += (float3(0.9, 0.94, 1.0) * star * tw * 2.4 + float3(0.16, 0.18, 0.3) * mw * 0.5) * night * smoothstep(0.0, 0.2, y);
    }
    float md = max(dot(d, moonDir), 0.0);
    float disc = smoothstep(0.99962, 0.99978, md);
    float crater = nz.sample(sRep, (d.xz - moonDir.xz) * 34.0, level(0.0)).r;
    col += float3(0.95, 0.95, 0.88) * disc * (3.4 - crater * 1.3) * night;
    col += float3(0.55, 0.62, 0.8) * (pow(md, 400.0) * 0.6 + pow(md, 16.0) * 0.06) * night;
    if (y > 0.0) {
        float2 cp = d.xz / (y + 0.12) * 0.3 + t * float2(0.0016, 0.0006);
        float2 wv = float2(fbmC(nz, cp * 0.6 + 0.13), fbmC(nz, cp * 0.6 + 3.71));
        float2 q = cp + (wv - 0.5) * 0.28;
        float dens = fbmC(nz, q), a = smoothstep(cover, cover + 0.12, dens);
        float dens2 = fbmC(nz, q + sh * 0.018);
        float lit = smoothstep(0.3, 0.7, clamp(0.55 + (dens - dens2) * 10.0, 0.0, 1.0));
        float3 cc = mix(F.cloudS.rgb, F.cloudL.rgb, lit);
        float edge = 1.0 - smoothstep(cover, cover + 0.28, dens);
        cc += F.sunC.rgb * pow(sd, 6.0) * edge * 1.3 * day;
        cc = mix(cc, hor, smoothstep(0.25, 0.0, y) * 0.55);
        col = mix(col, cc, a * smoothstep(0.0, 0.1, y));
    }
    {
        float az = atan2(d.z, d.x) / 6.28318;
        float hb = fbmC(nz, float2(az * 3.0, 0.37));
        float top = 0.015 + 0.16 * smoothstep(0.42, 0.82, hb);
        float bumps = fbmC(nz, float2(az * 15.0, yy * 5.0 + 0.5)) - 0.5;
        float m = smoothstep(0.0, 0.01, top + bumps * 0.06 - yy) * step(-0.05, y);
        float rel = clamp(yy / max(top, 0.01), 0.0, 1.0);
        float l2 = clamp(0.45 + 0.4 * dot(dh, sh) + rel * 0.35 + bumps * 0.8, 0.0, 1.0);
        float3 bc = mix(F.cloudS.rgb, F.cloudL.rgb, smoothstep(0.3, 0.85, l2));
        bc += F.sunC.rgb * pow(sd, 4.0) * 0.6 * day * (1.0 - rel * 0.5);
        bc = mix(bc, hor, (1.0 - rel) * 0.45);
        col = mix(col, bc, m * cover2);
    }
    col = clamp(col, 0.0, 60.0);
    if (any(isnan(col))) col = float3(0.0);
    GOut o; o.color = float4(col, 1.0);
    // the sky moves only with the camera's rotation
    float4 prev = F.prevViewProj * float4(F.camPos.xyz + d * 1000.0, 1.0), cur = F.viewProjNJ * float4(F.camPos.xyz + d * 1000.0, 1.0);
    o.motion = motionVector(cur, prev);
    return o;
}

// ------------------------------------------------------------------ Mount Fuji
struct FujiOut { float4 pos [[position]]; float3 wpos; float3 nrm; float4 cur; float4 prev; };
vertex FujiOut vs_fuji(uint vid [[vertex_id]], device const packed_float3* P [[buffer(0)]], device const packed_float3* N [[buffer(1)]], constant FrameU& F [[buffer(10)]]) {
    float4 w = float4(float3(P[vid]), 1.0);
    FujiOut o; o.wpos = w.xyz; o.nrm = float3(N[vid]); o.pos = F.viewProj * w; o.cur = F.viewProjNJ * w; o.prev = F.prevViewProj * w; return o;
}
fragment GOut fs_fuji(FujiOut in [[stage_in]], constant FrameU& F [[buffer(10)]], texture2d<float> nz [[texture(0)]]) {
    float H = F.fuji.z;
    float hr = (in.wpos.y + 30.0) / H;
    float2 rel = in.wpos.xz - F.fuji.xy; float ang = atan2(rel.y, rel.x);
    float streak = nz.sample(sRep, float2(ang * 2.2, hr * 0.5)).r;
    float line = 0.5 + (streak - 0.5) * 0.42;
    float snow = smoothstep(line - 0.02, line + 0.02, hr);
    float3 alb = mix(float3(0.09, 0.11, 0.2), float3(0.86, 0.89, 0.96), snow);
    float nl = max(dot(normalize(in.nrm), F.lightDir.xyz), 0.0);
    float3 sunC = F.lightCol.rgb * 1.1;
    float3 c = alb * (F.amb.rgb * 0.9 + sunC * mix(smoothstep(0.0, 0.3, nl), nl, 0.4) * 0.8);
    float3 vd = normalize(in.wpos - F.camPos.xyz);
    float sideK = pow(clamp(dot(normalize(vd.xz + 1e-5), normalize(F.sunDir.xz + 1e-5)) * 0.5 + 0.5, 0.0, 1.0), 2.5);
    c = mix(c, mix(F.hor.rgb, F.horS.rgb, sideK), mix(0.55, 0.25, clamp(hr, 0.0, 1.0)));
    GOut o; o.color = float4(c, 1.0); o.motion = motionVector(in.cur, in.prev); return o;
}

// ------------------------------------------------------------------ water: river and sea, with screen-space reflections of the town
struct WOut { float4 pos [[position]]; float3 wpos; float4 cur; float4 prev; };
vertex WOut vs_water(uint vid [[vertex_id]], device const packed_float3* P [[buffer(0)]], constant FrameU& F [[buffer(10)]], constant float4x4& model [[buffer(11)]]) {
    float4 w = model * float4(float3(P[vid]), 1.0);
    WOut o; o.wpos = w.xyz; o.pos = F.viewProj * w; o.cur = F.viewProjNJ * w; o.prev = F.prevViewProj * w; return o;
}
// march the reflected ray through the depth buffer of the already-drawn scene
inline float4 ssr(float3 wpos, float3 R, constant FrameU& F, texture2d<float> scene, depth2d<float> depth) {
    float3 p = wpos; float stepL = 0.35;
    for (int i = 0; i < 48; i++) {
        p += R * stepL; stepL *= 1.09;
        float4 c = F.viewProjNJ * float4(p, 1.0); if (c.w <= 0.0) break;
        float3 ndc = c.xyz / c.w; float2 uv = float2(ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5);
        if (any(uv < 0.0) || any(uv > 1.0)) break;
        float dz = depth.sample(sClN, uv);
        if (dz > ndc.z + 1e-7) {   // reversed Z: the scene is in front of the ray point
            float4 w2 = F.invViewProj * float4(ndc.xy, dz, 1.0); float3 sp = w2.xyz / w2.w;
            if (length(sp - p) < stepL * 2.5 + 0.6) {
                float edge = smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
                return float4(scene.sample(sCl, uv).rgb, edge);
            }
            break;
        }
    }
    return float4(0.0);
}
fragment GOut fs_river(WOut in [[stage_in]], constant FrameU& F [[buffer(10)]], constant float4& waterC [[buffer(12)]],
                       texture2d<float> nmap [[texture(0)]], texture2d<float> nz [[texture(1)]], texture2d<float> scene [[texture(2)]], depth2d<float> depth [[texture(3)]]) {
    float2 p = in.wpos.xz; float t = F.camPos.w;
    float3 n1 = nmap.sample(sRep, p * 0.3 - float2(-0.02, 0.32) * t).xyz * 2.0 - 1.0;
    float3 n2 = nmap.sample(sRep, p * 0.1 - float2(0.03, 0.12) * t + 0.5).xyz * 2.0 - 1.0;
    float3 N = normalize(float3(n1.x * 0.6 + n2.x, 5.0, n1.y * 0.6 + n2.y));
    float3 V = normalize(F.camPos.xyz - in.wpos);
    float fr = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    float3 R = reflect(-V, N);
    float3 refl = skyColor(R, F);
    float4 s = ssr(in.wpos, normalize(float3(R.x, max(R.y, 0.02), R.z)), F, scene, depth);
    refl = mix(refl, s.rgb, s.a);
    float spec = pow(max(dot(R, F.lightDir.xyz), 0.0), 380.0) * 7.0;
    float bank = smoothstep(4.0, 7.6, abs(in.wpos.x - 80.0));
    float2 pp = p + float2(0.0, -t * 0.35);
    float dens = smoothstep(0.52, 0.8, nz.sample(sRep, pp * 0.05).r + bank * 0.3);
    float speck = nz.sample(sRep, pp * 0.85).a;
    float pet = smoothstep(0.5, 0.58, speck * 0.55 + dens * 0.6) * dens;
    float3 body = waterC.rgb, petalC = float3(0.93, 0.56, 0.64) * (0.25 + 0.75 * (1.0 - F.lightCol.w) + F.sunDir.w * 0.15);
    float3 col = mix(body, refl, fr);
    col += F.lightCol.rgb * 1.1 * spec * (1.0 - pet);
    col = mix(col, petalC, pet);
    col = applyFog(col, in.wpos, F);
    GOut o; o.color = float4(col, max(mix(0.72, 1.0, fr), pet)); o.motion = motionVector(in.cur, in.prev); return o;
}
inline float shoreZ(float x) { return 122.0 + 5.0 * sin(x * 0.011) + 2.5 * sin(x * 0.037 + 1.3); }
fragment GOut fs_sea(WOut in [[stage_in]], constant FrameU& F [[buffer(10)]], texture2d<float> nmap [[texture(0)]], texture2d<float> nz [[texture(1)]],
                     texture2d<float> scene [[texture(2)]], depth2d<float> depth [[texture(3)]]) {
    float2 p = in.wpos.xz; float t = F.camPos.w;
    float3 n1 = nmap.sample(sRep, p * 0.045 + float2(0.0, 0.02) * t).xyz * 2.0 - 1.0;
    float3 n2 = nmap.sample(sRep, p * 0.13 + float2(0.015, 0.045) * t + 0.3).xyz * 2.0 - 1.0;
    float3 n3 = nmap.sample(sRep, p * 0.5 + float2(-0.03, 0.08) * t).xyz * 2.0 - 1.0;
    float dist = length(F.camPos.xyz - in.wpos), far = smoothstep(80.0, 900.0, dist);
    float2 sl = n1.xy + n2.xy * 0.6 + n3.xy * 0.35 * (1.0 - far);
    float3 N = normalize(float3(sl.x, mix(3.2, 9.0, far), sl.y));
    float3 V = normalize(F.camPos.xyz - in.wpos);
    float fr = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    float3 R = reflect(-V, N);
    float3 sky = skyColor(R, F);
    if (dist < 400.0) { float4 s = ssr(in.wpos, normalize(float3(R.x, max(R.y, 0.02), R.z)), F, scene, depth); sky = mix(sky, s.rgb, s.a * (1.0 - smoothstep(200.0, 400.0, dist))); }
    float night = F.lightCol.w;
    float3 deep = float3(0.007, 0.068, 0.155) * (0.25 + 0.75 * (1.0 - night)), shal = float3(0.028, 0.376, 0.392) * (0.2 + 0.8 * (1.0 - night));
    float d = in.wpos.z - shoreZ(in.wpos.x);
    float3 col = mix(mix(shal, deep, smoothstep(4.0, 60.0, d)), sky, fr);
    float sp = max(dot(R, F.lightDir.xyz), 0.0);
    col += F.lightCol.rgb * 1.1 * (pow(sp, 900.0) * 30.0 + pow(sp, 80.0) * 1.1 * (0.5 + 0.5 * n3.x));
    float wash = 1.2 + 1.6 * sin(t * 0.55 + in.wpos.x * 0.025);
    float edge = smoothstep(wash + 1.8, wash, d) * smoothstep(wash - 3.0, wash - 0.6, d);
    float lines = smoothstep(0.78, 0.96, sin(d * 0.42 + t * 1.25 + nz.sample(sRep, p * 0.02).r * 4.0)) * smoothstep(30.0, 3.0, d) * step(0.0, d);
    float fn = nz.sample(sRep, p * 0.35 + float2(0.0, t * 0.08)).a;
    float foam = clamp(edge + lines * 0.55, 0.0, 1.0) * smoothstep(0.3, 0.6, fn + 0.25);
    col = mix(col, (F.amb.rgb + F.lightCol.rgb * 0.8) * 0.9, foam * 0.85);
    col = applyFog(col, in.wpos, F);
    GOut o; o.color = float4(col, smoothstep(-0.6, 0.6, d) * 0.85 + 0.15); o.motion = motionVector(in.cur, in.prev); return o;
}

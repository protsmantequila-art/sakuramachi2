// Small moving things: grass around the player, falling petals, carp streamers, birds, shop banners,
// the weir foam and the lighthouse beam (ports of the web shaders in 08_vegetation / 12d_details / 09_sky_water).
#include "Common.h"

constexpr sampler sD(filter::linear, mip_filter::linear, address::repeat);
constexpr sampler sDC(filter::linear, address::clamp_to_edge);

struct DetailU {
    float4 player;     // xyz player position, w grass patch size
    float4 zone;       // xy zone origin, zw zone size
    float4 petal;      // x box, y fall height, z, w
    float4 sunW;       // light direction for petals
    float4 sunC;       // petal key colour
    float4 amb;        // petal ambient colour
};

inline VOut finish(float3 wp, float3 n, float3 col, float2 uv, constant FrameU& F) {
    VOut o; o.wpos = wp; o.nrm = n; o.col = col; o.uv = uv; o.lit = 0.0; o.h = 0.0;
    float4 w = float4(wp, 1.0);
    o.pos = F.viewProj * w; o.cur = F.viewProjNJ * w; o.prev = F.prevViewProj * w;
    return o;
}

// ------------------------------------------------------------------ grass blades in a patch that follows the player
vertex VOut vs_grass(uint vid [[vertex_id]], uint iid [[instance_id]], device const packed_float3* P [[buffer(0)]], device const float2* UV [[buffer(2)]],
                     device const float4* OFF [[buffer(6)]], constant FrameU& F [[buffer(10)]], constant DetailU& D [[buffer(11)]],
                     texture2d<float> zone [[texture(0)]], texture2d<float> height [[texture(1)]]) {
    float4 a = OFF[iid]; float3 pos = float3(P[vid]); float2 uv = UV[vid];
    float patch = D.player.w; float2 pl = D.player.xz;
    float2 pp = float2(patch);
    float2 base = pl + fmod(fmod(a.xy - pl, pp) + pp, pp) - 0.5 * patch;
    float2 tuv = (base - D.zone.xy) / D.zone.zw;
    float g = zone.sample(sDC, tuv, level(0.0)).g;
    float hh = height.sample(sDC, tuv, level(0.0)).r;
    float dP = length(base - pl);
    float sc = smoothstep(0.3, 0.65, g) * (1.0 - smoothstep(patch * 0.3, patch * 0.48, dP));
    float t = uv.y, ca = cos(a.z), sa = sin(a.z);
    float3 tr = float3(pos.x * ca, pos.y * a.w, pos.x * sa) * sc;
    float wave = sin(dot(base, F.wind.xy) * 0.25 - F.camPos.w * 2.0 + a.z * 0.3) * 0.5 + 0.5;
    float bend = (0.1 + (0.3 + 0.35 * wave) * F.wind.z) * t * t * a.w * sc;
    tr.xz += F.wind.xy * bend; tr.y -= bend * 0.3;
    float2 away = base - pl; float dd = max(length(away), 0.001);
    tr.xz += (away / dd) * (1.0 - smoothstep(0.2, 1.3, dd)) * 0.3 * t * sc;
    tr += float3(base.x, hh - 0.02, base.y);
    float var = fract(sin(dot(floor(base * 0.3), float2(12.9898, 78.233))) * 43758.5453);
    float3 c0 = float3(0.05, 0.12, 0.02), c1 = float3(0.17, 0.33, 0.05), c2 = float3(0.33, 0.42, 0.08);
    float3 col = mix(c0, mix(c1, c2, var), smoothstep(0.0, 0.9, t));
    float fl = step(0.972, fract(a.z * 13.7));
    float3 flc = fract(a.z * 3.1) > 0.5 ? float3(1.0, 0.85, 0.2) : float3(0.95, 0.95, 1.0);
    col = mix(col, flc, fl * smoothstep(0.82, 1.0, t));
    return finish(tr, float3(0, 1, 0), col, uv, F);
}

// ------------------------------------------------------------------ falling sakura petals in a box around the camera
struct PetalOut { float4 pos [[position]]; float2 uv; float lit; float3 wpos; float4 cur; float4 prev; };
inline float3x3 rotAxis(float3 a, float ang) {
    float s = sin(ang), c = cos(ang), oc = 1.0 - c;
    return float3x3(float3(oc * a.x * a.x + c, oc * a.x * a.y + a.z * s, oc * a.z * a.x - a.y * s),
                    float3(oc * a.x * a.y - a.z * s, oc * a.y * a.y + c, oc * a.y * a.z + a.x * s),
                    float3(oc * a.z * a.x + a.y * s, oc * a.y * a.z - a.x * s, oc * a.z * a.z + c));
}
vertex PetalOut vs_petal(uint vid [[vertex_id]], uint iid [[instance_id]], device const float4* SEED [[buffer(6)]],
                         constant FrameU& F [[buffer(10)]], constant DetailU& D [[buffer(11)]], texture2d<float> detail [[texture(0)]]) {
    float4 sd = SEED[iid];
    float2 corner = float2((vid & 1) ? 1.0 : -1.0, (vid & 2) ? 1.0 : -1.0);
    float t = F.camPos.w + sd.x * 97.0, spd = 0.55 + sd.w * 0.6, box = D.petal.x, fallH = D.petal.y;
    float y = fmod(fmod(sd.y * fallH - t * spd, fallH) + fallH, fallH);
    float2 drift = F.wind.xy * t * (0.8 + F.wind.z * 2.2);
    float2 sw = float2(sin(t * 1.3 + sd.x * 40.0), cos(t * 1.1 + sd.z * 40.0)) * 0.7;
    float2 xz = float2(sd.x, sd.z) * box + drift + sw;
    float2 cam = F.camPos.xz;
    float2 bb = float2(box);
    xz = cam + fmod(fmod(xz - cam, bb) + bb, bb) - 0.5 * box;
    float2 tuv = (xz - D.zone.xy) / D.zone.zw;
    float inZ = step(0.0, tuv.x) * step(tuv.x, 1.0) * step(0.0, tuv.y) * step(tuv.y, 1.0);
    float dens = detail.sample(sDC, tuv, level(0.0)).g * inZ;
    float keep = step(sd.w * 0.85 + 0.08, dens + 0.05);
    float dist = length(xz - cam);
    float sz = 0.032 * keep * (1.0 - smoothstep(box * 0.36, box * 0.5, dist));
    float3 axis = normalize(float3(sd.z - 0.5, sd.x - 0.5, sd.y - 0.5) + 0.001);
    float3x3 R = rotAxis(axis, t * (1.5 + sd.y * 3.0) + sd.x * 6.28);
    float3 lp = R * float3(corner.x * sz * 0.75, corner.y * sz, 0.0);
    float3 nrm = R * float3(0, 0, 1);
    float3 p = float3(xz.x, F.camPos.y - 4.0 + y, xz.y) + lp;
    PetalOut o; o.uv = corner * 0.5 + 0.5; o.lit = 0.55 + 0.45 * abs(dot(nrm, D.sunW.xyz)); o.wpos = p;
    float4 w = float4(p, 1.0); o.pos = F.viewProj * w; o.cur = F.viewProjNJ * w; o.prev = F.prevViewProj * w;
    return o;
}
fragment GOut fs_petal(PetalOut in [[stage_in]], constant FrameU& F [[buffer(10)]], constant DetailU& D [[buffer(11)]]) {
    float2 q = in.uv * 2.0 - 1.0;
    float w = 0.62 * (1.0 - 0.35 * (1.0 - q.y) * 0.5);
    float e = (q.x * q.x) / (w * w) + (q.y + 0.05) * (q.y + 0.05) / 0.9;
    if (e > 1.0) discard_fragment();
    if (q.y > 0.6 && abs(q.x) < (q.y - 0.6) * 0.7) discard_fragment();
    float3 col = mix(float3(0.93, 0.48, 0.62), float3(1.0, 0.86, 0.9), smoothstep(-0.9, 0.2, q.y));
    col *= D.amb.rgb + D.sunC.rgb * in.lit;
    col = applyFog(col, in.wpos, F);
    GOut o; o.color = float4(col, 1.0); o.motion = motionVector(in.cur, in.prev); return o;
}

// ------------------------------------------------------------------ koinobori: carp streamers that fill with wind
struct KoiInst { float4x4 model; float4 col; };   // col.rgb instance colour, col.w phase
vertex VOut vs_koi(uint vid [[vertex_id]], uint iid [[instance_id]], device const packed_float3* P [[buffer(0)]], device const packed_float3* N [[buffer(1)]],
                   device const packed_float3* C [[buffer(3)]], device const float* AT [[buffer(4)]], device const float* AF [[buffer(5)]],
                   device const KoiInst* I [[buffer(6)]], constant FrameU& F [[buffer(10)]]) {
    KoiInst ki = I[iid]; float3 p = float3(P[vid]); float t = AT[vid], wv = clamp(F.wind.z, 0.0, 1.0), time = F.camPos.w, ph = ki.col.w;
    float inflate = mix(0.62, 1.0, smoothstep(0.15, 0.6, wv));
    p.xy *= mix(1.0, inflate, step(0.02, t));
    p.x += sin(time * 3.4 + t * 4.2 + ph) * 0.3 * t * (0.35 + wv);
    p.y += sin(time * 2.2 + t * 3.1 + ph * 1.7) * 0.1 * t - (1.0 - smoothstep(0.1, 0.7, wv)) * 1.3 * t * t;
    float3 c = float3(C[vid]);
    c = mix(ki.col.rgb * c, c, AF[vid]);
    float4 w = ki.model * float4(p, 1.0);
    return finish(w.xyz, normalize((ki.model * float4(float3(N[vid]), 0.0)).xyz), c, float2(0), F);
}

// ------------------------------------------------------------------ birds: kites, gulls and sparrows (wings flap in the vertex shader)
struct BirdInst { float4x4 model; float4 col; };  // col.rgb colour; the wing flap (phase, amplitude) comes in a separate buffer
vertex VOut vs_bird(uint vid [[vertex_id]], uint iid [[instance_id]], device const packed_float3* P [[buffer(0)]], device const packed_float3* N [[buffer(1)]],
                    device const packed_float3* C [[buffer(3)]], device const float* WING [[buffer(4)]], device const BirdInst* I [[buffer(6)]],
                    device const float2* FLAP [[buffer(7)]], constant FrameU& F [[buffer(10)]]) {
    BirdInst bi = I[iid]; float2 fl = FLAP[iid]; float3 p = float3(P[vid]); float aw = WING[vid];
    float a = fl.y * sin(fl.x) + 0.18 * (1.0 - fl.y), s = sign(aw), k = abs(aw);
    float ang = a * s, c = cos(ang), sn = sin(ang);
    if (k > 0.0) { float2 q = p.xy; p.x = q.x * c - q.y * sn; p.y = q.x * sn + q.y * c; p.y += a * 0.05 * k; }
    float4 w = bi.model * float4(p, 1.0);
    return finish(w.xyz, normalize((bi.model * float4(float3(N[vid]), 0.0)).xyz), float3(C[vid]) * bi.col.rgb, float2(0), F);
}

// ------------------------------------------------------------------ nobori banners flapping beside the shops
vertex VOut vs_nobori(uint vid [[vertex_id]], uint iid [[instance_id]], device const packed_float3* P [[buffer(0)]], device const packed_float3* N [[buffer(1)]],
                      device const float2* UV [[buffer(2)]], device const float2* BAN [[buffer(4)]], device const float4x4* I [[buffer(6)]],
                      constant FrameU& F [[buffer(10)]], constant float4& kinds [[buffer(11)]]) {
    float3 p = float3(P[vid]); float2 uv = UV[vid], ban = BAN[iid]; float t = F.camPos.w;
    float k = uv.x;
    p.z += sin(t * 5.5 + k * 5.0 + uv.y * 2.2 + ban.y) * 0.07 * k * (0.4 + F.wind.z) + sin(t * 2.1 + ban.y) * 0.05 * k;
    float4x4 M = I[iid];
    float4 w = M * float4(p, 1.0);
    return finish(w.xyz, normalize((M * float4(float3(N[vid]), 0.0)).xyz), float3(1.0), float2((ban.x + uv.x) / kinds.x, uv.y), F);
}

// ------------------------------------------------------------------ the weir and the river mouth: foamy falling water
fragment GOut fs_fall(VOut in [[stage_in]], constant FrameU& F [[buffer(10)]], texture2d<float> nz [[texture(0)]]) {
    float n = nz.sample(sD, float2(in.uv.x * 3.0, in.uv.y * 0.6 + F.camPos.w * 0.9)).a;
    float a = smoothstep(0.35, 0.75, n) * 0.75 + 0.15;
    float3 c = F.amb.rgb * 1.6 + 0.08;
    c = applyFog(c, in.wpos, F);
    GOut o; o.color = float4(c, a * smoothstep(0.0, 0.15, in.uv.y)); o.motion = motionVector(in.cur, in.prev); return o;
}

// ------------------------------------------------------------------ the lighthouse beam at night (additive)
fragment GOut fs_beam(VOut in [[stage_in]], constant FrameU& F [[buffer(10)]], constant float4& c [[buffer(12)]]) {
    float3 V = normalize(F.camPos.xyz - in.wpos);
    float edge = pow(abs(dot(normalize(in.nrm), V)), 1.5);
    GOut o; o.color = float4(c.rgb * c.a * edge, 1.0); o.motion = float2(0.0); return o;
}

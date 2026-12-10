// World geometry: static town meshes, foliage with wind, the terrain splat, townspeople, shadows; lit with
// hardware ray-traced sun shadows + ambient occlusion where the GPU supports it, a shadow map otherwise.
#include "Common.h"

#ifndef SAKURA_NO_RT
#include <metal_raytracing>
using namespace raytracing;
#define RT_PARAMS , instance_acceleration_structure accel [[buffer(20)]], device const uint* fIdx [[buffer(21)]], device const float2* fUV [[buffer(22)]], device const uchar* fTex [[buffer(23)]], texture2d<float> fol0 [[texture(10)]], texture2d<float> fol1 [[texture(11)]], texture2d<float> fol2 [[texture(12)]]
#define RT_DECL , instance_acceleration_structure accel, device const uint* fIdx, device const float2* fUV, device const uchar* fTex, texture2d<float> fol0, texture2d<float> fol1, texture2d<float> fol2
#define RT_ARGS , accel, fIdx, fUV, fTex, fol0, fol1, fol2
#else
#define RT_PARAMS
#define RT_DECL
#define RT_ARGS
#endif

struct ObjU2 { float4x4 model; float4 flags; float4 attr; };   // flags: foliage amp, -, instanced, instance colours; attr: hasUV, hasColor, hasAC, hasLit

constexpr sampler sLin(filter::linear, mip_filter::linear, address::repeat, max_anisotropy(8));
constexpr sampler sClamp(filter::linear, mip_filter::linear, address::clamp_to_edge);
constexpr sampler sShadow(filter::linear, compare_func::less_equal, address::clamp_to_edge);

// ------------------------------------------------------------------ ray tracing helpers
#ifndef SAKURA_NO_RT
// leaves and blossoms are cards with holes: test the texture's alpha for every candidate hit
inline float rtVisibility(float3 o, float3 d, float tmax, uint mask RT_DECL) {
    ray r; r.origin = o; r.direction = d; r.min_distance = 0.0; r.max_distance = tmax;
    intersection_params params;
    params.assume_geometry_type(geometry_type::triangle);
    params.accept_any_intersection(true);
    intersection_query<triangle_data, instancing> q(r, accel, mask, params);
    while (q.next()) {
        if (q.get_candidate_intersection_type() == intersection_type::triangle) {
            uint prim = q.get_candidate_primitive_id();
            float2 b = q.get_candidate_triangle_barycentric_coord();
            uint i0 = fIdx[prim * 3], i1 = fIdx[prim * 3 + 1], i2 = fIdx[prim * 3 + 2];
            float2 uv = fUV[i0] * (1.0 - b.x - b.y) + fUV[i1] * b.x + fUV[i2] * b.y;
            uint t = fTex[prim];
            float a = t == 0 ? fol0.sample(sLin, uv, level(1.0)).a : (t == 1 ? fol1.sample(sLin, uv, level(1.0)).a : fol2.sample(sLin, uv, level(1.0)).a);
            if (a > 0.5) q.commit_triangle_intersection();
        }
    }
    return q.get_committed_intersection_type() == intersection_type::none ? 1.0 : 0.0;
}
inline float rtAO(float3 p, float3 n, float2 pix, float fi, uint mask RT_DECL) {
    float u1 = hash12(pix + float2(fi * 1.618, fi * 2.414)), u2 = hash12(pix.yx * 1.31 + float2(fi * 3.17, fi * 0.73));
    float r = sqrt(u1), phi = 6.2831853 * u2;
    float3 t = normalize(abs(n.y) < 0.99 ? cross(n, float3(0, 1, 0)) : cross(n, float3(1, 0, 0))), b = cross(n, t);
    float3 d = normalize(t * (r * cos(phi)) + b * (r * sin(phi)) + n * sqrt(max(0.0, 1.0 - u1)));
    float v = rtVisibility(p + n * 0.04, d, 2.6, mask RT_ARGS);
    return mix(0.42, 1.0, v);
}
#endif

inline float shadowMapPCF(float3 wpos, float3 n, constant FrameU& F, depth2d<float> sm) {
    float4 c = F.shadowVP * float4(wpos + n * 0.08, 1.0);
    float3 p = c.xyz / c.w; float2 uv = float2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
    if (any(uv < 0.0) || any(uv > 1.0)) return 1.0;
    float s = 0.0, texel = 1.0 / float(sm.get_width());
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += sm.sample_compare(sShadow, uv + float2(x, y) * texel, p.z - 0.0006);
    return s / 9.0;
}

// the common lighting model: anime terminator on the key light, sky/ground ambient, sky reflection, lamps at night
inline float3 lightSurface(float3 albedo, float3 N, float3 wpos, float rough, float metal, float trans, float2 pix, bool twoSided, uint mask,
                           constant FrameU& F, device const PointLight* lights, depth2d<float> sm RT_DECL) {
    float3 V = normalize(F.camPos.xyz - wpos), L = F.lightDir.xyz;
    if (twoSided && dot(N, V) < 0.0) N = -N;
    float nl = dot(N, L), sh = 1.0, ao = 1.0;
    if (F.lightDir.w > 0.0005 && (nl > 0.0 || trans > 0.0)) {
#ifndef SAKURA_NO_RT
        if (F.flags.x > 0.5) {
            float fi = F.flags.w;
            float3 jt = float3(hash12(pix + fi * 1.37), hash12(pix * 1.73 + fi * 0.91), hash12(pix.yx * 2.11 + fi * 0.47)) - 0.5;
            sh = rtVisibility(wpos + N * 0.05 + L * 0.02, normalize(L + jt * 0.02), 900.0, mask RT_ARGS);
        } else
#endif
        if (F.flags.z > 0.5) sh = shadowMapPCF(wpos, N, F, sm);
    }
#ifndef SAKURA_NO_RT
    if (F.flags.y > 0.5) ao = rtAO(wpos, N, pix, F.flags.w, mask RT_ARGS);
#endif
    float3 key = F.lightCol.rgb;
    float3 diff = albedo * (1.0 - metal) * animeNL(max(nl, 0.0)) * key * sh;
    float3 spec = mix(float3(0.04), albedo, metal) * ggx(N, V, L, rough) * key * sh * max(nl, 0.0);
    float hemiT = N.y * 0.5 + 0.5;
    float3 ambient = albedo * (1.0 - metal * 0.5) * mix(F.ground.rgb * 0.9 + F.amb.rgb * 0.22, F.amb.rgb * 0.78 + F.zen.rgb * 0.22, hemiT) * ao;
    float3 R = reflect(-V, N);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    float3 env = skyColor(R, F) * mix(fres, 0.8, metal) * (1.0 - rough * 0.9) * F.sunC.w * ao * 0.55;
    float3 tr = albedo * key * pow(clamp(dot(-V, L), 0.0, 1.0), 4.0) * trans * sh;
    float3 pl = 0.0;
    int n = int(F.lightInfo.x);
    for (int i = 0; i < n; i++) {
        float3 d = lights[i].posR.xyz - wpos; float r = lights[i].posR.w, dd = dot(d, d);
        if (dd > r * r) continue;
        float dist = sqrt(dd); float3 l = d / max(dist, 1e-3);
        float att = pow(clamp(1.0 - pow(dist / r, 4.0), 0.0, 1.0), 2.0) / max(dd, 0.01) * 0.31831;   // three.js physical falloff
        float w = twoSided ? abs(dot(N, l)) * 0.7 + 0.3 : max(dot(N, l), 0.0);
        pl += albedo * lights[i].colI.rgb * lights[i].colI.a * w * att;
    }
    return diff + spec + ambient + env + tr + pl;
}

// ------------------------------------------------------------------ vertex: static, instanced and foliage meshes
vertex VOut vs_world(uint vid [[vertex_id]], uint iid [[instance_id]],
                     device const packed_float3* P [[buffer(0)]], device const packed_float3* N [[buffer(1)]],
                     device const float2* UV [[buffer(2)]], device const packed_float3* C [[buffer(3)]],
                     device const float4* AC [[buffer(4)]], device const float* LIT [[buffer(5)]],
                     device const float4x4* INST [[buffer(6)]], device const packed_float3* IC [[buffer(7)]],
                     constant FrameU& F [[buffer(10)]], constant ObjU2& O [[buffer(11)]]) {
    float3 p = float3(P[vid]), n = float3(N[vid]);
    if (O.attr.z > 0.5) {   // foliage wind (port of the web windCode)
        float4 ac = AC[vid]; float amp = O.flags.x, t = F.camPos.w, ph = ac.w * 6.2831;
        float sway = sin(t * 1.1 + ph + ac.x * 0.05) * 0.6 + sin(t * 1.9 + ph * 1.3 + ac.z * 0.06) * 0.4;
        float gust = F.wind.z * (0.55 + 0.45 * sin(t * 0.45 + ac.x * 0.013 + ac.z * 0.021));
        float3 disp = float3(F.wind.x, 0.0, F.wind.y) * (sway * 0.05 + gust * 0.16) * amp;
        disp.y += sin(t * 2.3 + ph * 2.0) * 0.02 * (0.5 + F.wind.z) * amp;
        disp += n * sin(t * 5.0 + ph * 5.0 + p.y * 3.0) * 0.035 * F.wind.z * amp;
        p += disp;
    }
    float4x4 M = O.model;
    if (O.flags.z > 0.5) M = M * INST[iid];
    float4 w = M * float4(p, 1.0);
    VOut o;
    o.wpos = w.xyz; o.nrm = normalize((M * float4(n, 0.0)).xyz);
    o.uv = O.attr.x > 0.5 ? UV[vid] : float2(0.0);
    o.col = O.attr.y > 0.5 ? float3(C[vid]) : float3(1.0);
    if (O.flags.w > 0.5) o.col *= float3(IC[iid]);
    o.lit = O.attr.w > 0.5 ? LIT[vid] : 0.0; o.h = p.y;
    o.pos = F.viewProj * w; o.cur = F.viewProjNJ * w; o.prev = F.prevViewProj * w;
    return o;
}

// ------------------------------------------------------------------ fragment: standard materials (+ foliage, windows, signs, lamps)
fragment GOut fs_world(VOut in [[stage_in]], bool front [[front_facing]],
                       constant FrameU& F [[buffer(10)]], constant MatU& M [[buffer(12)]], device const PointLight* lights [[buffer(13)]],
                       texture2d<float> map [[texture(0)]], texture2d<float> nmap [[texture(1)]], texture2d<float> emap [[texture(2)]],
                       depth2d<float> sm [[texture(9)]] RT_PARAMS) {
    float4 base = M.color;
    if (M.p1.x > 0.5) {
        float4 t = map.sample(sLin, in.uv);
        if (M.p2.z > 0.5) {   // foliage: keep thin cards solid in the distance
            float2 tsz = float2(map.get_width(), map.get_height());
            float2 dx = dfdx(in.uv * tsz), dy = dfdy(in.uv * tsz);
            float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
            t.a *= 1.0 + lod * 0.3;
        }
        base *= t;
    }
    if (M.p2.w > 4.5 && M.p2.w < 5.5) {   // car body: magenta vertices are the paint, tinted with this car's colour
        bool paint = in.col.g < 0.02 && in.col.r > 0.4 && in.col.b > 0.4;
        base.rgb = paint ? M.color.rgb * in.col.r : in.col;
    } else if (M.p1.w > 0.5) base.rgb *= in.col;
    if (M.p0.z > 0.0 && base.a < M.p0.z) discard_fragment();
    float3 N = normalize(in.nrm);
    if (!front && M.p2.z > 0.5) N = -N;
    if (M.p1.y > 0.5) {   // normal map with a derivative-based tangent frame
        float3 tn = nmap.sample(sLin, in.uv).xyz * 2.0 - 1.0; tn.xy *= M.p0.w;
        float3 dp1 = dfdx(in.wpos), dp2 = dfdy(in.wpos); float2 du1 = dfdx(in.uv), du2 = dfdy(in.uv);
        float3 T = dp1 * du2.y - dp2 * du1.y, B = dp2 * du1.x - dp1 * du2.x;
        float s = rsqrt(max(dot(T, T), dot(B, B)) + 1e-12);
        N = normalize(T * s * tn.x + B * s * tn.y + N * tn.z);
    }
    float3 col = lightSurface(base.rgb, N, in.wpos, M.p0.x, M.p0.y, M.p2.y, in.pos.xy, M.p2.z > 0.5, 0xFFu, F, lights, sm RT_ARGS);
    // emission: windows/signs/lamps by night, sakura glowing faintly under the lanterns
    float3 em = M.emissive.rgb * M.emissive.a;
    if (M.p1.z > 0.5) em *= emap.sample(sLin, in.uv).rgb;
    if (M.p2.x > 0.5) em *= in.col;
    if (M.p2.z > 0.5) em += base.rgb * F.misc.x * in.lit * (0.3 + 0.7 * (1.0 - smoothstep(4.0 + 1.5, 4.0 + 7.5, in.h)));
    col += em;
    col = applyFog(col, in.wpos, F);
    GOut o; o.color = float4(col, base.a); o.motion = motionVector(in.cur, in.prev);
    return o;
}

// ------------------------------------------------------------------ terrain splat (port of the web ground shader)
fragment GOut fs_ground(VOut in [[stage_in]], constant FrameU& F [[buffer(10)]], device const PointLight* lights [[buffer(13)]],
                        texture2d<float> zone [[texture(0)]], texture2d<float> detail [[texture(1)]], texture2d<float> noise [[texture(2)]],
                        texture2d<float> tAsph [[texture(3)]], texture2d<float> tPave [[texture(4)]], texture2d<float> tGrass [[texture(5)]],
                        texture2d<float> tDirt [[texture(6)]], texture2d<float> tSand [[texture(7)]], texture2d<float> tGravel [[texture(8)]],
                        depth2d<float> sm [[texture(9)]] RT_PARAMS) {
    float3 wp3 = in.wpos; float2 wp = wp3.xz;
    float2 zuv = (wp - float2(-320.0, -340.0)) / 640.0;
    float inZ = step(0.0, zuv.x) * step(zuv.x, 1.0) * step(0.0, zuv.y) * step(zuv.y, 1.0);
    float3 z3 = zone.sample(sClamp, zuv).rgb * inZ;
    float4 det = detail.sample(sClamp, zuv) * inZ;
    float3 cA = tAsph.sample(sLin, wp * 0.21).rgb, cP = tPave.sample(sLin, wp * 0.5).rgb, cG = tGrass.sample(sLin, wp * 0.17).rgb;
    float3 cD = tDirt.sample(sLin, wp * 0.19).rgb, cS = tSand.sample(sLin, wp * 0.13).rgb, cV = tGravel.sample(sLin, wp * 0.42).rgb;
    float mac = noise.sample(sLin, wp * 0.0037).r, mac2 = noise.sample(sLin, wp * 0.021).g;
    float beach = smoothstep(103.5, 105.5, wp3.z), shrine = smoothstep(15.0, 16.5, wp3.y) * (1.0 - beach);
    float3 bare = mix(mix(cD, cV, shrine), cS, beach);
    float wet = smoothstep(0.9, -0.2, wp3.y) * beach;
    bare *= 1.0 - 0.32 * wet;
    float sum = z3.r + z3.g + z3.b;
    float3 town = bare * max(0.0, 1.0 - sum) + cA * z3.r + cG * z3.g + cP * z3.b;
    float bed = (1.0 - beach) * (1.0 - step(0.9, wp3.y)) * (1.0 - step(9.0, abs(wp3.x - 80.0)));
    town = mix(town, cV * float3(0.5, 0.58, 0.52), bed);
    float3 Nn = normalize(in.nrm);
    float slope = 1.0 - clamp(Nn.y, 0.0, 1.0);
    float clump = smoothstep(0.35, 0.7, noise.sample(sLin, wp * 0.031).r);
    float3 forest = mix(float3(0.045, 0.085, 0.035), float3(0.11, 0.19, 0.06), clump);
    forest = mix(forest, float3(0.30, 0.42, 0.12), smoothstep(0.62, 0.72, noise.sample(sLin, wp * 0.017 + 0.31).g) * 0.7);
    forest = mix(forest, float3(0.80, 0.52, 0.60), smoothstep(0.70, 0.76, noise.sample(sLin, wp * 0.013 + 0.57).b) * 0.85);
    float3 rock = float3(0.24, 0.21, 0.18) * (0.75 + 0.5 * mac2);
    float3 hill = mix(forest, rock, smoothstep(0.5, 0.75, slope));
    float forestM = inZ > 0.5 ? det.b : smoothstep(7.0, 14.0, wp3.y);
    float3 col = inZ > 0.5 ? mix(town, hill, forestM) : mix(mix(cG * 0.9, cS, beach), hill, forestM);
    float pet = det.r, sp = noise.sample(sLin, wp * 1.9).a;
    float petal = smoothstep(0.62, 0.70, sp + pet * 0.45) * min(pet * 1.6, 1.0) * (1.0 - bed);
    col = mix(col, float3(0.96, 0.70, 0.78), petal * 0.92);
    col *= 0.86 + 0.28 * mac;
    float rough = mix(0.93, 0.78, z3.b) - wet * 0.45 - bed * 0.4;
    float3 c = lightSurface(col, Nn, wp3, rough, 0.0, 0.0, in.pos.xy, false, 0xFFu, F, lights, sm RT_ARGS);
    c = applyFog(c, wp3, F);
    GOut o; o.color = float4(c, 1.0); o.motion = motionVector(in.cur, in.prev);
    return o;
}

// ------------------------------------------------------------------ townspeople: limbs swing in the vertex shader (port of 12b_people)
struct PersonInst { float4x4 model; float4 anim; float4 colA; float4 colB; };   // anim: phase, amp, mode, t; cols packed RGB24 in floats
inline float3 pUnpack(float v) { v = floor(v + 0.5); return pow(float3(floor(v / 65536.0), fmod(floor(v / 256.0), 256.0), fmod(v, 256.0)) / 255.0, float3(2.2)); }
inline float3 pRotX(float3 p, float a) { float c = cos(a), s = sin(a); return float3(p.x, p.y * c - p.z * s, p.y * s + p.z * c); }
inline float3 pRotZ(float3 p, float a) { float c = cos(a), s = sin(a); return float3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
inline float2 pLimb(float part, float4 an) {
    float ph = an.x, amp = an.y, mode = an.z, t = an.w;
    if (part < 0.5) return float2(0.0);
    float s = sin(ph), leg = part < 2.5 ? 1.0 : 0.0, side = (part == 1.0 || part == 3.0) ? 1.0 : -1.0;
    float2 r = float2(0.0);
    if (leg > 0.5) r.x = s * side * 0.62 * amp; else r.x = -s * side * 0.48 * amp;
    if (mode > 0.5 && mode < 1.5 && part > 3.5) r = float2(-0.25 + sin(t * 9.0) * 0.12, -2.45 + sin(t * 11.0) * 0.28);
    else if (mode > 1.5 && mode < 2.5 && leg < 0.5) r = float2(-2.5 + sin(t * 6.0 + side) * 0.2, side * 0.25);
    else if (mode > 2.5 && mode < 3.5 && leg < 0.5) r = float2(-0.85, side * 0.15 + sin(t * 3.0) * 0.28);
    else if (mode > 3.5 && mode < 4.5 && leg > 0.5) r = float2(-1.52, side * 0.12);
    else if (mode > 3.5 && mode < 4.5) r = float2(-0.55 + side * 0.08, side * 0.12);
    else if (mode > 4.5 && mode < 5.5) r = leg > 0.5 ? float2(-1.05 + sin(ph + side * 1.5708) * 0.42, side * 0.05) : float2(-1.0, side * 0.18);
    else if (mode > 5.5 && mode < 6.5 && part > 3.5) r = float2(-1.35, -0.35);
    else if (mode > 6.5 && mode < 7.5) r = leg > 0.5 ? float2(-1.45, side * 0.06) : float2(-0.45, side * 0.1);
    return r;
}
vertex VOut vs_person(uint vid [[vertex_id]], uint iid [[instance_id]],
                      device const packed_float3* P [[buffer(0)]], device const packed_float3* N [[buffer(1)]],
                      device const float2* SP [[buffer(2)]], device const packed_float3* PV [[buffer(3)]],
                      device const PersonInst* I [[buffer(6)]], constant FrameU& F [[buffer(10)]]) {
    PersonInst pi = I[iid];
    float2 sp = SP[vid]; float3 p = float3(P[vid]), n = float3(N[vid]), pv = float3(PV[vid]);
    float2 lr = pLimb(sp.y, pi.anim);
    if (sp.y > 0.5) { p = pv + pRotZ(pRotX(p - pv, lr.x), lr.y); n = pRotZ(pRotX(n, lr.x), lr.y); }
    p.y += abs(sin(pi.anim.x)) * 0.03 * pi.anim.y * step(pi.anim.z, 0.5);
    float sl = sp.x;
    float3 c = sl < 0.5 ? pUnpack(pi.colA.x) : sl < 1.5 ? pUnpack(pi.colA.y) : sl < 2.5 ? pUnpack(pi.colA.z) : sl < 3.5 ? pUnpack(pi.colB.x) : sl < 4.5 ? pUnpack(pi.colB.y) : sl < 5.5 ? pUnpack(pi.colB.z)
             : sl < 6.5 ? float3(0.86) : sl < 7.5 ? float3(0.025, 0.02, 0.025) : sl < 8.5 ? float3(0.62, 0.05, 0.06) : float3(0.95, 0.72, 0.08);
    float4 w = pi.model * float4(p, 1.0);
    VOut o; o.wpos = w.xyz; o.nrm = normalize((pi.model * float4(n, 0.0)).xyz); o.uv = float2(0.0); o.col = c; o.lit = 0.0; o.h = 0.0;
    o.pos = F.viewProj * w; o.cur = F.viewProjNJ * w; o.prev = F.prevViewProj * w;
    return o;
}
// ------------------------------------------------------------------ manga people: toon shading, face atlas, ink outlines
struct CharInst { float4x4 model; float4 anim; float4 colA; float4 colB; float4 face; };   // face: eye style, mouth, extra, seed (+2 while talking)
struct CVOut {
    float4 pos [[position]];
    float3 wpos; float3 nrm; float2 uv; float3 col; float fw; float hair; float occ; float4 sel; float4 cur; float4 prev;
};
inline float3 charSlot(float sl, CharInst ci) {
    int s = int(sl + 0.5);
    switch (s) {
        case 0: return pUnpack(ci.colA.x);
        case 1: return pUnpack(ci.colA.y);
        case 2: return pUnpack(ci.colA.z);
        case 3: return pUnpack(ci.colB.x);
        case 4: return pUnpack(ci.colB.y);
        case 5: return pUnpack(ci.colB.z);
        case 6: return float3(0.81, 0.797, 0.766);    // white
        case 7: return float3(0.0126, 0.0066, 0.0078); // ink
        case 8: return float3(0.536, 0.0153, 0.021);   // red
        case 9: return float3(0.694, 0.41, 0.041);     // gold
        case 10: return float3(0.0126, 0.0171, 0.0584);// navy
        case 11: return float3(0.148, 0.066, 0.028);   // wood
        case 12: return float3(0.33, 0.33, 0.35);      // grey
        case 13: return float3(0.9, 0.4, 0.536);       // pink
        default: return float3(0.019, 0.022, 0.055);   // socks
    }
}
vertex CVOut vs_char(uint vid [[vertex_id]], uint iid [[instance_id]],
                     device const packed_float3* P [[buffer(0)]], device const packed_float3* N [[buffer(1)]],
                     device const float2* SP [[buffer(2)]], device const packed_float3* PV [[buffer(3)]],
                     device const float2* UV [[buffer(4)]], device const float2* FO [[buffer(5)]],
                     device const CharInst* I [[buffer(6)]], constant FrameU& F [[buffer(10)]], constant float4& CO [[buffer(11)]]) {
    CharInst ci = I[iid];
    float2 sp = SP[vid]; float3 p = float3(P[vid]), n = float3(N[vid]), pv = float3(PV[vid]);
    float fl = FO[vid].x, lnz = n.z;
    float2 lr = pLimb(sp.y, ci.anim);
    // standing still: a little breathing in the arms and shoulders
    float still = (1.0 - saturate(ci.anim.y)) * step(ci.anim.z, 0.5);
    if (sp.y > 2.5) lr.x += sin(ci.anim.w * 1.3 + sp.y * 1.7) * 0.03 * still;
    if (sp.y > 0.5) { p = pv + pRotZ(pRotX(p - pv, lr.x), lr.y); n = pRotZ(pRotX(n, lr.x), lr.y); }
    p.y += abs(sin(ci.anim.x)) * 0.03 * ci.anim.y * step(ci.anim.z, 0.5);
    p.y += sin(ci.anim.w * 1.6) * 0.0035 * still * smoothstep(0.9, 1.3, p.y);
    CVOut o;
    if (CO.x > 0.0) {
        if (fl > 1.5) {   // too thin to carry an outline: drop the triangle
            o.pos = float4(0.0, 0.0, -2.0, 1.0); o.wpos = 0.0; o.nrm = float3(0, 1, 0); o.uv = 0.0; o.col = 0.0; o.fw = 0.0; o.hair = 0.0; o.occ = 1.0; o.sel = 0.0; o.cur = o.pos; o.prev = o.pos;
            return o;
        }
        float3 origin = (ci.model * float4(0.0, 1.2, 0.0, 1.0)).xyz;
        float d = length(F.camPos.xyz - origin);
        float hairK = abs(sp.x - 1.0) < 0.5 ? 0.75 : 1.0;
        p += n * clamp(d * CO.x, 0.0032, 0.05) * hairK;
    }
    float4 w = ci.model * float4(p, 1.0);
    o.wpos = w.xyz; o.nrm = normalize((ci.model * float4(n, 0.0)).xyz);
    o.uv = UV[vid];
    o.col = charSlot(sp.x, ci);
    o.fw = (fl > 0.5 && fl < 1.5) ? smoothstep(0.25, 0.55, lnz) : 0.0;
    o.hair = abs(sp.x - 1.0) < 0.5 ? 1.0 : 0.0;
    o.occ = FO[vid].y;
    // blinking and talking
    float t = ci.anim.w, seed = fract(ci.face.w);
    bool closed = fract(t / 3.7 + seed * 3.1) < 0.035;
    float mouth = ci.face.y;
    if (ci.face.w >= 2.0 && fract(t * 4.3) < 0.5) mouth = 1.0;
    o.sel = float4(ci.face.x, mouth, ci.face.z, closed ? 1.0 : 0.0);
    o.pos = F.viewProj * w; o.cur = F.viewProjNJ * w; o.prev = F.prevViewProj * w;
    return o;
}
fragment GOut fs_char(CVOut in [[stage_in]], constant FrameU& F [[buffer(10)]], device const PointLight* lights [[buffer(13)]],
                      texture2d<float> faces [[texture(0)]], depth2d<float> sm [[texture(9)]] RT_PARAMS) {
    float3 alb = in.col;
    if (in.fw > 0.001 && all(in.uv > 0.0) && all(in.uv < 1.0)) {
        constexpr sampler sF(filter::linear, mip_filter::linear, address::clamp_to_edge);
        float2 uv = in.uv;
        float4 ex = faces.sample(sF, float2((in.sel.z + uv.x) / 8.0, (3.0 + uv.y) / 4.0));
        alb = mix(alb, ex.rgb, ex.a * in.fw);
        float4 mo = faces.sample(sF, float2((in.sel.y + uv.x) / 8.0, (2.0 + uv.y) / 4.0));
        alb = mix(alb, mo.rgb, mo.a * in.fw);
        float4 ey = faces.sample(sF, float2((in.sel.x + uv.x) / 8.0, (in.sel.w + uv.y) / 4.0));
        alb = mix(alb, ey.rgb, ey.a * in.fw);
    }
    float3 N = normalize(in.nrm), V = normalize(F.camPos.xyz - in.wpos), L = F.lightDir.xyz;
    float nl = dot(N, L), sh = 1.0;
    if (F.lightDir.w > 0.0005 && nl > -0.05) {
#ifndef SAKURA_NO_RT
        if (F.flags.x > 0.5) sh = rtVisibility(in.wpos + N * 0.04 + L * 0.03, L, 900.0, 0xFBu RT_ARGS);
        else
#endif
        if (F.flags.z > 0.5) sh = shadowMapPCF(in.wpos, N, F, sm);
    }
    // two tones with a crisp terminator; faces stay light (anime faces carry no hard shading)
    float lit = smoothstep(0.0, 0.09, nl) * sh;
    // faces: a soft half-tone instead of a hard terminator
    float faceLit = (0.62 + 0.38 * smoothstep(-0.45, 0.55, nl)) * mix(0.6, 1.0, sh);
    lit = mix(lit, faceLit, saturate(in.fw * 1.6));
    float3 key = F.lightCol.rgb;
    float hemiT = N.y * 0.5 + 0.5;
    float3 amb = mix(F.ground.rgb * 0.9 + F.amb.rgb * 0.22, F.amb.rgb * 0.78 + F.zen.rgb * 0.22, hemiT);
    float3 shadeTone = amb * 1.2 + key * 0.16;
    float3 litTone = amb * 0.9 + key * 0.95;
    float3 c = alb * mix(shadeTone, litTone, lit) * mix(0.6, 1.0, in.occ);
    if (in.hair > 0.5) {   // the glossy ring on anime hair
        float b = dot(N, normalize(V + float3(0.0, 1.4, 0.0)));
        c += (key * 0.7 + amb * 0.3) * alb * 0.6 * smoothstep(0.8, 0.86, b) * (1.0 - smoothstep(0.9, 0.97, b)) * max(sh, 0.3);
    }
    float rim = pow(1.0 - saturate(dot(N, V)), 3.0) * smoothstep(-0.3, 0.3, nl + 0.2);
    c += (key * 0.22 + amb * 0.12) * rim;
    int nLights = int(F.lightInfo.x);
    for (int i = 0; i < nLights; i++) {
        float3 d = lights[i].posR.xyz - in.wpos; float r = lights[i].posR.w, dd = dot(d, d);
        if (dd > r * r) continue;
        float dist = sqrt(dd); float3 l = d / max(dist, 1e-3);
        float att = pow(clamp(1.0 - pow(dist / r, 4.0), 0.0, 1.0), 2.0) / max(dd, 0.01) * 0.31831;
        float w = smoothstep(-0.1, 0.15, dot(N, l)) * 0.8 + 0.2;
        c += alb * lights[i].colI.rgb * lights[i].colI.a * w * att;
    }
    c = applyFog(c, in.wpos, F);
    GOut o; o.color = float4(c, 1.0); o.motion = motionVector(in.cur, in.prev);
    return o;
}
fragment GOut fs_char_line(CVOut in [[stage_in]], constant FrameU& F [[buffer(10)]]) {
    float3 c = in.col * 0.07 + float3(0.008, 0.005, 0.006);
    c = applyFog(c, in.wpos, F);
    GOut o; o.color = float4(c, 1.0); o.motion = motionVector(in.cur, in.prev);
    return o;
}

// vertex-coloured, lit (people, cars, birds, bikes…)
fragment GOut fs_flat(VOut in [[stage_in]], constant FrameU& F [[buffer(10)]], constant MatU& M [[buffer(12)]], device const PointLight* lights [[buffer(13)]],
                      depth2d<float> sm [[texture(9)]] RT_PARAMS) {
    float3 albedo = in.col * M.color.rgb;
    uint mask = M.p2.w > 9.5 ? 0xFBu : 0xFFu;   // people do not shadow themselves (their ray-tracing proxy is the rest pose)
    float3 c = lightSurface(albedo, normalize(in.nrm), in.wpos, M.p0.x, M.p0.y, 0.0, in.pos.xy, true, mask, F, lights, sm RT_ARGS);
    c += M.emissive.rgb * M.emissive.a;
    c = applyFog(c, in.wpos, F);
    GOut o; o.color = float4(c, 1.0); o.motion = motionVector(in.cur, in.prev);
    return o;
}

// ------------------------------------------------------------------ shadow map (fallback when the GPU cannot ray trace)
struct SOut { float4 pos [[position]]; float2 uv; };
vertex SOut vs_shadow(uint vid [[vertex_id]], uint iid [[instance_id]], device const packed_float3* P [[buffer(0)]], device const float2* UV [[buffer(2)]],
                      device const float4x4* INST [[buffer(6)]], constant FrameU& F [[buffer(10)]], constant ObjU2& O [[buffer(11)]]) {
    float4x4 M = O.model; if (O.flags.z > 0.5) M = M * INST[iid];
    SOut o; o.pos = F.shadowVP * (M * float4(float3(P[vid]), 1.0)); o.uv = O.attr.x > 0.5 ? UV[vid] : float2(0.0);
    return o;
}
fragment void fs_shadow_alpha(SOut in [[stage_in]], texture2d<float> map [[texture(0)]]) { if (map.sample(sLin, in.uv).a < 0.5) discard_fragment(); }

// power lines: thin and dark, only fogged
fragment GOut fs_line(VOut in [[stage_in]], constant FrameU& F [[buffer(10)]], constant MatU& M [[buffer(12)]]) {
    float3 c = M.color.rgb * (F.amb.rgb * 0.6 + F.lightCol.rgb * 0.15);
    c = applyFog(c, in.wpos, F);
    GOut o; o.color = float4(c, 1.0); o.motion = motionVector(in.cur, in.prev); return o;
}

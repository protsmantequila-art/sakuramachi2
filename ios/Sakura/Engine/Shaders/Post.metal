// Post: bloom, crepuscular rays, tone mapping (Khronos PBR Neutral, as the web version), then the web version's
// anime grade in sRGB space: chromatic aberration, lens flare, saturation/contrast, tinted shadows and highlights,
// vignette and grain.
#include "Common.h"

constexpr sampler sP(filter::linear, address::clamp_to_edge);
constexpr sampler sPN(filter::nearest, address::clamp_to_edge);

struct PostU {
    float4 sun;      // xy sun position in uv, z on-screen factor (edge and elevation), w ray strength
    float4 p;        // x exposure, y bloom strength, z bloom threshold, w aspect
    float4 grade;    // x saturation, y contrast, z vignette, w time
    float4 texel;    // xy 1/size of the source, z grain, w fade to black
    float4 sunCol;   // rgb sun colour for rays and flare, w flare strength
    float4 tint;     // rgb highlight tint, w night
    float4 fx;       // x sharpening
};
struct PVOut { float4 pos [[position]]; float2 uv; };
vertex PVOut vs_post(uint vid [[vertex_id]]) {
    float2 p = float2((vid << 1) & 2, vid & 2);
    PVOut o; o.pos = float4(p * 2.0 - 1.0, 0.0, 1.0); o.uv = float2(p.x, 1.0 - p.y); return o;
}
inline float luma(float3 c) { return dot(c, float3(0.2126, 0.7152, 0.0722)); }
inline float3 linearToSrgb(float3 c) { c = max(c, 0.0); return select(1.055 * pow(c, 1.0 / 2.4) - 0.055, c * 12.92, c <= 0.0031308); }

// bright pass + first 2x downsample (13-tap)
fragment float4 fs_bright(PVOut in [[stage_in]], texture2d<float> src [[texture(0)]], constant PostU& U [[buffer(0)]]) {
    float2 t = U.texel.xy, uv = in.uv;
    float3 a = src.sample(sP, uv + t * float2(-2, -2)).rgb, b = src.sample(sP, uv + t * float2(0, -2)).rgb, c = src.sample(sP, uv + t * float2(2, -2)).rgb;
    float3 d = src.sample(sP, uv + t * float2(-2, 0)).rgb, e = src.sample(sP, uv).rgb, f = src.sample(sP, uv + t * float2(2, 0)).rgb;
    float3 g = src.sample(sP, uv + t * float2(-2, 2)).rgb, h = src.sample(sP, uv + t * float2(0, 2)).rgb, i = src.sample(sP, uv + t * float2(2, 2)).rgb;
    float3 j = src.sample(sP, uv + t * float2(-1, -1)).rgb, k = src.sample(sP, uv + t * float2(1, -1)).rgb, l = src.sample(sP, uv + t * float2(-1, 1)).rgb, m = src.sample(sP, uv + t * float2(1, 1)).rgb;
    float3 c0 = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
    if (any(isnan(c0)) || any(isinf(c0))) c0 = float3(0.0);
    c0 = clamp(c0 * U.p.x, 0.0, 40.0);
    float br = luma(c0), knee = U.p.z * 0.5;
    float soft = clamp(br - U.p.z + knee, 0.0, 2.0 * knee); soft = soft * soft / (4.0 * knee + 1e-4);
    float w = max(soft, br - U.p.z) / max(br, 1e-4);
    return float4(c0 * w, 1.0);
}
fragment float4 fs_down(PVOut in [[stage_in]], texture2d<float> src [[texture(0)]], constant PostU& U [[buffer(0)]]) {
    float2 t = U.texel.xy, uv = in.uv;
    float3 c = src.sample(sP, uv).rgb * 0.25;
    c += (src.sample(sP, uv + t * float2(-1, -1)).rgb + src.sample(sP, uv + t * float2(1, -1)).rgb + src.sample(sP, uv + t * float2(-1, 1)).rgb + src.sample(sP, uv + t * float2(1, 1)).rgb) * 0.1875;
    return float4(c, 1.0);
}
// tent upsample, blended additively onto the next larger level
fragment float4 fs_up(PVOut in [[stage_in]], texture2d<float> src [[texture(0)]], constant PostU& U [[buffer(0)]]) {
    float2 t = U.texel.xy, uv = in.uv;
    float3 c = src.sample(sP, uv).rgb * 4.0;
    c += (src.sample(sP, uv + float2(-t.x, 0)).rgb + src.sample(sP, uv + float2(t.x, 0)).rgb + src.sample(sP, uv + float2(0, -t.y)).rgb + src.sample(sP, uv + float2(0, t.y)).rgb) * 2.0;
    c += src.sample(sP, uv + t * float2(-1, -1)).rgb + src.sample(sP, uv + t * float2(1, -1)).rgb + src.sample(sP, uv + t * float2(-1, 1)).rgb + src.sample(sP, uv + t * float2(1, 1)).rgb;
    return float4(c / 16.0 * 0.8, 1.0);
}
// how much of the sun disc is open sky (depth == far), smoothed over frames by blending into a 1x1 target
fragment float4 fs_sunvis(PVOut in [[stage_in]], depth2d<float> depth [[texture(0)]], constant PostU& U [[buffer(0)]]) {
    float2 s = U.sun.xy; float v = 0.0;
    for (int i = 0; i < 16; i++) {
        float a = float(i) * 2.39996, r = 0.012 * sqrt(float(i) / 16.0);
        float2 p = s + float2(cos(a) * r / U.p.w, sin(a) * r);
        v += (all(p > 0.0) && all(p < 1.0) && depth.sample(sPN, p) <= 0.0000001) ? 1.0 : 0.0;
    }
    return float4(float3(v / 16.0 * U.sun.z), 0.18);
}
// crepuscular rays: march from each pixel toward the sun over the sky mask
fragment float4 fs_rays(PVOut in [[stage_in]], depth2d<float> depth [[texture(0)]], texture2d<float> vis [[texture(1)]], constant PostU& U [[buffer(0)]]) {
    float sv = vis.sample(sP, float2(0.5)).r;
    if (sv <= 0.001) return float4(0.0);
    float2 uv = in.uv, dir = (U.sun.xy - uv) / 32.0;
    float acc = 0.0, decay = 1.0;
    for (int i = 0; i < 32; i++) {
        uv += dir;
        if (any(uv < 0.0) || any(uv > 1.0)) break;
        float sky = depth.sample(sPN, uv) <= 0.0000001 ? 1.0 : 0.0;
        float2 dd = (uv - U.sun.xy) * float2(U.p.w, 1.0);
        acc += sky * decay * exp(-dot(dd, dd) * 5.0);
        decay *= 0.965;
    }
    float2 q0 = (in.uv - U.sun.xy) * float2(U.p.w, 1.0);
    return float4(U.sunCol.rgb * acc / 32.0 * U.sun.w * sv * (0.45 + exp(-length(q0) * 2.0)), 1.0);
}
inline float3 neutralTonemap(float3 c) {
    const float start = 0.8 - 0.04, desat = 0.15;
    float x = min(c.r, min(c.g, c.b)), offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
    c -= offset;
    float peak = max(c.r, max(c.g, c.b));
    if (peak < start) return c;
    float d = 1.0 - start, newPeak = 1.0 - d * d / (peak + d - start);
    c *= newPeak / peak;
    float g = 1.0 - 1.0 / (desat * (peak - newPeak) + 1.0);
    return mix(c, float3(newPeak), g);
}
inline float hexd(float2 p) { p = abs(p); return max(p.x * 0.866 + p.y * 0.5, p.y); }
fragment float4 fs_final(PVOut in [[stage_in]], texture2d<float> src [[texture(0)]], texture2d<float> bloom [[texture(1)]], texture2d<float> rays [[texture(2)]],
                         texture2d<float> vis [[texture(3)]], constant PostU& U [[buffer(0)]]) {
    float2 uv = in.uv, dc = uv - 0.5;
    float r2 = dot(dc, dc);
    float2 ca = dc * r2 * 0.014;
    float3 c = float3(src.sample(sP, uv - ca).r, src.sample(sP, uv).g, src.sample(sP, uv + ca).b) * U.p.x;
    if (any(isnan(c))) c = float3(0.0);
    // sharpening after the upscale: unsharp mask with a clamp against halos
    if (U.fx.x > 0.001) {
        float2 t = U.texel.xy;
        float3 nb = (src.sample(sP, uv + float2(t.x, 0)).rgb + src.sample(sP, uv - float2(t.x, 0)).rgb + src.sample(sP, uv + float2(0, t.y)).rgb + src.sample(sP, uv - float2(0, t.y)).rgb) * 0.25 * U.p.x;
        float3 d = c - nb;
        float lim = 0.18 * luma(c) + 0.015;
        c = max(c + clamp(d, -lim, lim) * U.fx.x * 1.6, float3(0.0));
    }
    c += bloom.sample(sP, uv).rgb * U.p.y;
    c = neutralTonemap(max(c, float3(0.0)));
    c = linearToSrgb(c);
    c += rays.sample(sP, uv).rgb;
    // lens flare ghosts, streak, halo and veiling glare
    float sv = vis.sample(sP, float2(0.5)).r;
    if (sv > 0.001) {
        float2 sp = U.sun.xy, axis = float2(0.5) - sp; float3 fl = 0.0;
        for (int k = 0; k < 5; k++) {
            float cc = k == 0 ? 0.55 : k == 1 ? 0.9 : k == 2 ? 1.3 : k == 3 ? 1.62 : 2.05;
            float s = k == 0 ? 0.035 : k == 1 ? 0.06 : k == 2 ? 0.025 : k == 3 ? 0.09 : 0.05;
            float3 tn = k == 0 ? float3(1.0, 0.55, 0.35) : k == 1 ? float3(0.45, 0.85, 0.6) : k == 2 ? float3(0.6, 0.6, 1.0) : k == 3 ? float3(1.0, 0.75, 0.5) : float3(0.5, 0.7, 1.0);
            float2 g = uv - (sp + axis * cc); g.x *= U.p.w;
            float dd = k == 3 ? hexd(g) : length(g);
            fl += tn * smoothstep(s, s * 0.6, dd) * 0.05;
        }
        float2 q = uv - sp; q.x *= U.p.w;
        float streak = exp(-abs(q.y) * 140.0) * exp(-abs(q.x) * 2.2) * 0.22;
        float halo = smoothstep(0.03, 0.0, abs(length(q) - 0.32)) * 0.035;
        float leak = exp(-length(q) * 1.6) * 0.08;
        c += (fl + U.sunCol.rgb * (streak + halo + leak)) * sv * U.sunCol.w;
    }
    // grade (as the web version, in sRGB)
    float L = luma(c);
    c = mix(float3(L), c, U.grade.x);
    c = (c - 0.5) * U.grade.y + 0.5;
    c += float3(0.16, 0.18, 0.42) * (1.0 - smoothstep(0.0, 0.5, L)) * 0.07;
    c *= mix(float3(1.0), U.tint.rgb, smoothstep(0.45, 1.0, L));
    c *= 1.0 - U.grade.z * smoothstep(0.08, 0.5, r2);
    float n = fract(sin(dot(uv * 961.3 + fract(U.grade.w * 7.3), float2(12.9898, 78.233))) * 43758.5453) - 0.5;
    c += n * U.texel.z;
    c = mix(c, float3(0.0), U.texel.w);
    return float4(clamp(c, 0.0, 1.0), 1.0);
}
// simple copy (used when there is no upscaler, to resolve into the post input)
fragment float4 fs_copy(PVOut in [[stage_in]], texture2d<float> src [[texture(0)]]) { return src.sample(sP, in.uv); }

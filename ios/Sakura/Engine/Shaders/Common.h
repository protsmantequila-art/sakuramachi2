// Shared definitions for the Sakuramachi renderer (MSL side). Swift mirrors these layouts in Engine/GPUTypes.swift.
#pragma once
#include <metal_stdlib>
using namespace metal;

struct FrameU {
    float4x4 viewProj;       // jittered
    float4x4 viewProjNJ;     // no jitter
    float4x4 prevViewProj;   // previous frame, no jitter
    float4x4 invViewProj;    // inverse of the unjittered view-projection
    float4x4 shadowVP;       // fallback shadow map
    float4 camPos;           // xyz, w = time
    float4 lightDir;         // key light (sun or moon) direction, w = intensity
    float4 lightCol;         // rgb = colour * intensity, w = night
    float4 sunDir;           // true sun direction (sky), w = lightsOn
    float4 moonDir;          // w = cloud cover
    float4 zen;              // sky palette
    float4 hor;
    float4 horS;
    float4 sunC;             // sky sun colour, w = env intensity
    float4 cloudL;
    float4 cloudS;
    float4 ground;
    float4 amb;              // ambient (palette 10), w = exposure
    float4 fog;              // rgb, w = density
    float4 wind;             // x, z direction, strength, gust
    float4 misc;             // x lightUp (foliage glow), y lightsOn, z windowGlow, w lampGlow
    float4 viewport;         // w, h, 1/w, 1/h (render resolution)
    float4 flags;            // x ray-traced shadows, y RT AO, z shadow map, w frame index
    float4 jitter;           // xy pixel jitter this frame
    float4 lightInfo;        // x = point light count, y = sign glow, z = lantern glow, w = fuji h
    float4 fuji;             // x, z, h, r
};

struct ObjU {
    float4x4 model;
    float4 flags;            // x foliage wind amp, y glowBase, z instanced, w unused
};

struct MatU {
    float4 color;            // rgb base colour, a opacity
    float4 emissive;         // rgb emissive colour, a intensity
    float4 p0;               // roughness, metalness, alphaTest, normalScale
    float4 p1;               // hasMap, hasNormalMap, hasEmissiveMap, vertexColors
    float4 p2;               // lampEmissive (emissive × vertex colour), translucency, isFoliage, kind (0 std, 1 window, 2 sign, 3 lamp, 4 lantern)
};

struct PointLight { float4 posR; float4 colI; };

struct VOut {
    float4 pos [[position]];
    float3 wpos;
    float3 nrm;
    float2 uv;
    float3 col;
    float4 cur;              // unjittered clip position (for motion vectors)
    float4 prev;
    float lit;
    float h;
};

struct GOut {                // main pass targets
    float4 color [[color(0)]];
    float2 motion [[color(1)]];
};

inline float3 srgbToLinear(float3 c) { return select(pow((c + 0.055) / 1.055, 2.4), c / 12.92, c <= 0.04045); }
inline float hash12(float2 p) { float3 p3 = fract(float3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
inline float animeNL(float x) { return mix(smoothstep(0.0, 0.32, x), x, 0.38); }

inline float2 motionVector(float4 cur, float4 prev) {
    float2 a = cur.xy / cur.w, b = prev.xy / prev.w;
    // uv space, y down; MetalFX wants (previous - current), scaled to pixels on the Swift side
    return float2(b.x - a.x, -(b.y - a.y)) * 0.5;
}

inline float3 applyFog(float3 col, float3 wpos, constant FrameU& F) {
    float d = length(wpos - F.camPos.xyz);
    float f = 1.0 - exp(-F.fog.w * F.fog.w * d * d);
    return mix(col, F.fog.rgb, clamp(f, 0.0, 1.0));
}

// GGX specular, kept modest: the look is anime, not chrome
inline float ggx(float3 N, float3 V, float3 L, float rough) {
    float3 Hh = normalize(V + L); float a = max(rough * rough, 0.02), a2 = a * a;
    float nh = max(dot(N, Hh), 0.0), d = nh * nh * (a2 - 1.0) + 1.0;
    float D = a2 / (3.14159 * d * d);
    float nv = max(dot(N, V), 0.05), nl = max(dot(N, L), 0.0), k = (rough + 1.0) * (rough + 1.0) / 8.0;
    float G = (nv / (nv * (1.0 - k) + k)) * (nl / (nl * (1.0 - k) + k));
    return D * G / (4.0 * nv + 1e-3);
}

// sky colour in a direction (cheap version for reflections and ambient)
inline float3 skyColor(float3 d, constant FrameU& F) {
    float yy = max(d.y, 0.0);
    float2 dh = normalize(d.xz + float2(1e-5)), sh = normalize(F.sunDir.xz + float2(1e-5));
    float sideK = pow(clamp(dot(dh, sh) * 0.5 + 0.5, 0.0, 1.0), 2.5);
    float3 hor = mix(F.hor.rgb, F.horS.rgb, sideK);
    float3 col = mix(hor, F.zen.rgb, pow(yy, 0.45));
    if (d.y < 0.0) col = mix(hor, F.ground.rgb, smoothstep(0.0, -0.25, d.y));
    return col;
}

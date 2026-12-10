import simd
import Metal

// Swift mirrors of the structs in Shaders/Common.h, World.metal and Post.metal. Only 16-byte members, so the layouts match.
struct FrameU {
    var viewProj = matrix_identity_float4x4
    var viewProjNJ = matrix_identity_float4x4
    var prevViewProj = matrix_identity_float4x4
    var invViewProj = matrix_identity_float4x4
    var shadowVP = matrix_identity_float4x4
    var camPos = SIMD4<Float>(0, 0, 0, 0)
    var lightDir = SIMD4<Float>(0, 1, 0, 0)
    var lightCol = SIMD4<Float>(1, 1, 1, 0)
    var sunDir = SIMD4<Float>(0, 1, 0, 0)
    var moonDir = SIMD4<Float>(0, -1, 0, 0)
    var zen = SIMD4<Float>(repeating: 0)
    var hor = SIMD4<Float>(repeating: 0)
    var horS = SIMD4<Float>(repeating: 0)
    var sunC = SIMD4<Float>(repeating: 0)
    var cloudL = SIMD4<Float>(repeating: 0)
    var cloudS = SIMD4<Float>(repeating: 0)
    var ground = SIMD4<Float>(repeating: 0)
    var amb = SIMD4<Float>(repeating: 0)
    var fog = SIMD4<Float>(repeating: 0)
    var wind = SIMD4<Float>(0.8, 0.6, 0.5, 0)
    var misc = SIMD4<Float>(repeating: 0)
    var viewport = SIMD4<Float>(repeating: 1)
    var flags = SIMD4<Float>(repeating: 0)
    var jitter = SIMD4<Float>(repeating: 0)
    var lightInfo = SIMD4<Float>(repeating: 0)
    var fuji = SIMD4<Float>(repeating: 0)
}
struct ObjU {
    var model = matrix_identity_float4x4
    var flags = SIMD4<Float>(repeating: 0)   // foliage amp, glowBase, instanced, -
    var attr = SIMD4<Float>(repeating: 0)    // hasUV, hasColor, hasAC, hasLit
}
struct MatU {
    var color = SIMD4<Float>(1, 1, 1, 1)
    var emissive = SIMD4<Float>(0, 0, 0, 0)
    var p0 = SIMD4<Float>(0.8, 0, 0, 1)      // roughness, metalness, alphaTest, normalScale
    var p1 = SIMD4<Float>(0, 0, 0, 0)        // hasMap, hasNormalMap, hasEmissiveMap, vertexColors
    var p2 = SIMD4<Float>(0, 0, 0, 0)        // lampEmissive, translucency, foliage, kind
}
struct PointLightGPU { var posR: SIMD4<Float>; var colI: SIMD4<Float> }
struct PersonInst { var model: float4x4; var anim: SIMD4<Float>; var colA: SIMD4<Float>; var colB: SIMD4<Float> }
struct CharInst { var model: float4x4; var anim: SIMD4<Float>; var colA: SIMD4<Float>; var colB: SIMD4<Float>; var face: SIMD4<Float> }
struct PostU {
    var sun = SIMD4<Float>(repeating: 0)              // uv, on-screen factor, ray strength
    var p = SIMD4<Float>(1, 0.42, 0.92, 1)            // exposure, bloom strength, threshold, aspect
    var grade = SIMD4<Float>(1.12, 1.05, 0.32, 0)     // saturation, contrast, vignette, time
    var texel = SIMD4<Float>(0, 0, 0.022, 0)          // texel xy, grain, fade
    var sunCol = SIMD4<Float>(1, 0.9, 0.7, 1)         // sun colour, flare strength
    var tint = SIMD4<Float>(1, 0.96, 0.9, 0)          // highlight tint, night
    var fx = SIMD4<Float>(0.5, 0, 0, 0)               // sharpening
}
struct DetailU {
    var player = SIMD4<Float>(0, 0, 0, 52)
    var zone = SIMD4<Float>(-320, -340, 640, 640)
    var petal = SIMD4<Float>(64, 16, 0, 0)
    var sunW = SIMD4<Float>(0, 1, 0, 0)
    var sunC = SIMD4<Float>(1, 1, 1, 0)
    var amb = SIMD4<Float>(0.3, 0.3, 0.3, 0)
}

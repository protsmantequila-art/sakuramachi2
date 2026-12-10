import simd
import Foundation

let TAU: Float = .pi * 2
@inline(__always) func clampf(_ x: Float, _ a: Float, _ b: Float) -> Float { min(max(x, a), b) }
@inline(__always) func lerpf(_ a: Float, _ b: Float, _ t: Float) -> Float { a + (b - a) * t }
@inline(__always) func smoothstepf(_ a: Float, _ b: Float, _ x: Float) -> Float { let t = clampf((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
@inline(__always) func wrapAngle(_ a: Float) -> Float { atan2f(sinf(a), cosf(a)) }

/// Deterministic random numbers (mulberry32, the same generator the web version uses).
struct Rng {
    var s: UInt32
    init(_ seed: UInt32) { s = seed }
    mutating func next() -> Float {
        s = s &+ 0x6D2B79F5
        var t = s
        t = (t ^ (t >> 15)) &* (t | 1)
        t ^= t &+ ((t ^ (t >> 7)) &* (t | 61))
        return Float((t ^ (t >> 14)) >> 8) / 16777216.0
    }
    mutating func range(_ a: Float, _ b: Float) -> Float { a + (b - a) * next() }
    mutating func chance(_ p: Float) -> Bool { next() < p }
    mutating func pick<T>(_ a: [T]) -> T { a[min(a.count - 1, Int(next() * Float(a.count)))] }
}

extension float4x4 {
    /// Right-handed perspective with reversed depth and an infinite far plane (depth 1 at near, 0 at infinity).
    static func perspectiveReversedZ(fovY: Float, aspect: Float, near: Float) -> float4x4 {
        let f = 1 / tanf(fovY / 2)
        return float4x4(columns: (SIMD4(f / aspect, 0, 0, 0), SIMD4(0, f, 0, 0), SIMD4(0, 0, 0, -1), SIMD4(0, 0, near, 0)))
    }
    /// Orthographic projection to Metal's [0,1] depth (for the fallback shadow map).
    static func ortho(left: Float, right: Float, bottom: Float, top: Float, near: Float, far: Float) -> float4x4 {
        let rl = right - left, tb = top - bottom, fn = far - near
        return float4x4(columns: (SIMD4(2 / rl, 0, 0, 0), SIMD4(0, 2 / tb, 0, 0), SIMD4(0, 0, -1 / fn, 0), SIMD4(-(right + left) / rl, -(top + bottom) / tb, -near / fn, 1)))
    }
    static func lookAt(eye: SIMD3<Float>, target: SIMD3<Float>, up: SIMD3<Float>) -> float4x4 {
        let z = simd_normalize(eye - target), x = simd_normalize(simd_cross(up, z)), y = simd_cross(z, x)
        return float4x4(columns: (SIMD4(x.x, y.x, z.x, 0), SIMD4(x.y, y.y, z.y, 0), SIMD4(x.z, y.z, z.z, 0), SIMD4(-simd_dot(x, eye), -simd_dot(y, eye), -simd_dot(z, eye), 1)))
    }
    static func translation(_ t: SIMD3<Float>) -> float4x4 { var m = matrix_identity_float4x4; m.columns.3 = SIMD4(t.x, t.y, t.z, 1); return m }
    static func rotationY(_ a: Float) -> float4x4 { let c = cosf(a), s = sinf(a); return float4x4(columns: (SIMD4(c, 0, -s, 0), SIMD4(0, 1, 0, 0), SIMD4(s, 0, c, 0), SIMD4(0, 0, 0, 1))) }
    static func rotationX(_ a: Float) -> float4x4 { let c = cosf(a), s = sinf(a); return float4x4(columns: (SIMD4(1, 0, 0, 0), SIMD4(0, c, s, 0), SIMD4(0, -s, c, 0), SIMD4(0, 0, 0, 1))) }
    static func rotationZ(_ a: Float) -> float4x4 { let c = cosf(a), s = sinf(a); return float4x4(columns: (SIMD4(c, s, 0, 0), SIMD4(-s, c, 0, 0), SIMD4(0, 0, 1, 0), SIMD4(0, 0, 0, 1))) }
    static func scale(_ s: Float) -> float4x4 { float4x4(diagonal: SIMD4(s, s, s, 1)) }
    /// Column-major array of 16 floats, as three.js stores Matrix4.elements.
    init(threeElements e: [Float]) {
        self.init(columns: (SIMD4(e[0], e[1], e[2], e[3]), SIMD4(e[4], e[5], e[6], e[7]), SIMD4(e[8], e[9], e[10], e[11]), SIMD4(e[12], e[13], e[14], e[15])))
    }
}

func halton(_ index: Int, _ base: Int) -> Float {
    var f: Float = 1, r: Float = 0, i = index
    while i > 0 { f /= Float(base); r += f * Float(i % base); i /= base }
    return r
}

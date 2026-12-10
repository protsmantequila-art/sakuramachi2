import Metal
import simd
#if canImport(MetalFX)
import MetalFX
#endif

/// MetalFX temporal upscaling (device builds only: the simulator SDK has no MetalFX).
final class Upscaler {
    let colorUsage: MTLTextureUsage, depthUsage: MTLTextureUsage, motionUsage: MTLTextureUsage, outputUsage: MTLTextureUsage
    #if canImport(MetalFX)
    private let sc: MTLFXTemporalScaler
    #endif

    static func supported(_ device: MTLDevice) -> Bool {
        #if canImport(MetalFX) && !targetEnvironment(simulator)
        return MTLFXTemporalScalerDescriptor.supportsDevice(device)
        #else
        return false
        #endif
    }

    init?(device: MTLDevice, inW: Int, inH: Int, outW: Int, outH: Int) {
        #if canImport(MetalFX) && !targetEnvironment(simulator)
        let d = MTLFXTemporalScalerDescriptor()
        d.colorTextureFormat = .rgba16Float; d.depthTextureFormat = .depth32Float; d.motionTextureFormat = .rg16Float; d.outputTextureFormat = .rgba16Float
        d.inputWidth = inW; d.inputHeight = inH; d.outputWidth = outW; d.outputHeight = outH
        d.isAutoExposureEnabled = false
        guard let s = d.makeTemporalScaler(device: device) else { return nil }
        sc = s
        colorUsage = s.colorTextureUsage; depthUsage = s.depthTextureUsage; motionUsage = s.motionTextureUsage; outputUsage = s.outputTextureUsage
        #else
        return nil
        #endif
    }

    /// jitter: the pixel offset applied to this frame's projection (pixel space, y down).
    func encode(_ cmd: MTLCommandBuffer, color: MTLTexture, depth: MTLTexture, motion: MTLTexture, output: MTLTexture,
                inW: Int, inH: Int, jitter: SIMD2<Float>, reset: Bool) {
        #if canImport(MetalFX) && !targetEnvironment(simulator)
        sc.colorTexture = color; sc.depthTexture = depth; sc.motionTexture = motion; sc.outputTexture = output
        sc.inputContentWidth = inW; sc.inputContentHeight = inH
        sc.jitterOffsetX = jitter.x; sc.jitterOffsetY = jitter.y
        sc.motionVectorScaleX = Float(inW); sc.motionVectorScaleY = Float(inH)
        sc.isDepthReversed = true
        sc.reset = reset
        sc.encode(commandBuffer: cmd)
        #endif
    }
}

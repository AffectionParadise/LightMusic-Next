import Foundation
import Metal

// 只输出架构能力和固定测试值，避免采集设备标识。原生 Metal 执行成功不能证明 WebGL2 使用硬件。
func probe(_ device: MTLDevice) -> String {
    guard let queue = device.makeCommandQueue(),
          let buffer = device.makeBuffer(length: 4, options: .storageModeShared) else { return "allocation" }
    let result = buffer.contents().assumingMemoryBound(to: UInt32.self)
    result.pointee = 0
    let source = """
    #include <metal_stdlib>
    using namespace metal;
    kernel void checkPixel(device uint *out [[buffer(0)]]) { out[0] = 0xff00ffffu; }
    """
    do {
        let library = try device.makeLibrary(source: source, options: nil)
        guard let function = library.makeFunction(name: "checkPixel") else { return "function" }
        let pipeline = try device.makeComputePipelineState(function: function)
        guard let command = queue.makeCommandBuffer(),
              let encoder = command.makeComputeCommandEncoder() else { return "encoding" }
        encoder.setComputePipelineState(pipeline)
        encoder.setBuffer(buffer, offset: 0, index: 0)
        let size = MTLSize(width: 1, height: 1, depth: 1)
        encoder.dispatchThreadgroups(size, threadsPerThreadgroup: size)
        encoder.endEncoding()
        command.commit()
        command.waitUntilCompleted()
        guard command.status == .completed else { return "command" }
        return result.pointee == 0xff00ffff ? "pass" : "readback"
    } catch {
        return "compiler-\((error as NSError).code)"
    }
}

// 用独立的绘制管线校验光栅化与纹理读回。先清为黑色，全屏三角形必须覆盖目标像素。
func drawPixel(_ device: MTLDevice) -> String {
    let descriptor = MTLTextureDescriptor.texture2DDescriptor(
        pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false)
    descriptor.usage = .renderTarget
    descriptor.storageMode = .private
    guard let target = device.makeTexture(descriptor: descriptor),
          let staging = device.makeBuffer(length: 256, options: .storageModeShared),
          let queue = device.makeCommandQueue(), let cmd = queue.makeCommandBuffer() else { return "allocation" }
    let source = """
    #include <metal_stdlib>
    using namespace metal;
    vertex float4 screen(uint vid [[vertex_id]]) {
        const float2 vertices[] = {float2(-1,-1), float2(3,-1), float2(-1,3)};
        return float4(vertices[vid], 0.0, 1.0);
    }
    fragment float4 magenta() { return float4(1.0, 0.0, 1.0, 1.0); }
    """
    do {
        let library = try device.makeLibrary(source: source, options: nil)
        let pipeline = MTLRenderPipelineDescriptor()
        pipeline.vertexFunction = library.makeFunction(name: "screen")
        pipeline.fragmentFunction = library.makeFunction(name: "magenta")
        pipeline.colorAttachments[0].pixelFormat = .rgba8Unorm
        let state = try device.makeRenderPipelineState(descriptor: pipeline)
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = target
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].clearColor = MTLClearColorMake(0, 0, 0, 1)
        pass.colorAttachments[0].storeAction = .store
        guard let encoder = cmd.makeRenderCommandEncoder(descriptor: pass) else { return "render" }
        encoder.setRenderPipelineState(state)
        encoder.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        encoder.endEncoding()
        guard let blit = cmd.makeBlitCommandEncoder() else { return "blit" }
        blit.copy(from: target, sourceSlice: 0, sourceLevel: 0, sourceOrigin: MTLOrigin(x: 0, y: 0, z: 0),
                  sourceSize: MTLSize(width: 1, height: 1, depth: 1), to: staging, destinationOffset: 0,
                  destinationBytesPerRow: 256, destinationBytesPerImage: 256)
        blit.endEncoding()
        cmd.commit()
        cmd.waitUntilCompleted()
        guard cmd.status == .completed else { return "command" }
        let pixel = staging.contents().assumingMemoryBound(to: UInt8.self)
        return pixel[0] == 255 && pixel[1] == 0 && pixel[2] == 255 && pixel[3] == 255 ? "pass" : "readback"
    } catch {
        return "compiler-\((error as NSError).code)"
    }
}

let devices = MTLCopyAllDevices()
if devices.isEmpty { print("::notice title=Metal compute::no device") }
for device in devices {
    // 分开记录 ANGLE 检查的设备族，不能仅凭 Metal 队列可用推断 WebGL2 可用。
    let mac = device.supportsFamily(.mac1)
    let apple1 = device.supportsFamily(.apple1)
    let apple = device.supportsFamily(.apple4)
    let family = device.supportsFamily(.mac2)
    let virtual = device.name.lowercased().contains("virtual")
    print("::notice title=Metal compute::mac1=\(mac) apple1=\(apple1) apple4=\(apple) mac2=\(family) virtual=\(virtual) compute=\(probe(device)) render=\(drawPixel(device))")
}

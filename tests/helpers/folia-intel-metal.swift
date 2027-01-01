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

let devices = MTLCopyAllDevices()
if devices.isEmpty { print("::notice title=Metal compute::no device") }
for device in devices {
    // 分开记录 ANGLE 检查的设备族，不能仅凭 Metal 队列可用推断 WebGL2 可用。
    let mac = device.supportsFamily(.mac1)
    let apple1 = device.supportsFamily(.apple1)
    let apple = device.supportsFamily(.apple4)
    let family = device.supportsFamily(.mac2)
    let virtual = device.name.lowercased().contains("virtual")
    print("::notice title=Metal compute::mac1=\(mac) apple1=\(apple1) apple4=\(apple) mac2=\(family) virtual=\(virtual) compute=\(probe(device))")
}

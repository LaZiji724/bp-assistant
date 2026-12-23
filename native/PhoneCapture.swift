import Foundation
import AVFoundation
import CoreMediaIO
import CoreImage
import Vision
import ImageIO
import UniformTypeIdentifiers

func emit(_ object: Any) {
    if let data = try? JSONSerialization.data(withJSONObject: object), let text = String(data: data, encoding: .utf8) { print(text); fflush(stdout) }
}
struct CaptureError: LocalizedError { let message: String; var errorDescription: String? { message } }
func authorizationName() -> String {
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized: return "authorized"
    case .notDetermined: return "notDetermined"
    case .denied: return "denied"
    case .restricted: return "restricted"
    @unknown default: return "unknown"
    }
}
func authorize() throws {
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized: return
    case .denied, .restricted:
        throw CaptureError(message: "macOS 未允许视频采集。请到系统设置 → 隐私与安全性 → 相机，允许启动助手的应用访问，再重新检测。")
    case .notDetermined:
        let gate = DispatchSemaphore(value: 0)
        AVCaptureDevice.requestAccess(for: .video) { _ in gate.signal() }
        let deadline = Date(timeIntervalSinceNow: 60)
        while gate.wait(timeout: .now()) != .success {
            guard Date() < deadline else { throw CaptureError(message: "等待系统授权超时。请在 macOS 权限提示中点允许，再重新检测。") }
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.1))
        }
        guard AVCaptureDevice.authorizationStatus(for: .video) == .authorized else { throw CaptureError(message: "视频采集权限未授予。请在 macOS 系统设置中允许后重试。") }
    @unknown default: throw CaptureError(message: "无法确定系统视频采集权限状态")
    }
}
func enablePhoneScreens() throws {
    var address = CMIOObjectPropertyAddress(mSelector: CMIOObjectPropertySelector(kCMIOHardwarePropertyAllowScreenCaptureDevices), mScope: CMIOObjectPropertyScope(kCMIOObjectPropertyScopeGlobal), mElement: 0)
    var allowed: UInt32 = 1
    let result = CMIOObjectSetPropertyData(CMIOObjectID(kCMIOObjectSystemObject), &address, 0, nil, UInt32(MemoryLayout<UInt32>.size), &allowed)
    guard result == noErr else { throw CaptureError(message: "无法启用 iPhone 屏幕设备（系统错误 \(result)）") }
}
func selectionKey(_ device: AVCaptureDevice) -> String { "ios-screen:" + Data(device.localizedName.utf8).base64EncodedString() }
final class Frames: NSObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    let destination: URL; let context = CIContext(); var last: TimeInterval = 0
    init(_ path: String) { destination = URL(fileURLWithPath: path) }
    func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        let now = Date().timeIntervalSince1970
        guard now-last >= 1, let buffer = CMSampleBufferGetImageBuffer(sampleBuffer) else { return }; last = now
        let image = CIImage(cvPixelBuffer: buffer)
        guard let color = CGColorSpace(name: CGColorSpace.sRGB), let data = context.jpegRepresentation(of: image, colorSpace: color, options: [:]) else { return }
        try? data.write(to: destination, options: .atomic)
    }
}
final class PhoneBridge {
    let path: String
    var discovery: AVCaptureDevice.DiscoverySession?
    var session: AVCaptureSession?
    var delegate: Frames?
    var enabled = false
    var deviceName: String?
    init(_ path: String) { self.path = path }
    func screenDevices() throws -> [AVCaptureDevice] {
        if !enabled {
            try enablePhoneScreens(); enabled = true
            // Give the iOS screen plugin time to expose its device before discovery.
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 1.2))
        }
        if discovery == nil {
            discovery = AVCaptureDevice.DiscoverySession(deviceTypes: [.external, .continuityCamera], mediaType: nil, position: .unspecified)
        }
        let deadline = Date(timeIntervalSinceNow: 6)
        repeat {
            let devices = (discovery?.devices ?? []).filter { $0.modelID == "iOS Device" && $0.hasMediaType(.muxed) && $0.isConnected }
            if !devices.isEmpty { return devices }
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.25))
        } while Date() < deadline
        return []
    }
    func inventory() throws -> [String: Any] {
        guard authorizationName() == "authorized" else { return ["devices": [], "authorization": authorizationName(), "permissionRequired": true] }
        return ["devices": try screenDevices().map { ["id": selectionKey($0), "name": $0.localizedName] }, "authorization": authorizationName(), "permissionRequired": false]
    }
    func start(_ key: String) throws -> [String: Any] {
        try authorize()
        let matches = try screenDevices().filter { selectionKey($0) == key }
        guard matches.count == 1, let device = matches.first else {
            throw CaptureError(message: matches.isEmpty ? "未找到所选 iPhone 屏幕，请解锁手机并重新检测。" : "发现多台同名 iPhone，请暂时只连接需要使用的那一台。")
        }
        stop()
        let input = try AVCaptureDeviceInput(device: device)
        let capture = AVCaptureSession(); let frames = Frames(path); let output = AVCaptureVideoDataOutput()
        output.alwaysDiscardsLateVideoFrames = true
        output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
        output.setSampleBufferDelegate(frames, queue: DispatchQueue(label: "phone.frames"))
        capture.beginConfiguration()
        guard capture.canAddInput(input) else { throw CaptureError(message: "此 iPhone 屏幕暂时无法连接，可能正被其他程序占用。") }
        capture.addInput(input)
        guard capture.canAddOutput(output) else { throw CaptureError(message: "此设备不支持当前屏幕输出格式") }
        capture.addOutput(output); capture.commitConfiguration()
        session = capture; delegate = frames; deviceName = device.localizedName
        capture.startRunning()
        guard capture.isRunning else { throw CaptureError(message: "采集会话未启动，请关闭其他占用 iPhone 画面的程序后重试。") }
        return ["ok": true, "status": "capturing", "device": device.localizedName]
    }
    func stop() {
        session?.stopRunning(); session = nil; delegate = nil; deviceName = nil
        try? FileManager.default.removeItem(atPath: path)
    }
    func handle(_ line: String) {
        var requestID = 0
        do {
            guard let data = line.data(using: .utf8), let request = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw CaptureError(message: "无效的采集指令") }
            requestID = request["requestId"] as? Int ?? 0
            var response: [String: Any]
            switch request["command"] as? String {
            case "list": response = try inventory()
            case "authorize": try authorize(); response = ["authorization": authorizationName()]
            case "start": response = try start(request["device"] as? String ?? "")
            case "stop": stop(); response = ["ok": true]
            case "status": response = ["running": session?.isRunning ?? false, "authorization": authorizationName()]
            case "shutdown": stop(); emit(["requestId": requestID, "ok": true]); exit(0)
            default: throw CaptureError(message: "未知的采集指令")
            }
            response["requestId"] = requestID; emit(response)
        } catch { emit(["requestId": requestID, "error": error.localizedDescription]) }
    }
}
let args = CommandLine.arguments
if args.count < 2 { emit(["error": "需要 --serve、--list、--authorize、--capture 或 --ocr"]); exit(1) }
if args[1] == "--ocr" {
    guard args.count == 3 else { emit(["error": "需要图像路径"]); exit(1) }
    let request = VNRecognizeTextRequest(); request.recognitionLevel = .accurate
    request.recognitionLanguages = ["zh-Hans", "en-US"]; request.usesLanguageCorrection = false
    do {
        try VNImageRequestHandler(url: URL(fileURLWithPath: args[2])).perform([request])
        let values: [[String: Any]] = (request.results ?? []).compactMap { result in
            guard let text = result.topCandidates(1).first else { return nil }
            let b = result.boundingBox
            return ["text": text.string, "confidence": text.confidence, "box": [b.minX, 1-b.maxY, b.width, b.height]]
        }
        emit(["texts": values]); exit(0)
    } catch { emit(["error": "文字识别失败：\(error.localizedDescription)"]); exit(1) }
}
if args[1] == "--serve", args.count == 3 {
    let bridge = PhoneBridge(args[2])
    DispatchQueue.global().async {
        while let line = readLine() { DispatchQueue.main.async { bridge.handle(line) } }
        DispatchQueue.main.async { bridge.stop(); exit(0) }
    }
    RunLoop.main.run()
} else {
    let bridge = PhoneBridge(args.count == 4 ? args[3] : NSTemporaryDirectory()+"gorge-unused.jpg")
    do {
        if args[1] == "--list" { emit(try bridge.inventory()); exit(0) }
        if args[1] == "--authorize" { try authorize(); emit(["authorization": authorizationName()]); exit(0) }
        if args[1] == "--capture", args.count == 4 { emit(try bridge.start(args[2])); RunLoop.main.run() }
        else { throw CaptureError(message: "采集参数不完整") }
    } catch { emit(["error": error.localizedDescription]); exit(1) }
}

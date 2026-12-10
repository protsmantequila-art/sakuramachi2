import SwiftUI
import MetalKit
import Photos

@main
struct SakuraApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    var body: some Scene {
        WindowGroup {
            RootView()
                .statusBarHidden(true)
                .persistentSystemOverlays(.hidden)
                .preferredColorScheme(.dark)
        }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask { .all }
}

/// Owns the loaded game and renderer.
final class AppState: ObservableObject {
    let hud = HUD()
    @Published var game: GameModel?
    @Published var renderer: Renderer?
    @Published var progress = "正在铺开樱花小镇……"
    let autotest = ProcessInfo.processInfo.arguments.contains("-autotest")
    private var started = false
    func load() {
        guard !started else { return }
        started = true
        let hud = self.hud
        let t0 = Date()
        // crash guard: if the last launch never reached its 240th frame, start without ray tracing and MetalFX
        let ud = UserDefaults.standard
        let crashedLast = !autotest && ud.bool(forKey: "sakura.launching")
        ud.set(!autotest, forKey: "sakura.launching")
        if crashedLast { var st = RenderSettings.load(); st.rtShadows = false; st.rtAO = false; st.metalFX = false; st.store() }
        DispatchQueue.global(qos: .userInitiated).async {
            guard let device = MTLCreateSystemDefaultDevice() else {
                DispatchQueue.main.async { hud.loadError = "这台设备不支持 Metal。"; AutoTest.log("no metal device") }
                return
            }
            do {
                let game = try GameModel(device: device, hud: hud)
                AutoTest.log("world loaded in \(Date().timeIntervalSince(t0))s")
                DispatchQueue.main.async { self.progress = "正在准备光线追踪……" }
                guard let r = Renderer(device: device, game: game, hud: hud) else { throw NSError(domain: "Sakura", code: 3, userInfo: [NSLocalizedDescriptionKey: "renderer init failed"]) }
                AutoTest.log("renderer ready in \(Date().timeIntervalSince(t0))s, rt=\(r.rt != nil) metalfx=\(Upscaler.supported(device))")
                let audio = AudioEngine()
                game.audio = audio
                game.renderer = r
                game.lookSensitivity = r.settings.look
                DispatchQueue.main.async {
                    self.game = game; self.renderer = r; hud.loading = false
                    if !self.autotest { audio.start(); audio.musicOn = r.settings.music }
                    if self.autotest { r.autotest = AutoTest(game: game, renderer: r) }
                    if crashedLast { hud.toast("上次启动没能顺利进入，这次先关闭了光线追踪和 MetalFX。可以在设置里重新打开。", 8) }
                }
            } catch {
                DispatchQueue.main.async { hud.loadError = "加载失败：\(error.localizedDescription)"; AutoTest.log("load failed \(error)") }
            }
        }
    }
}


/// The Metal view.
struct MetalView: UIViewRepresentable {
    let renderer: Renderer
    func makeUIView(context: Context) -> MTKView {
        let v = MTKView(frame: .zero, device: renderer.device)
        renderer.attach(v)
        v.isMultipleTouchEnabled = true
        return v
    }
    func updateUIView(_ uiView: MTKView, context: Context) {}
}

/// Saves a rendered frame to the photo library.
enum PhotoSaver {
    static func save(_ img: UIImage, done: @escaping (Bool) -> Void) {
        PHPhotoLibrary.requestAuthorization(for: .addOnly) { status in
            guard status == .authorized || status == .limited else { DispatchQueue.main.async { done(false) }; return }
            PHPhotoLibrary.shared().performChanges({ PHAssetChangeRequest.creationRequestForAsset(from: img) }) { ok, _ in DispatchQueue.main.async { done(ok) } }
        }
    }
}

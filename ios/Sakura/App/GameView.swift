import SwiftUI
import MetalKit

struct RootView: View {
    @StateObject private var app = AppState()
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let r = app.renderer, let g = app.game {
                MetalView(renderer: r).ignoresSafeArea()
                GameOverlay(game: g, renderer: r, hud: app.hud)
            } else {
                LoadingView(hud: app.hud, progress: app.progress)
            }
        }
        .onAppear { app.load() }
    }
}

// MARK: - loading
struct LoadingView: View {
    @ObservedObject var hud: HUD
    let progress: String
    @State private var pulse = false
    var body: some View {
        VStack(spacing: 18) {
            Text("桜町").font(.system(size: 64, weight: .heavy, design: .serif)).foregroundStyle(.white)
            Text("さくらまち · 春の散歩").font(.system(size: 18, weight: .medium, design: .serif)).foregroundStyle(.white.opacity(0.8))
            if let e = hud.loadError { Text(e).foregroundStyle(.red).padding(.top, 20) }
            else {
                Text(progress).font(.callout).foregroundStyle(.white.opacity(pulse ? 0.9 : 0.4)).padding(.top, 20)
                    .onAppear { withAnimation(.easeInOut(duration: 1).repeatForever()) { pulse = true } }
            }
        }
    }
}

// MARK: - overlay
struct GameOverlay: View {
    let game: GameModel
    let renderer: Renderer
    @ObservedObject var hud: HUD
    @State private var showSettings = false
    @State private var showTime = false
    @State private var running = false
    @State private var flash = 0.0
    var body: some View {
        GeometryReader { geo in
            ZStack {
                if hud.showTitle {
                    TitleView(game: game, renderer: renderer)
                } else {
                    TouchLayer(game: game, size: geo.size)
                    MarkerLayer(model: hud.markerModel)
                    BubbleLayer(model: hud.bubbleModel)
                    topBar
                    toastList
                    if hud.bannerOn { banner.transition(.opacity) }
                    if hud.dialogue == nil && hud.pack == nil { controls(geo.size) }
                    if let o = hud.omikuji { OmikujiView(o: o) { game.closeModal() } }
                    if hud.dialogue != nil { DialogueView(hud: hud, story: game.story).transition(.move(edge: .bottom).combined(with: .opacity)) }
                    if let cards = hud.pack { PackView(cards: cards, fresh: hud.packNew) { game.story.closePack() }.transition(.opacity) }
                }
                if let d = hud.duel {
                    if hud.duelLandscape {
                        let sc = geo.size.width / 1376
                        DuelView(ctl: d).frame(width: 1376, height: 1032).scaleEffect(sc, anchor: .topLeading)
                            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading).background(Color.black).zIndex(20)
                    } else {
                        DuelView(ctl: d).transition(.opacity).zIndex(20)
                    }
                }
                Color.white.opacity(flash).allowsHitTesting(false).ignoresSafeArea()
                if renderer.settings.showStats { StatsView(stats: hud.stats, rt: renderer.rt != nil) }
            }
            .sheet(isPresented: $showSettings) { SettingsView(renderer: renderer, game: game) }
            .fullScreenCover(isPresented: $hud.book, onDismiss: { game.story.closeBook() }) { BookView(story: game.story) { hud.book = false } }
            .animation(.easeInOut(duration: 0.25), value: hud.dialogue?.id)
        }
    }

    private var topBar: some View {
        VStack(spacing: 8) {
            HStack(spacing: 10) {
                Label("\(hud.stampCount)/12", systemImage: "seal").font(.system(size: 15, weight: .semibold)).padding(.horizontal, 12).padding(.vertical, 7)
                    .background(Capsule().fill(.black.opacity(0.35))).foregroundStyle(.white)
                if hud.storyOn {
                    Text("花印 \(hud.seals)/8").font(.system(size: 15, weight: .semibold)).padding(.horizontal, 12).padding(.vertical, 7)
                        .background(Capsule().fill(.black.opacity(0.35))).foregroundStyle(.white)
                    Text("\(hud.coins) 元").font(.system(size: 15, weight: .semibold).monospacedDigit()).padding(.horizontal, 12).padding(.vertical, 7)
                        .background(Capsule().fill(.black.opacity(0.35))).foregroundStyle(.white)
                    Button { game.state = .modal; hud.book = true } label: {
                        Label("札帖", systemImage: "rectangle.stack.fill").font(.system(size: 15, weight: .bold)).padding(.horizontal, 14).padding(.vertical, 7)
                            .background(Capsule().fill(Color(red: 0.92, green: 0.42, blue: 0.55).opacity(0.9))).foregroundStyle(.white)
                    }
                }
                Spacer()
                Text(clockText).font(.system(size: 15, weight: .semibold).monospacedDigit()).padding(.horizontal, 12).padding(.vertical, 7)
                    .background(Capsule().fill(.black.opacity(0.35))).foregroundStyle(.white)
            }
            .padding(.horizontal, 20).padding(.top, 14)
            if let o = hud.objective, hud.dialogue == nil {
                HStack(spacing: 8) {
                    Image(systemName: "flag.fill").foregroundStyle(Color(red: 1, green: 0.8, blue: 0.3))
                    Text(o).font(.system(size: 15, weight: .semibold))
                    if let d = hud.objectiveDist { Text("\(d) m").font(.system(size: 14, weight: .bold).monospacedDigit()).opacity(0.75) }
                }
                .padding(.horizontal, 16).padding(.vertical, 8)
                .background(Capsule().fill(.black.opacity(0.42))).foregroundStyle(.white)
            }
            Spacer()
        }
    }
    private var clockText: String {
        let h = game.tod.hour, hh = Int(h), mm = Int((h - Float(hh)) * 60)
        return String(format: "%02d:%02d", hh, mm)
    }
    private var toastList: some View {
        VStack(spacing: 8) {
            ForEach(hud.toasts) { t in
                Text(t.text).font(.system(size: 15, weight: .medium)).multilineTextAlignment(.center)
                    .padding(.horizontal, 16).padding(.vertical, 9)
                    .background(RoundedRectangle(cornerRadius: 12).fill(.black.opacity(0.5))).foregroundStyle(.white)
                    .transition(.opacity)
            }
            Spacer()
        }
        .padding(.top, 104).frame(maxWidth: 560).allowsHitTesting(false)
        .animation(.easeInOut(duration: 0.3), value: hud.toasts.count)
    }
    private var banner: some View {
        VStack(spacing: 6) {
            Text(hud.bannerJP).font(.system(size: 44, weight: .heavy, design: .serif))
            Text(hud.bannerCN).font(.system(size: 18, weight: .medium))
            if !hud.bannerSeal.isEmpty {
                Text(hud.bannerSeal).font(.system(size: 22, weight: .black, design: .serif)).foregroundStyle(Color(red: 0.8, green: 0.1, blue: 0.12))
                    .padding(10).overlay(RoundedRectangle(cornerRadius: 6).stroke(Color(red: 0.8, green: 0.1, blue: 0.12), lineWidth: 3)).rotationEffect(.degrees(-8))
            }
        }
        .foregroundStyle(.white).shadow(color: .black.opacity(0.6), radius: 8).allowsHitTesting(false)
    }
    private func controls(_ size: CGSize) -> some View {
        VStack {
            Spacer()
            if let p = hud.prompt {
                Button { game.act() } label: {
                    Label(p, systemImage: "hand.tap").font(.system(size: 18, weight: .semibold)).padding(.horizontal, 22).padding(.vertical, 12)
                        .background(Capsule().fill(Color(red: 0.95, green: 0.55, blue: 0.68).opacity(0.92))).foregroundStyle(.white)
                }
                .padding(.bottom, 26)
            }
            HStack {
                Spacer()
                VStack(spacing: 14) {
                    roundButton("gearshape") { showSettings = true }
                    roundButton("clock") { showTime = true }
                        .confirmationDialog("时间", isPresented: $showTime) {
                            Button("跟随现实时间") { game.setTime(nil) }
                            Button("清晨 6:00") { game.setTime(6) }
                            Button("白天 12:00") { game.setTime(12) }
                            Button("黄昏 17:30") { game.setTime(17.5) }
                            Button("夜樱 20:30") { game.setTime(20.5) }
                            Button("钻石富士") { if let d = (game.world.consts["DIAMOND"] as? [String: Any])?["hour"] as? NSNumber { game.setTime(d.floatValue - 0.08) } }
                        }
                    roundButton("camera") { takePhoto() }
                    roundButton(running ? "hare.fill" : "figure.walk") { running.toggle(); game.running = running }
                    roundButton("arrow.up") { game.player.jumpQ = true }
                }
                .padding(.trailing, 22).padding(.bottom, 30)
            }
        }
    }
    private func roundButton(_ icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 22, weight: .semibold)).frame(width: 58, height: 58)
                .background(Circle().fill(.black.opacity(0.32))).foregroundStyle(.white)
        }
    }
    private func takePhoto() {
        game.audio?.sfx("shutter", at: nil, kind: "")
        withAnimation(.easeOut(duration: 0.05)) { flash = 0.8 }
        withAnimation(.easeIn(duration: 0.5).delay(0.06)) { flash = 0 }
        renderer.onCapture = { img in
            PhotoSaver.save(img) { ok in game.hud.toast(ok ? "📷 照片已保存到相册" : "没有相册权限，照片未保存") }
            game.save.photos += 1; game.save.store()
        }
        renderer.captureNext = true
    }
}

// MARK: - touch: left half walks (floating stick), right half looks
struct TouchLayer: View {
    let game: GameModel
    let size: CGSize
    @State private var stickOrigin: CGPoint?
    @State private var stickPos: CGPoint = .zero
    @State private var lastLook: CGPoint?
    @State private var rimSince: Date?
    private let radius: CGFloat = 70
    var body: some View {
        HStack(spacing: 0) {
            Color.clear.contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 0).onChanged { v in
                    if stickOrigin == nil { stickOrigin = v.startLocation }
                    let o = stickOrigin!, d = CGPoint(x: v.location.x - o.x, y: v.location.y - o.y), l = max(1, hypot(d.x, d.y))
                    let k = min(1, max(0, l - 6) / (radius - 6))
                    stickPos = CGPoint(x: d.x / l * k * radius, y: d.y / l * k * radius)
                    game.stick = SIMD2(Float(d.x / l * k), Float(-d.y / l * k))
                    if k > 0.97 { if rimSince == nil { rimSince = Date() } else if Date().timeIntervalSince(rimSince!) > 0.3 { game.running = true } }
                    else { rimSince = nil }
                }.onEnded { _ in stickOrigin = nil; stickPos = .zero; game.stick = .zero; rimSince = nil })
                .overlay(alignment: .topLeading) {
                    if let o = stickOrigin {
                        ZStack {
                            Circle().stroke(.white.opacity(0.5), lineWidth: 2).frame(width: radius * 2, height: radius * 2)
                            Circle().fill(.white.opacity(0.55)).frame(width: 54, height: 54).offset(x: stickPos.x, y: stickPos.y)
                        }
                        .position(o).allowsHitTesting(false)
                    }
                }
            Color.clear.contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 0).onChanged { v in
                    let p = lastLook ?? v.startLocation
                    let dx = Float(v.location.x - p.x), dy = Float(v.location.y - p.y)
                    let k = Float(5.4 / max(size.width, size.height)) * game.lookSensitivity
                    let accel = 1 + min(1.0, hypotf(dx, dy) / 45)
                    game.lookDelta += SIMD2(dx * k * accel, dy * k * accel * 0.85)
                    lastLook = v.location
                }.onEnded { _ in lastLook = nil })
        }
        .ignoresSafeArea()
    }
}

// MARK: - title
struct TitleView: View {
    let game: GameModel
    let renderer: Renderer
    @State private var appear = false
    var body: some View {
        VStack(spacing: 14) {
            Spacer()
            Text("桜町").font(.system(size: 92, weight: .heavy, design: .serif)).foregroundStyle(.white).shadow(color: .black.opacity(0.5), radius: 12)
            Text("さくらまち · 春の散歩").font(.system(size: 22, weight: .medium, design: .serif)).foregroundStyle(.white.opacity(0.9)).shadow(radius: 6)
            Text("千年樱不再开花。集齐八枚花印，用式神札唤醒春天。").font(.system(size: 16)).foregroundStyle(.white.opacity(0.85)).shadow(radius: 4).padding(.top, 4)
            Button {
                game.audio?.start()
                game.start()
            } label: {
                Text(game.story.st.metGrandpa ? "继续" : "开始").font(.system(size: 22, weight: .bold)).padding(.horizontal, 44).padding(.vertical, 16)
                    .background(Capsule().fill(Color(red: 0.95, green: 0.55, blue: 0.68))).foregroundStyle(.white)
            }
            .padding(.top, 24)
            HStack(spacing: 10) {
                ForEach([("现实时间", Float(-1)), ("清晨", 6.2), ("正午", 12), ("黄昏", 17.4), ("夜樱", 20.5)], id: \.0) { item in
                    Button(item.0) { game.setTime(item.1 < 0 ? nil : item.1) }
                        .font(.system(size: 15, weight: .semibold)).padding(.horizontal, 14).padding(.vertical, 8)
                        .background(Capsule().fill(.black.opacity(0.35))).foregroundStyle(.white)
                }
            }
            Spacer().frame(height: 60)
        }
        .opacity(appear ? 1 : 0)
        .onAppear { withAnimation(.easeOut(duration: 1.6).delay(0.4)) { appear = true } }
    }
}

// MARK: - omikuji
struct OmikujiView: View {
    let o: HUD.Omikuji
    let close: () -> Void
    var body: some View {
        ZStack {
            Color.black.opacity(0.45).ignoresSafeArea().onTapGesture { close() }
            VStack(spacing: 12) {
                Text("御神籤").font(.system(size: 18, weight: .semibold, design: .serif)).opacity(0.7)
                Text(o.rank).font(.system(size: 64, weight: .black, design: .serif)).foregroundStyle(Color(red: 0.75, green: 0.1, blue: 0.12))
                Text(o.poem).font(.system(size: 17, design: .serif)).multilineTextAlignment(.center).padding(.bottom, 6)
                ForEach(o.lines.indices, id: \.self) { i in
                    HStack(alignment: .top) { Text(o.lines[i].0).bold().frame(width: 48, alignment: .leading); Text(o.lines[i].1); Spacer() }.font(.system(size: 16))
                }
                Button("收好签纸") { close() }.font(.system(size: 17, weight: .semibold)).padding(.top, 8)
            }
            .padding(28).frame(maxWidth: 420)
            .background(RoundedRectangle(cornerRadius: 18).fill(Color(red: 0.99, green: 0.97, blue: 0.93)))
            .foregroundStyle(Color(red: 0.2, green: 0.14, blue: 0.1))
        }
    }
}

// MARK: - settings
struct SettingsView: View {
    let renderer: Renderer
    let game: GameModel
    @State private var s: RenderSettings
    @Environment(\.dismiss) private var dismiss
    init(renderer: Renderer, game: GameModel) { self.renderer = renderer; self.game = game; _s = State(initialValue: renderer.settings) }
    var body: some View {
        NavigationStack {
            Form {
                Section("画面") {
                    Toggle("MetalFX 超分辨率（更清晰更流畅）", isOn: $s.metalFX)
                    VStack(alignment: .leading) {
                        Text("渲染分辨率 \(Int(s.scale * 100))%")
                        Slider(value: $s.scale, in: 0.5...1.0, step: 0.05)
                    }.disabled(!s.metalFX)
                    Toggle("光线追踪阴影", isOn: $s.rtShadows).disabled(!renderer.rtFromRender)
                    Toggle("光线追踪环境光遮蔽", isOn: $s.rtAO).disabled(!renderer.rtFromRender)
                    VStack(alignment: .leading) {
                        Text("草地密度 \(Int(s.grass * 100))%")
                        Slider(value: $s.grass, in: 0...1, step: 0.1)
                    }
                    VStack(alignment: .leading) {
                        Text("锐化 \(Int(s.sharpen * 100))%")
                        Slider(value: $s.sharpen, in: 0...1, step: 0.1)
                    }
                    Picker("帧率", selection: $s.fpsMode) {
                        Text("自动（推荐）").tag(0); Text("稳定 60").tag(1); Text("120").tag(2)
                    }
                    Toggle("显示帧率", isOn: $s.showStats)
                }
                Section("操作") {
                    VStack(alignment: .leading) {
                        Text("视角灵敏度 \(String(format: "%.1f", s.look))×")
                        Slider(value: $s.look, in: 0.4...2.5, step: 0.1)
                    }
                }
                Section("声音") { Toggle("背景音乐（筝）", isOn: $s.music) }
                Section("进度") {
                    Text("印章 \(game.save.stamps.count)/12 · 猫咪 \(game.save.cats.count)/\(game.cats.count) · 饮料 \(game.save.drinks) · 签 \(game.save.fortunes) · 打招呼 \(game.save.greets) · 照片 \(game.save.photos)")
                        .font(.callout)
                }
                if !renderer.rtFromRender { Section { Text("这台设备不支持硬件光线追踪，已改用阴影贴图。").font(.footnote) } }
            }
            .navigationTitle("设置")
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("完成") { renderer.settings = s; renderer.applySettings(); game.lookSensitivity = s.look; dismiss() } } }
        }
    }
}

/// Speech bubbles over the townspeople (updated every frame, so they live in their own small model).
struct BubbleLayer: View {
    @ObservedObject var model: HUD.BubbleModel
    var body: some View {
        ZStack {
            ForEach(model.list) { b in
                VStack(spacing: 2) {
                    Text(b.jp).font(.system(size: 17, weight: .semibold))
                    Text(b.cn).font(.system(size: 13)).opacity(0.75)
                }
                .padding(.horizontal, 12).padding(.vertical, 7)
                .background(RoundedRectangle(cornerRadius: 14).fill(.white.opacity(0.92)))
                .foregroundStyle(Color(red: 0.2, green: 0.15, blue: 0.18))
                .fixedSize()
                .position(x: b.pos.x, y: b.pos.y - 24)
                .opacity(b.on ? min(1, Double(b.t) * 2.5) : 0)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .ignoresSafeArea()
        .allowsHitTesting(false)
    }
}
struct StatsView: View {
    @ObservedObject var stats: HUD.StatsModel
    let rt: Bool
    var body: some View {
        VStack {
            HStack {
                Text("\(stats.fps)/\(stats.hz) fps · GPU \(String(format: "%.1f", stats.gpuMS)) · CPU \(String(format: "%.1f", stats.cpuMS)) ms · \(rt ? "RT" : "SM")")
                    .font(.caption.monospacedDigit()).padding(6).background(.black.opacity(0.5)).foregroundStyle(.white)
                Spacer()
            }
            Spacer()
        }
        .padding(.top, 50).padding(.leading, 12).allowsHitTesting(false)
    }
}

import SwiftUI
import UIKit

// MARK: - dialogue box
struct DialogueView: View {
    static func optionColor(_ label: String) -> Color {
        let hot = label.contains("对战") || label.contains("一局") || label.contains("开始")
        return hot ? Color(red: 0.92, green: 0.42, blue: 0.55) : Color.black.opacity(0.55)
    }
    @ObservedObject var hud: HUD
    let story: StoryDirector
    @State private var shown = 0
    var body: some View {
        if let d = hud.dialogue {
            let line = d.lines[min(d.i, d.lines.count - 1)]
            let who = Story.byID[line.who]
            let full = line.cn.count
            let done = shown >= full
            let atEnd = d.i == d.lines.count - 1
            ZStack(alignment: .bottom) {
                Color.black.opacity(0.001).ignoresSafeArea()
                    .onTapGesture { if !done { shown = full } else if !(atEnd && !d.options.isEmpty) { story.nextLine() } }
                VStack(spacing: 10) {
                    if done && atEnd && !d.options.isEmpty {
                        HStack(spacing: 12) {
                            ForEach(d.options) { o in
                                Button { story.choose(o) } label: {
                                    Text(o.label).font(.system(size: 18, weight: .bold)).padding(.horizontal, 22).padding(.vertical, 12)
                                        .background(Capsule().fill(DialogueView.optionColor(o.label)))
                                        .overlay(Capsule().stroke(.white.opacity(0.5), lineWidth: 1))
                                        .foregroundStyle(.white)
                                }
                            }
                        }
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                    }
                    HStack(alignment: .top, spacing: 16) {
                        if let w = who {
                            Portrait(d: w, size: 92)
                        }
                        VStack(alignment: .leading, spacing: 6) {
                            if let w = who {
                                HStack(spacing: 8) {
                                    Text(w.name).font(.system(size: 18, weight: .heavy))
                                    Text(w.title).font(.system(size: 13)).opacity(0.6)
                                }
                            }
                            if let jp = line.jp { Text(jp).font(.system(size: 15, weight: .medium, design: .serif)).opacity(0.65) }
                            Text(String(line.cn.prefix(shown))).font(.system(size: 21, weight: .medium)).lineSpacing(4)
                                .frame(maxWidth: .infinity, minHeight: 56, alignment: .topLeading)
                            HStack {
                                Spacer()
                                if done && !(atEnd && !d.options.isEmpty) { Image(systemName: "chevron.down").font(.system(size: 14, weight: .bold)).opacity(0.6) }
                            }
                        }
                    }
                    .padding(20)
                    .frame(maxWidth: 860)
                    .background(
                        RoundedRectangle(cornerRadius: 22).fill(LinearGradient(colors: [Color(red: 0.13, green: 0.09, blue: 0.16).opacity(0.93), Color(red: 0.08, green: 0.05, blue: 0.1).opacity(0.95)], startPoint: .top, endPoint: .bottom))
                    )
                    .overlay(RoundedRectangle(cornerRadius: 22).stroke(LinearGradient(colors: [goldA.opacity(0.7), goldB.opacity(0.3)], startPoint: .top, endPoint: .bottom), lineWidth: 1.5))
                    .foregroundStyle(.white)
                    .onTapGesture { if !done { shown = full } else if !(atEnd && !d.options.isEmpty) { story.nextLine() } }
                }
                .padding(.horizontal, 24).padding(.bottom, 26)
            }
            .task(id: "\(d.id)-\(d.i)") {
                shown = 0
                while shown < full {
                    try? await Task.sleep(nanoseconds: 24_000_000)
                    if Task.isCancelled { return }
                    shown += 1
                }
            }
            .animation(.easeOut(duration: 0.2), value: done)
        }
    }
}

/// A character's portrait: the baked picture when there is one, otherwise the character's emblem.
struct Portrait: View {
    let d: Duelist
    var size: CGFloat
    var body: some View {
        ZStack {
            Circle().fill(RadialGradient(colors: [Color(red: 1, green: 0.85, blue: 0.9), Color(red: 0.85, green: 0.45, blue: 0.6)], center: .top, startRadius: 2, endRadius: size))
            if let img = Portrait.image(d.id) {
                Image(uiImage: img).resizable().scaledToFill().frame(width: size, height: size).clipShape(Circle())
            } else {
                Text(d.icon).font(.system(size: size * 0.52))
            }
        }
        .frame(width: size, height: size)
        .overlay(Circle().stroke(LinearGradient(colors: [goldA, goldB], startPoint: .top, endPoint: .bottom), lineWidth: 3))
        .shadow(color: .black.opacity(0.4), radius: 6)
    }
    private static var cache: [String: UIImage] = [:]
    static func image(_ id: String) -> UIImage? {
        if let i = cache[id] { return i }
        guard let url = Bundle.main.url(forResource: id, withExtension: "png", subdirectory: "portraits"), let img = UIImage(contentsOfFile: url.path) else { return nil }
        cache[id] = img
        return img
    }
}

// MARK: - markers over the characters' heads
struct MarkerLayer: View {
    @ObservedObject var model: HUD.MarkerModel
    var body: some View {
        ZStack {
            ForEach(model.list) { m in
                VStack(spacing: 2) {
                    Text(m.symbol).font(.system(size: m.hot ? 26 : 20))
                        .frame(width: m.hot ? 40 : 32, height: m.hot ? 40 : 32)
                        .background(Circle().fill(m.hot ? Color(red: 1, green: 0.85, blue: 0.3).opacity(0.95) : Color.black.opacity(0.45)))
                        .overlay(Circle().stroke(.white.opacity(0.85), lineWidth: 1.5))
                    if !m.label.isEmpty {
                        Text(m.label).font(.system(size: 13, weight: .bold)).padding(.horizontal, 8).padding(.vertical, 2)
                            .background(Capsule().fill(.black.opacity(0.45))).foregroundStyle(.white)
                    }
                }
                .scaleEffect(m.scale)
                .position(x: m.pos.x, y: m.pos.y - 26)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .ignoresSafeArea()
        .allowsHitTesting(false)
    }
}

// MARK: - opening a pack
struct PackView: View {
    let cards: [Int]
    let fresh: Set<Int>
    let close: () -> Void
    @State private var open: Set<Int> = []
    var body: some View {
        GeometryReader { g in
            let w = min(170, (g.size.width - 120) / 5)
            ZStack {
                Color.black.opacity(0.6).ignoresSafeArea()
                VStack(spacing: 22) {
                    Text("卡包 · 桜町之春").font(.system(size: 28, weight: .heavy, design: .serif)).foregroundStyle(.white)
                    HStack(spacing: 14) {
                        ForEach(Array(cards.enumerated()), id: \.offset) { i, id in
                            let isOpen = open.contains(i)
                            ZStack(alignment: .top) {
                                ZStack {
                                    CardBack(width: w).opacity(isOpen ? 0 : 1)
                                    CardFace(card: CardDB.card(id), width: w).opacity(isOpen ? 1 : 0)
                                        .rotation3DEffect(.degrees(180), axis: (x: 0, y: 1, z: 0))
                                }
                                .rotation3DEffect(.degrees(isOpen ? 180 : 0), axis: (x: 0, y: 1, z: 0))
                                if isOpen && fresh.contains(id) {
                                    Text("NEW").font(.system(size: 13, weight: .black)).padding(.horizontal, 8).padding(.vertical, 3)
                                        .background(Capsule().fill(Color(red: 1, green: 0.3, blue: 0.4))).foregroundStyle(.white).offset(y: -12)
                                }
                            }
                            .shadow(color: isOpen && CardDB.card(id).rarity >= 1 ? goldA.opacity(0.9) : .black.opacity(0.5), radius: isOpen && CardDB.card(id).rarity >= 1 ? 16 : 6)
                            .onTapGesture { flip(i) }
                        }
                    }
                    Button { if open.count < cards.count { for i in cards.indices { flip(i, delay: Double(i) * 0.12) } } else { close() } } label: {
                        Text(open.count < cards.count ? "全部翻开" : "收下").font(.system(size: 20, weight: .bold)).padding(.horizontal, 46).padding(.vertical, 13)
                            .background(Capsule().fill(Color(red: 0.95, green: 0.55, blue: 0.68))).foregroundStyle(.white)
                    }
                }
            }
        }
    }
    private func flip(_ i: Int, delay: Double = 0) {
        guard !open.contains(i) else { return }
        withAnimation(.easeInOut(duration: 0.45).delay(delay)) { _ = open.insert(i) }
    }
}

// MARK: - 札帖: seals, deck and the card list
struct BookView: View {
    @ObservedObject var story: StoryDirector
    let close: () -> Void
    static var initialTab = 0
    @State private var tab = BookView.initialTab
    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                Picker("", selection: $tab) { Text("花印").tag(0); Text("地图").tag(3); Text("卡组").tag(1); Text("图鉴").tag(2) }
                    .pickerStyle(.segmented).padding(.horizontal, 20).padding(.vertical, 10)
                switch tab {
                case 0: SealsTab(story: story)
                case 1: DeckTab(story: story)
                case 3: TownMap(story: story)
                default: DexTab(story: story)
                }
            }
            .navigationTitle("札帖")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Text("\(story.st.coins) 元 · 胜 \(story.st.wins) 负 \(story.st.losses)").font(.system(size: 14, weight: .semibold)).foregroundStyle(.secondary) }
                ToolbarItem(placement: .confirmationAction) { Button("完成") { close() } }
            }
        }
    }
}

private struct SealsTab: View {
    @ObservedObject var story: StoryDirector
    var body: some View {
        ScrollView {
            let obj = Story.objective(story.st)
            Text(obj.text).font(.system(size: 16, weight: .semibold)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 22).padding(.top, 8)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 16)], spacing: 16) {
                ForEach(Story.keepers, id: \.self) { id in
                    let d = Story.byID[id]!
                    let got = story.st.beaten.contains(id)
                    VStack(spacing: 8) {
                        ZStack {
                            Circle().fill(got ? Color(red: 0.98, green: 0.92, blue: 0.94) : Color.gray.opacity(0.15)).frame(width: 92, height: 92)
                            SakuraCrest().fill(got ? Color(red: 0.85, green: 0.15, blue: 0.3) : Color.gray.opacity(0.35)).frame(width: 70, height: 70)
                            Text(d.icon).font(.system(size: 24)).offset(y: 2).opacity(got ? 1 : 0.4)
                        }
                        Text(d.seal ?? "").font(.system(size: 15, weight: .bold, design: .serif))
                        Text(got ? "\(d.name) ✓" : "\(d.name) · \(d.placeHint)").font(.system(size: 12)).foregroundStyle(.secondary).multilineTextAlignment(.center)
                        if !got && d.needSeals > 0 { Text("需要 \(d.needSeals) 枚花印").font(.system(size: 11)).foregroundStyle(.orange) }
                    }
                    .padding(12).frame(maxWidth: .infinity)
                    .background(RoundedRectangle(cornerRadius: 16).fill(Color(uiColor: .secondarySystemBackground)))
                }
            }
            .padding(20)
        }
    }
}

private struct DeckTab: View {
    @ObservedObject var story: StoryDirector
    @State private var filter = 0
    var body: some View {
        let st = story.st
        let counts = Dictionary(st.deck.map { ($0, 1) }, uniquingKeysWith: +)
        let owned = CardDB.all.filter { st.owned($0.id) > 0 && (filter == 0 || (filter == 1 && $0.kind == .spirit) || (filter == 2 && $0.kind != .spirit)) }
        HStack(spacing: 0) {
            // the deck
            VStack(spacing: 8) {
                HStack {
                    Text("卡组 \(st.deck.count)/20–30").font(.system(size: 16, weight: .bold)).foregroundStyle(st.deckValid ? Color.primary : Color.red)
                    Spacer()
                    Button("恢复初始卡组") { var s = story.st; s.deck = Story.starterDeck.filter { _ in true }; story.st = s }.font(.system(size: 13))
                }
                if !st.deckValid { Text("卡组需要 20～30 张，同名卡最多 3 张（部分卡 1 张）。不合规时会用初始卡组出战。").font(.system(size: 12)).foregroundStyle(.red) }
                ScrollView {
                    LazyVStack(spacing: 4) {
                        ForEach(counts.keys.sorted { sortKey($0) < sortKey($1) }, id: \.self) { id in
                            let c = CardDB.card(id)
                            Button { remove(id) } label: {
                                HStack {
                                    Text(c.icon).frame(width: 28)
                                    Text(c.jp).font(.system(size: 15, weight: .semibold)).lineLimit(1)
                                    Spacer()
                                    if c.kind == .spirit { Text("★\(c.level) \(c.atk)/\(c.def)").font(.system(size: 12).monospacedDigit()).foregroundStyle(.secondary) }
                                    else { Text(c.kind == .spell ? "术" : "陷阱").font(.system(size: 12)).foregroundStyle(.secondary) }
                                    Text("×\(counts[id]!)").font(.system(size: 15, weight: .bold).monospacedDigit())
                                    Image(systemName: "minus.circle.fill").foregroundStyle(.red.opacity(0.8))
                                }
                                .padding(.horizontal, 10).padding(.vertical, 7)
                                .background(RoundedRectangle(cornerRadius: 10).fill(c.frame.0.opacity(0.3)))
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
            .padding(14).frame(width: 330)
            Divider()
            // the collection
            VStack(spacing: 8) {
                Picker("", selection: $filter) { Text("全部").tag(0); Text("灵").tag(1); Text("术·陷阱").tag(2) }.pickerStyle(.segmented)
                ScrollView {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 118), spacing: 10)], spacing: 12) {
                        ForEach(owned) { c in
                            let inDeck = counts[c.id] ?? 0, have = st.owned(c.id)
                            let can = inDeck < min(have, c.limit) && st.deck.count < 30
                            VStack(spacing: 4) {
                                CardFace(card: c, width: 118)
                                Text("持有 \(have) · 卡组 \(inDeck)").font(.system(size: 11)).foregroundStyle(.secondary)
                            }
                            .opacity(can ? 1 : 0.55)
                            .onTapGesture { if can { var s = story.st; s.deck.append(c.id); story.st = s } }
                        }
                    }
                    .padding(6)
                }
            }
            .padding(14)
        }
    }
    private func sortKey(_ id: Int) -> Int { let c = CardDB.card(id); return c.kind.rawValue * 100000 + (c.kind == .spirit ? (10 - c.level) * 10000 : 0) + id }
    private func remove(_ id: Int) { var s = story.st; if let i = s.deck.firstIndex(of: id) { s.deck.remove(at: i) }; story.st = s }
}

private struct DexTab: View {
    @ObservedObject var story: StoryDirector
    var body: some View {
        let n = CardDB.all.filter { story.st.owned($0.id) > 0 }.count
        ScrollView {
            Text("收集 \(n)/\(CardDB.all.count)").font(.system(size: 16, weight: .bold)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 22).padding(.top, 8)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 130), spacing: 12)], spacing: 14) {
                ForEach(CardDB.all) { c in
                    if story.st.owned(c.id) > 0 {
                        CardFace(card: c, width: 130)
                    } else {
                        ZStack {
                            RoundedRectangle(cornerRadius: 8).fill(Color.gray.opacity(0.18))
                            VStack(spacing: 6) { Text("？").font(.system(size: 40, weight: .black)).foregroundStyle(.gray.opacity(0.5)); Text("No.\(c.id)").font(.system(size: 12)).foregroundStyle(.secondary) }
                        }
                        .frame(width: 130, height: 130 / 0.7)
                    }
                }
            }
            .padding(20)
        }
    }
}

// MARK: - a map of the town with the keepers
struct TownMap: View {
    @ObservedObject var story: StoryDirector
    var body: some View {
        let g = story.game
        let st = story.st
        let objective = Story.objective(st)
        VStack(spacing: 8) {
            Text(objective.text).font(.system(size: 15, weight: .semibold)).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 20)
            Canvas { ctx, size in
                let x0: Float = -235, x1: Float = 205, z0: Float = -215, z1: Float = 140
                let sx = Float(size.width) / (x1 - x0), sz = Float(size.height) / (z1 - z0), k = min(sx, sz)
                let ox = (Float(size.width) - (x1 - x0) * k) / 2, oz = (Float(size.height) - (z1 - z0) * k) / 2
                func pt(_ x: Float, _ z: Float) -> CGPoint { CGPoint(x: CGFloat(ox + (x - x0) * k), y: CGFloat(oz + (z - z0) * k)) }
                // land and sea
                ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .color(Color(red: 0.93, green: 0.91, blue: 0.84)))
                var sea = Path()
                sea.move(to: pt(x0 - 50, z1 + 50))
                var x = x0 - 50
                while x <= x1 + 50 { sea.addLine(to: pt(x, 122 + 5 * sinf(x * 0.011) + 2.5 * sinf(x * 0.037 + 1.3) - 6)); x += 8 }
                sea.addLine(to: pt(x1 + 50, z1 + 50)); sea.closeSubpath()
                ctx.fill(sea, with: .color(Color(red: 0.55, green: 0.75, blue: 0.9)))
                // river
                let rx = g.world.num("RIVER_X"), rz0 = g.world.num("RIVER_Z0"), rz1 = g.world.num("RIVER_Z1")
                ctx.fill(Path(CGRect(x: pt(rx - 7, rz0).x, y: pt(rx - 7, rz0).y, width: CGFloat(14 * k), height: CGFloat((rz1 - rz0 + 20) * k))), with: .color(Color(red: 0.5, green: 0.72, blue: 0.88)))
                // railway
                var rail = Path(); rail.move(to: pt(x0 - 50, g.railZ)); rail.addLine(to: pt(x1 + 50, g.railZ))
                ctx.stroke(rail, with: .color(Color(red: 0.45, green: 0.42, blue: 0.4)), style: StrokeStyle(lineWidth: 3, dash: [8, 5]))
                // streets and paths
                for r in g.routes.values where r.pts.count > 1 {
                    var p = Path(); p.move(to: pt(r.pts[0].x, r.pts[0].y))
                    for q in r.pts.dropFirst() { p.addLine(to: pt(q.x, q.y)) }
                    if r.loop { p.closeSubpath() }
                    ctx.stroke(p, with: .color(.white), style: StrokeStyle(lineWidth: CGFloat(max(3, r.hw * 2 * k)), lineCap: .round, lineJoin: .round))
                }
                // landmarks
                for s in g.stamps {
                    let c = pt(s.x, s.z)
                    ctx.fill(Path(ellipseIn: CGRect(x: c.x - 4, y: c.y - 4, width: 8, height: 8)), with: .color(Color(red: 0.8, green: 0.2, blue: 0.25)))
                    ctx.draw(Text(s.jp).font(.system(size: 11, weight: .medium)).foregroundColor(Color(red: 0.35, green: 0.25, blue: 0.22)), at: CGPoint(x: c.x, y: c.y + 12))
                }
                // rooms you can walk into (grandpa's shop is under his own mark)
                for r in g.rooms where r.id != "soba" {
                    let c = pt(r.door.x, r.door.y)
                    let icon = ["home": "🏠", "amami": "🍡", "konbini": "🏪"][r.id] ?? "🚪"
                    ctx.fill(Path(ellipseIn: CGRect(x: c.x - 11, y: c.y - 11, width: 22, height: 22)), with: .color(.white.opacity(0.9)))
                    ctx.draw(Text(icon).font(.system(size: 13)), at: c)
                    ctx.draw(Text(r.name).font(.system(size: 10, weight: .medium)).foregroundColor(Color(red: 0.35, green: 0.25, blue: 0.22)), at: CGPoint(x: c.x, y: c.y + 17))
                }
                // keepers
                for d in Story.cast where d.id != "sakuya" || st.seals.count >= 8 {
                    if d.id == "ren" && st.seals.count < 4 && !st.beaten.contains("ren") { continue }
                    let c = pt(d.place.x, d.place.y)
                    let done = st.beaten.contains(d.id), hot = objective.target == d.id
                    let r: CGFloat = hot ? 17 : 14
                    ctx.fill(Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)), with: .color(hot ? Color(red: 1, green: 0.82, blue: 0.3) : (done ? Color.white : Color(red: 0.98, green: 0.88, blue: 0.92))))
                    ctx.stroke(Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)), with: .color(done ? .gray : Color(red: 0.85, green: 0.3, blue: 0.45)), lineWidth: 2)
                    ctx.draw(Text(d.icon).font(.system(size: hot ? 18 : 15)), at: c)
                    ctx.draw(Text(d.name + (done ? " ✓" : "")).font(.system(size: 12, weight: .bold)).foregroundColor(.black), at: CGPoint(x: c.x, y: c.y - r - 9))
                }
                // you
                let pp = g.townPos(g.player.pos), yaw = g.roomIdx.map { i in atan2f(-g.rooms[i].door.z, -g.rooms[i].door.w) } ?? g.player.yaw
                let c = pt(pp.x, pp.z), f = CGPoint(x: CGFloat(-sinf(yaw)), y: CGFloat(-cosf(yaw)))
                var arrow = Path()
                arrow.move(to: CGPoint(x: c.x + f.x * 14, y: c.y + f.y * 14))
                arrow.addLine(to: CGPoint(x: c.x - f.x * 8 - f.y * 8, y: c.y - f.y * 8 + f.x * 8))
                arrow.addLine(to: CGPoint(x: c.x - f.x * 3, y: c.y - f.y * 3))
                arrow.addLine(to: CGPoint(x: c.x - f.x * 8 + f.y * 8, y: c.y - f.y * 8 - f.x * 8))
                arrow.closeSubpath()
                ctx.fill(arrow, with: .color(Color(red: 0.15, green: 0.45, blue: 0.95)))
                ctx.stroke(arrow, with: .color(.white), lineWidth: 2)
                // north
                ctx.draw(Text("北 ↑").font(.system(size: 13, weight: .bold)).foregroundColor(.black.opacity(0.6)), at: CGPoint(x: size.width - 30, y: 18))
            }
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .padding(.horizontal, 16).padding(.bottom, 16)
        }
    }
}

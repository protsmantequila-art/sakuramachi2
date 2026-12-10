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
                Picker("", selection: $tab) { Text("花印").tag(0); Text("卡组").tag(1); Text("图鉴").tag(2) }
                    .pickerStyle(.segmented).padding(.horizontal, 20).padding(.vertical, 10)
                switch tab {
                case 0: SealsTab(story: story)
                case 1: DeckTab(story: story)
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

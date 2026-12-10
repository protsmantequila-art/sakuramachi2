import SwiftUI

/// Plays the engine's event log back with timing and effects, and turns taps into actions. Side 0 is the player.
final class DuelController: ObservableObject {
    enum Mode: Equatable { case none, tribute(hand: Int, faceDown: Bool, chosen: [Int]), spellTarget(hand: Int), attack(zone: Int) }
    struct Popup: Identifiable { let id = UUID(); let side: Int; let text: String; let good: Bool }
    struct Splash { let side: Int; let card: Int }
    struct Lunge { let side: Int; let zone: Int; let target: Int? }
    struct FieldSel: Equatable { let side: Int; let zone: Int; let back: Bool }

    let duel: Duel
    let foe: Duelist
    let tutorial: Bool
    var onFinish: ((Bool) -> Void)?
    weak var audio: AudioEngine?
    var speech: Speech?
    var autoplay = false            // CI: the player's side is played by an AI too

    @Published var view: DuelState
    @Published var idle = false
    @Published var splash: Splash?
    @Published var lunge: Lunge?
    @Published var flashKey: String?
    @Published var popups: [Popup] = []
    @Published var banner: String?
    @Published var note: String?
    @Published var shake = false
    @Published var selHand: Int?
    @Published var selField: FieldSel?
    @Published var mode: Mode = .none
    @Published var trapAsk: [Int]?
    @Published var detail: Int?
    @Published var detailHidden = false
    @Published var result: Bool?
    @Published var fast = false
    @Published var graveSide: Int?
    private var cursor = 0
    private var busy = false
    private var aiSteps = 0
    private var musicTimer: Timer?
    private let helper = DuelAI(level: 2, seed: 99)

    init(duel: Duel, foe: Duelist, tutorial: Bool) {
        self.duel = duel; self.foe = foe; self.tutorial = tutorial
        view = duel.s
    }
    static let cries: [String: String] = ["genzo": "さあ、始めようか。", "koharu": "いっくよー！", "kenta": "勝負だ！", "daigo": "かかってこい！", "matsuda": "商売繁盛、いざ勝負！",
                                          "ekicho": "出発進行！", "tome": "お手柔らかにね。", "ren": "……来い。", "mio": "参ります。", "sakuya": "……見せて。あなたの春を。"]
    func start() {
        if let cry = DuelController.cries[foe.id] ?? (foe.id == "casual" ? "勝負だ！" : nil) {
            speech?.say(cry, pitch: foe.voice.pitch, rate: foe.voice.rate, isMale: Speech.maleIDs.contains(foe.id) || foe.kind == "schoolboy")
        }
        audio?.musicMode = foe.id == "sakuya" ? 2 : 1
        musicTimer = Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { [weak self] _ in self?.audio?.duelTick() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in self?.advance() }
    }
    func stop() { musicTimer?.invalidate(); musicTimer = nil; audio?.musicMode = 0 }
    private func sfx(_ s: String) { audio?.sfx(s, at: nil, kind: "") }
    private func k(_ d: Double) -> Double { d * (fast || autoplay ? 0.45 : 1) }

    // MARK: playback
    func advance() {
        guard !busy, result == nil else { return }
        if cursor < duel.log.count {
            let (ev, st) = duel.log[cursor]; cursor += 1
            busy = true
            if idle { idle = false }
            let d = k(play(ev, st))
            DispatchQueue.main.asyncAfter(deadline: .now() + d) { [weak self] in self?.busy = false; self?.advance() }
            return
        }
        withAnimation(.spring(response: 0.35, dampingFraction: 0.85)) { view = duel.s }
        if let w = duel.s.winner { finish(w == 0); return }
        if let pd = duel.pending {
            switch pd {
            case let .attackTrap(_, _, _, o): trapAsk = o
            case let .summonTrap(_, _, o): trapAsk = o
            }
            if autoplay { DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in self?.answerTrap(self?.trapAsk?.first) } }
            return
        }
        if duel.s.cur == 1 || autoplay {
            busy = true
            DispatchQueue.main.asyncAfter(deadline: .now() + k(0.5)) { [weak self] in
                guard let self = self else { return }
                self.busy = false
                let p = self.duel.s.cur
                self.aiSteps += 1
                if self.aiSteps > 80 { self.aiSteps = 0; _ = self.duel.perform(p, .endTurn) }
                else if p == 1 { if !self.duel.aiStep() { _ = self.duel.perform(1, .endTurn) } }
                else {
                    let a = self.helper.next(self.duel, 0)
                    if !self.duel.perform(0, a) { _ = self.duel.perform(0, self.duel.s.phase == .battle ? .endBattle : .endTurn) }
                }
                self.advance()
            }
            return
        }
        aiSteps = 0
        idle = true
    }
    private func play(_ ev: DuelEvent, _ st: DuelState) -> Double {
        func set() { withAnimation(.spring(response: 0.32, dampingFraction: 0.82)) { view = st } }
        switch ev {
        case .start: set(); return 0.2
        case .turn(let p):
            set(); sfx("turn")
            show(banner: p == 0 ? "你的回合" : "\(foe.name)的回合", for: 0.9)
            return 1.05
        case .phase(let ph):
            set()
            if ph == .battle { show(banner: "战斗阶段", for: 0.55); return 0.6 }
            return 0.06
        case .draw: set(); sfx("card"); return 0.2
        case .summon(_, _, let up): set(); sfx(up ? "summon" : "card"); return up ? 0.6 : 0.4
        case let .tribute(p, z): set(); flash("s\(p)-\(z)"); sfx("break"); return 0.45
        case .setBack: set(); sfx("card"); return 0.35
        case let .activate(p, id):
            set()
            sfx(CardDB.card(id).kind == .trap ? "trap" : "spell")
            withAnimation(.spring(response: 0.3, dampingFraction: 0.7)) { splash = Splash(side: p, card: id) }
            DispatchQueue.main.asyncAfter(deadline: .now() + k(1.05)) { [weak self] in withAnimation(.easeIn(duration: 0.18)) { self?.splash = nil } }
            return 1.25
        case .flip: set(); sfx("card"); return 0.5
        case .position: set(); sfx("card"); return 0.35
        case let .attack(p, z, t):
            set(); sfx("attack")
            withAnimation(.easeIn(duration: k(0.22))) { lunge = Lunge(side: p, zone: z, target: t) }
            DispatchQueue.main.asyncAfter(deadline: .now() + k(0.32)) { [weak self] in withAnimation(.easeOut(duration: 0.25)) { self?.lunge = nil } }
            return 0.7
        case let .damage(p, n):
            set(); sfx("hit")
            popup(p, "-\(n)", good: false)
            if n >= 1000 { withAnimation(.default) { shake = true }; DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { [weak self] in self?.shake = false } }
            return 0.8
        case let .heal(p, n): set(); sfx("heal"); popup(p, "+\(n)", good: true); return 0.6
        case let .destroy(p, z, back): set(); flash("\(back ? "b" : "s")\(p)-\(z)"); sfx("break"); return 0.5
        case .note(let s):
            set()
            withAnimation { note = s }
            DispatchQueue.main.asyncAfter(deadline: .now() + k(1.6)) { [weak self] in if self?.note == s { withAnimation { self?.note = nil } } }
            return 1.0
        case .win(let p): set(); sfx(p == 0 ? "win" : "lose"); return 0.7
        }
    }
    private func show(banner b: String, for t: Double) {
        withAnimation(.spring(response: 0.3, dampingFraction: 0.8)) { banner = b }
        DispatchQueue.main.asyncAfter(deadline: .now() + k(t)) { [weak self] in if self?.banner == b { withAnimation(.easeIn(duration: 0.2)) { self?.banner = nil } } }
    }
    private func flash(_ key: String) {
        withAnimation(.easeOut(duration: 0.15)) { flashKey = key }
        DispatchQueue.main.asyncAfter(deadline: .now() + k(0.42)) { [weak self] in if self?.flashKey == key { self?.flashKey = nil } }
    }
    private func popup(_ side: Int, _ text: String, good: Bool) {
        let p = Popup(side: side, text: text, good: good)
        withAnimation(.spring()) { popups.append(p) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.3) { [weak self] in withAnimation(.easeIn(duration: 0.3)) { self?.popups.removeAll { $0.id == p.id } } }
    }
    private func finish(_ won: Bool) {
        idle = false
        withAnimation(.spring(response: 0.5, dampingFraction: 0.8)) { result = won }
    }

    // MARK: player input
    func handCard(_ i: Int) -> Card? { i < view.side[0].hand.count ? CardDB.card(view.side[0].hand[i].card) : nil }
    func targetSide(_ c: Card) -> Int { if case .destroyOne = c.effect { return 1 }; return 0 }
    func playable(_ i: Int) -> Bool {
        guard idle, let c = handCard(i) else { return false }
        switch c.kind {
        case .spirit: return duel.canNormalSummon(0, hand: i)
        case .spell: return duel.canActivate(0, hand: i)
        case .trap: return duel.canSetTrap(0, hand: i)
        }
    }
    private func after() {
        selHand = nil; selField = nil; mode = .none
        idle = false
        advance()
    }
    func tapHand(_ i: Int) {
        guard let c = handCard(i) else { return }
        sfx("select")
        mode = .none; selField = nil
        selHand = selHand == i ? nil : i
        detail = c.id; detailHidden = false
    }
    func summon(faceDown: Bool) {
        guard idle, let i = selHand, let c = handCard(i), duel.canNormalSummon(0, hand: i) else { return }
        if c.tributes > 0 { mode = .tribute(hand: i, faceDown: faceDown, chosen: []); return }
        if duel.summon(0, hand: i, faceDown: faceDown, tributes: []) { after() }
    }
    func activate() {
        guard idle, let i = selHand, let c = handCard(i) else { return }
        if c.kind == .trap { if duel.setTrap(0, hand: i) { after() }; return }
        guard duel.canActivate(0, hand: i) else { return }
        if duel.spellTargets(0, c) != nil { mode = .spellTarget(hand: i); return }
        if duel.activateSpell(0, hand: i, target: nil) { after() }
    }
    func tapZone(side: Int, zone: Int, back: Bool) {
        let S = view.side[side]
        switch mode {
        case let .tribute(h, fd, chosen):
            guard side == 0, !back, S.spirits[zone] != nil, let c = handCard(h) else { mode = .none; return }
            var ch = chosen
            if let j = ch.firstIndex(of: zone) { ch.remove(at: j) } else { ch.append(zone) }
            sfx("select")
            if ch.count >= c.tributes { if duel.summon(0, hand: h, faceDown: fd, tributes: ch) { after() } else { mode = .none } }
            else { mode = .tribute(hand: h, faceDown: fd, chosen: ch) }
            return
        case let .spellTarget(h):
            guard let c = handCard(h), !back, side == targetSide(c), duel.spellTargets(0, c)?.contains(zone) == true else { mode = .none; return }
            if duel.activateSpell(0, hand: h, target: zone) { after() }
            return
        case let .attack(z):
            if side == 1, !back, S.spirits[zone] != nil { if duel.declareAttack(0, z, target: zone) { after() }; return }
            mode = .none
            if side == 0 && zone == z && !back { return }
        case .none: break
        }
        sfx("select")
        selHand = nil
        selField = FieldSel(side: side, zone: zone, back: back)
        if back {
            if let b = S.back[zone] { detail = b.card; detailHidden = side == 1 } else { detail = nil }
        } else if let sp = S.spirits[zone] {
            detail = sp.card; detailHidden = side == 1 && !sp.faceUp
            if side == 0 && idle && duel.canAttack(0, zone) { mode = .attack(zone: zone) }
        } else { detail = nil }
    }
    var isAttackMode: Bool { if case .attack = mode { return true }; return false }
    func attackDirect() {
        guard case let .attack(z) = mode, view.side[1].spiritCount == 0 else { return }
        if duel.declareAttack(0, z, target: nil) { after() }
    }
    func changePosition() { if let f = selField, f.side == 0, !f.back, duel.changePosition(0, f.zone) { after() } }
    func flipSummon() { if let f = selField, f.side == 0, !f.back, duel.flipSummon(0, f.zone) { after() } }
    func enterBattle() { if duel.enterBattle(0) { after() } }
    func endBattle() { if duel.endBattle(0) { after() } }
    func endTurn() { if duel.endTurn(0) { after() } }
    func answerTrap(_ i: Int?) { trapAsk = nil; duel.answer(i); idle = false; advance() }
    func surrender() { guard result == nil else { return }; sfx("lose"); finish(false) }

    var hint: String? {
        guard tutorial, idle else { return nil }
        let s = view
        if case .tribute = mode { return "选择要作为祭品的灵（点你场上的灵）。" }
        if case .spellTarget = mode { return "点选这张术卡的对象。" }
        if case .attack = mode { return s.side[1].spiritCount == 0 ? "对手场上没有灵——点「直接攻击」！" : "点对手的一只灵发动攻击。攻击力高的一方获胜，差值会成为伤害。" }
        switch s.phase {
        case .main1:
            if !s.normalSummoned { return "① 点一张手牌里的「灵」卡，再点「召唤」。每回合只能召唤一次，★5 以上需要祭品。" }
            if s.side[0].hand.contains(where: { CardDB.card($0.card).kind == .trap }) && s.side[0].freeBack() != nil { return "② 陷阱卡可以先「盖放」，从下一回合起，对手攻击时就能发动。" }
            if s.turn == 1 { return "先攻的第一回合不能攻击。准备好了就点「结束回合」。" }
            return "③ 点「进入战斗」，然后点你的灵、再点对手的灵来攻击。"
        case .battle: return "点你攻击表示的灵来攻击。打完点「结束战斗」。"
        case .main2: return "战斗之后还能盖放卡片。点「结束回合」交给对手。"
        default: return nil
        }
    }
}

// MARK: - the duel screen
struct DuelView: View {
    @ObservedObject var ctl: DuelController
    var rewardText: String = ""
    var body: some View {
        GeometryReader { geo in
            let W = geo.size.width, H = geo.size.height
            let land = W > H * 1.05
            let panelW: CGFloat = land ? min(380, max(300, W * 0.29)) : W
            let panelH: CGFloat = land ? H : min(300, H * 0.27)
            let boardW = land ? W - panelW : W
            let boardH = land ? H : H - panelH
            let Z = max(60, min((boardH - 44) / 5.15, (boardW - 40) / 5.45))
            ZStack {
                DuelMat()
                if land {
                    HStack(spacing: 0) {
                        board(Z, boardW, boardH).frame(width: boardW, height: boardH)
                        panel(Z, land: true).frame(width: panelW, height: panelH)
                    }
                } else {
                    VStack(spacing: 0) {
                        board(Z, boardW, boardH).frame(width: boardW, height: boardH)
                        panel(Z, land: false).frame(width: panelW, height: panelH)
                    }
                }
                overlays(Z, W, H)
            }
            .offset(x: ctl.shake ? 8 : 0)
            .animation(ctl.shake ? .default.repeatCount(3, autoreverses: true).speed(4) : .default, value: ctl.shake)
        }
        .ignoresSafeArea()
        .statusBarHidden(true)
    }

    // MARK: board
    private func board(_ Z: CGFloat, _ bw: CGFloat, _ bh: CGFloat) -> some View {
        let gap = Z * 0.08
        let attackRow = ctl.lunge?.side
        return VStack(spacing: 6) {
            oppHand(Z).frame(height: Z * 0.4)
            row(side: 1, back: true, Z, gap).zIndex(attackRow == 1 ? 5 : 0)
            row(side: 1, back: false, Z, gap).zIndex(attackRow == 1 ? 6 : 0)
            centerStrip(Z).frame(height: Z * 0.2)
            row(side: 0, back: false, Z, gap).zIndex(attackRow == 0 ? 6 : 0)
            row(side: 0, back: true, Z, gap).zIndex(attackRow == 0 ? 5 : 0)
            myHand(Z, bw).frame(height: Z * 1.08)
        }
        .padding(.vertical, 8)
        .frame(width: bw, height: bh)
    }
    private func row(side: Int, back: Bool, _ Z: CGFloat, _ gap: CGFloat) -> some View {
        HStack(spacing: gap) {
            ForEach(0..<5, id: \.self) { z in
                if back { backZone(side, z, Z) } else { spiritZone(side, z, Z, gap) }
            }
        }
    }
    private func spiritZone(_ side: Int, _ z: Int, _ Z: CGFloat, _ gap: CGFloat) -> some View {
        let sp = ctl.view.side[side].spirits[z]
        let hl = highlight(side, z)
        var off = CGSize.zero
        if let l = ctl.lunge, l.side == side, l.zone == z {
            let dir: CGFloat = side == 0 ? -1 : 1
            if let t = l.target { off = CGSize(width: CGFloat(t - z) * (Z + gap), height: dir * (Z + Z * 0.2 + 12) * 0.9) }
            else { off = CGSize(width: CGFloat(2 - z) * (Z + gap), height: dir * Z * 2.0) }
        }
        let flashing = ctl.flashKey == "s\(side)-\(z)"
        return ZStack {
            ZoneFrame(w: Z, h: Z, hl: hl)
            if let sp = sp {
                Group {
                    if sp.faceUp { CardFace(card: sp.c, width: Z * 0.69, compact: true, atk: sp.atk, def: sp.def) }
                    else {
                        ZStack(alignment: .topTrailing) {
                            CardBack(width: Z * 0.69)
                            if side == 0 { Text(sp.c.icon).font(.system(size: Z * 0.16)).padding(4).background(Circle().fill(.black.opacity(0.4))).padding(4).rotationEffect(.degrees(sp.defense ? -90 : 0)) }
                        }
                    }
                }
                .rotationEffect(.degrees(sp.defense ? -90 : 0))
                .saturation(side == 0 && sp.attacked && ctl.view.phase == .battle ? 0.35 : 1)
                .shadow(color: .black.opacity(0.5), radius: 6, y: 3)
                .overlay { if flashing { RoundedRectangle(cornerRadius: 6).fill(Color.white.opacity(0.85)) } }
                .scaleEffect(flashing ? 0.75 : (ctl.lunge?.side == side && ctl.lunge?.zone == z ? 1.12 : 1))
                .opacity(flashing ? 0.6 : 1)
                .id(sp.uid)
                .transition(.asymmetric(insertion: .scale(scale: 1.6).combined(with: .opacity), removal: .scale(scale: 0.4).combined(with: .opacity)))
            }
        }
        .frame(width: Z, height: Z)
        .offset(off)
        .zIndex(off == .zero ? 0 : 10)
        .contentShape(Rectangle())
        .onTapGesture { ctl.tapZone(side: side, zone: z, back: false) }
    }
    private func backZone(_ side: Int, _ z: Int, _ Z: CGFloat) -> some View {
        let b = ctl.view.side[side].back[z], s = Z * 0.72
        let flashing = ctl.flashKey == "b\(side)-\(z)"
        let sel = ctl.selField == DuelController.FieldSel(side: side, zone: z, back: true)
        return ZStack {
            ZoneFrame(w: Z, h: s, hl: sel ? .selected : .none)
            if let b = b {
                ZStack(alignment: .bottomTrailing) {
                    CardBack(width: s * 0.68)
                    if side == 0 { Text(CardDB.card(b.card).icon).font(.system(size: s * 0.2)).padding(3).background(Circle().fill(.black.opacity(0.45))).padding(3) }
                }
                .overlay { if flashing { RoundedRectangle(cornerRadius: 4).fill(Color.white.opacity(0.85)) } }
                .scaleEffect(flashing ? 0.7 : 1)
                .shadow(color: .black.opacity(0.45), radius: 4, y: 2)
                .id(b.uid)
                .transition(.scale(scale: 0.5).combined(with: .opacity))
            }
        }
        .frame(width: Z, height: s)
        .contentShape(Rectangle())
        .onTapGesture { ctl.tapZone(side: side, zone: z, back: true) }
    }
    private func highlight(_ side: Int, _ z: Int) -> ZoneFrame.HL {
        let S = ctl.view.side[side]
        switch ctl.mode {
        case let .tribute(_, _, chosen): if side == 0 && S.spirits[z] != nil { return chosen.contains(z) ? .chosen : .candidate }
        case let .spellTarget(h):
            if let c = ctl.handCard(h), side == ctl.targetSide(c), ctl.duel.spellTargets(0, c)?.contains(z) == true { return .candidate }
        case let .attack(az):
            if side == 1 && S.spirits[z] != nil { return .target }
            if side == 0 && z == az { return .chosen }
        case .none: break
        }
        if let f = ctl.selField, f.side == side, f.zone == z, !f.back { return .selected }
        if side == 0 && ctl.idle && ctl.view.phase == .battle && ctl.duel.canAttack(0, z) { return .candidate }
        return .none
    }
    private func oppHand(_ Z: CGFloat) -> some View {
        let n = ctl.view.side[1].hand.count, w = Z * 0.34
        return HStack(spacing: n > 1 ? min(4, (Z * 4 - CGFloat(n) * w) / CGFloat(n - 1)) : 0) {
            ForEach(ctl.view.side[1].hand) { _ in CardBack(width: w).rotationEffect(.degrees(180)) }
        }
        .offset(y: -Z * 0.12)
    }
    private func myHand(_ Z: CGFloat, _ bw: CGFloat) -> some View {
        let hand = ctl.view.side[0].hand, n = hand.count, w = Z * 0.74
        let avail = bw - 30
        let sp: CGFloat = n > 1 ? min(10, (avail - CGFloat(n) * w) / CGFloat(n - 1)) : 0
        return HStack(spacing: sp) {
            ForEach(Array(hand.enumerated()), id: \.element.uid) { i, hc in
                let sel = ctl.selHand == i, ok = ctl.playable(i)
                CardFace(card: CardDB.card(hc.card), width: w)
                    .overlay(RoundedRectangle(cornerRadius: w * 0.06).stroke(sel ? Color.white : (ok ? Color(red: 0.5, green: 1, blue: 0.7) : .clear), lineWidth: sel ? 3 : 2))
                    .shadow(color: ok ? Color(red: 0.4, green: 1, blue: 0.6).opacity(0.5) : .black.opacity(0.5), radius: ok ? 8 : 4)
                    .offset(y: sel ? -Z * 0.24 : Z * 0.06)
                    .scaleEffect(sel ? 1.06 : 1, anchor: .bottom)
                    .zIndex(sel ? 3 : Double(i) * 0.01)
                    .onTapGesture { withAnimation(.spring(response: 0.25, dampingFraction: 0.8)) { ctl.tapHand(i) } }
                    .transition(.asymmetric(insertion: .move(edge: .bottom).combined(with: .opacity), removal: .scale(scale: 0.6).combined(with: .opacity)))
            }
        }
        .frame(width: bw)
    }
    private func centerStrip(_ Z: CGFloat) -> some View {
        HStack(spacing: 6) {
            ForEach([(Phase.main1, "主要"), (.battle, "战斗"), (.main2, "主要2"), (.end, "结束")], id: \.1) { item in
                let ph = item.0, name = item.1
                let on = ctl.view.phase == ph
                Text(name).font(.system(size: max(11, Z * 0.09), weight: on ? .heavy : .medium))
                    .padding(.horizontal, 10).padding(.vertical, 3)
                    .background(Capsule().fill(on ? (ctl.view.cur == 0 ? Color(red: 0.95, green: 0.5, blue: 0.62) : Color(red: 0.45, green: 0.5, blue: 0.85)) : Color.white.opacity(0.08)))
                    .foregroundStyle(.white.opacity(on ? 1 : 0.5))
            }
            Text("第 \(ctl.view.turn) 回合").font(.system(size: max(11, Z * 0.085), weight: .semibold).monospacedDigit()).foregroundStyle(.white.opacity(0.6)).padding(.leading, 8)
        }
    }

    // MARK: side panel
    private func panel(_ Z: CGFloat, land: Bool) -> some View {
        Group {
            if land {
                VStack(spacing: 10) {
                    plate(1)
                    detailArea(Z, land: true)
                    Spacer(minLength: 0)
                    actionButtons
                    phaseButtons
                    plate(0)
                }
                .padding(.horizontal, 14).padding(.vertical, 16)
            } else {
                HStack(alignment: .top, spacing: 10) {
                    detailArea(Z, land: false)
                    VStack(spacing: 8) { plate(1); actionButtons; phaseButtons; plate(0) }
                }
                .padding(10)
            }
        }
        .background(LinearGradient(colors: [Color(red: 0.1, green: 0.07, blue: 0.16).opacity(0.92), Color(red: 0.06, green: 0.04, blue: 0.1).opacity(0.95)], startPoint: .top, endPoint: .bottom))
    }
    private func plate(_ side: Int) -> some View {
        let S = ctl.view.side[side], lp = S.lp
        let col = side == 0 ? Color(red: 0.98, green: 0.55, blue: 0.68) : Color(red: 0.55, green: 0.62, blue: 1.0)
        return HStack(spacing: 10) {
            Text(side == 0 ? "🙂" : ctl.foe.icon).font(.system(size: 26)).frame(width: 46, height: 46)
                .background(Circle().fill(col.opacity(0.25))).overlay(Circle().stroke(col, lineWidth: 2))
            VStack(alignment: .leading, spacing: 3) {
                HStack {
                    Text(side == 0 ? "你" : ctl.foe.name).font(.system(size: 14, weight: .bold)).foregroundStyle(.white)
                    Spacer()
                    Text("\(lp)").font(.system(size: 22, weight: .heavy, design: .rounded).monospacedDigit()).foregroundStyle(lp <= 1000 ? Color(red: 1, green: 0.45, blue: 0.4) : .white)
                        .contentTransition(.numericText(value: Double(lp)))
                        .animation(.easeOut(duration: 0.6), value: lp)
                }
                GeometryReader { g in
                    ZStack(alignment: .leading) {
                        Capsule().fill(.white.opacity(0.12))
                        Capsule().fill(LinearGradient(colors: [col, col.opacity(0.6)], startPoint: .leading, endPoint: .trailing))
                            .frame(width: g.size.width * CGFloat(min(1, Double(lp) / 4000)))
                            .animation(.easeOut(duration: 0.6), value: lp)
                    }
                }
                .frame(height: 7)
                HStack(spacing: 10) {
                    Label("\(S.deck.count)", systemImage: "rectangle.stack").font(.system(size: 11, weight: .semibold))
                    Label("\(S.hand.count)", systemImage: "hand.raised").font(.system(size: 11, weight: .semibold))
                    Button { ctl.graveSide = side } label: { Label("\(S.grave.count)", systemImage: "archivebox").font(.system(size: 11, weight: .semibold)) }
                }
                .foregroundStyle(.white.opacity(0.65))
            }
        }
        .padding(10)
        .background(RoundedRectangle(cornerRadius: 14).fill(.white.opacity(0.06)))
        .overlay(alignment: .center) {
            ZStack {
                ForEach(ctl.popups.filter { $0.side == side }) { p in
                    Text(p.text).font(.system(size: 34, weight: .black, design: .rounded))
                        .foregroundStyle(p.good ? Color(red: 0.5, green: 1, blue: 0.6) : Color(red: 1, green: 0.35, blue: 0.3))
                        .shadow(color: .black, radius: 3)
                        .transition(.move(edge: .bottom).combined(with: .opacity))
                }
            }
            .allowsHitTesting(false)
        }
    }
    private func detailArea(_ Z: CGFloat, land: Bool) -> some View {
        VStack(spacing: 8) {
            if let id = ctl.detail {
                let w = land ? min(220, Z * 1.45) : min(170, Z * 1.15)
                if ctl.detailHidden { CardBack(width: w) } else { CardFace(card: CardDB.card(id), width: w) }
            } else {
                VStack(spacing: 8) {
                    Text("点一张卡查看").font(.system(size: 13)).foregroundStyle(.white.opacity(0.4))
                }
                .frame(height: land ? 120 : 80)
            }
            if let h = ctl.hint {
                Text(h).font(.system(size: 14, weight: .medium)).foregroundStyle(inkColor).multilineTextAlignment(.leading)
                    .padding(10).frame(maxWidth: .infinity, alignment: .leading)
                    .background(RoundedRectangle(cornerRadius: 10).fill(Color(red: 1, green: 0.95, blue: 0.75)))
            }
        }
    }
    @ViewBuilder private var actionButtons: some View {
        if ctl.idle {
            VStack(spacing: 8) {
                if let i = ctl.selHand, let c = ctl.handCard(i) {
                    switch c.kind {
                    case .spirit:
                        let ok = ctl.duel.canNormalSummon(0, hand: i)
                        HStack(spacing: 8) {
                            btn(c.tributes > 0 ? "祭品召唤 ×\(c.tributes)" : "召唤", ok, .pink) { ctl.summon(faceDown: false) }
                            btn("盖放（守备）", ok, .indigo) { ctl.summon(faceDown: true) }
                        }
                        if !ok { Text(ctl.view.normalSummoned ? "这回合已经召唤过了" : (ctl.view.phase == .battle ? "战斗阶段不能召唤" : "祭品不够或场上已满")).font(.caption).foregroundStyle(.white.opacity(0.5)) }
                    case .spell: btn("发动", ctl.duel.canActivate(0, hand: i), .teal) { ctl.activate() }
                    case .trap: btn("盖放陷阱", ctl.duel.canSetTrap(0, hand: i), .purple) { ctl.activate() }
                    }
                }
                if let f = ctl.selField, f.side == 0, !f.back, ctl.view.side[0].spirits[f.zone] != nil {
                    HStack(spacing: 8) {
                        if ctl.duel.canFlip(0, f.zone) { btn("反转召唤", true, .pink) { ctl.flipSummon() } }
                        if ctl.duel.canChangePosition(0, f.zone) { btn("改变表示形式", true, .indigo) { ctl.changePosition() } }
                    }
                }
                if ctl.isAttackMode && ctl.view.side[1].spiritCount == 0 { btn("直接攻击！", true, .red) { ctl.attackDirect() } }
                if ctl.mode != .none { btn("取消", true, .gray) { ctl.mode = .none } }
            }
        }
    }
    @ViewBuilder private var phaseButtons: some View {
        HStack(spacing: 8) {
            if ctl.idle {
                switch ctl.view.phase {
                case .main1:
                    btn("进入战斗", ctl.duel.canEnterBattle(0), .orange) { ctl.enterBattle() }
                    btn("结束回合", true, .gray) { ctl.endTurn() }
                case .battle: btn("结束战斗", true, .orange) { ctl.endBattle() }
                case .main2: btn("结束回合", true, .gray) { ctl.endTurn() }
                default: EmptyView()
                }
            } else {
                Text(ctl.view.cur == 1 ? "\(ctl.foe.name)思考中…" : " ").font(.system(size: 14)).foregroundStyle(.white.opacity(0.6)).frame(maxWidth: .infinity)
            }
            Button { ctl.fast.toggle() } label: {
                Image(systemName: ctl.fast ? "forward.fill" : "forward").font(.system(size: 15, weight: .bold)).frame(width: 40, height: 40)
                    .background(Circle().fill(.white.opacity(ctl.fast ? 0.3 : 0.1))).foregroundStyle(.white)
            }
        }
    }
    private func btn(_ t: String, _ on: Bool, _ c: Color, _ a: @escaping () -> Void) -> some View {
        Button(action: a) {
            Text(t).font(.system(size: 16, weight: .bold)).lineLimit(1).minimumScaleFactor(0.7)
                .frame(maxWidth: .infinity).padding(.vertical, 11)
                .background(RoundedRectangle(cornerRadius: 12).fill(c.opacity(on ? 0.85 : 0.2)))
                .foregroundStyle(.white.opacity(on ? 1 : 0.4))
        }
        .disabled(!on)
    }

    // MARK: overlays
    @ViewBuilder private func overlays(_ Z: CGFloat, _ W: CGFloat, _ H: CGFloat) -> some View {
        if let b = ctl.banner {
            Text(b).font(.system(size: 40, weight: .heavy, design: .serif)).foregroundStyle(.white)
                .padding(.horizontal, 60).padding(.vertical, 14)
                .background(LinearGradient(colors: [.clear, Color(red: 0.75, green: 0.1, blue: 0.25).opacity(0.85), Color(red: 0.75, green: 0.1, blue: 0.25).opacity(0.85), .clear], startPoint: .leading, endPoint: .trailing))
                .shadow(color: .black.opacity(0.6), radius: 10)
                .transition(.asymmetric(insertion: .move(edge: .leading).combined(with: .opacity), removal: .move(edge: .trailing).combined(with: .opacity)))
                .allowsHitTesting(false)
        }
        if let s = ctl.splash {
            VStack(spacing: 10) {
                CardFace(card: CardDB.card(s.card), width: min(Z * 1.6, 260))
                    .shadow(color: (CardDB.card(s.card).kind == .trap ? Color.red : Color.cyan).opacity(0.8), radius: 30)
                Text(s.side == 0 ? "发动！" : "\(ctl.foe.name) 发动！").font(.system(size: 24, weight: .heavy)).foregroundStyle(.white).shadow(radius: 6)
            }
            .transition(.scale(scale: 0.3).combined(with: .opacity))
            .allowsHitTesting(false)
        }
        if let n = ctl.note {
            VStack { Spacer()
                Text(n).font(.system(size: 17, weight: .semibold)).foregroundStyle(.white).padding(.horizontal, 18).padding(.vertical, 10)
                    .background(Capsule().fill(.black.opacity(0.7)))
                Spacer().frame(height: H * 0.5) }
                .transition(.opacity).allowsHitTesting(false)
        }
        if let opts = ctl.trapAsk { trapPrompt(opts) }
        if let gs = ctl.graveSide { graveList(gs) }
        if let r = ctl.result { resultCard(r) }
    }
    private func trapPrompt(_ opts: [Int]) -> some View {
        let atk: String = {
            if let pd = ctl.duel.pending, case let .attackTrap(p, z, t, _) = pd, let a = ctl.duel.s.side[p].spirits[z] {
                let tgt = t.flatMap { ctl.duel.s.side[0].spirits[$0] }.map { "你的「\($0.c.jp)」" } ?? "你"
                return "\(ctl.foe.name)的「\(a.c.jp)」（攻 \(a.atk)）攻击了\(tgt)！"
            }
            if let pd = ctl.duel.pending, case let .summonTrap(p, z, _) = pd, let a = ctl.duel.s.side[p].spirits[z] { return "\(ctl.foe.name)召唤了「\(a.c.jp)」（攻 \(a.atk)）！" }
            return "对手行动了！"
        }()
        return ZStack {
            Color.black.opacity(0.45).ignoresSafeArea()
            VStack(spacing: 14) {
                Text(atk).font(.system(size: 18, weight: .bold)).foregroundStyle(.white).multilineTextAlignment(.center)
                Text("要发动陷阱吗？").font(.system(size: 15)).foregroundStyle(.white.opacity(0.8))
                HStack(spacing: 14) {
                    ForEach(opts, id: \.self) { i in
                        if let b = ctl.duel.s.side[0].back[i] {
                            Button { ctl.answerTrap(i) } label: {
                                VStack(spacing: 6) { CardFace(card: CardDB.card(b.card), width: 120); Text("发动").font(.system(size: 15, weight: .bold)).foregroundStyle(.white) }
                            }
                        }
                    }
                }
                Button { ctl.answerTrap(nil) } label: {
                    Text("不发动").font(.system(size: 16, weight: .bold)).padding(.horizontal, 30).padding(.vertical, 10)
                        .background(Capsule().fill(.white.opacity(0.18))).foregroundStyle(.white)
                }
            }
            .padding(24).background(RoundedRectangle(cornerRadius: 20).fill(Color(red: 0.12, green: 0.08, blue: 0.18).opacity(0.95)))
        }
    }
    private func graveList(_ side: Int) -> some View {
        let g = ctl.view.side[side].grave
        return ZStack {
            Color.black.opacity(0.5).ignoresSafeArea().onTapGesture { ctl.graveSide = nil }
            VStack(spacing: 10) {
                Text(side == 0 ? "你的墓地" : "\(ctl.foe.name)的墓地").font(.system(size: 17, weight: .bold)).foregroundStyle(.white)
                if g.isEmpty { Text("空的").foregroundStyle(.white.opacity(0.5)).padding(30) }
                ScrollView(.horizontal) {
                    HStack(spacing: 8) { ForEach(Array(g.enumerated()), id: \.offset) { item in CardFace(card: CardDB.card(item.element), width: 110) } }.padding(6)
                }
                .frame(maxWidth: 700)
                Button("关闭") { ctl.graveSide = nil }.font(.system(size: 16, weight: .semibold)).foregroundStyle(.white)
            }
            .padding(20).background(RoundedRectangle(cornerRadius: 18).fill(Color(red: 0.1, green: 0.07, blue: 0.16)))
        }
    }
    private func resultCard(_ won: Bool) -> some View {
        ZStack {
            Color.black.opacity(0.55).ignoresSafeArea()
            VStack(spacing: 14) {
                Text(won ? "胜利！" : "败北……").font(.system(size: 64, weight: .black, design: .serif))
                    .foregroundStyle(won ? LinearGradient(colors: [goldA, goldB], startPoint: .top, endPoint: .bottom) : LinearGradient(colors: [.white.opacity(0.8), .gray], startPoint: .top, endPoint: .bottom))
                    .shadow(color: .black.opacity(0.6), radius: 10)
                Text(won ? "你赢了\(ctl.foe.name)！" : "输给了\(ctl.foe.name)。卡组调整一下再来吧。").font(.system(size: 18, weight: .medium)).foregroundStyle(.white)
                Button { ctl.onFinish?(won) } label: {
                    Text("继续").font(.system(size: 20, weight: .bold)).padding(.horizontal, 50).padding(.vertical, 14)
                        .background(Capsule().fill(Color(red: 0.95, green: 0.55, blue: 0.68))).foregroundStyle(.white)
                }
                .padding(.top, 10)
            }
            .transition(.scale.combined(with: .opacity))
        }
    }
}

/// A zone on the mat: dashed gold outline and a faint crest; lights up when it can be chosen.
struct ZoneFrame: View {
    enum HL { case none, candidate, chosen, target, selected }
    let w: CGFloat
    let h: CGFloat
    var hl: HL = .none
    var body: some View {
        let col: Color = {
            switch hl {
            case .none: return goldA.opacity(0.28)
            case .candidate: return Color(red: 0.5, green: 1, blue: 0.7)
            case .chosen: return Color(red: 1, green: 0.85, blue: 0.3)
            case .target: return Color(red: 1, green: 0.35, blue: 0.3)
            case .selected: return .white
            }
        }()
        let m = min(w, h)
        ZStack {
            RoundedRectangle(cornerRadius: m * 0.08).fill(.white.opacity(hl == .none ? 0.03 : 0.1))
            RoundedRectangle(cornerRadius: m * 0.08).stroke(col, style: StrokeStyle(lineWidth: hl == .none ? 1.2 : 2.5, dash: hl == .none ? [6, 5] : []))
            SakuraCrest().fill(goldA.opacity(0.06)).frame(width: m * 0.45, height: m * 0.45)
        }
        .frame(width: w, height: h)
        .shadow(color: hl == .none ? .clear : col.opacity(0.7), radius: 8)
    }
}

/// The cloth the cards are played on.
struct DuelMat: View {
    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(red: 0.16, green: 0.1, blue: 0.28), Color(red: 0.07, green: 0.05, blue: 0.14), Color(red: 0.18, green: 0.08, blue: 0.2)], startPoint: .top, endPoint: .bottom)
            Seigaiha(color: goldA).opacity(0.18)
            RadialGradient(colors: [.clear, .black.opacity(0.55)], center: .center, startRadius: 200, endRadius: 900)
        }
        .ignoresSafeArea()
    }
}

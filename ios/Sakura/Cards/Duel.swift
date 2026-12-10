import Foundation

/// Rules engine for 式神札 (an original card battle in the style of the classic monster-card games):
/// 4000 life, 5 spirit zones and 5 spell/trap zones, one normal summon a turn, tributes for ★5+,
/// attack / face-down defense, traps that answer attacks and summons.
/// Every change appends an event together with a snapshot of the state, so the UI can play them back one by one.
enum Phase: Int { case draw, main1, battle, main2, end }

struct FieldSpirit: Equatable {
    var card: Int
    var uid: Int
    var faceUp: Bool
    var defense: Bool
    var atkBonus = 0, defBonus = 0
    var summonTurn: Int
    var attacked = false
    var posChanged = false
    var c: Card { CardDB.card(card) }
    var atk: Int { max(0, c.atk + atkBonus) }
    var def: Int { max(0, c.def + defBonus) }
}
struct FieldBack: Equatable { var card: Int; var uid: Int; var setTurn: Int }
struct HandCard: Equatable, Identifiable { var card: Int; var uid: Int; var id: Int { uid } }

struct DuelSide {
    var name: String
    var lp = 4000
    var deck: [Int] = []
    var hand: [HandCard] = []
    var grave: [Int] = []
    var spirits: [FieldSpirit?] = Array(repeating: nil, count: 5)
    var back: [FieldBack?] = Array(repeating: nil, count: 5)
    func freeSpirit() -> Int? { spirits.firstIndex { $0 == nil } }
    func freeBack() -> Int? { back.firstIndex { $0 == nil } }
    var spiritCount: Int { spirits.reduce(0) { $0 + ($1 == nil ? 0 : 1) } }
    var backCount: Int { back.reduce(0) { $0 + ($1 == nil ? 0 : 1) } }
}

struct DuelState {
    var side: [DuelSide]
    var turn = 0
    var cur = 0
    var phase = Phase.draw
    var normalSummoned = false
    var winner: Int?
}

enum DuelEvent {
    case start
    case turn(Int)
    case phase(Phase)
    case draw(Int)
    case summon(Int, Int, Bool)        // side, zone, face up
    case tribute(Int, Int)             // side, zone (before it leaves)
    case setBack(Int, Int)
    case activate(Int, Int)            // side, card id
    case flip(Int, Int)
    case position(Int, Int)
    case attack(Int, Int, Int?)        // side, zone, target zone (nil = direct)
    case damage(Int, Int)
    case heal(Int, Int)
    case destroy(Int, Int, Bool)       // side, zone, spell/trap row (before it leaves)
    case note(String)
    case win(Int)
}

enum DuelAction {
    case summon(hand: Int, faceDown: Bool, tributes: [Int])
    case spell(hand: Int, target: Int?)
    case setTrap(hand: Int)
    case position(zone: Int)
    case flip(zone: Int)
    case enterBattle
    case attack(zone: Int, target: Int?)
    case endBattle
    case endTurn
}

final class Duel {
    enum Pending {
        case attackTrap(att: Int, zone: Int, target: Int?, options: [Int])
        case summonTrap(side: Int, zone: Int, options: [Int])
    }
    private(set) var s: DuelState
    private(set) var log: [(DuelEvent, DuelState)] = []
    private(set) var pending: Pending?
    let ai: [DuelAI?]
    private var uidSeq = 0
    private var rng: Rng

    init(names: (String, String), decks: ([Int], [Int]), ai: (DuelAI?, DuelAI?), first: Int, seed: UInt32) {
        rng = Rng(seed)
        self.ai = [ai.0, ai.1]
        s = DuelState(side: [DuelSide(name: names.0), DuelSide(name: names.1)])
        s.side[0].deck = shuffled(decks.0)
        s.side[1].deck = shuffled(decks.1)
        s.cur = first
        emit(.start)
        for p in [first, 1 - first] { for _ in 0..<5 { drawOne(p, quiet: true) } }
        emit(.note(first == 0 ? "你先攻" : "对手先攻"))
        beginTurn()
    }
    private func shuffled(_ a: [Int]) -> [Int] {
        var a = a
        if a.count > 1 { for i in stride(from: a.count - 1, to: 0, by: -1) { a.swapAt(i, Int(rng.next() * Float(i + 1)) % (i + 1)) } }
        return a
    }
    private func nextUID() -> Int { uidSeq += 1; return uidSeq }
    private func emit(_ e: DuelEvent) { log.append((e, s)) }

    // MARK: basics
    private func drawOne(_ p: Int, quiet: Bool = false) {
        guard s.winner == nil else { return }
        if s.side[p].deck.isEmpty { lose(p, "\(s.side[p].name)的卡组抽完了"); return }
        let c = s.side[p].deck.removeLast()
        s.side[p].hand.append(HandCard(card: c, uid: nextUID()))
        if !quiet { emit(.draw(p)) }
    }
    func draw(_ p: Int, _ n: Int) { for _ in 0..<n { drawOne(p) } }
    private func lose(_ p: Int, _ why: String) {
        guard s.winner == nil else { return }
        s.winner = 1 - p
        if !why.isEmpty { emit(.note(why)) }
        emit(.win(1 - p))
    }
    private func damage(_ p: Int, _ n: Int) {
        guard n > 0, s.winner == nil else { return }
        s.side[p].lp = max(0, s.side[p].lp - n)
        emit(.damage(p, n))
        if s.side[p].lp <= 0 { lose(p, "") }
    }
    private func heal(_ p: Int, _ n: Int) { guard s.winner == nil else { return }; s.side[p].lp += n; emit(.heal(p, n)) }
    private func beginTurn() {
        guard s.winner == nil else { return }
        let p = s.cur
        s.turn += 1
        s.normalSummoned = false
        for i in 0..<5 { if var x = s.side[p].spirits[i] { x.attacked = false; x.posChanged = false; s.side[p].spirits[i] = x } }
        s.phase = .draw
        emit(.turn(p))
        if s.turn > 1 { drawOne(p) }
        guard s.winner == nil else { return }
        s.phase = .main1
        emit(.phase(.main1))
    }
    var isMain: Bool { s.phase == .main1 || s.phase == .main2 }
    private func idle(_ p: Int) -> Bool { s.winner == nil && pending == nil && s.cur == p }

    // MARK: queries (used by the UI and the AI)
    func tributesAvailable(_ p: Int) -> Int { s.side[p].spiritCount }
    func canNormalSummon(_ p: Int, hand h: Int) -> Bool {
        guard idle(p), isMain, !s.normalSummoned, h < s.side[p].hand.count else { return false }
        let c = CardDB.card(s.side[p].hand[h].card)
        guard c.kind == .spirit else { return false }
        return c.tributes == 0 ? s.side[p].freeSpirit() != nil : s.side[p].spiritCount >= c.tributes
    }
    func spellTargets(_ p: Int, _ c: Card) -> [Int]? {
        let o = 1 - p
        switch c.effect {
        case .destroyOne: return (0..<5).filter { s.side[o].spirits[$0] != nil }
        case .equip: return (0..<5).filter { s.side[p].spirits[$0]?.faceUp == true }
        default: return nil
        }
    }
    func canActivate(_ p: Int, hand h: Int) -> Bool {
        guard idle(p), isMain, h < s.side[p].hand.count else { return false }
        let c = CardDB.card(s.side[p].hand[h].card), o = 1 - p
        guard c.kind == .spell else { return false }
        switch c.effect {
        case .destroyOne, .equip: return !(spellTargets(p, c) ?? []).isEmpty
        case .destroyBackrow: return s.side[o].backCount > 0
        case .allDefense: return s.side[o].spirits.contains { $0 != nil && $0!.faceUp && !$0!.defense }
        case .revive: return s.side[p].freeSpirit() != nil && bestGraveSpirit(p) != nil
        default: return true
        }
    }
    func canSetTrap(_ p: Int, hand h: Int) -> Bool {
        guard idle(p), isMain, h < s.side[p].hand.count else { return false }
        return CardDB.card(s.side[p].hand[h].card).kind == .trap && s.side[p].freeBack() != nil
    }
    func canChangePosition(_ p: Int, _ z: Int) -> Bool {
        guard idle(p), isMain, let sp = s.side[p].spirits[z] else { return false }
        return sp.faceUp && sp.summonTurn < s.turn && !sp.posChanged && !sp.attacked
    }
    func canFlip(_ p: Int, _ z: Int) -> Bool {
        guard idle(p), isMain, let sp = s.side[p].spirits[z] else { return false }
        return !sp.faceUp && sp.summonTurn < s.turn && !sp.posChanged
    }
    func canEnterBattle(_ p: Int) -> Bool { idle(p) && s.phase == .main1 && s.turn > 1 }
    func canAttack(_ p: Int, _ z: Int) -> Bool {
        guard idle(p), s.phase == .battle, let sp = s.side[p].spirits[z] else { return false }
        return sp.faceUp && !sp.defense && !sp.attacked
    }
    func bestGraveSpirit(_ p: Int) -> Int? {
        var best: Int?, ba = -1
        for (i, id) in s.side[p].grave.enumerated() { let c = CardDB.card(id); if c.kind == .spirit && c.atk > ba { ba = c.atk; best = i } }
        return best
    }

    // MARK: actions
    @discardableResult func perform(_ p: Int, _ a: DuelAction) -> Bool {
        switch a {
        case let .summon(h, fd, t): return summon(p, hand: h, faceDown: fd, tributes: t)
        case let .spell(h, t): return activateSpell(p, hand: h, target: t)
        case let .setTrap(h): return setTrap(p, hand: h)
        case let .position(z): return changePosition(p, z)
        case let .flip(z): return flipSummon(p, z)
        case .enterBattle: return enterBattle(p)
        case let .attack(z, t): return declareAttack(p, z, target: t)
        case .endBattle: return endBattle(p)
        case .endTurn: return endTurn(p)
        }
    }
    func summon(_ p: Int, hand h: Int, faceDown: Bool, tributes: [Int]) -> Bool {
        guard canNormalSummon(p, hand: h) else { return false }
        let hc = s.side[p].hand[h], c = CardDB.card(hc.card)
        guard tributes.count == c.tributes, Set(tributes).count == tributes.count,
              tributes.allSatisfy({ $0 >= 0 && $0 < 5 && s.side[p].spirits[$0] != nil }) else { return false }
        for t in tributes.sorted() {
            emit(.tribute(p, t))
            if let x = s.side[p].spirits[t] { s.side[p].grave.append(x.card) }
            s.side[p].spirits[t] = nil
        }
        s.side[p].hand.remove(at: h)
        guard let z = tributes.min() ?? s.side[p].freeSpirit() else { return false }
        s.side[p].spirits[z] = FieldSpirit(card: c.id, uid: hc.uid, faceUp: !faceDown, defense: faceDown, summonTurn: s.turn)
        s.normalSummoned = true
        emit(.summon(p, z, !faceDown))
        if !faceDown { afterSummon(p, z) }
        return true
    }
    private func afterSummon(_ p: Int, _ z: Int) {
        guard s.winner == nil, let sp = s.side[p].spirits[z] else { return }
        switch sp.c.effect {
        case .healOnSummon(let n): heal(p, n)
        case .drawOnSummon(let n): draw(p, n)
        default: break
        }
        summonTrapWindow(p, z)
    }
    private func summonTrapWindow(_ p: Int, _ z: Int) {
        let d = 1 - p
        guard s.winner == nil, let sp = s.side[p].spirits[z] else { return }
        let opts = (0..<5).filter { i in
            guard let b = s.side[d].back[i], b.setTurn < s.turn else { return false }
            if case .sinkhole(let minA) = CardDB.card(b.card).effect { return sp.atk >= minA }
            return false
        }
        guard !opts.isEmpty else { return }
        if let ai = ai[d] {
            if let i = ai.chooseSummonTrap(self, d, opts, p, z) { springSinkhole(d, i, p, z) }
        } else {
            pending = .summonTrap(side: p, zone: z, options: opts)
        }
    }
    private func springSinkhole(_ d: Int, _ i: Int, _ p: Int, _ z: Int) {
        _ = activateBack(d, i)
        destroySpirit(p, z, battle: false)
    }
    private func activateBack(_ d: Int, _ i: Int) -> Card {
        let b = s.side[d].back[i]!
        s.side[d].back[i] = nil
        s.side[d].grave.append(b.card)
        emit(.activate(d, b.card))
        return CardDB.card(b.card)
    }
    private func destroySpirit(_ p: Int, _ z: Int, battle: Bool) {
        guard let sp = s.side[p].spirits[z] else { return }
        emit(.destroy(p, z, false))
        s.side[p].spirits[z] = nil
        s.side[p].grave.append(sp.card)
        guard battle else { return }
        switch sp.c.effect {
        case .burnOnDestroyed(let n): emit(.note("「\(sp.c.jp)」的效果发动！")); damage(1 - p, n)
        case .drawOnDestroyed(let n): emit(.note("「\(sp.c.jp)」的效果发动！")); draw(p, n)
        default: break
        }
    }
    func activateSpell(_ p: Int, hand h: Int, target: Int?) -> Bool {
        guard canActivate(p, hand: h) else { return false }
        let hc = s.side[p].hand[h], c = CardDB.card(hc.card), o = 1 - p
        if let tg = spellTargets(p, c) { guard let t = target, tg.contains(t) else { return false } }
        s.side[p].hand.remove(at: h)
        emit(.activate(p, c.id))
        s.side[p].grave.append(c.id)
        switch c.effect {
        case .heal(let n): heal(p, n)
        case .draw(let n): draw(p, n)
        case .healDraw(let a, let b): heal(p, a); draw(p, b)
        case .burn(let n): damage(o, n)
        case .destroyOne: destroySpirit(o, target!, battle: false)
        case .destroyBackrow:
            for i in 0..<5 { if let b = s.side[o].back[i] { emit(.destroy(o, i, true)); s.side[o].grave.append(b.card); s.side[o].back[i] = nil } }
        case let .equip(a, d):
            if var sp = s.side[p].spirits[target!] {
                sp.atkBonus += a; sp.defBonus += d; s.side[p].spirits[target!] = sp
                emit(.note("「\(sp.c.jp)」攻击力 \(sp.atk) · 守备力 \(sp.def)"))
            }
        case .allDefense:
            for i in 0..<5 { if var sp = s.side[o].spirits[i], sp.faceUp, !sp.defense { sp.defense = true; s.side[o].spirits[i] = sp; emit(.position(o, i)) } }
        case .revive:
            if let gi = bestGraveSpirit(p), let z = s.side[p].freeSpirit() {
                let id = s.side[p].grave.remove(at: gi)
                s.side[p].spirits[z] = FieldSpirit(card: id, uid: nextUID(), faceUp: true, defense: false, summonTurn: s.turn)
                emit(.summon(p, z, true))
                afterSummon(p, z)
            }
        default: break
        }
        return true
    }
    func setTrap(_ p: Int, hand h: Int) -> Bool {
        guard canSetTrap(p, hand: h), let z = s.side[p].freeBack() else { return false }
        let hc = s.side[p].hand.remove(at: h)
        s.side[p].back[z] = FieldBack(card: hc.card, uid: hc.uid, setTurn: s.turn)
        emit(.setBack(p, z))
        return true
    }
    func changePosition(_ p: Int, _ z: Int) -> Bool {
        guard canChangePosition(p, z), var sp = s.side[p].spirits[z] else { return false }
        sp.defense.toggle(); sp.posChanged = true; s.side[p].spirits[z] = sp
        emit(.position(p, z))
        return true
    }
    func flipSummon(_ p: Int, _ z: Int) -> Bool {
        guard canFlip(p, z), var sp = s.side[p].spirits[z] else { return false }
        sp.faceUp = true; sp.defense = false; sp.posChanged = true; s.side[p].spirits[z] = sp
        emit(.flip(p, z))
        flipEffect(p, z)
        afterSummon(p, z)
        return true
    }
    private func flipEffect(_ p: Int, _ z: Int) {
        guard s.winner == nil, let sp = s.side[p].spirits[z], case .flipDestroy(let maxA) = sp.c.effect else { return }
        let o = 1 - p
        var best: Int?, ba = -1
        for i in 0..<5 { if let t = s.side[o].spirits[i], t.atk <= maxA, t.atk > ba { ba = t.atk; best = i } }
        emit(.note("「\(sp.c.jp)」的反转效果！"))
        if let i = best { destroySpirit(o, i, battle: false) }
    }
    func enterBattle(_ p: Int) -> Bool {
        guard canEnterBattle(p) else { return false }
        s.phase = .battle; emit(.phase(.battle)); return true
    }
    func endBattle(_ p: Int) -> Bool {
        guard idle(p), s.phase == .battle else { return false }
        s.phase = .main2; emit(.phase(.main2)); return true
    }
    func endTurn(_ p: Int) -> Bool {
        guard idle(p) else { return false }
        s.phase = .end
        emit(.phase(.end))
        while s.side[p].hand.count > 6 {
            // discard the card the AI values least
            let i = s.side[p].hand.indices.min { DuelAI.value(CardDB.card(s.side[p].hand[$0].card)) < DuelAI.value(CardDB.card(s.side[p].hand[$1].card)) }!
            let hc = s.side[p].hand.remove(at: i); s.side[p].grave.append(hc.card)
            emit(.note("手牌超过 6 张，丢弃了「\(CardDB.card(hc.card).jp)」"))
        }
        s.cur = 1 - p
        beginTurn()
        return true
    }
    func declareAttack(_ p: Int, _ z: Int, target: Int?) -> Bool {
        guard canAttack(p, z) else { return false }
        let o = 1 - p
        if let t = target { guard t >= 0 && t < 5 && s.side[o].spirits[t] != nil else { return false } }
        else { guard s.side[o].spiritCount == 0 else { return false } }
        s.side[p].spirits[z]!.attacked = true
        emit(.attack(p, z, target))
        let opts = (0..<5).filter { i in
            guard let b = s.side[o].back[i], b.setTurn < s.turn else { return false }
            let e = CardDB.card(b.card).effect
            if case .protect = e { return target != nil }
            return e.isAttackTrap
        }
        if !opts.isEmpty {
            if let ai = ai[o] {
                if let i = ai.chooseAttackTrap(self, o, opts, p, z, target) { resolveAttackTrap(o, i, p, z, target); return true }
            } else {
                pending = .attackTrap(att: p, zone: z, target: target, options: opts)
                return true
            }
        }
        resolveAttack(p, z, target, protected: false)
        return true
    }
    /// The human's answer to a trap window (nil = don't activate).
    func answer(_ choice: Int?) {
        guard let pd = pending else { return }
        pending = nil
        switch pd {
        case let .attackTrap(p, z, t, opts):
            if let i = choice, opts.contains(i) { resolveAttackTrap(1 - p, i, p, z, t) } else { resolveAttack(p, z, t, protected: false) }
        case let .summonTrap(p, z, opts):
            if let i = choice, opts.contains(i) { springSinkhole(1 - p, i, p, z) }
        }
    }
    private func resolveAttackTrap(_ d: Int, _ i: Int, _ p: Int, _ z: Int, _ t: Int?) {
        let c = activateBack(d, i)
        switch c.effect {
        case .negateAttack:
            emit(.note("攻击被无效，战斗阶段结束"))
            if s.phase == .battle { s.phase = .main2; emit(.phase(.main2)) }
        case .rockDoor(let n): emit(.note("攻击被无效")); heal(d, n)
        case .mirror: destroySpirit(p, z, battle: false)
        case .protect: resolveAttack(p, z, t, protected: true)
        default: resolveAttack(p, z, t, protected: false)
        }
    }
    private func resolveAttack(_ p: Int, _ z: Int, _ t: Int?, protected: Bool) {
        guard s.winner == nil, let A = s.side[p].spirits[z] else { return }
        let o = 1 - p
        guard let ti = t else { damage(o, A.atk); return }
        guard var D = s.side[o].spirits[ti] else { return }
        if !D.faceUp {
            D.faceUp = true; s.side[o].spirits[ti] = D
            emit(.flip(o, ti))
            flipEffect(o, ti)
            guard s.winner == nil, s.side[p].spirits[z] != nil, let D2 = s.side[o].spirits[ti] else { return }
            D = D2
        }
        let a = A.atk
        if !D.defense {
            let d = D.atk
            if a > d {
                if protected { emit(.note("地藏替「\(D.c.jp)」挡下了攻击")) } else { destroySpirit(o, ti, battle: true); damage(o, a - d) }
            } else if a < d {
                destroySpirit(p, z, battle: true); damage(p, d - a)
            } else {
                if !protected { destroySpirit(o, ti, battle: true) }
                destroySpirit(p, z, battle: true)
            }
        } else {
            let d = D.def
            if a > d {
                if protected { emit(.note("地藏替「\(D.c.jp)」挡下了攻击")) }
                else { destroySpirit(o, ti, battle: true); if A.c.effect == .piercing { damage(o, a - d) } }
            } else if a < d { damage(p, d - a) }
            else { emit(.note("势均力敌，谁也没有倒下")) }
        }
    }

    // MARK: AI
    /// One step of the AI's turn. Returns false if nothing could be done (the caller then ends the turn).
    func aiStep() -> Bool {
        let p = s.cur
        guard let brain = ai[p], idle(p) else { return false }
        let a = brain.next(self, p)
        if perform(p, a) { return true }
        if s.phase == .battle { return perform(p, .endBattle) }
        return perform(p, .endTurn)
    }
}

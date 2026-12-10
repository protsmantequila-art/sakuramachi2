import Foundation

/// The town's duelists. Level 0 plays like a kind grandpa teaching a beginner, level 4 like a goddess.
/// The AI never looks at face-down cards it doesn't own.
final class DuelAI {
    let level: Int
    private var rng: Rng
    init(level: Int, seed: UInt32) { self.level = level; rng = Rng(seed) }

    static func value(_ c: Card) -> Int {
        switch c.kind {
        case .spirit: return c.atk + c.def / 3 + (c.effect == .none ? 0 : 300)
        case .spell: return 1300
        case .trap: return 1200
        }
    }
    private func mistake(_ p: Float) -> Bool { rng.chance(p * Float(max(0, 3 - level)) / 3) }

    /// What the opponent shows: strongest face-up attack-position spirit.
    private func visibleMaxAtk(_ side: DuelSide) -> Int {
        var m = 0
        for x in side.spirits { if let x = x, x.faceUp, !x.defense { m = max(m, x.atk) } }
        return m
    }
    private func myBestAtk(_ side: DuelSide) -> Int {
        var m = 0
        for x in side.spirits { if let x = x, x.faceUp { m = max(m, x.atk) } }
        return m
    }

    func next(_ g: Duel, _ p: Int) -> DuelAction {
        let S = g.s, me = S.side[p], op = S.side[1 - p]
        switch S.phase {
        case .main1, .main2:
            if let a = spellAction(g, p, me, op) { return a }
            if !S.normalSummoned, let a = summonAction(g, p, me, op) { return a }
            for (h, hc) in me.hand.enumerated() where CardDB.card(hc.card).kind == .trap && g.canSetTrap(p, hand: h) { return .setTrap(hand: h) }
            if let a = equipAction(g, p, me, op) { return a }
            if let a = flipAction(g, p, me, op) { return a }
            if let a = positionAction(g, p, me, op, main2: S.phase == .main2) { return a }
            var ready = false
            for x in me.spirits { if let x = x, x.faceUp, !x.defense, !x.attacked { ready = true } }
            if S.phase == .main1 && ready && g.canEnterBattle(p) { return .enterBattle }
            return .endTurn
        case .battle:
            if let a = attackAction(g, p, me, op) { return a }
            return .endBattle
        default:
            return .endTurn
        }
    }

    private func spellAction(_ g: Duel, _ p: Int, _ me: DuelSide, _ op: DuelSide) -> DuelAction? {
        let opMax = visibleMaxAtk(op), mine = myBestAtk(me)
        for (h, hc) in me.hand.enumerated() {
            let c = CardDB.card(hc.card)
            guard c.kind == .spell, g.canActivate(p, hand: h) else { continue }
            switch c.effect {
            case .heal(let n): if me.lp <= 4000 - n / 2 || me.lp < 2000 { return .spell(hand: h, target: nil) }
            case .healDraw: if me.deck.count > 3 { return .spell(hand: h, target: nil) }
            case .draw(let n): if me.deck.count > n + 2 && me.hand.count <= 5 { return .spell(hand: h, target: nil) }
            case .burn(let n): if op.lp <= n || me.hand.count >= 5 || level <= 1 || op.lp <= 1500 { return .spell(hand: h, target: nil) }
            case .destroyBackrow: if op.backCount >= (level >= 3 ? 1 : 1) { return .spell(hand: h, target: nil) }
            case .destroyOne:
                // the opponent's biggest visible threat, or an unknown blocker when we are ready to attack
                var best: Int?, bv = -1
                for i in 0..<5 {
                    guard let t = op.spirits[i] else { continue }
                    let v = t.faceUp ? t.atk + (t.defense ? t.def / 2 : 0) : (level >= 2 ? 1300 : 900)
                    if v > bv { bv = v; best = i }
                }
                if let b = best, bv >= 1500 || bv >= mine || level == 0 { return .spell(hand: h, target: b) }
            case .allDefense:
                if opMax > mine { return .spell(hand: h, target: nil) }
            case .revive:
                if let gi = g.bestGraveSpirit(p), CardDB.card(me.grave[gi]).atk >= 1400 { return .spell(hand: h, target: nil) }
            default: break
            }
        }
        return nil
    }
    private func summonAction(_ g: Duel, _ p: Int, _ me: DuelSide, _ op: DuelSide) -> DuelAction? {
        let opMax = visibleMaxAtk(op)
        var own: [(Int, FieldSpirit)] = []
        for i in 0..<5 { if let x = me.spirits[i] { own.append((i, x)) } }
        func worth(_ x: FieldSpirit) -> Int { x.atk + x.def / 3 }
        own.sort { worth($0.1) < worth($1.1) }
        var best: (score: Int, h: Int, trib: [Int], card: Card)?
        for (h, hc) in me.hand.enumerated() {
            let c = CardDB.card(hc.card)
            guard c.kind == .spirit, g.canNormalSummon(p, hand: h) else { continue }
            var score = c.atk + c.def / 4 + (c.effect == .none ? 0 : 250)
            var trib: [Int] = []
            if c.tributes > 0 {
                let fodder = own.prefix(c.tributes)
                var lost = 0
                for f in fodder { lost += f.1.atk + f.1.def / 4 }
                score -= lost + 150 * c.tributes
                if score < 200 && !(level == 0 && rng.chance(0.4)) { continue }
                trib = fodder.map { $0.0 }
            }
            if best == nil || score > best!.score { best = (score, h, trib, c) }
        }
        guard let b = best else { return nil }
        let c = b.card
        var faceDown = false
        if op.spiritCount > 0 {
            if case .flipDestroy = c.effect { faceDown = true }
            else if c.atk > opMax { faceDown = false }
            else if c.def >= max(1000, opMax) || c.def > c.atk { faceDown = true }
            else { faceDown = c.atk < opMax }
        }
        if level == 0 && rng.chance(0.4) { faceDown = rng.chance(0.5) }
        if level == 0 && rng.chance(0.3), let first = me.hand.firstIndex(where: { CardDB.card($0.card).kind == .spirit && CardDB.card($0.card).tributes == 0 }), g.canNormalSummon(p, hand: first) {
            return .summon(hand: first, faceDown: faceDown, tributes: [])
        }
        return .summon(hand: b.h, faceDown: faceDown, tributes: b.trib)
    }
    private func equipAction(_ g: Duel, _ p: Int, _ me: DuelSide, _ op: DuelSide) -> DuelAction? {
        for (h, hc) in me.hand.enumerated() {
            let c = CardDB.card(hc.card)
            guard c.kind == .spell, case .equip = c.effect, g.canActivate(p, hand: h), let tg = g.spellTargets(p, c), !tg.isEmpty else { continue }
            // prefer the strongest attacker that hasn't attacked yet
            func strength(_ z: Int) -> Int {
                let A = me.spirits[z]!
                if A.defense { return A.def }
                return A.atk - (A.attacked ? 2000 : 0)
            }
            var z = tg[0]
            for t in tg where strength(t) > strength(z) { z = t }
            return .spell(hand: h, target: z)
        }
        return nil
    }
    private func flipAction(_ g: Duel, _ p: Int, _ me: DuelSide, _ op: DuelSide) -> DuelAction? {
        guard g.s.phase == .main1 else { return nil }
        let opMax = visibleMaxAtk(op)
        for z in 0..<5 {
            guard g.canFlip(p, z), let sp = me.spirits[z] else { continue }
            if case .flipDestroy(let m) = sp.c.effect, op.spirits.contains(where: { $0 != nil && $0!.atk <= m }) { return .flip(zone: z) }
            if sp.atk > opMax || op.spiritCount == 0 { return .flip(zone: z) }
        }
        return nil
    }
    private func positionAction(_ g: Duel, _ p: Int, _ me: DuelSide, _ op: DuelSide, main2: Bool) -> DuelAction? {
        let opMax = visibleMaxAtk(op)
        for z in 0..<5 {
            guard g.canChangePosition(p, z), let sp = me.spirits[z] else { continue }
            if !main2 && sp.defense && (sp.atk > opMax || op.spiritCount == 0) && sp.atk >= 800 { return .position(zone: z) }
            if main2 && !sp.defense && sp.atk < opMax && sp.def > sp.atk && level >= 1 { return .position(zone: z) }
        }
        return nil
    }
    private func attackAction(_ g: Duel, _ p: Int, _ me: DuelSide, _ op: DuelSide) -> DuelAction? {
        var attackers = (0..<5).filter { g.canAttack(p, $0) }
        attackers.sort { (me.spirits[$0]?.atk ?? 0) > (me.spirits[$1]?.atk ?? 0) }
        for z in attackers {
            let a = me.spirits[z]!.atk
            if op.spiritCount == 0 { return .attack(zone: z, target: nil) }
            var best: Int?, bs = 0
            for i in 0..<5 {
                guard let d = op.spirits[i] else { continue }
                var sc = 0
                if d.faceUp {
                    if !d.defense {
                        if a > d.atk { sc = 1000 + d.atk + (a - d.atk) }
                        else if a == d.atk && level >= 1 && (d.atk >= 1500 || me.lp > op.lp) { sc = 150 }
                    } else if a > d.def { sc = 600 + d.atk }
                } else {
                    // a face-down blocker: most have under 1300 defence, and losing the fight costs only the difference
                    let need = level >= 3 ? 1300 : 1100
                    if a >= need { sc = 380 + (a - need) / 8 }
                }
                if sc > bs { bs = sc; best = i }
            }
            if let b = best {
                if level == 0 && rng.chance(0.3) { continue }      // a beginner forgets to attack
                return .attack(zone: z, target: b)
            }
        }
        return nil
    }

    // MARK: trap decisions
    func chooseAttackTrap(_ g: Duel, _ d: Int, _ opts: [Int], _ p: Int, _ z: Int, _ t: Int?) -> Int? {
        guard let A = g.s.side[p].spirits[z] else { return nil }
        let me = g.s.side[d]
        var danger = 0
        if let ti = t, let D = me.spirits[ti] {
            if D.faceUp && !D.defense { if A.atk >= D.atk { danger = 600 + D.atk + (A.atk - D.atk) } }
            else if D.faceUp { if A.atk > D.def { danger = 500 + D.atk } }
            else { danger = 700 }
        } else { danger = A.atk * 2 + (A.atk >= me.lp ? 99999 : 0) }
        if danger < 400 { return nil }
        if level == 0 && rng.chance(0.5) { return nil }
        func eff(_ i: Int) -> Effect { CardDB.card(me.back[i]!.card).effect }
        if let i = opts.first(where: { eff($0) == .mirror }) { return i }
        if let i = opts.first(where: { if case .rockDoor = eff($0) { return true }; return false }) { return i }
        if let i = opts.first(where: { eff($0) == .negateAttack }) { return i }
        if t != nil, let i = opts.first(where: { eff($0) == .protect }) { return i }
        return nil
    }
    func chooseSummonTrap(_ g: Duel, _ d: Int, _ opts: [Int], _ p: Int, _ z: Int) -> Int? {
        if level == 0 && rng.chance(0.5) { return nil }
        return opts.first
    }
}

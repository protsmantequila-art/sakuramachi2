import Foundation
import SwiftUI

/// 式神札 — the town's own card game. Every card, name and illustration here is original.
enum Attr: Int, Codable, CaseIterable {
    case flower, water, fire, wind, earth, moon, light
    var name: String { ["花", "水", "火", "风", "地", "月", "光"][rawValue] }
    var colors: (Color, Color) {
        switch self {
        case .flower: return (Color(red: 1.0, green: 0.72, blue: 0.82), Color(red: 0.86, green: 0.36, blue: 0.55))
        case .water: return (Color(red: 0.62, green: 0.84, blue: 1.0), Color(red: 0.16, green: 0.42, blue: 0.78))
        case .fire: return (Color(red: 1.0, green: 0.74, blue: 0.48), Color(red: 0.85, green: 0.25, blue: 0.16))
        case .wind: return (Color(red: 0.72, green: 0.95, blue: 0.75), Color(red: 0.2, green: 0.62, blue: 0.42))
        case .earth: return (Color(red: 0.93, green: 0.83, blue: 0.62), Color(red: 0.55, green: 0.38, blue: 0.2))
        case .moon: return (Color(red: 0.78, green: 0.74, blue: 1.0), Color(red: 0.32, green: 0.25, blue: 0.62))
        case .light: return (Color(red: 1.0, green: 0.96, blue: 0.7), Color(red: 0.85, green: 0.64, blue: 0.12))
        }
    }
}
enum CardKind: Int, Codable { case spirit, spell, trap }

enum Effect: Equatable {
    case none
    // spirits
    case healOnSummon(Int), drawOnSummon(Int), burnOnDestroyed(Int), drawOnDestroyed(Int), flipDestroy(Int), piercing
    // spells
    case heal(Int), draw(Int), destroyOne, destroyBackrow, equip(Int, Int), allDefense, revive, healDraw(Int, Int), burn(Int)
    // traps
    case negateAttack, protect, sinkhole(Int), mirror, rockDoor(Int)

    var needsTarget: Bool { if case .destroyOne = self { return true }; if case .equip = self { return true }; return false }
    var isAttackTrap: Bool {
        switch self { case .negateAttack, .protect, .mirror, .rockDoor: return true; default: return false }
    }
}

struct Card: Identifiable {
    let id: Int
    let jp: String
    let cn: String
    let icon: String
    let kind: CardKind
    let attr: Attr
    let level: Int
    let atk: Int
    let def: Int
    let rarity: Int          // 0 common, 1 rare, 2 super rare, 3 ultra (story only)
    let effect: Effect
    let text: String
    var limit: Int = 3
    var rarityMark: String { ["N", "R", "SR", "UR"][rarity] }
    var tributes: Int { kind != .spirit ? 0 : level >= 7 ? 2 : level >= 5 ? 1 : 0 }
}

enum CardDB {
    static let all: [Card] = {
        var c: [Card] = []
        func s(_ id: Int, _ jp: String, _ cn: String, _ icon: String, _ a: Attr, _ lv: Int, _ atk: Int, _ def: Int, _ r: Int, _ e: Effect = .none, _ t: String = "") {
            c.append(Card(id: id, jp: jp, cn: cn, icon: icon, kind: .spirit, attr: a, level: lv, atk: atk, def: def, rarity: r, effect: e, text: t))
        }
        func m(_ id: Int, _ jp: String, _ cn: String, _ icon: String, _ e: Effect, _ t: String, _ r: Int = 0, limit: Int = 3) {
            c.append(Card(id: id, jp: jp, cn: cn, icon: icon, kind: .spell, attr: .light, level: 0, atk: 0, def: 0, rarity: r, effect: e, text: t, limit: limit))
        }
        func tr(_ id: Int, _ jp: String, _ cn: String, _ icon: String, _ e: Effect, _ t: String, _ r: Int = 1, limit: Int = 3) {
            c.append(Card(id: id, jp: jp, cn: cn, icon: icon, kind: .trap, attr: .moon, level: 0, atk: 0, def: 0, rarity: r, effect: e, text: t, limit: limit))
        }
        // ---- spirits
        s(1, "桜狸", "樱花狸", "🦝", .earth, 2, 800, 700, 0, .none, "在樱花树下装睡的狸猫，偶尔会变成一团落花。")
        s(2, "団子丸", "团子丸", "🍡", .flower, 1, 300, 400, 0, .healOnSummon(500), "召唤成功时，自己回复500生命值。")
        s(3, "招き猫", "招财猫", "🐱", .light, 3, 900, 1100, 1, .drawOnSummon(1), "召唤成功时，自己抽1张卡。")
        s(4, "子河童", "小河童", "🐸", .water, 3, 1200, 900, 0, .none, "头上的盘子一干就会没精神。")
        s(5, "鯉のぼり", "鲤鱼旗", "🎏", .wind, 4, 1500, 1100, 0, .none, "迎风而上，五月的天空是它的河。")
        s(6, "子狐", "小狐狸", "🦊", .fire, 2, 900, 600, 0, .none, "神社里最调皮的小狐狸。")
        s(7, "雀の群れ", "麻雀群", "🐦", .wind, 1, 400, 300, 0, .drawOnDestroyed(1), "被战斗破坏时，自己抽1张卡。")
        s(8, "柴犬番長", "柴犬番长", "🐕", .earth, 4, 1700, 1200, 0, .none, "商店街的老大，从不让人插队。")
        s(9, "提灯お化け", "提灯妖怪", "🏮", .fire, 3, 1300, 600, 0, .burnOnDestroyed(400), "被战斗破坏时，给对手400伤害。")
        s(10, "唐傘お化け", "唐伞妖怪", "☂️", .wind, 3, 1100, 1100, 0, .none, "被用了一百年的伞，会单脚跳。")
        s(11, "蛍の灯", "萤火", "✨", .light, 2, 700, 500, 0, .none, "初夏河边的小小灯火。")
        s(12, "雪兎", "雪兔", "🐇", .water, 2, 600, 1300, 0, .none, "用雪捏成的兔子，红眼睛是南天的果实。")
        s(13, "鳶", "老鹰", "🦅", .wind, 4, 1600, 1000, 0, .none, "在海边的天空画圆，专抢人手里的饭团。")
        s(14, "漁り火", "渔火", "🛶", .water, 4, 1400, 1500, 0, .none, "夜海上点点的渔火。")
        s(15, "大鯨", "巨鲸", "🐋", .water, 6, 2200, 2300, 1, .none, "据说每年春天会游过桜町的海湾。")
        s(16, "大蛸", "大章鱼", "🐙", .water, 5, 2000, 1600, 0, .none, "八只手各拿一样东西。")
        s(17, "鬼火", "鬼火", "🔥", .fire, 4, 1800, 400, 0, .none, "在夜路上忽明忽暗。")
        s(18, "烏天狗", "鸦天狗", "👺", .wind, 5, 2100, 1500, 1, .none, "守着后山的天狗，脾气很坏。")
        s(19, "九尾の狐", "九尾狐", "🦊", .fire, 8, 2900, 2300, 3, .piercing, "攻击守备表示的灵时，超出守备力的部分也给对手造成伤害。")
        s(20, "狛犬", "狛犬", "🦁", .earth, 5, 1800, 2200, 0, .none, "守在鸟居两旁，一张嘴一闭嘴。")
        s(21, "月兎", "月兔", "🐰", .moon, 4, 1500, 1400, 0, .none, "在月亮上捣年糕的兔子。")
        s(22, "梟の番人", "猫头鹰守夜人", "🦉", .moon, 3, 1000, 1500, 0, .none, "整夜不睡，替小镇看门。")
        s(23, "灯台の守り火", "灯塔守火", "🕯️", .light, 6, 2100, 2400, 1, .none, "照亮海面一百年的火。")
        s(24, "汽車の付喪神", "火车付丧神", "🚂", .fire, 6, 2300, 1600, 1, .none, "退役的蒸汽机车，至今还会在梦里鸣笛。")
        s(25, "蒼き機龍", "苍蓝机龙", "🐉", .light, 8, 3000, 2500, 3, .none, "城里来的少年的王牌，钢铁的鳞片会放出雷光。")
        s(26, "雷獣", "雷兽", "⚡", .light, 4, 1700, 1100, 0, .none, "随落雷一起掉下来的小兽。")
        s(27, "蟹侍", "螃蟹武士", "🦀", .water, 3, 1100, 1600, 0, .none, "横着走的武士，忠义却是直的。")
        s(28, "長老亀", "老寿龟", "🐢", .water, 4, 700, 2100, 0, .none, "活了三百年，什么都见过。")
        s(29, "蝶の舞姫", "蝶舞姬", "🦋", .flower, 3, 1200, 800, 0, .none, "在花间跳舞的少女。")
        s(30, "花咲爺", "开花爷爷", "🧓", .flower, 4, 1300, 1300, 1, .healOnSummon(800), "召唤成功时，自己回复800生命值。")
        s(31, "桜竜", "樱龙", "🐲", .flower, 7, 2600, 2200, 2, .none, "满开之夜从河面升起的龙。")
        s(32, "木花咲耶", "木花咲耶", "🌸", .flower, 8, 3300, 2800, 3, .healOnSummon(1000), "樱花与富士的女神。召唤成功时，自己回复1000生命值。")
        s(33, "赤鬼", "赤鬼", "👹", .fire, 5, 2100, 1100, 0, .none, "其实很怕撒豆子。")
        s(34, "河童大将", "河童大将", "🥒", .water, 5, 1900, 1800, 1, .none, "用黄瓜就能收买的大将。")
        s(35, "化け狸", "变身狸", "🍃", .earth, 4, 1400, 1200, 1, .flipDestroy(1500), "由里侧变为表侧时，破坏对手1只攻击力1500以下的灵。")
        s(36, "雪女", "雪女", "❄️", .water, 6, 2300, 1800, 1, .none, "只在下雪的夜里出现。")
        s(37, "風神", "风神", "🌪️", .wind, 7, 2600, 2100, 2, .none, "背着风袋的神。")
        s(38, "雷神", "雷神", "🌩️", .light, 7, 2700, 1900, 2, .none, "敲着雷鼓的神。")
        s(39, "兜虫", "独角仙", "🪲", .earth, 4, 1600, 1300, 0, .none, "夏天公园里最受欢迎的虫王。")
        s(40, "鈴虫", "铃虫", "🦗", .wind, 2, 600, 500, 0, .drawOnDestroyed(1), "被战斗破坏时，自己抽1张卡。")
        s(41, "天道虫", "七星瓢虫", "🐞", .wind, 1, 300, 300, 0, .healOnSummon(300), "召唤成功时，自己回复300生命值。")
        s(42, "女郎蜘蛛", "络新妇", "🕷️", .earth, 5, 2000, 1500, 1, .piercing, "攻击守备表示的灵时，超出守备力的部分也给对手造成伤害。")
        s(43, "雛人形", "雏人形", "🎎", .light, 3, 800, 1400, 0, .none, "三月三日，坐在七层台上的一家人。")
        s(44, "千両箱", "千两箱", "💰", .light, 4, 1200, 1600, 0, .healOnSummon(500), "召唤成功时，自己回复500生命值。")
        s(45, "宝船", "宝船", "⛵", .water, 6, 2200, 2000, 2, .drawOnSummon(1), "载着七福神的船。召唤成功时，自己抽1张卡。")
        s(46, "大鯛", "大鲷鱼", "🐟", .water, 4, 1600, 1000, 0, .none, "喜庆的日子少不了它。")
        s(47, "海坊主", "海坊主", "🌊", .water, 7, 2500, 2400, 2, .none, "风暴的夜里从海里站起来的巨人。")
        s(48, "鉄の番人", "铁之守卫", "🤖", .earth, 4, 1300, 1900, 0, .none, "车站仓库里的老机器。")
        s(49, "柱時計", "老挂钟", "⏰", .light, 3, 1000, 1200, 0, .drawOnSummon(1), "召唤成功时，自己抽1张卡。")
        s(50, "十五夜", "十五夜", "🌕", .moon, 7, 2500, 2500, 2, .none, "满月之夜才会醒来的精灵。")
        s(51, "夜雀", "夜雀", "🐦‍⬛", .moon, 3, 1200, 700, 0, .none, "在夜路上啾啾地叫。")
        s(52, "白狐", "白狐", "🤍", .light, 4, 1500, 1500, 1, .none, "稻荷神的使者。")
        s(53, "狐火", "狐火", "💠", .fire, 2, 900, 300, 0, .burnOnDestroyed(300), "被战斗破坏时，给对手300伤害。")
        s(54, "大百足", "大蜈蚣", "🐛", .earth, 6, 2200, 1700, 1, .none, "山里的老虫。")
        s(55, "稲荷寿司", "稻荷寿司", "🍣", .earth, 1, 200, 200, 0, .healOnSummon(400), "召唤成功时，自己回复400生命值。")
        s(56, "朧車", "胧车", "🛞", .moon, 5, 1900, 1700, 0, .none, "月夜里自己走动的牛车。")
        // ---- spells
        m(101, "春雨", "春雨", "☔", .heal(1000), "自己回复1000生命值。")
        m(102, "招福", "招福", "🎋", .draw(2), "自己抽2张卡。", 1, limit: 1)
        m(103, "落雷", "落雷", "⚡", .destroyOne, "破坏对手场上1只灵。", 2, limit: 1)
        m(104, "花吹雪", "樱吹雪", "🌬️", .destroyBackrow, "破坏对手场上所有魔法·陷阱卡。", 1, limit: 1)
        m(105, "満開", "满开", "🌺", .equip(700, 0), "装备：选择自己1只灵，攻击力上升700。")
        m(106, "御守", "御守", "🧧", .equip(400, 400), "装备：选择自己1只灵，攻击力·守备力上升400。")
        m(107, "狐の嫁入り", "狐狸出嫁", "🌦️", .allDefense, "对手场上所有灵变为表侧守备表示。", 1)
        m(108, "鈴の音", "铃之音", "🔔", .revive, "选择自己墓地1只灵，以攻击表示特殊召唤。", 2, limit: 1)
        m(109, "茶屋の一服", "茶屋小憩", "🍵", .healDraw(500, 1), "自己回复500生命值，再抽1张卡。")
        m(110, "火の粉", "火星子", "🎇", .burn(600), "给对手600伤害。")
        // ---- traps
        tr(201, "返し風", "回旋风", "🌀", .negateAttack, "对手宣言攻击时：无效那次攻击，结束对手的战斗阶段。")
        tr(202, "身代わり地蔵", "替身地藏", "🗿", .protect, "自己的灵将被战斗破坏时：那只灵不会被破坏，自己不受伤害。")
        tr(203, "底なし沼", "无底沼", "🕳️", .sinkhole(1500), "对手召唤攻击力1500以上的灵时：破坏那只灵。")
        tr(204, "鏡の社", "镜之社", "🪞", .mirror, "对手宣言攻击时：破坏那只攻击的灵。", 2, limit: 1)
        tr(205, "天岩戸", "天岩户", "⛰️", .rockDoor(500), "对手宣言攻击时：无效那次攻击，自己回复500生命值。")
        return c
    }()
    static let byID: [Int: Card] = Dictionary(uniqueKeysWithValues: all.map { ($0.id, $0) })
    static func card(_ id: Int) -> Card { byID[id] ?? all[0] }
    /// cards that can come out of a pack at the candy shop
    static let packPool: [Card] = all.filter { $0.rarity < 3 }

    static func openPack(_ rng: inout Rng) -> [Int] {
        var out: [Int] = []
        for i in 0..<5 {
            let r = rng.next()
            // the last card of every pack is at least rare
            let rarity = i == 4 ? (r < 0.25 ? 2 : 1) : (r < 0.72 ? 0 : r < 0.95 ? 1 : 2)
            let pool = packPool.filter { $0.rarity == rarity }
            out.append(rng.pick(pool).id)
        }
        return out
    }
}

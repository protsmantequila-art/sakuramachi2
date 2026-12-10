import Foundation
import simd

/// The story of 桜町: the thousand-year cherry won't bloom; eight keepers hold the 花印 (flower seals).
struct Line {
    let who: String          // character id, "" for narration
    let cn: String
    var jp: String? = nil    // spoken aloud (Japanese TTS) and shown small above the text
}

struct Duelist {
    let id: String
    let name: String
    let title: String
    let icon: String          // shown on markers and in the duel header
    let kind: String          // body type in the town
    let cols: [Int]
    let level: Int
    let deck: [Int]
    let seal: String?         // 花印 name, nil for grandpa / the goddess
    let reward: [Int]
    let coins: Int
    let needSeals: Int
    let place: SIMD2<Float>
    let yaw: Float
    let placeHint: String
    let voice: (pitch: Float, rate: Float)
}

enum Story {
    static let starterDeck: [Int] = [1, 2, 3, 4, 4, 5, 5, 6, 8, 9, 10, 12, 18, 101, 105, 106, 102, 201, 202, 203]
    static let cast: [Duelist] = [
        Duelist(id: "genzo", name: "源三爷爷", title: "荞麦面馆「ひなた屋」老板 · 前札王", icon: "🍜", kind: "elder", cols: [0xe5bb9f, 0xd6d3cf, 0x2b3a5c, 0x3b3b3e, 0x3a302a, 0x7a2a22],
                level: 0, deck: [1, 1, 2, 4, 5, 6, 7, 7, 10, 11, 12, 12, 41, 55, 101, 101, 109, 105, 201, 203],
                seal: nil, reward: [], coins: 500, needSeals: 0, place: SIMD2(-66.9, 16.4), yaw: 0, placeHint: "春风商店街的荞麦面馆", voice: (0.78, 0.46)),
        Duelist(id: "koharu", name: "小春", title: "桜町高中二年级", icon: "🌸", kind: "schoolgirl", cols: [0xf6dcc9, 0x6b4a32, 0xf6f6f2, 0x24294a, 0x3a2a22, 0xd94f5c],
                level: 1, deck: [2, 13, 29, 29, 5, 5, 7, 43, 30, 1, 1, 3, 4, 4, 12, 101, 101, 105, 201, 202],
                seal: "春之花印", reward: [29, 30], coins: 300, needSeals: 0, place: SIMD2(76.5, -50), yaw: 1.57, placeHint: "河上的朱红太鼓桥", voice: (1.32, 0.5)),
        Duelist(id: "kenta", name: "健太", title: "自称公园虫王 · 小学四年级", icon: "🪲", kind: "kid", cols: [0xeccab2, 0x1c1a1e, 0xf6d55c, 0x2a3550, 0x4f86c6, 0x2a2420],
                level: 1, deck: [39, 39, 40, 40, 41, 41, 7, 7, 42, 54, 8, 13, 6, 6, 110, 110, 106, 105, 203, 201],
                seal: "虫之花印", reward: [39, 42], coins: 300, needSeals: 0, place: SIMD2(-98, 40), yaw: 0.6, placeHint: "桜町公园", voice: (1.55, 0.52)),
        Duelist(id: "daigo", name: "大吾", title: "渔夫 · 海边的大嗓门", icon: "🐟", kind: "man", cols: [0xdcb093, 0x1c1a1e, 0x3e5878, 0x55585e, 0x1c1c1e, 0xf4f2ee],
                level: 2, deck: [4, 4, 27, 27, 28, 14, 14, 46, 46, 16, 15, 34, 47, 12, 101, 103, 106, 201, 202, 204],
                seal: "潮之花印", reward: [15, 47], coins: 400, needSeals: 0, place: SIMD2(-24, 110.5), yaw: 3.14, placeHint: "さくら浜（海边沙滩）", voice: (0.72, 0.5)),
        Duelist(id: "matsuda", name: "松田会长", title: "春风商店街振兴会会长", icon: "💰", kind: "man", cols: [0xf0cfb8, 0x2f241e, 0x8a2a2a, 0x232a3a, 0x2a2420, 0xf6d55c],
                level: 2, deck: [3, 3, 44, 44, 49, 46, 8, 8, 43, 45, 45, 20, 33, 55, 102, 109, 106, 105, 203, 205],
                seal: "福之花印", reward: [45, 44], coins: 400, needSeals: 0, place: SIMD2(-140, 20), yaw: 1.57, placeHint: "春风商店街（西段）", voice: (0.85, 0.48)),
        Duelist(id: "ekicho", name: "铁崎驿长", title: "桜町驿驿长 · 在职三十年", icon: "🚂", kind: "man", cols: [0xe5bb9f, 0x8f8c8a, 0x1f2a4a, 0x1f2a4a, 0x1c1c1e, 0xd4a940],
                level: 2, deck: [48, 48, 49, 49, 26, 26, 9, 9, 17, 22, 24, 24, 56, 20, 103, 106, 110, 201, 203, 204],
                seal: "铁之花印", reward: [24, 56], coins: 400, needSeals: 0, place: SIMD2(44, 81.6), yaw: 3.14, placeHint: "桜町驿的站台", voice: (0.8, 0.47)),
        Duelist(id: "tome", name: "阿留婆婆", title: "退休的灯塔守 · 每天看富士山", icon: "🕯️", kind: "elder", cols: [0xe5bb9f, 0xf0ede8, 0x9a8fb0, 0x4a4f5a, 0x3a302a, 0x6b4a32],
                level: 3, deck: [22, 22, 21, 21, 51, 51, 11, 11, 23, 23, 50, 36, 28, 52, 101, 108, 103, 202, 204, 205],
                seal: "月之花印", reward: [50, 23], coins: 600, needSeals: 3, place: SIMD2(-47, -176), yaw: -1.2, placeHint: "神社后山的富士见台", voice: (0.95, 0.42)),
        Duelist(id: "ren", name: "蓮", title: "从东京来的少年", icon: "🐉", kind: "schoolboy", cols: [0xf3d6c2, 0x24242c, 0x1d1f26, 0x1b1d23, 0xe8e6e0, 0x3a7bd5],
                level: 3, deck: [26, 26, 48, 48, 49, 49, 13, 13, 17, 24, 52, 25, 11, 18, 103, 109, 106, 105, 204, 203],
                seal: "雷之花印", reward: [38, 26], coins: 600, needSeals: 4, place: SIMD2(3, 62), yaw: 3.14, placeHint: "一之鸟居", voice: (1.05, 0.5)),
        Duelist(id: "mio", name: "澪", title: "桜岡八幡宫的巫女", icon: "🦊", kind: "miko", cols: [0xf6dcc9, 0x1c1a1e, 0xf7f6f2, 0xc4302b, 0xf4f2ee, 0xf7f6f2],
                level: 3, deck: [6, 6, 53, 53, 52, 52, 35, 35, 20, 20, 21, 18, 19, 10, 107, 108, 103, 104, 205, 202],
                seal: "狐之花印", reward: [19, 52], coins: 600, needSeals: 5, place: SIMD2(6, -158), yaw: 0, placeHint: "桜岡八幡宫的拜殿前", voice: (1.18, 0.46)),
        Duelist(id: "sakuya", name: "木花咲耶", title: "千年樱的女神", icon: "🌸", kind: "miko", cols: [0xf9e4d8, 0xf2b8c8, 0xfbeef2, 0xe58aa6, 0xf4f2ee, 0xffd6e0],
                level: 4, deck: [52, 52, 21, 26, 26, 8, 30, 13, 36, 15, 32, 31, 2, 101, 102, 103, 108, 105, 204, 202],
                seal: nil, reward: [32], coins: 1000, needSeals: 8, place: SIMD2(24, -154), yaw: 0, placeHint: "神社旁的千年樱（夜里）", voice: (1.25, 0.4)),
    ]
    static let byID: [String: Duelist] = Dictionary(uniqueKeysWithValues: cast.map { ($0.id, $0) })
    static let keepers = ["koharu", "kenta", "daigo", "matsuda", "ekicho", "tome", "ren", "mio"]

    // MARK: lines
    static func intro() -> [Line] { [
        Line(who: "", cn: "三月末，春假。"),
        Line(who: "", cn: "你坐着海边的小电车，来到爷爷住的小镇——桜町。"),
        Line(who: "", cn: "爷爷在春风商店街开了一家荞麦面馆「ひなた屋」。妈妈说，他准备了一个惊喜。"),
    ] }
    static func talk(_ id: String, _ st: StoryState, night: Bool) -> (lines: [Line], duel: Bool, ask: String?) {
        let won = st.beaten.contains(id), seals = st.seals.count
        switch id {
        case "genzo":
            if !st.tutorialDone {
                return ([
                    Line(who: "genzo", cn: "哟，你来啦！一年不见，长这么高了。", jp: "おお、来たか！"),
                    Line(who: "genzo", cn: "路上看到河边的樱花了吧？今年开得早……可神社旁边那棵千年樱，到现在一朵都没开。"),
                    Line(who: "genzo", cn: "先不说这个。你听说过「式神札」吗？桜町传了几百年的卡牌对战，镇上谁都会两手。"),
                    Line(who: "genzo", cn: "爷爷年轻时可是「札王」哦。来，这副卡组送你——我们先来一局，我边打边教你！"),
                ], true, "开始教学对战")
            }
            if seals >= 8 && !st.finished {
                return ([Line(who: "genzo", cn: "八枚花印……真的集齐了！今晚去神社旁的千年樱看看吧。", jp: "よくやった！")], false, nil)
            }
            if st.finished { return ([Line(who: "genzo", cn: "千年樱开了啊……你让整个镇子都想起了春天。要不要再陪爷爷打一局？", jp: "ありがとうな。")], true, "再来一局") }
            return ([Line(who: "genzo", cn: ["面馆的柜台上也卖卡包，一包 100 元，看看今天手气怎么样？", "卡组要常常调整。强的卡不一定适合你。", "★5 以上的灵要祭品才能召唤，别忘了。", "陷阱要先盖放，下一回合起才能发动。"].randomElement()!, jp: "いらっしゃい！")], true, "陪爷爷打一局")
        case "koharu":
            if won { return ([Line(who: "koharu", cn: "千年樱开花的时候，一定要叫上我一起去看！还有——下次我不会输的！", jp: "また遊ぼうね！")], true, "再来一局") }
            return ([
                Line(who: "koharu", cn: "啊，你就是源三爷爷家的孙子吧？我是小春，桜町高中二年级！", jp: "こんにちは！"),
                Line(who: "koharu", cn: "听说你在挑战守札人？那第一个就选我嘛——我的樱花卡组可是很可爱的哦。"),
            ], true, "对战")
        case "kenta":
            if won { return ([Line(who: "kenta", cn: "哼，独角仙今天状态不好而已！再来！", jp: "もう一回！")], true, "再来一局") }
            return ([
                Line(who: "kenta", cn: "喂！你谁啊？……什么，你也玩式神札？", jp: "おい、お前！"),
                Line(who: "kenta", cn: "我可是公园的虫王健太！我的独角仙卡组谁都赢不了！"),
            ], true, "对战")
        case "daigo":
            if won { return ([Line(who: "daigo", cn: "今天的海很温柔。来，再打一局暖暖身子？", jp: "おう、来たな！")], true, "再来一局") }
            return ([
                Line(who: "daigo", cn: "哟，小家伙。海上起风了，要不要来一局？", jp: "おう、坊主！"),
                Line(who: "daigo", cn: "我的卡组跟大海一样深。小心别被卷走了！"),
            ], true, "对战")
        case "matsuda":
            if won { return ([Line(who: "matsuda", cn: "常来商店街买东西啊！顺便再打一局？", jp: "毎度！")], true, "再来一局") }
            return ([
                Line(who: "matsuda", cn: "欢迎来到春风商店街！我是振兴会的会长，松田。", jp: "いらっしゃいませ！"),
                Line(who: "matsuda", cn: "做生意讲究招财进宝，打牌也一样。让你见识见识千两箱的厉害！"),
            ], true, "对战")
        case "ekicho":
            if won { return ([Line(who: "ekicho", cn: "下一班车还有一会儿。要不要再来一局？", jp: "発車オーライ！")], true, "再来一局") }
            return ([
                Line(who: "ekicho", cn: "列车即将进站——啊不，是对战即将开始。", jp: "まもなく、対戦が始まります。"),
                Line(who: "ekicho", cn: "我守着这个车站三十年了。退役的蒸汽机车，它们的魂还在我的卡组里。"),
            ], true, "对战")
        case "tome":
            if seals < 3 && !won { return ([Line(who: "tome", cn: "年轻人，先去别处多历练历练，再来找我老婆子吧。（需要 3 枚花印）", jp: "まだ早いねえ。")], false, nil) }
            if won { return ([Line(who: "tome", cn: "富士山今天也很好看。陪我坐一会儿，再打一局吧。", jp: "いい天気だねえ。")], true, "再来一局") }
            return ([
                Line(who: "tome", cn: "我在海角的灯塔守了五十年的火。退休以后，每天就在这里看富士山。", jp: "よく来たね。"),
                Line(who: "tome", cn: "月亮和灯火，都是给迷路的人照路的。让我看看，你的路走得稳不稳。"),
            ], true, "对战")
        case "ren":
            if won { return ([Line(who: "ren", cn: "……千年樱要在夜里去。到时候，我也会去看的。", jp: "……別に。")], true, "再来一局") }
            return ([
                Line(who: "ren", cn: "你就是那个在收集花印的家伙？", jp: "お前が噂のやつか。"),
                Line(who: "ren", cn: "我叫蓮，从东京来的。千年樱、女神……不过是乡下的传说罢了。"),
                Line(who: "ren", cn: "但是花印我要了。奶奶留下的这一枚，还有你手上的——用我的「苍蓝机龙」全部赢过来。"),
            ], true, "对战")
        case "mio":
            if seals < 5 && !won { return ([Line(who: "mio", cn: "……花印还不够。神明不会回应三心二意的人。（需要 5 枚花印）", jp: "まだです。")], false, nil) }
            if won { return ([Line(who: "mio", cn: "狐狸们说，想再和你玩一次。", jp: "ようこそ。")], true, "再来一局") }
            return ([
                Line(who: "mio", cn: "欢迎来到桜岡八幡宫。我是巫女，澪。", jp: "ようこそお参りくださいました。"),
                Line(who: "mio", cn: "千年樱沉睡的原因……是因为这些年，镇上的人都忘了停下来好好看花。"),
                Line(who: "mio", cn: "花印只回应真心的对决。请让我看看，你是否值得被女神认可。"),
            ], true, "对战")
        case "sakuya":
            if st.finished { return ([Line(who: "sakuya", cn: "每年春天，我都会在这里等你。要再比一场吗？", jp: "また会えたね。")], true, "再来一局") }
            if seals < 8 { return ([Line(who: "", cn: "古老的枝垂樱静静地垂着枝条，一朵花也没有。树下似乎有什么在等待……（集齐 8 枚花印后，夜里再来）")], false, nil) }
            if !night { return ([Line(who: "", cn: "八枚花印微微发烫。千年樱只在夜里醒来——等天黑了再来吧。（可以用时钟切换到夜晚）")], false, nil) }
            return ([
                Line(who: "sakuya", cn: "……八枚花印的光。好温暖。", jp: "……あたたかい。"),
                Line(who: "sakuya", cn: "我是木花咲耶。守护这座小镇的樱花，已经一千年了。"),
                Line(who: "sakuya", cn: "人们越来越忙，没有人再停下来看花。我累了，想就这样一直睡下去……"),
                Line(who: "sakuya", cn: "可是你走遍了小镇，和那么多人对决、说话。让我看看——你的心里，春天还在吗？"),
            ], true, "对战")
        default: return ([], false, nil)
        }
    }
    static func afterDuel(_ id: String, won: Bool, first: Bool) -> [Line] {
        if !won {
            switch id {
            case "genzo": return [Line(who: "genzo", cn: "没关系没关系，谁都是从输开始的。再来！", jp: "どんまい！")]
            case "koharu": return [Line(who: "koharu", cn: "嘿嘿，我赢啦～ 要不要再来一局？", jp: "やったー！")]
            case "kenta": return [Line(who: "kenta", cn: "看到了吧！虫王可不是白叫的！", jp: "へへーん！")]
            case "daigo": return [Line(who: "daigo", cn: "海可不会手下留情。回去多练练吧！", jp: "まだまだだな！")]
            case "matsuda": return [Line(who: "matsuda", cn: "生意兴隆，牌运亨通！哈哈哈！", jp: "毎度あり！")]
            case "ekicho": return [Line(who: "ekicho", cn: "这班车你没赶上。下一班还有机会。")]
            case "tome": return [Line(who: "tome", cn: "别急，夜还长着呢。")]
            case "ren": return [Line(who: "ren", cn: "这就是差距。去练练再来吧。", jp: "出直してこい。")]
            case "mio": return [Line(who: "mio", cn: "请再来。狐狸们也很期待。")]
            case "sakuya": return [Line(who: "sakuya", cn: "……再来吧。我会一直等你。")]
            default: return []
            }
        }
        if !first { return [Line(who: id, cn: ["打得好！", "下次我会赢回来的。", "真是精彩的对决。"].randomElement()!)] }
        switch id {
        case "genzo": return [
            Line(who: "genzo", cn: "哈哈，打得好！有天赋——像我。", jp: "やるじゃないか！"),
            Line(who: "genzo", cn: "说正经的。传说千年樱里住着樱花女神「木花咲耶」。镇上的八位「守札人」各守着一枚「花印」。"),
            Line(who: "genzo", cn: "每年春天，八枚花印的光聚在一起，女神才会醒来，让千年樱满开。可今年，花印的光都暗了……"),
            Line(who: "genzo", cn: "只有真心的对决，才能让花印重新亮起来。你去挑战守札人吧！赢了，他们就会把花印交给你。"),
            Line(who: "genzo", cn: "太鼓桥上的小春、公园的健太、海边的大吾、商店街的松田会长、车站的驿长、富士见台的阿留婆婆，还有神社的巫女小澪……第八位嘛，到时候自然会出现。"),
            Line(who: "genzo", cn: "卡不够强就来面馆买卡包。点右上角的「札帖」可以整理卡组、查看花印。去吧！"),
        ]
        case "koharu": return [Line(who: "koharu", cn: "呜……输了！不过好开心！这是「春之花印」，给你～", jp: "負けちゃった！")]
        case "kenta": return [Line(who: "kenta", cn: "可恶……独角仙也会输啊。给你，「虫之花印」。下次我一定赢回来！", jp: "くそー！")]
        case "daigo": return [Line(who: "daigo", cn: "哈哈哈！好家伙！这枚「潮之花印」归你了！", jp: "やるじゃねえか！")]
        case "matsuda": return [Line(who: "matsuda", cn: "了不起！「福之花印」就交给你了。记得常来商店街啊！", jp: "参りました！")]
        case "ekicho": return [Line(who: "ekicho", cn: "准点到站，漂亮。「铁之花印」请收好。", jp: "お見事。")]
        case "tome": return [Line(who: "tome", cn: "……好孩子。你的心很亮。这「月之花印」，交给你了。", jp: "いい子だねえ。")]
        case "ren": return [
            Line(who: "ren", cn: "……不可能，机龙居然会输。哼，这次算你赢。花印拿去。", jp: "……負けた。"),
            Line(who: "ren", cn: "……其实我小时候，在这里看过一次千年樱开花。我只是不相信它还会再开。"),
        ]
        case "mio": return [Line(who: "mio", cn: "……我明白了。愿这「狐之花印」为你引路。最后的花印，会在夜晚的千年樱下回应你。", jp: "お導きがありますように。")]
        case "sakuya": return [
            Line(who: "sakuya", cn: "……啊，好温暖的风。", jp: "……ありがとう。"),
            Line(who: "sakuya", cn: "谢谢你。春天，回来了。"),
        ]
        default: return []
        }
    }
    /// What to do next, for the objective line at the top of the screen.
    static func objective(_ st: StoryState) -> (text: String, target: String?) {
        if !st.metGrandpa { return ("去春风商店街的荞麦面馆「ひなた屋」找爷爷（挂着「手打ちそば」招牌）", "genzo") }
        if !st.tutorialDone { return ("和爷爷来一局教学对战", "genzo") }
        let n = st.seals.count
        if n >= 8 && !st.finished { return ("夜里去神社旁的千年樱", "sakuya") }
        if st.finished { return ("千年樱满开了。继续在小镇里散步、对战吧", nil) }
        for id in ["koharu", "kenta", "daigo", "matsuda", "ekicho"] where !st.beaten.contains(id) {
            let d = byID[id]!
            return ("挑战守札人 · \(d.name)（\(d.placeHint)）· 花印 \(n)/8", id)
        }
        if n >= 4 && !st.beaten.contains("ren") { return ("有人在一之鸟居等你…… · 花印 \(n)/8", "ren") }
        if !st.beaten.contains("tome") { return ("挑战守札人 · 阿留婆婆（富士见台）· 花印 \(n)/8", "tome") }
        if !st.beaten.contains("mio") { return ("挑战守札人 · 巫女澪（桜岡八幡宫）· 花印 \(n)/8", "mio") }
        return ("花印 \(n)/8", nil)
    }
}

/// Saved story progress, cards and coins.
struct StoryState: Codable {
    var metGrandpa = false
    var tutorialDone = false
    var finished = false
    var beaten: Set<String> = []
    var seals: [String] = []
    var coins = 300
    var collection: [Int: Int] = [:]
    var deck: [Int] = []
    var wins = 0, losses = 0, packs = 0
    var seenCards: Set<Int> = []

    mutating func add(_ id: Int, _ n: Int = 1) { collection[id, default: 0] += n; seenCards.insert(id) }
    func owned(_ id: Int) -> Int { collection[id] ?? 0 }
    var deckValid: Bool {
        guard deck.count >= 20 && deck.count <= 30 else { return false }
        var c: [Int: Int] = [:]
        for id in deck { c[id, default: 0] += 1 }
        return c.allSatisfy { id, n in n <= owned(id) && n <= CardDB.card(id).limit }
    }
}

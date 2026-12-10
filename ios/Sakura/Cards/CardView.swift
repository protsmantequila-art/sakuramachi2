import SwiftUI

// MARK: - colours of the card frames
extension Card {
    var frame: (Color, Color) {
        switch kind {
        case .spirit: return attr.colors
        case .spell: return (Color(red: 0.62, green: 0.9, blue: 0.82), Color(red: 0.08, green: 0.48, blue: 0.45))
        case .trap: return (Color(red: 0.95, green: 0.62, blue: 0.66), Color(red: 0.55, green: 0.08, blue: 0.2))
        }
    }
    var kindLabel: String { kind == .spell ? "术" : kind == .trap ? "陷阱" : "灵 · \(attr.name)" }
}
let goldA = Color(red: 1.0, green: 0.9, blue: 0.55), goldB = Color(red: 0.78, green: 0.56, blue: 0.16)
let inkColor = Color(red: 0.16, green: 0.11, blue: 0.1)

/// Five-petal cherry blossom with notched tips (the crest on card backs and seals).
struct SakuraCrest: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        let c = CGPoint(x: r.midX, y: r.midY), R = min(r.width, r.height) / 2
        for i in 0..<5 {
            let a = Double(i) * 2 * .pi / 5
            func pt(_ x: Double, _ y: Double) -> CGPoint {
                let ca = cos(a), sa = sin(a)
                return CGPoint(x: c.x + CGFloat(x * ca - y * sa) * R, y: c.y + CGFloat(x * sa + y * ca) * R)
            }
            p.move(to: pt(0, -0.12))
            p.addCurve(to: pt(-0.13, -0.97), control1: pt(-0.42, -0.3), control2: pt(-0.42, -0.85))
            p.addLine(to: pt(0, -0.84))
            p.addLine(to: pt(0.13, -0.97))
            p.addCurve(to: pt(0, -0.12), control1: pt(0.42, -0.85), control2: pt(0.42, -0.3))
            p.closeSubpath()
        }
        return p
    }
}

/// Overlapping wave arcs (seigaiha) behind the card art.
struct Seigaiha: View {
    var color: Color = .white
    var body: some View {
        Canvas { ctx, size in
            let r = max(6, size.width / 7)
            var y: CGFloat = 0, row = 0
            while y < size.height + r {
                var x: CGFloat = row % 2 == 0 ? 0 : r
                while x < size.width + r {
                    for k in [1.0, 0.72, 0.44] {
                        let rr = r * CGFloat(k)
                        let p = Path(ellipseIn: CGRect(x: x - rr, y: y - rr, width: rr * 2, height: rr * 2))
                        ctx.stroke(p, with: .color(color.opacity(0.22)), lineWidth: max(0.6, r * 0.07))
                    }
                    x += r * 2
                }
                y += r * 0.55; row += 1
            }
        }
    }
}

struct CardBack: View {
    var width: CGFloat
    var body: some View {
        let h = width / 0.7
        ZStack {
            RoundedRectangle(cornerRadius: width * 0.07)
                .fill(LinearGradient(colors: [Color(red: 0.22, green: 0.12, blue: 0.36), Color(red: 0.09, green: 0.05, blue: 0.2)], startPoint: .top, endPoint: .bottom))
            Seigaiha(color: goldA).opacity(0.5).clipShape(RoundedRectangle(cornerRadius: width * 0.07))
            RoundedRectangle(cornerRadius: width * 0.05).stroke(goldB, lineWidth: max(1, width * 0.025)).padding(width * 0.06)
            SakuraCrest().fill(LinearGradient(colors: [goldA, goldB], startPoint: .top, endPoint: .bottom)).frame(width: width * 0.5, height: width * 0.5)
                .shadow(color: .black.opacity(0.4), radius: width * 0.03)
            if width > 50 {
                Text("式神札").font(.system(size: width * 0.11, weight: .heavy, design: .serif)).foregroundStyle(goldA.opacity(0.9))
                    .offset(y: h * 0.33)
            }
        }
        .frame(width: width, height: h)
    }
}

/// One card. `compact` is the field version (bigger art, no rules text).
struct CardFace: View {
    let card: Card
    var width: CGFloat
    var compact = false
    var atk: Int? = nil
    var def: Int? = nil
    var body: some View {
        let w = width, h = w / 0.7, fr = card.frame
        ZStack {
            RoundedRectangle(cornerRadius: w * 0.06)
                .fill(LinearGradient(colors: [fr.0, fr.1], startPoint: .topLeading, endPoint: .bottomTrailing))
            RoundedRectangle(cornerRadius: w * 0.06).stroke(LinearGradient(colors: [goldA, goldB], startPoint: .top, endPoint: .bottom), lineWidth: max(1, w * 0.022))
            VStack(spacing: w * 0.025) {
                // name
                HStack(spacing: 2) {
                    Text(card.jp).font(.system(size: w * (compact ? 0.12 : 0.105), weight: .heavy, design: .serif)).lineLimit(1).minimumScaleFactor(0.4)
                    Spacer(minLength: 0)
                    if card.kind == .spirit {
                        Text(card.attr.name).font(.system(size: w * 0.075, weight: .black, design: .serif)).foregroundStyle(.white)
                            .frame(width: w * 0.12, height: w * 0.12).background(Circle().fill(fr.1)).overlay(Circle().stroke(goldA, lineWidth: 0.8))
                    }
                }
                .padding(.horizontal, w * 0.035).frame(height: w * 0.15)
                .background(RoundedRectangle(cornerRadius: w * 0.025).fill(.white.opacity(0.78)))
                // level / type
                HStack(spacing: 0) {
                    if card.kind == .spirit {
                        Spacer(minLength: 0)
                        ForEach(0..<card.level, id: \.self) { _ in
                            Image(systemName: "star.fill").font(.system(size: w * 0.055)).foregroundStyle(Color(red: 0.95, green: 0.4, blue: 0.1))
                        }
                    } else {
                        Text("【\(card.kindLabel)】").font(.system(size: w * 0.07, weight: .bold)).foregroundStyle(.white)
                        Spacer(minLength: 0)
                    }
                }
                .frame(height: w * 0.06)
                // art
                ZStack {
                    RadialGradient(colors: [fr.0.opacity(0.95), fr.1], center: .center, startRadius: 1, endRadius: w * 0.55)
                    Seigaiha().opacity(0.8)
                    Text(card.icon).font(.system(size: w * (compact ? 0.5 : 0.42))).shadow(color: .black.opacity(0.35), radius: w * 0.02, y: w * 0.01)
                }
                .frame(width: w * 0.86, height: w * (compact ? 0.78 : 0.66))
                .clipShape(RoundedRectangle(cornerRadius: w * 0.02))
                .overlay(RoundedRectangle(cornerRadius: w * 0.02).stroke(goldB.opacity(0.9), lineWidth: max(0.8, w * 0.015)))
                if !compact {
                    VStack(alignment: .leading, spacing: w * 0.01) {
                        Text(card.cn).font(.system(size: w * 0.068, weight: .bold))
                        Text(card.text).font(.system(size: w * 0.058)).lineLimit(3).minimumScaleFactor(0.7)
                        Spacer(minLength: 0)
                    }
                    .foregroundStyle(inkColor)
                    .padding(w * 0.03).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .background(RoundedRectangle(cornerRadius: w * 0.02).fill(Color(red: 0.98, green: 0.95, blue: 0.86)))
                } else { Spacer(minLength: 0) }
                if card.kind == .spirit {
                    let a = atk ?? card.atk, d = def ?? card.def
                    HStack(spacing: 2) {
                        Text("攻\(a)").foregroundStyle(a > card.atk ? Color(red: 0.75, green: 0.0, blue: 0.1) : inkColor)
                        Spacer(minLength: 0)
                        Text("守\(d)").foregroundStyle(d > card.def ? Color(red: 0.75, green: 0.0, blue: 0.1) : inkColor)
                    }
                    .font(.system(size: w * (compact ? 0.1 : 0.075), weight: .heavy).monospacedDigit())
                    .lineLimit(1).minimumScaleFactor(0.5)
                    .padding(.horizontal, w * 0.035).frame(height: w * (compact ? 0.14 : 0.1))
                    .background(RoundedRectangle(cornerRadius: w * 0.02).fill(.white.opacity(0.8)))
                }
            }
            .foregroundStyle(inkColor)
            .padding(w * 0.045)
            if card.rarity >= 2 {
                RoundedRectangle(cornerRadius: w * 0.06)
                    .fill(LinearGradient(colors: [.clear, .white.opacity(0.35), Color(red: 1, green: 0.7, blue: 0.95).opacity(0.25), .clear, Color(red: 0.6, green: 0.9, blue: 1).opacity(0.25), .clear],
                                         startPoint: .topLeading, endPoint: .bottomTrailing))
                    .blendMode(.screen).allowsHitTesting(false)
            }
        }
        .frame(width: w, height: h)
        .compositingGroup()
    }
}

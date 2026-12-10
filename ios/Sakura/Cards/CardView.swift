import SwiftUI

// 式神札 card design — "lacquer and gold": a black-lacquer body with a gold double frame, the art inside a
// katōmado (bell-arched temple window) over an ukiyo-e style backdrop, the name written vertically on a washi
// cartouche, a vermilion seal for the attribute, and gold blossoms for the level.

let goldA = Color(red: 1.0, green: 0.88, blue: 0.52), goldB = Color(red: 0.74, green: 0.52, blue: 0.16)
let goldGrad = LinearGradient(colors: [Color(red: 1, green: 0.95, blue: 0.72), goldA, goldB, Color(red: 0.95, green: 0.8, blue: 0.42)], startPoint: .topLeading, endPoint: .bottomTrailing)
let inkColor = Color(red: 0.14, green: 0.09, blue: 0.08)
let vermilion = Color(red: 0.8, green: 0.12, blue: 0.1)
let washi = Color(red: 0.97, green: 0.94, blue: 0.86)

extension Card {
    /// lacquer colours of the body
    var lacquer: (Color, Color) {
        switch kind {
        case .spell: return (Color(red: 0.06, green: 0.27, blue: 0.24), Color(red: 0.02, green: 0.1, blue: 0.09))
        case .trap: return (Color(red: 0.32, green: 0.04, blue: 0.1), Color(red: 0.1, green: 0.01, blue: 0.04))
        case .spirit:
            switch attr {
            case .flower: return (Color(red: 0.34, green: 0.07, blue: 0.18), Color(red: 0.11, green: 0.02, blue: 0.07))
            case .water: return (Color(red: 0.06, green: 0.15, blue: 0.32), Color(red: 0.02, green: 0.05, blue: 0.12))
            case .fire: return (Color(red: 0.38, green: 0.09, blue: 0.04), Color(red: 0.13, green: 0.03, blue: 0.01))
            case .wind: return (Color(red: 0.05, green: 0.25, blue: 0.16), Color(red: 0.02, green: 0.08, blue: 0.05))
            case .earth: return (Color(red: 0.27, green: 0.17, blue: 0.07), Color(red: 0.09, green: 0.05, blue: 0.02))
            case .moon: return (Color(red: 0.16, green: 0.1, blue: 0.32), Color(red: 0.05, green: 0.03, blue: 0.12))
            case .light: return (Color(red: 0.32, green: 0.23, blue: 0.05), Color(red: 0.11, green: 0.08, blue: 0.02))
            }
        }
    }
    var frame: (Color, Color) { attr.colors }
    var kindLabel: String { kind == .spell ? "术" : kind == .trap ? "陷阱" : "灵 · \(attr.name)" }
    var sealText: String { kind == .spell ? "術" : kind == .trap ? "罠" : attr.name }
}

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

/// The katōmado: a bell-shaped arched window from temple architecture.
struct Katomado: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        let x0 = r.minX, x1 = r.maxX, y0 = r.minY, y1 = r.maxY, W = r.width, H = r.height, mx = r.midX
        let sh = y0 + H * 0.24
        p.move(to: CGPoint(x: x0 + W * 0.015, y: y1))
        p.addLine(to: CGPoint(x: x0, y: sh + H * 0.12))
        p.addCurve(to: CGPoint(x: x0 + W * 0.14, y: sh - H * 0.03), control1: CGPoint(x: x0, y: sh + H * 0.02), control2: CGPoint(x: x0 + W * 0.06, y: sh - H * 0.01))
        p.addCurve(to: CGPoint(x: mx, y: y0), control1: CGPoint(x: x0 + W * 0.3, y: sh - H * 0.06), control2: CGPoint(x: mx - W * 0.1, y: y0 + H * 0.1))
        p.addCurve(to: CGPoint(x: x1 - W * 0.14, y: sh - H * 0.03), control1: CGPoint(x: mx + W * 0.1, y: y0 + H * 0.1), control2: CGPoint(x: x1 - W * 0.3, y: sh - H * 0.06))
        p.addCurve(to: CGPoint(x: x1, y: sh + H * 0.12), control1: CGPoint(x: x1 - W * 0.06, y: sh - H * 0.01), control2: CGPoint(x: x1, y: sh + H * 0.02))
        p.addLine(to: CGPoint(x: x1 - W * 0.015, y: y1))
        p.closeSubpath()
        return p
    }
}

/// Overlapping wave arcs (seigaiha).
struct Seigaiha: View {
    var color: Color = .white
    var opacity: Double = 0.22
    var body: some View {
        Canvas { ctx, size in
            let r = max(6, size.width / 7)
            var y: CGFloat = 0, row = 0
            while y < size.height + r {
                var x: CGFloat = row % 2 == 0 ? 0 : r
                while x < size.width + r {
                    for k in [1.0, 0.72, 0.44] {
                        let rr = r * CGFloat(k)
                        ctx.stroke(Path(ellipseIn: CGRect(x: x - rr, y: y - rr, width: rr * 2, height: rr * 2)), with: .color(color.opacity(opacity)), lineWidth: max(0.6, r * 0.07))
                    }
                    x += r * 2
                }
                y += r * 0.55; row += 1
            }
        }
    }
}

/// Ukiyo-e style scenery behind the subject, chosen by attribute or kind.
struct ArtBackdrop: View {
    let card: Card
    var body: some View {
        Canvas { ctx, size in
            let W = size.width, H = size.height
            let seed = Double(card.id % 7) / 7.0
            func rect() -> Path { Path(CGRect(origin: .zero, size: size)) }
            func grad(_ a: Color, _ b: Color) -> GraphicsContext.Shading { .linearGradient(Gradient(colors: [a, b]), startPoint: .zero, endPoint: CGPoint(x: 0, y: H)) }
            func disc(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ c: Color) { ctx.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)), with: .color(c)) }
            func blossom(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ c: Color) {
                ctx.fill(SakuraCrest().path(in: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)), with: .color(c))
            }
            switch card.kind {
            case .spell:
                ctx.fill(rect(), with: grad(Color(red: 0.62, green: 0.9, blue: 0.82), Color(red: 0.12, green: 0.5, blue: 0.46)))
                let c = CGPoint(x: W / 2, y: H * 0.52)
                for (k, r) in [0.46, 0.38, 0.27].enumerated() {
                    let rr = W * CGFloat(r)
                    ctx.stroke(Path(ellipseIn: CGRect(x: c.x - rr, y: c.y - rr, width: rr * 2, height: rr * 2)), with: .color(.white.opacity(0.55 - Double(k) * 0.1)), lineWidth: max(0.8, W * 0.012))
                }
                var ticks = Path()
                for i in 0..<24 {
                    let a = Double(i) / 24 * 2 * .pi, r0 = W * 0.38, r1 = W * (i % 2 == 0 ? 0.45 : 0.42)
                    ticks.move(to: CGPoint(x: c.x + CGFloat(cos(a)) * r0, y: c.y + CGFloat(sin(a)) * r0))
                    ticks.addLine(to: CGPoint(x: c.x + CGFloat(cos(a)) * r1, y: c.y + CGFloat(sin(a)) * r1))
                }
                ctx.stroke(ticks, with: .color(.white.opacity(0.5)), lineWidth: max(0.6, W * 0.008))
                var star = Path()
                for i in 0..<6 { let a = Double(i) / 6 * 2 * .pi - .pi / 2; let p = CGPoint(x: c.x + CGFloat(cos(a)) * W * 0.27, y: c.y + CGFloat(sin(a)) * W * 0.27); if i == 0 { star.move(to: p) } else { star.addLine(to: p) } }
                star.closeSubpath()
                ctx.stroke(star, with: .color(.white.opacity(0.35)), lineWidth: max(0.6, W * 0.008))
            case .trap:
                ctx.fill(rect(), with: grad(Color(red: 0.55, green: 0.1, blue: 0.2), Color(red: 0.16, green: 0.02, blue: 0.06)))
                var stripes = Path()
                var x: CGFloat = -H
                while x < W { stripes.move(to: CGPoint(x: x, y: H)); stripes.addLine(to: CGPoint(x: x + H, y: 0)); x += W * 0.12 }
                ctx.stroke(stripes, with: .color(.black.opacity(0.22)), lineWidth: W * 0.035)
                let c = CGPoint(x: W / 2, y: H * 0.52), r = W * 0.38
                ctx.stroke(Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2)), with: .color(Color(red: 1, green: 0.7, blue: 0.6).opacity(0.45)), lineWidth: max(1, W * 0.02))
            case .spirit:
                switch card.attr {
                case .flower:
                    ctx.fill(rect(), with: grad(Color(red: 1, green: 0.95, blue: 0.86), Color(red: 0.98, green: 0.7, blue: 0.78)))
                    disc(W * (0.66 + seed * 0.1), H * 0.33, W * 0.24, Color(red: 0.98, green: 0.5, blue: 0.45).opacity(0.55))
                    var br = Path(); br.move(to: CGPoint(x: -W * 0.05, y: H * 0.12)); br.addCurve(to: CGPoint(x: W * 0.62, y: H * 0.05), control1: CGPoint(x: W * 0.2, y: H * 0.3), control2: CGPoint(x: W * 0.4, y: -H * 0.02))
                    ctx.stroke(br, with: .color(Color(red: 0.3, green: 0.16, blue: 0.12)), lineWidth: W * 0.035)
                    for i in 0..<9 { let t = CGFloat(i) / 8; blossom(W * (0.02 + t * 0.6), H * (0.1 + 0.08 * sin(t * 5)), W * 0.05, Color(red: 1, green: 0.62, blue: 0.74)) }
                    for i in 0..<7 { blossom(W * CGFloat(0.1 + Double(i) * 0.13), H * CGFloat(0.55 + 0.3 * sin(Double(i) * 2.1 + seed * 6)), W * 0.022, .white.opacity(0.85)) }
                case .water:
                    ctx.fill(rect(), with: grad(Color(red: 0.93, green: 0.95, blue: 0.9), Color(red: 0.62, green: 0.8, blue: 0.92)))
                    disc(W * (0.72 - seed * 0.2), H * 0.24, W * 0.14, .white.opacity(0.9))
                    ctx.fill(Path(CGRect(x: 0, y: H * 0.58, width: W, height: H * 0.42)), with: .color(Color(red: 0.12, green: 0.32, blue: 0.62)))
                    var y = H * 0.6, row = 0
                    let r = W * 0.1
                    while y < H + r {
                        var x: CGFloat = row % 2 == 0 ? 0 : r
                        while x < W + r {
                            for k in [1.0, 0.7, 0.4] { let rr = r * CGFloat(k); ctx.stroke(Path(ellipseIn: CGRect(x: x - rr, y: y - rr, width: rr * 2, height: rr * 2)), with: .color(.white.opacity(0.55)), lineWidth: max(0.6, W * 0.01)) }
                            x += r * 2
                        }
                        y += r * 0.6; row += 1
                    }
                case .fire:
                    ctx.fill(rect(), with: .radialGradient(Gradient(colors: [Color(red: 1, green: 0.82, blue: 0.4), Color(red: 0.88, green: 0.3, blue: 0.1), Color(red: 0.35, green: 0.05, blue: 0.02)]), center: CGPoint(x: W / 2, y: H * 0.7), startRadius: 1, endRadius: H * 0.9))
                    for i in 0..<5 {
                        let x0 = W * CGFloat(0.1 + Double(i) * 0.2), hgt = H * CGFloat(0.35 + 0.15 * sin(Double(i) * 1.7 + seed * 4))
                        var f = Path(); f.move(to: CGPoint(x: x0 - W * 0.09, y: H)); f.addCurve(to: CGPoint(x: x0, y: H - hgt), control1: CGPoint(x: x0 - W * 0.12, y: H - hgt * 0.5), control2: CGPoint(x: x0 + W * 0.05, y: H - hgt * 0.6))
                        f.addCurve(to: CGPoint(x: x0 + W * 0.09, y: H), control1: CGPoint(x: x0 - W * 0.02, y: H - hgt * 0.5), control2: CGPoint(x: x0 + W * 0.12, y: H - hgt * 0.4)); f.closeSubpath()
                        ctx.fill(f, with: .color(Color(red: 1, green: 0.7, blue: 0.2).opacity(0.55)))
                    }
                case .wind:
                    ctx.fill(rect(), with: grad(Color(red: 0.95, green: 0.97, blue: 0.88), Color(red: 0.66, green: 0.86, blue: 0.7)))
                    for i in 0..<3 {
                        let cx = W * CGFloat(0.2 + Double(i) * 0.32), cy = H * CGFloat(0.28 + 0.1 * Double(i % 2))
                        var sp = Path()
                        for k in 0..<40 { let t = Double(k) / 40 * 4 * .pi, rr = W * 0.012 * CGFloat(t); let p = CGPoint(x: cx + CGFloat(cos(t)) * rr, y: cy + CGFloat(sin(t)) * rr * 0.7); if k == 0 { sp.move(to: p) } else { sp.addLine(to: p) } }
                        ctx.stroke(sp, with: .color(.white.opacity(0.9)), lineWidth: max(0.8, W * 0.016))
                    }
                    for i in 0..<6 { let a = Double(i) * 1.3 + seed; ctx.fill(Path(ellipseIn: CGRect(x: W * CGFloat(0.1 + Double(i) * 0.15), y: H * CGFloat(0.6 + 0.2 * sin(a)), width: W * 0.06, height: W * 0.03)), with: .color(Color(red: 0.25, green: 0.55, blue: 0.3).opacity(0.7))) }
                case .earth:
                    ctx.fill(rect(), with: grad(Color(red: 0.99, green: 0.9, blue: 0.7), Color(red: 0.92, green: 0.7, blue: 0.45)))
                    disc(W * (0.3 + seed * 0.4), H * 0.3, W * 0.15, Color(red: 0.95, green: 0.45, blue: 0.25).opacity(0.7))
                    for (k, c) in [Color(red: 0.55, green: 0.42, blue: 0.3), Color(red: 0.36, green: 0.28, blue: 0.2), Color(red: 0.2, green: 0.16, blue: 0.12)].enumerated() {
                        let base = H * CGFloat(0.55 + Double(k) * 0.14)
                        var m = Path(); m.move(to: CGPoint(x: 0, y: H))
                        m.addLine(to: CGPoint(x: 0, y: base))
                        for i in 0...4 { let x = W * CGFloat(i) / 4; m.addQuadCurve(to: CGPoint(x: x, y: base + (i % 2 == 0 ? 0 : -H * 0.12)), control: CGPoint(x: x - W * 0.12, y: base - H * 0.08)) }
                        m.addLine(to: CGPoint(x: W, y: H)); m.closeSubpath()
                        ctx.fill(m, with: .color(c))
                    }
                case .moon:
                    ctx.fill(rect(), with: grad(Color(red: 0.1, green: 0.1, blue: 0.28), Color(red: 0.3, green: 0.22, blue: 0.48)))
                    for i in 0..<14 { let x = W * CGFloat((Double(i) * 0.37 + seed).truncatingRemainder(dividingBy: 1)), y = H * CGFloat((Double(i) * 0.61).truncatingRemainder(dividingBy: 0.6)); disc(x, y, W * 0.008, .white.opacity(0.8)) }
                    disc(W * (0.62 - seed * 0.15), H * 0.34, W * 0.22, Color(red: 1, green: 0.96, blue: 0.82))
                    disc(W * (0.58 - seed * 0.15), H * 0.3, W * 0.04, Color(red: 0.9, green: 0.85, blue: 0.68))
                    var grass = Path()
                    for i in 0..<16 { let x = W * CGFloat(i) / 15; grass.move(to: CGPoint(x: x, y: H)); grass.addQuadCurve(to: CGPoint(x: x + W * 0.08, y: H * 0.68), control: CGPoint(x: x, y: H * 0.8)) }
                    ctx.stroke(grass, with: .color(Color(red: 0.05, green: 0.04, blue: 0.1)), lineWidth: max(0.8, W * 0.014))
                case .light:
                    ctx.fill(rect(), with: grad(Color(red: 1, green: 0.97, blue: 0.78), Color(red: 0.95, green: 0.72, blue: 0.25)))
                    let c = CGPoint(x: W / 2, y: H * 0.48)
                    for i in 0..<16 where i % 2 == 0 {
                        let a0 = Double(i) / 16 * 2 * .pi, a1 = Double(i + 1) / 16 * 2 * .pi
                        var w = Path(); w.move(to: c)
                        w.addLine(to: CGPoint(x: c.x + CGFloat(cos(a0)) * H, y: c.y + CGFloat(sin(a0)) * H)); w.addLine(to: CGPoint(x: c.x + CGFloat(cos(a1)) * H, y: c.y + CGFloat(sin(a1)) * H)); w.closeSubpath()
                        ctx.fill(w, with: .color(.white.opacity(0.35)))
                    }
                }
            }
        }
    }
}

/// An emoji subject drawn like a print: ink outline and a soft shadow.
struct InkSubject: View {
    let icon: String
    let size: CGFloat
    var body: some View {
        let s = max(0.8, size * 0.025)
        Text(icon).font(.system(size: size))
            .shadow(color: inkColor, radius: 0, x: s, y: 0).shadow(color: inkColor, radius: 0, x: -s, y: 0)
            .shadow(color: inkColor, radius: 0, x: 0, y: s).shadow(color: inkColor, radius: 0, x: 0, y: -s)
            .shadow(color: .black.opacity(0.4), radius: size * 0.05, x: 0, y: size * 0.04)
    }
}

/// A vermilion seal with one character.
struct Hanko: View {
    let text: String
    let size: CGFloat
    var color: Color = vermilion
    var body: some View {
        Text(text).font(.system(size: size * 0.62, weight: .black, design: .serif)).foregroundStyle(.white)
            .frame(width: size, height: size)
            .background(RoundedRectangle(cornerRadius: size * 0.14).fill(color))
            .overlay(RoundedRectangle(cornerRadius: size * 0.1).stroke(.white.opacity(0.75), lineWidth: max(0.5, size * 0.05)).padding(size * 0.07))
            .rotationEffect(.degrees(-5))
    }
}

/// The gold double frame and corner blossoms on the lacquer.
struct GoldFrame: View {
    let w: CGFloat
    let h: CGFloat
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: w * 0.045).stroke(goldGrad, lineWidth: max(1, w * 0.018)).padding(w * 0.022)
            RoundedRectangle(cornerRadius: w * 0.03).stroke(goldGrad, lineWidth: max(0.5, w * 0.006)).padding(w * 0.05)
            ForEach(0..<4, id: \.self) { i in
                SakuraCrest().fill(goldGrad).frame(width: w * 0.07, height: w * 0.07)
                    .position(x: i % 2 == 0 ? w * 0.055 : w * 0.945, y: i < 2 ? w * 0.055 : h - w * 0.055)
            }
        }
        .frame(width: w, height: h)
    }
}

struct CardBack: View {
    var width: CGFloat
    var body: some View {
        let w = width, h = w / 0.7
        ZStack {
            RoundedRectangle(cornerRadius: w * 0.055)
                .fill(LinearGradient(colors: [Color(red: 0.26, green: 0.04, blue: 0.07), Color(red: 0.09, green: 0.01, blue: 0.03)], startPoint: .top, endPoint: .bottom))
            Seigaiha(color: Color(red: 0.75, green: 0.25, blue: 0.25), opacity: 0.25).clipShape(RoundedRectangle(cornerRadius: w * 0.055))
            RoundedRectangle(cornerRadius: w * 0.055).fill(LinearGradient(colors: [.white.opacity(0.16), .clear, .white.opacity(0.04)], startPoint: .topLeading, endPoint: .bottomTrailing))
            GoldFrame(w: w, h: h)
            Circle().fill(RadialGradient(colors: [Color(red: 0.3, green: 0.05, blue: 0.08), Color(red: 0.12, green: 0.01, blue: 0.03)], center: .center, startRadius: 1, endRadius: w * 0.3))
                .frame(width: w * 0.56, height: w * 0.56)
                .overlay(Circle().stroke(goldGrad, lineWidth: max(1, w * 0.02)))
            SakuraCrest().fill(goldGrad).frame(width: w * 0.42, height: w * 0.42).shadow(color: .black.opacity(0.5), radius: w * 0.02)
            Circle().fill(Color(red: 0.75, green: 0.1, blue: 0.1)).frame(width: w * 0.07, height: w * 0.07)
            if w > 50 {
                Text("式神札").font(.system(size: w * 0.1, weight: .heavy, design: .serif)).foregroundStyle(goldGrad)
                    .offset(y: h * 0.36)
            }
        }
        .frame(width: w, height: h)
        .drawingGroup()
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
        let w = width, h = w / 0.7, lac = card.lacquer
        let pad = w * 0.075
        let artH = compact ? h * 0.6 : h * 0.47
        let artW = w * 0.7, cartW = w * 0.15
        ZStack(alignment: .topLeading) {
            RoundedRectangle(cornerRadius: w * 0.055).fill(LinearGradient(colors: [lac.0, lac.1], startPoint: .top, endPoint: .bottom))
            RoundedRectangle(cornerRadius: w * 0.055).fill(LinearGradient(colors: [.white.opacity(0.15), .clear, .clear, .white.opacity(0.06)], startPoint: .topLeading, endPoint: .bottomTrailing))
            GoldFrame(w: w, h: h)
            VStack(alignment: .leading, spacing: w * 0.022) {
                // seal and level
                HStack(spacing: w * 0.012) {
                    Hanko(text: card.sealText, size: w * 0.13, color: card.kind == .spell ? Color(red: 0.08, green: 0.5, blue: 0.42) : (card.kind == .trap ? Color(red: 0.45, green: 0.12, blue: 0.4) : vermilion))
                    Spacer(minLength: 0)
                    if card.kind == .spirit {
                        ForEach(0..<card.level, id: \.self) { _ in SakuraCrest().fill(goldGrad).frame(width: w * 0.06, height: w * 0.06) }
                    } else {
                        Text(card.kind == .spell ? "術" : "罠").font(.system(size: w * 0.07, weight: .bold, design: .serif)).foregroundStyle(goldA)
                    }
                }
                .frame(height: w * 0.13)
                // art window and the vertical name
                HStack(alignment: .top, spacing: w * 0.025) {
                    ZStack {
                        ArtBackdrop(card: card)
                        InkSubject(icon: card.icon, size: artW * (compact ? 0.58 : 0.52)).offset(y: artH * 0.08)
                        if card.rarity >= 2 { RarityGlow(rarity: card.rarity, w: artW, h: artH) }
                    }
                    .frame(width: artW, height: artH)
                    .clipShape(Katomado())
                    .overlay(Katomado().stroke(goldGrad, lineWidth: max(1, w * 0.016)))
                    nameCartouche(w: w, h: artH, cw: cartW)
                }
                if !compact {
                    VStack(alignment: .leading, spacing: w * 0.012) {
                        Text("「\(card.cn)」").font(.system(size: w * 0.068, weight: .bold, design: .serif))
                        Text(card.text).font(.system(size: w * 0.056)).lineLimit(3).minimumScaleFactor(0.7)
                        Spacer(minLength: 0)
                    }
                    .foregroundStyle(inkColor)
                    .padding(.horizontal, w * 0.03).padding(.vertical, w * 0.02)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                    .background(RoundedRectangle(cornerRadius: w * 0.02).fill(washi))
                    .overlay(RoundedRectangle(cornerRadius: w * 0.02).stroke(goldB.opacity(0.8), lineWidth: max(0.5, w * 0.006)))
                } else { Spacer(minLength: 0) }
                if card.kind == .spirit {
                    let a = atk ?? card.atk, d = def ?? card.def
                    HStack(spacing: w * 0.02) {
                        Hanko(text: "攻", size: w * (compact ? 0.12 : 0.095))
                        Text("\(a)").font(.system(size: w * (compact ? 0.12 : 0.085), weight: .heavy, design: .serif).monospacedDigit())
                            .foregroundStyle(a > card.atk ? Color(red: 1, green: 0.55, blue: 0.45) : .white)
                        Spacer(minLength: 0)
                        Hanko(text: "守", size: w * (compact ? 0.12 : 0.095), color: Color(red: 0.16, green: 0.3, blue: 0.6))
                        Text("\(d)").font(.system(size: w * (compact ? 0.12 : 0.085), weight: .heavy, design: .serif).monospacedDigit())
                            .foregroundStyle(d > card.def ? Color(red: 0.55, green: 0.8, blue: 1) : .white)
                    }
                    .lineLimit(1).minimumScaleFactor(0.5)
                    .frame(height: w * (compact ? 0.14 : 0.1))
                }
            }
            .padding(pad)
            if card.rarity >= 2 {
                RoundedRectangle(cornerRadius: w * 0.055)
                    .fill(LinearGradient(colors: [.clear, goldA.opacity(0.28), .white.opacity(0.32), .clear, goldA.opacity(0.2), .clear], startPoint: .topLeading, endPoint: .bottomTrailing))
                    .blendMode(.screen).allowsHitTesting(false)
            }
        }
        .frame(width: w, height: h)
        .drawingGroup()
    }
    private func nameCartouche(w: CGFloat, h: CGFloat, cw: CGFloat) -> some View {
        let chars = Array(card.jp)
        let fs = min(cw * 0.78, (h - cw * 0.3) / CGFloat(max(1, chars.count)) * 0.9)
        return VStack(spacing: 0) {
            ForEach(Array(chars.enumerated()), id: \.offset) { item in
                Text(String(item.element)).font(.system(size: fs, weight: .heavy, design: .serif)).foregroundStyle(inkColor)
                    .frame(height: fs * 1.04)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, cw * 0.16)
        .frame(width: cw, height: h)
        .background(RoundedRectangle(cornerRadius: cw * 0.2).fill(washi))
        .overlay(RoundedRectangle(cornerRadius: cw * 0.2).stroke(card.rarity >= 1 ? AnyShapeStyle(goldGrad) : AnyShapeStyle(goldB.opacity(0.7)), lineWidth: max(0.6, w * (card.rarity >= 1 ? 0.012 : 0.006))))
        .overlay(alignment: .bottom) { Rectangle().fill(vermilion).frame(width: cw * 0.5, height: max(1, cw * 0.06)).padding(.bottom, cw * 0.12) }
    }
}

/// Holographic sheen for SR and UR art.
struct RarityGlow: View {
    let rarity: Int
    let w: CGFloat
    let h: CGFloat
    var body: some View {
        ZStack {
            if rarity >= 3 {
                AngularGradient(colors: [.red, .orange, .yellow, .green, .cyan, .blue, .purple, .red], center: .center).opacity(0.28).blendMode(.overlay)
            }
            LinearGradient(colors: [.clear, .white.opacity(0.35), .clear], startPoint: UnitPoint(x: 0.1, y: 0), endPoint: UnitPoint(x: 0.9, y: 1)).blendMode(.screen)
            Canvas { ctx, size in
                for i in 0..<(rarity >= 3 ? 14 : 7) {
                    let x = size.width * CGFloat((Double(i) * 0.618).truncatingRemainder(dividingBy: 1)), y = size.height * CGFloat((Double(i) * 0.37 + 0.1).truncatingRemainder(dividingBy: 1))
                    let r = size.width * (i % 3 == 0 ? 0.03 : 0.018)
                    var p = Path()
                    p.move(to: CGPoint(x: x, y: y - r)); p.addLine(to: CGPoint(x: x + r * 0.25, y: y - r * 0.25)); p.addLine(to: CGPoint(x: x + r, y: y))
                    p.addLine(to: CGPoint(x: x + r * 0.25, y: y + r * 0.25)); p.addLine(to: CGPoint(x: x, y: y + r)); p.addLine(to: CGPoint(x: x - r * 0.25, y: y + r * 0.25))
                    p.addLine(to: CGPoint(x: x - r, y: y)); p.addLine(to: CGPoint(x: x - r * 0.25, y: y - r * 0.25)); p.closeSubpath()
                    ctx.fill(p, with: .color(.white.opacity(0.85)))
                }
            }
        }
        .frame(width: w, height: h)
        .allowsHitTesting(false)
    }
}

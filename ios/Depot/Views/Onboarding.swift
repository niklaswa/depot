import SwiftUI

/** The swipeable introduction on the start screen. Each page draws its picture when it comes into view. */
struct Onboarding: View {
    @Binding var page: Int
    static let count = 4

    var body: some View {
        TabView(selection: $page) {
            slide(0, "Dein Depot\nauf einen Blick", Text("Wertentwicklung, Dividenden und Kurse, direkt aus deinem Depot auf \(API.shared.base.host() ?? "").")) { ChartArt(active: page == 0) }
            slide(1, "Dividenden,\ndie mitwachsen", Text("Ausschüttungen pro Monat und Jahr und deine größten Zahler.")) { BarsArt(active: page == 1) }
            slide(2, "Sieh, wo dein\nGeld steckt", Text("Aufteilung nach Art, Region und Branche, über alle Positionen.")) { DonutArt(active: page == 2) }
            slide(3, "Ohne Passwort,\nohne Broker-Login", Text("Du meldest dich mit deinem Passkey an. Die Zugangsdaten deines Brokers braucht die App nie.")) { KeyArt(active: page == 3) }
        }
        .tabViewStyle(.page(indexDisplayMode: .never))
    }

    private func slide<Art: View>(_ index: Int, _ title: LocalizedStringKey, _ text: Text, @ViewBuilder art: () -> Art) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            art().frame(maxWidth: .infinity, maxHeight: .infinity).padding(.bottom, 24).accessibilityHidden(true)
            Text(title).font(.system(size: 34, weight: .bold, design: .rounded)).fixedSize(horizontal: false, vertical: true).padding(.horizontal, 24)
            text.font(.subheadline).foregroundStyle(Color.soft).lineLimit(3, reservesSpace: true).padding(.top, 10).padding(.horizontal, 24)
        }
        .tag(index)
    }
}

struct PageDots: View {
    var page: Int
    var count: Int

    var body: some View {
        HStack(spacing: 6) {
            ForEach(0..<count, id: \.self) { i in
                Capsule().fill(Color.white.opacity(i == page ? 0.9 : 0.22)).frame(width: i == page ? 18 : 6, height: 6)
            }
        }
        .animation(.smooth(duration: 0.3), value: page)
        .accessibilityHidden(true)
    }
}

/** Runs `shown` from false to true whenever the page becomes the visible one. */
private struct Reveal: ViewModifier {
    var active: Bool
    @Binding var shown: Bool
    var animation: Animation

    func body(content: Content) -> some View {
        content.task(id: active) {
            shown = false
            guard active else { return }
            try? await Task.sleep(for: .milliseconds(120))
            withAnimation(animation) { shown = true }
        }
    }
}

private struct ChartArt: View {
    var active: Bool
    @State private var shown = false
    /** A fixed, uneven climb that reads like a price history. */
    private static let values: [CGFloat] = {
        var seed: UInt64 = 11, v: CGFloat = 0, out: [CGFloat] = []
        for i in 0..<96 {
            seed = seed &* 6364136223846793005 &+ 1442695040888963407
            let r = CGFloat((seed >> 33) % 1000) / 1000 - 0.5
            // Two setbacks, so it reads like a market and not like a ruler.
            let drift: CGFloat = (24..<36).contains(i) ? -0.02 : (58..<66).contains(i) ? -0.024 : 0.013
            v += drift + r * 0.06
            out.append(v)
        }
        let lo = out.min() ?? 0, hi = out.max() ?? 1
        return out.map { 0.1 + ($0 - lo) / (hi - lo) * 0.8 }
    }()

    private func points(in size: CGSize) -> [CGPoint] {
        let n = Self.values.count
        return Self.values.enumerated().map { CGPoint(x: size.width * 0.88 * CGFloat($0.offset) / CGFloat(n - 1), y: size.height * (0.9 - $0.element * 0.6)) }
    }

    private func line(_ pts: [CGPoint]) -> Path {
        var p = Path()
        p.addLines(pts)
        return p
    }

    var body: some View {
        GeometryReader { g in
            let pts = points(in: g.size), path = line(pts), end = pts[pts.count - 1]
            let area = { () -> Path in var a = path; a.addLine(to: CGPoint(x: end.x, y: g.size.height)); a.addLine(to: CGPoint(x: 0, y: g.size.height)); a.closeSubpath(); return a }()
            ZStack(alignment: .topLeading) {
                ForEach(1..<5, id: \.self) { i in
                    Rectangle().fill(Color.white.opacity(0.045)).frame(height: 1).offset(y: g.size.height * CGFloat(i) / 5)
                }
                area.fill(LinearGradient(colors: [Color.up.opacity(0.24), Color.up.opacity(0)], startPoint: .top, endPoint: .bottom))
                    .mask(LinearGradient(stops: [.init(color: .black, location: 0), .init(color: .black, location: 0.6), .init(color: .clear, location: 0.88)], startPoint: .leading, endPoint: .trailing))
                    .opacity(shown ? 1 : 0)
                path.trim(from: 0, to: shown ? 1 : 0).stroke(Color.up, style: StrokeStyle(lineWidth: 2.25, lineCap: .round, lineJoin: .round)).shadow(color: Color.up.opacity(0.45), radius: 9)
                Circle().fill(Color.up).frame(width: 10, height: 10).overlay(Circle().stroke(Color.up.opacity(0.3), lineWidth: 6))
                    .position(end).opacity(shown ? 1 : 0).animation(.easeOut(duration: 0.3).delay(shown ? 1.2 : 0), value: shown)
                ChangePill(value: 1, text: Fmt.signedPct(0.2846)).font(.subheadline)
                    .position(x: end.x - 34, y: end.y - 30).opacity(shown ? 1 : 0).offset(y: shown ? 0 : 8).animation(.easeOut(duration: 0.4).delay(shown ? 1.25 : 0), value: shown)
            }
            .mask(LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black, location: 0.1), .init(color: .black, location: 0.82), .init(color: .clear, location: 1)], startPoint: .top, endPoint: .bottom))
        }
        .modifier(Reveal(active: active, shown: $shown, animation: .easeOut(duration: 1.4)))
    }
}

private struct BarsArt: View {
    var active: Bool
    @State private var shown = false
    private static let months: [CGFloat] = [0.16, 0.22, 0.14, 0.78, 0.92, 0.2, 0.12, 0.26, 0.3, 0.1, 0.24, 0.34]

    var body: some View {
        GeometryReader { g in
            HStack(alignment: .bottom, spacing: 8) {
                ForEach(Array(Self.months.enumerated()), id: \.offset) { i, v in
                    UnevenRoundedRectangle(topLeadingRadius: 5, topTrailingRadius: 5)
                        .fill(Color(hex: 0xf08a4b).opacity(i == 4 ? 1 : 0.38))
                        .frame(height: max(4, g.size.height * 0.62 * v * (shown ? 1 : 0.02)))
                        .animation(.easeOut(duration: 0.55).delay(shown ? Double(i) * 0.045 : 0), value: shown)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
            .overlay(alignment: .bottom) { Rectangle().fill(Color.white.opacity(0.1)).frame(height: 1) }
            .padding(.horizontal, 28).padding(.bottom, 6)
        }
        .modifier(Reveal(active: active, shown: $shown, animation: .easeOut(duration: 0.55)))
    }
}

private struct DonutArt: View {
    var active: Bool
    @State private var shown = false
    private static let parts: [CGFloat] = [0.56, 0.17, 0.11, 0.09, 0.07]

    var body: some View {
        let starts = Self.parts.indices.map { i in Self.parts[..<i].reduce(0, +) }
        GeometryReader { g in
            let side = min(g.size.width - 120, g.size.height * 0.74)
            ZStack {
                Circle().stroke(Color.white.opacity(0.05), lineWidth: 26)
                ForEach(Array(Self.parts.enumerated()), id: \.offset) { i, part in
                    Circle().trim(from: starts[i] + 0.008, to: shown ? starts[i] + part - 0.008 : starts[i] + 0.008)
                        .stroke(Color.series[i % Color.series.count], style: StrokeStyle(lineWidth: 26, lineCap: .butt))
                        .rotationEffect(.degrees(-90))
                        .animation(.easeInOut(duration: 0.5).delay(shown ? Double(i) * 0.14 : 0), value: shown)
                }
            }
            .frame(width: max(side, 80), height: max(side, 80))
            .position(x: g.size.width / 2, y: g.size.height * 0.58)
        }
        .modifier(Reveal(active: active, shown: $shown, animation: .easeInOut(duration: 0.5)))
    }
}

private struct KeyArt: View {
    var active: Bool
    @State private var shown = false

    var body: some View {
        GeometryReader { g in
            ZStack {
                ForEach(0..<3, id: \.self) { i in
                    let size = 150 + CGFloat(i) * 78
                    Circle().stroke(Color(hex: 0x4a94f5).opacity(0.22 - Double(i) * 0.06), lineWidth: 1)
                        .frame(width: size, height: size)
                        .scaleEffect(shown ? 1 : 0.7).opacity(shown ? 1 : 0)
                        .animation(.easeOut(duration: 0.7).delay(shown ? 0.1 + Double(i) * 0.12 : 0), value: shown)
                }
                Image(systemName: "person.badge.key.fill").font(.system(size: 44, weight: .semibold)).foregroundStyle(Color.white)
                    .frame(width: 104, height: 104)
                    .background(LinearGradient(colors: [Color(hex: 0x4a94f5), Color(hex: 0x2a5fc4)], startPoint: .top, endPoint: .bottom), in: .rect(cornerRadius: 30, style: .continuous))
                    .shadow(color: Color(hex: 0x4a94f5).opacity(0.45), radius: 28, y: 10)
                    .scaleEffect(shown ? 1 : 0.86).opacity(shown ? 1 : 0)
            }
            .position(x: g.size.width / 2, y: g.size.height * 0.58)
        }
        .modifier(Reveal(active: active, shown: $shown, animation: .easeOut(duration: 0.5)))
    }
}

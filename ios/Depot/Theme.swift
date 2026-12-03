import SwiftUI

extension Color {
    init(hex: UInt32) { self.init(.sRGB, red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255, blue: Double(hex & 0xff) / 255) }
    static let canvas = Color(hex: 0x07090d)
    static let card = Color(hex: 0x12151b)
    static let cardLine = Color.white.opacity(0.07)
    static let up = Color(hex: 0x3ecf8e)
    static let down = Color(hex: 0xff6b62)
    static let soft = Color.white.opacity(0.58)
    static let faint = Color.white.opacity(0.36)
    static let series: [Color] = [Color(hex: 0x4a94f5), Color(hex: 0xf08a4b), Color(hex: 0x3ecf8e), Color(hex: 0xe0a82e), Color(hex: 0xe36c9c), Color(hex: 0x9d8ff0), Color(hex: 0x4ec3cf), Color(hex: 0xe66767)]
    static func tone(_ v: Double) -> Color { abs(v) < 0.00005 ? .soft : v > 0 ? .up : .down }
}

struct Card<Content: View>: View {
    var padding: CGFloat = 18
    @ViewBuilder var content: Content
    var body: some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.card, in: .rect(cornerRadius: 24, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).strokeBorder(Color.cardLine))
    }
}

struct SectionTitle: View {
    var text: LocalizedStringKey
    var body: some View { Text(text).font(.title3.weight(.semibold)).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8) }
}

/** Change as a tinted capsule: ▲ +1,23 % */
struct ChangePill: View {
    var value: Double
    var text: String
    var body: some View {
        HStack(spacing: 4) {
            if abs(value) >= 0.00005 { Image(systemName: value > 0 ? "arrowtriangle.up.fill" : "arrowtriangle.down.fill").font(.system(size: 8)) }
            Text(text).font(.footnote.weight(.semibold)).monospacedDigit()
        }
        .foregroundStyle(Color.tone(value))
        .padding(.horizontal, 9).padding(.vertical, 5)
        .background(Color.tone(value).opacity(0.14), in: .capsule)
    }
}

/** An amount that can be hidden from people looking over the shoulder. */
struct Amount: View {
    @Environment(Store.self) private var store
    var text: String
    var body: some View { Text(store.hideAmounts ? "•••••" : text).monospacedDigit() }
}

struct Sparkline: View {
    var values: [Double]
    var color: Color
    var body: some View {
        GeometryReader { geo in
            let lo = values.min() ?? 0, hi = values.max() ?? 1, span = max(hi - lo, hi * 0.0001, 0.0001)
            Path { p in
                for (i, v) in values.enumerated() {
                    let pt = CGPoint(x: geo.size.width * CGFloat(i) / CGFloat(max(values.count - 1, 1)), y: geo.size.height * (1 - CGFloat((v - lo) / span)))
                    if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
                }
            }
            .stroke(color, style: StrokeStyle(lineWidth: 1.6, lineCap: .round, lineJoin: .round))
        }
    }
}

struct RangePicker: View {
    @Binding var range: ChartRange
    @Namespace private var ns
    var body: some View {
        HStack(spacing: 0) {
            ForEach(ChartRange.allCases) { r in
                Button { withAnimation(.snappy(duration: 0.25)) { range = r } } label: {
                    Text(r.label).font(.footnote.weight(.semibold))
                        .foregroundStyle(range == r ? Color.white : Color.soft)
                        .frame(maxWidth: .infinity).frame(height: 34)
                        .background { if range == r { Capsule().fill(Color.white.opacity(0.13)).matchedGeometryEffect(id: "sel", in: ns) } }
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(3)
        .background(Color.white.opacity(0.05), in: .capsule)
        .sensoryFeedback(.selection, trigger: range)
    }
}

/** Label and value stacked, for grids of figures. */
struct Figure: View {
    var label: LocalizedStringKey
    var value: String
    var tone: Color = .white
    var sensitive = true
    var note: String?
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Text(label).font(.caption).foregroundStyle(Color.soft)
                if let note { Text(note).font(.caption.weight(.medium)).monospacedDigit().foregroundStyle(tone == .white ? Color.faint : tone) }
            }
            .lineLimit(1)
            Group { if sensitive { Amount(text: value) } else { Text(value).monospacedDigit() } }
                .font(.callout.weight(.semibold)).foregroundStyle(tone).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

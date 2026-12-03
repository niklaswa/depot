import SwiftUI
import Charts

struct ChartPoint: Identifiable { var date: Date; var value: Double; var id: Date { date } }

/** Thins a series to what a phone can show; the last point always stays. */
func sample(_ grid: DayGrid, _ values: [Double], from: Int, offset: Int = 0, limit: Int = 260) -> [ChartPoint] {
    guard from < values.count else { return [] }
    let n = values.count - from, step = max(1, n / limit)
    var out: [ChartPoint] = []
    var i = from
    while i < values.count - 1 { out.append(ChartPoint(date: grid.date(i + offset), value: values[i])); i += step }
    out.append(ChartPoint(date: grid.date(values.count - 1 + offset), value: values[values.count - 1]))
    return out
}

/** Something that happened on a day of the chart: it shows as a dot on the line and is felt when the finger passes it. */
struct ChartEvent: Identifiable {
    enum Kind: Int { case dividend, buy, sell, high }
    var date: Date
    var kind: Kind
    var text: String
    var id: String { "\(kind.rawValue)-\(date.timeIntervalSince1970)" }
    var color: Color { switch kind { case .buy: .up; case .sell: .down; case .dividend: Color(hex: 0xe0a82e); case .high: .white } }
}

/** Line with a soft fill that can be scrubbed with a finger. */
struct LineChart: View {
    var points: [ChartPoint]
    var baseline: [ChartPoint] = []
    var events: [ChartEvent] = []
    var color: Color
    var axisLabel: (Double) -> String
    var hideAxis = false
    @Binding var selection: Date?

    private var domain: ClosedRange<Double> {
        let all = points.map(\.value) + baseline.map(\.value)
        let lo = all.min() ?? 0, hi = all.max() ?? 1, pad = max((hi - lo) * 0.08, abs(hi) * 0.002, 0.01)
        // Room above the line for the label of an event.
        return (lo - pad)...(hi + pad + (events.isEmpty ? 0 : (hi - lo) * 0.14))
    }
    private func index(of date: Date) -> Int? {
        guard !points.isEmpty else { return nil }
        var lo = 0, hi = points.count - 1
        while lo < hi { let mid = (lo + hi) / 2; if points[mid].date < date { lo = mid + 1 } else { hi = mid } }
        if lo > 0, date.timeIntervalSince(points[lo - 1].date) < points[lo].date.timeIntervalSince(date) { return lo - 1 }
        return lo
    }
    private var selected: Int? { selection.flatMap(index(of:)) }
    /** Events on the point they are nearest to; the more important one wins a shared point. */
    private var placed: [Int: ChartEvent] {
        var out: [Int: ChartEvent] = [:]
        for e in events { if let i = index(of: e.date), (out[i]?.kind.rawValue ?? -1) < e.kind.rawValue { out[i] = e } }
        return out
    }

    var body: some View {
        let placed = placed, selected = selected
        // The label holds on while the finger is close, so an event is easy to stop on.
        let near = selected.flatMap { s in placed.filter { abs($0.key - s) <= 2 }.min { abs($0.key - s) < abs($1.key - s) } }
        Chart {
            ForEach(baseline) { p in
                LineMark(x: .value("Tag", p.date), y: .value("Einsatz", p.value), series: .value("Reihe", "base"))
                    .foregroundStyle(Color.white.opacity(0.28)).lineStyle(StrokeStyle(lineWidth: 1.2, dash: [3, 4])).interpolationMethod(.stepEnd)
            }
            ForEach(points) { p in
                AreaMark(x: .value("Tag", p.date), yStart: .value("Basis", domain.lowerBound), yEnd: .value("Wert", p.value))
                    .foregroundStyle(LinearGradient(colors: [color.opacity(0.32), color.opacity(0)], startPoint: .top, endPoint: .bottom))
                    .interpolationMethod(.monotone)
                LineMark(x: .value("Tag", p.date), y: .value("Wert", p.value), series: .value("Reihe", "main"))
                    .foregroundStyle(color).lineStyle(StrokeStyle(lineWidth: 2.2, lineCap: .round, lineJoin: .round)).interpolationMethod(.monotone)
            }
            ForEach(placed.sorted { $0.key < $1.key }, id: \.key) { i, e in
                PointMark(x: .value("Tag", points[i].date), y: .value("Wert", points[i].value)).symbolSize(near?.key == i ? 90 : 46).foregroundStyle(e.color)
                    .annotation(position: .overlay) { Circle().strokeBorder(Color.card, lineWidth: 1.5).frame(width: near?.key == i ? 12 : 9, height: near?.key == i ? 12 : 9) }
            }
            if let s = selected {
                RuleMark(x: .value("Tag", points[s].date)).foregroundStyle(Color.white.opacity(0.3)).lineStyle(StrokeStyle(lineWidth: 1))
                    .annotation(position: .overlay, alignment: .top, overflowResolution: .init(x: .fit(to: .chart), y: .disabled)) {
                        if let e = near?.value {
                            HStack(spacing: 6) {
                                Circle().fill(e.color).frame(width: 7, height: 7)
                                Text(e.text).font(.caption.weight(.semibold)).lineLimit(1)
                            }
                            .padding(.horizontal, 10).frame(height: 24)
                            .background(Color(hex: 0x232833), in: .capsule)
                            .fixedSize()
                        }
                    }
                if near?.key != s {
                    PointMark(x: .value("Tag", points[s].date), y: .value("Wert", points[s].value)).symbolSize(90).foregroundStyle(color)
                        .annotation(position: .overlay) { Circle().strokeBorder(Color.white, lineWidth: 2).frame(width: 11, height: 11) }
                }
            }
        }
        .chartYScale(domain: domain)
        .chartXAxis { AxisMarks(values: .automatic(desiredCount: 4)) { _ in AxisValueLabel(format: .dateTime.month(.abbreviated).year(.twoDigits)).foregroundStyle(Color.faint) } }
        .chartYAxis {
            AxisMarks(position: .trailing, values: .automatic(desiredCount: 4)) { v in
                AxisGridLine().foregroundStyle(Color.white.opacity(0.06))
                if !hideAxis { AxisValueLabel { if let d = v.as(Double.self) { Text(axisLabel(d)).foregroundStyle(Color.faint) } } }
            }
        }
        .chartXSelection(value: $selection)
        .onChange(of: selected) { old, new in
            // Every event the finger crossed since the last step is felt, also on a fast swipe.
            guard let old, let new, old != new else { return }
            let crossed = placed.filter { old < new ? $0.key > old && $0.key <= new : $0.key < old && $0.key >= new }.map(\.value)
            guard let top = crossed.max(by: { $0.kind.rawValue < $1.kind.rawValue }) else { return }
            switch top.kind {
            case .high: UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
            case .buy, .sell: UIImpactFeedbackGenerator(style: .rigid).impactOccurred(intensity: 0.85)
            case .dividend: UIImpactFeedbackGenerator(style: .soft).impactOccurred(intensity: 1)
            }
        }
    }
}

/** Keeps the largest few of each kind, so a long range does not turn into a row of dots. */
func thin(_ events: [(event: ChartEvent, weight: Double)], buys: Int = 8, dividends: Int = 6) -> [ChartEvent] {
    let trades = events.filter { $0.event.kind == .buy || $0.event.kind == .sell }.sorted { $0.weight > $1.weight }.prefix(buys)
    let paid = events.filter { $0.event.kind == .dividend }.sorted { $0.weight > $1.weight }.prefix(dividends)
    return (trades + paid + events.filter { $0.event.kind == .high }).map(\.event)
}

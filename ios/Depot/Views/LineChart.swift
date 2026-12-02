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

/** Line with a soft fill that can be scrubbed with a finger. */
struct LineChart: View {
    var points: [ChartPoint]
    var baseline: [ChartPoint] = []
    var markers: [(date: Date, value: Double, color: Color)] = []
    var color: Color
    var axisLabel: (Double) -> String
    var hideAxis = false
    @Binding var selection: Date?

    private var domain: ClosedRange<Double> {
        let all = points.map(\.value) + baseline.map(\.value)
        let lo = all.min() ?? 0, hi = all.max() ?? 1, pad = max((hi - lo) * 0.08, abs(hi) * 0.002, 0.01)
        return (lo - pad)...(hi + pad)
    }
    private var selected: ChartPoint? {
        guard let selection else { return nil }
        return points.min { abs($0.date.timeIntervalSince(selection)) < abs($1.date.timeIntervalSince(selection)) }
    }

    var body: some View {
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
            ForEach(Array(markers.enumerated()), id: \.offset) { _, m in
                PointMark(x: .value("Tag", m.date), y: .value("Wert", m.value)).symbolSize(46).foregroundStyle(m.color)
                    .annotation(position: .overlay) { Circle().strokeBorder(Color.card, lineWidth: 1.5).frame(width: 9, height: 9) }
            }
            if let s = selected {
                RuleMark(x: .value("Tag", s.date)).foregroundStyle(Color.white.opacity(0.3)).lineStyle(StrokeStyle(lineWidth: 1))
                PointMark(x: .value("Tag", s.date), y: .value("Wert", s.value)).symbolSize(90).foregroundStyle(color)
                    .annotation(position: .overlay) { Circle().strokeBorder(Color.white, lineWidth: 2).frame(width: 11, height: 11) }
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
        .sensoryFeedback(.selection, trigger: selected?.date)
    }
}

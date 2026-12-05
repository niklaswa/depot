import SwiftUI
import Charts

/** Total wealth over time: cash below, the depot on top. A finger on the chart shows any day. */
struct WealthView: View {
    @Environment(Store.self) private var store
    var history: Overview.History
    /** Today's exact figures; the history is rounded to euros. */
    var cashNow: Double
    var depotNow: Double
    @State private var selection: Date?

    private struct Point: Identifiable { var id: Int; var date: Date; var cash, total, paid: Double }

    private func points(_ grid: DayGrid, from: Int) -> [Point] {
        let n = grid.count, step = max(1, (n - from) / 260)
        func at(_ i: Int) -> Point { Point(id: i, date: grid.date(i), cash: history.cash[i], total: history.cash[i] + history.depot[i], paid: history.cash[i] + history.paid[i]) }
        var out: [Point] = [], i = from
        while i < n - 1 { out.append(at(i)); i += step }
        out.append(at(n - 1))
        return out
    }

    var body: some View {
        @Bindable var store = store
        let n = min(history.cash.count, history.depot.count, history.paid.count)
        let grid = DayGrid(start: history.start, count: n)
        let a = max(store.range.anchor(in: grid), 0)
        let b = selection.map { max(grid.index(of: $0), a) } ?? n - 1
        let live = selection == nil
        let cash = live ? cashNow : history.cash[b], depot = live ? depotNow : history.depot[b], paid = history.paid[b]
        let change = cash + depot - history.cash[a] - history.depot[a]
        VStack(alignment: .leading, spacing: 16) {
            VStack(alignment: .leading, spacing: 8) {
                Text(live ? L("Gesamtvermögen") : Fmt.day(grid.date(b))).font(.subheadline).foregroundStyle(Color.soft)
                Amount(text: Fmt.eur(cash + depot)).font(.system(size: 40, weight: .bold, design: .rounded)).contentTransition(.numericText(value: cash + depot)).lineLimit(1).minimumScaleFactor(0.6)
                HStack(spacing: 10) {
                    Amount(text: Fmt.signed(change)).font(.subheadline.weight(.medium)).foregroundStyle(Color.tone(change))
                    Text(store.range == .max ? L("seit Beginn") : store.range.label).font(.subheadline).foregroundStyle(Color.faint)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 4)
            .animation(.snappy(duration: 0.2), value: b)

            chart(points(grid, from: a)).frame(height: 220).animation(.smooth(duration: 0.35), value: store.range)
            RangePicker(range: $store.range)

            Card {
                Grid(alignment: .leading, horizontalSpacing: 16, verticalSpacing: 14) {
                    GridRow {
                        figure("Depot", Fmt.eur0(depot)) { Circle().fill(Color.series[0]).frame(width: 8, height: 8) }
                        figure("Guthaben", Fmt.eur0(cash)) { Circle().fill(Color.series[1]).frame(width: 8, height: 8) }
                    }
                    GridRow {
                        figure("Im Depot investiert", Fmt.eur0(paid)) { DashMark() }
                        figure("Kursgewinn", Fmt.signed0(depot - paid), tone: Color.tone(depot - paid)) { EmptyView() }
                    }
                }
            }
            let late = (history.partial ?? []).filter { $0.first > Fmt.iso(grid.date(a)) }
            if !late.isEmpty {
                Text(late.map { L("„\($0.name)“ zählt erst ab dem \(Fmt.day($0.first)).") }.joined(separator: " "))
                    .font(.caption).foregroundStyle(Color.faint).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 4)
            }
        }
    }

    @ViewBuilder private func figure(_ label: LocalizedStringKey, _ value: String, tone: Color = .white, @ViewBuilder mark: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) { mark(); Text(label).font(.caption).foregroundStyle(Color.soft).lineLimit(1) }
            Amount(text: value).font(.subheadline.weight(.semibold)).foregroundStyle(tone).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private func chart(_ points: [Point]) -> some View {
        let lo = min(0, points.map(\.cash).min() ?? 0), hi = max(points.map { max($0.total, $0.paid) }.max() ?? 1, 1)
        let picked = selection.flatMap { d in points.min { abs($0.date.timeIntervalSince(d)) < abs($1.date.timeIntervalSince(d)) } }
        Chart {
            ForEach(points) { p in
                // An overdrawn account hangs below the zero line, the depot then starts at zero.
                AreaMark(x: .value("Tag", p.date), yStart: .value("Basis", 0), yEnd: .value("Guthaben", p.cash), series: .value("Reihe", "cash"))
                    .foregroundStyle(Color.series[1].opacity(0.5))
                AreaMark(x: .value("Tag", p.date), yStart: .value("Guthaben", max(p.cash, 0)), yEnd: .value("Gesamt", max(p.total, 0)), series: .value("Reihe", "depot"))
                    .foregroundStyle(LinearGradient(colors: [Color.series[0].opacity(0.55), Color.series[0].opacity(0.3)], startPoint: .top, endPoint: .bottom))
                // A gap in the colour of the page keeps the two fills apart.
                LineMark(x: .value("Tag", p.date), y: .value("Guthaben", p.cash), series: .value("Reihe", "gap"))
                    .foregroundStyle(Color.canvas).lineStyle(StrokeStyle(lineWidth: 2))
                LineMark(x: .value("Tag", p.date), y: .value("Gesamt", p.total), series: .value("Reihe", "total"))
                    .foregroundStyle(Color.series[0]).lineStyle(StrokeStyle(lineWidth: 2.2, lineCap: .round, lineJoin: .round))
                LineMark(x: .value("Tag", p.date), y: .value("Einsatz", p.paid), series: .value("Reihe", "paid"))
                    .foregroundStyle(Color.white.opacity(0.45)).lineStyle(StrokeStyle(lineWidth: 1.2, dash: [3, 4]))
            }
            if let p = picked {
                RuleMark(x: .value("Tag", p.date)).foregroundStyle(Color.white.opacity(0.3)).lineStyle(StrokeStyle(lineWidth: 1))
                PointMark(x: .value("Tag", p.date), y: .value("Gesamt", p.total)).symbolSize(90).foregroundStyle(Color.series[0])
                    .annotation(position: .overlay) { Circle().strokeBorder(Color.white, lineWidth: 2).frame(width: 11, height: 11) }
                PointMark(x: .value("Tag", p.date), y: .value("Guthaben", p.cash)).symbolSize(60).foregroundStyle(Color.series[1])
                    .annotation(position: .overlay) { Circle().strokeBorder(Color.white, lineWidth: 2).frame(width: 9, height: 9) }
            }
        }
        .chartYScale(domain: lo...(hi + (hi - lo) * 0.08))
        .chartXAxis { AxisMarks(values: .automatic(desiredCount: 4)) { _ in AxisValueLabel(format: .dateTime.month(.abbreviated).year(.twoDigits)).foregroundStyle(Color.faint) } }
        .chartYAxis {
            AxisMarks(position: .trailing, values: .automatic(desiredCount: 4)) { v in
                AxisGridLine().foregroundStyle(Color.white.opacity(0.06))
                if !store.hideAmounts { AxisValueLabel { if let d = v.as(Double.self) { Text(Fmt.axis(d)).foregroundStyle(Color.faint) } } }
            }
        }
        .chartXSelection(value: $selection)
        .sensoryFeedback(.selection, trigger: picked?.id)
    }
}

/** Legend mark of the dashed line. */
private struct DashMark: View {
    var body: some View {
        HStack(spacing: 2) { ForEach(0..<3, id: \.self) { _ in Capsule().fill(Color.white.opacity(0.45)).frame(width: 3, height: 1.5) } }
    }
}

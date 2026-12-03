import SwiftUI

struct HoldingDetailView: View {
    @Environment(Store.self) private var store
    var holding: Holding
    @State private var detail: HoldingDetail?
    @State private var failed: String?
    @State private var range: ChartRange = .y1
    @State private var selection: Date?

    var body: some View {
        // Fresh figures from the overview, so the header follows a reload.
        let h = store.overview?.holdings?.first { $0.isin == holding.isin } ?? holding
        ScrollView {
            VStack(spacing: 16) {
                header(h)
                if let d = detail {
                    let grid = DayGrid(start: d.start, count: d.prices.count)
                    chart(d, grid: grid)
                    RangePicker(range: $range)
                    figures(h, d)
                    activities(d)
                } else if let failed {
                    ContentUnavailableView("Verlauf nicht geladen", systemImage: "wifi.slash", description: Text(failed)).padding(.top, 30)
                } else {
                    ProgressView().frame(height: 230)
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 24)
        }
        .background(Color.canvas)
        .navigationBarTitleDisplayMode(.inline)
        .task(id: store.overview?.pricesAt) {
            do { detail = try await store.detail(holding.isin); failed = nil } catch { if detail == nil { failed = error.localizedDescription } }
        }
    }

    @ViewBuilder private func header(_ h: Holding) -> some View {
        let d = detail
        let grid = d.map { DayGrid(start: $0.start, count: $0.prices.count) }
        let b = selection.flatMap { s in grid.map { $0.index(of: s) } }
        let price = b.flatMap { d?.prices[$0] } ?? h.price
        let a = grid.map { range.anchor(in: $0) } ?? -1
        let from = d.map { $0.prices[max(min(a, (b ?? $0.prices.count - 1) - 1), 0)] } ?? h.prevPrice
        let change = from > 0 ? price / from - 1 : 0
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                Logo(isin: h.isin, name: h.name, size: 48)
                VStack(alignment: .leading, spacing: 3) {
                    Text(h.name).font(.headline).lineLimit(2)
                    Text([Fmt.typeOne[h.type] ?? h.type, h.isin, d?.country].compactMap { $0 }.joined(separator: " · ")).font(.caption).foregroundStyle(Color.faint).lineLimit(1)
                }
            }
            VStack(alignment: .leading, spacing: 8) {
                Text(b.flatMap { i in grid.map { Fmt.day($0.date(i)) } } ?? L("Kurs")).font(.subheadline).foregroundStyle(Color.soft)
                Text(Fmt.price(price)).font(.system(size: 36, weight: .bold, design: .rounded)).monospacedDigit().contentTransition(.numericText(value: price))
                HStack(spacing: 10) {
                    ChangePill(value: change, text: Fmt.signedPct(change))
                    Text(range == .max ? L("seit Kauf") : range.label).font(.subheadline).foregroundStyle(Color.faint)
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .animation(.snappy(duration: 0.2), value: price)
    }

    @ViewBuilder private func chart(_ d: HoldingDetail, grid: DayGrid) -> some View {
        let from = max(range.anchor(in: grid), 0)
        let up = (d.prices.last ?? 0) >= d.prices[from]
        let marks = d.activities.compactMap { a -> (date: Date, value: Double, color: Color)? in
            guard ["buy", "sell", "transfer_in", "transfer_out"].contains(a.type), let day = DayGrid.parser.date(from: String(a.date.prefix(10))) else { return nil }
            let i = grid.index(of: day)
            guard i >= from else { return nil }
            return (grid.date(i), d.prices[i], a.type == "buy" || a.type == "transfer_in" ? Color.up : Color.down)
        }
        let points = sample(grid, d.prices, from: from), digits = Fmt.digits(points.map(\.value))
        LineChart(points: points, markers: marks.count <= 40 ? marks : [], color: up ? .up : .down, axisLabel: { Fmt.axis($0, digits: digits) }, selection: $selection)
            .frame(height: 220)
            .animation(.smooth(duration: 0.35), value: range)
    }

    @ViewBuilder private func figures(_ h: Holding, _ d: HoldingDetail) -> some View {
        Card {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Deine Position").font(.caption).foregroundStyle(Color.soft)
                    Amount(text: Fmt.eur(h.value)).font(.title2.weight(.bold))
                    Amount(text: "\(Fmt.count(h.shares)) × \(Fmt.price(h.price))").font(.footnote).foregroundStyle(Color.faint)
                }
                Divider().overlay(Color.cardLine)
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible())], alignment: .leading, spacing: 16) {
                    Figure(label: "Kursgewinn", value: Fmt.signed(h.unrealized), tone: Color.tone(h.unrealized), note: Fmt.signedPct(h.gainPct))
                    Figure(label: "Heute", value: Fmt.signed(h.dayGain), tone: Color.tone(h.dayGain), note: Fmt.signedPct(h.dayPct))
                    Figure(label: "Einstieg", value: Fmt.eur(h.cost), note: "Ø \(Fmt.price(h.avgPrice))")
                    Figure(label: "TTWROR", value: Fmt.signedPct(d.twr), tone: Color.tone(d.twr), sensitive: false)
                    Figure(label: "Realisiert", value: Fmt.signed(h.realized), tone: Color.tone(h.realized))
                    Figure(label: "Dividenden", value: Fmt.eur(h.dividends))
                    Figure(label: "Gebühren und Steuern", value: Fmt.eur(d.fees + d.taxes))
                    Figure(label: "Anteil am Depot", value: Fmt.pct1(h.weight), sensitive: false)
                }
            }
        }
    }

    @ViewBuilder private func activities(_ d: HoldingDetail) -> some View {
        SectionTitle(text: "Aktivitäten")
        Card(padding: 0) {
            LazyVStack(spacing: 0) {
                ForEach(Array(d.activities.enumerated()), id: \.element.id) { i, a in
                    ActivityRow(activity: a, showName: false).padding(.horizontal, 16)
                    if i < d.activities.count - 1 { Divider().overlay(Color.cardLine).padding(.leading, 62) }
                }
            }
            .padding(.vertical, 4)
        }
    }
}

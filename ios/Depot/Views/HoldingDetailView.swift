import SwiftUI

struct HoldingDetailView: View {
    @Environment(Store.self) private var store
    var holding: Holding
    @State private var detail: HoldingDetail?
    @State private var failed: String?
    @State private var range: ChartRange = .y1
    @State private var selection: Date?
    @State private var allLots = false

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
                    if let lots = d.lots, !lots.isEmpty { purchases(lots) }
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
        let points = sample(grid, d.prices, from: from), digits = Fmt.digits(points.map(\.value))
        LineChart(points: points, events: events(d, grid: grid, from: from), color: up ? .up : .down, axisLabel: { Fmt.axis($0, digits: digits) }, selection: $selection)
            .frame(height: 220)
            .animation(.smooth(duration: 0.35), value: range)
    }

    /** Purchases, sales and dividends of the range, and its highest day. */
    private func events(_ d: HoldingDetail, grid: DayGrid, from: Int) -> [ChartEvent] {
        let hidden = store.hideAmounts
        var found = d.activities.compactMap { a -> (event: ChartEvent, weight: Double)? in
            guard let day = DayGrid.parser.date(from: String(a.date.prefix(10))) else { return nil }
            let i = grid.index(of: day)
            guard i >= from else { return nil }
            let kind: ChartEvent.Kind? = switch a.type { case "buy", "transfer_in": .buy; case "sell", "transfer_out": .sell; case "dividend": .dividend; default: nil }
            guard let kind else { return nil }
            let label = kind == .buy ? L("Kauf") : kind == .sell ? L("Verkauf") : L("Dividende")
            let amount = abs(a.amount) > 0 ? abs(a.amount) : abs(a.shares) * d.prices[i]
            return (ChartEvent(date: grid.date(i), kind: kind, text: hidden ? label : label + " · " + Fmt.eur(amount)), amount)
        }
        if let top = d.prices[from...].indices.max(by: { d.prices[$0] < d.prices[$1] }), top > from, top < d.prices.count - 1 {
            found.append((ChartEvent(date: grid.date(top), kind: .high, text: d.prices[top] >= (d.prices.max() ?? 0) ? L("Allzeithoch") : L("Höchststand")), 0))
        }
        return thin(found, buys: 14)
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

    /** Every purchase still held and how it has done since. */
    @ViewBuilder private func purchases(_ lots: [Lot]) -> some View {
        let limit = 5
        let shown = allLots ? lots : Array(lots.prefix(limit))
        SectionTitle(text: "Deine Käufe")
        Card(padding: 0) {
            VStack(spacing: 0) {
                ForEach(Array(shown.enumerated()), id: \.element.id) { i, l in
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(Fmt.day(l.date)).font(.subheadline.weight(.medium)).lineLimit(1)
                            Amount(text: "\(Fmt.countShort(l.shares)) × \(Fmt.price(l.price))" + (l.bought - l.shares > 0.00005 ? " · " + String(format: L("noch %@ von %@"), Fmt.countShort(l.shares), Fmt.countShort(l.bought)) : ""))
                                .font(.caption).foregroundStyle(Color.faint).lineLimit(1).minimumScaleFactor(0.85)
                        }
                        .layoutPriority(-1)
                        Spacer(minLength: 8)
                        VStack(alignment: .trailing, spacing: 4) {
                            ChangePill(value: l.pct, text: Fmt.signedPct(l.pct))
                            Amount(text: Fmt.signed(l.gain)).font(.caption.weight(.medium)).foregroundStyle(Color.tone(l.gain))
                        }
                    }
                    .padding(.horizontal, 16).padding(.vertical, 11)
                    if i < shown.count - 1 { Divider().overlay(Color.cardLine).padding(.leading, 16) }
                }
                if lots.count > limit {
                    Divider().overlay(Color.cardLine)
                    Button { withAnimation(.snappy(duration: 0.3)) { allLots.toggle() } } label: {
                        Text(allLots ? LocalizedStringKey("Weniger anzeigen") : LocalizedStringKey("Alle \(lots.count) Käufe anzeigen")).font(.subheadline.weight(.medium)).frame(maxWidth: .infinity).frame(height: 46).contentShape(.rect)
                    }
                    .buttonStyle(.plain).foregroundStyle(Color(hex: 0x4a94f5))
                }
            }
            .padding(.vertical, 4)
        }
        Text("Wie sich jeder Kauf seit dem Kauftag entwickelt hat. Verkäufe bauen zuerst die ältesten Käufe ab.").font(.caption).foregroundStyle(Color.faint).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 4)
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

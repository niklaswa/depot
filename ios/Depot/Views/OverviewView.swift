import SwiftUI
import Charts

struct OverviewView: View {
    @Environment(Store.self) private var store
    @State private var selection: Date?
    @State private var mode = 0
    @State private var split = "type"

    var body: some View {
        @Bindable var store = store
        Screen(title: "Depot") { o in
            if let grid = store.grid, let value = o.value, let invested = o.invested, let twr = o.twr, let gain = o.gain, let stats = o.stats, let day = o.day {
                let a = store.range.anchor(in: grid)
                let b = selection.map { grid.index(of: $0) } ?? grid.count - 1
                hero(grid: grid, value: value, twr: twr, gain: gain, a: min(a, b - 1), b: b)
                chart(grid: grid, value: value, invested: invested, twr: twr, a: a, flows: o.flows ?? [])
                RangePicker(range: $store.range)
                tiles(stats: stats, day: day, income: o.income)
                if let h = o.holdings, !h.isEmpty { movers(h) }
                if let al = o.allocation { allocation(al, total: stats.value) }
                if o.holdings?.contains(where: { $0.type == "etf" || $0.type == "fund" }) == true { XrayLink() }
                if value.count > 30 { TimelapseLink() }
                Text("Kurse von \(Fmt.time(o.pricesAt))").font(.caption).foregroundStyle(Color.faint).padding(.top, 4)
            }
        }
        .navigationDestination(for: Holding.self) { HoldingDetailView(holding: $0) }
    }

    @ViewBuilder private func hero(grid: DayGrid, value: [Double], twr: [Double], gain: [Double], a: Int, b: Int) -> some View {
        let g = gain[b] - (a >= 0 ? gain[a] : 0), r = twr[b] / (a >= 0 ? max(twr[a], 0.0001) : 1) - 1
        VStack(alignment: .leading, spacing: 8) {
            Text(selection == nil ? L("Portfoliowert") : Fmt.day(grid.date(b))).font(.subheadline).foregroundStyle(Color.soft)
            Amount(text: Fmt.eur(selection == nil ? (store.overview?.stats?.value ?? value[b]) : value[b]))
                .font(.system(size: 40, weight: .bold, design: .rounded)).contentTransition(.numericText(value: value[b])).lineLimit(1).minimumScaleFactor(0.6)
            HStack(spacing: 10) {
                ChangePill(value: r, text: Fmt.signedPct(r))
                Amount(text: Fmt.signed(g)).font(.subheadline.weight(.medium)).foregroundStyle(Color.tone(g))
                Text(store.range == .max ? L("seit Beginn") : store.range.label).font(.subheadline).foregroundStyle(Color.faint)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.top, 4)
        .animation(.snappy(duration: 0.2), value: b)
    }

    @ViewBuilder private func chart(grid: DayGrid, value: [Double], invested: [Double], twr: [Double], a: Int, flows: [[Double]]) -> some View {
        let from = max(a, 0)
        let up = (twr.last ?? 1) >= twr[from]
        VStack(alignment: .leading, spacing: 12) {
            Picker("Ansicht", selection: $mode) { Text("Wert").tag(0); Text("Rendite").tag(1) }.pickerStyle(.segmented).frame(width: 160)
            if mode == 0 {
                LineChart(points: sample(grid, value, from: from), baseline: sample(grid, invested, from: from), events: events(grid: grid, series: value, from: from, flows: flows), color: up ? .up : .down, axisLabel: Fmt.axis, hideAxis: store.hideAmounts, selection: $selection)
            } else {
                let base = max(twr[from], 0.0001)
                LineChart(points: sample(grid, twr.map { ($0 / base - 1) * 100 }, from: from), events: events(grid: grid, series: twr, from: from, flows: flows), color: up ? .up : .down, axisLabel: { Fmt.axis($0) + Fmt.unit }, selection: $selection)
            }
        }
        .frame(height: 262)
        .animation(.smooth(duration: 0.35), value: store.range)
    }

    /** The largest purchases, sales and dividends of the range, and its highest day. */
    private func events(grid: DayGrid, series: [Double], from: Int, flows: [[Double]]) -> [ChartEvent] {
        let hidden = store.hideAmounts
        var found: [(event: ChartEvent, weight: Double)] = []
        for f in flows where f.count >= 4 && Int(f[0]) > from && Int(f[0]) < series.count {
            let day = grid.date(Int(f[0]))
            for (amount, kind, label) in [(f[1], ChartEvent.Kind.buy, L("Kauf")), (f[2], .sell, L("Verkauf")), (f[3], .dividend, L("Dividende"))] where amount > 0 {
                found.append((ChartEvent(date: day, kind: kind, text: hidden ? label : label + " · " + Fmt.eur(amount)), amount))
            }
        }
        if let top = series[from...].indices.max(by: { series[$0] < series[$1] }), top > from, top < series.count - 1 {
            found.append((ChartEvent(date: grid.date(top), kind: .high, text: series[top] >= (series.max() ?? 0) ? L("Allzeithoch") : L("Höchststand")), 0))
        }
        return thin(found)
    }

    @ViewBuilder private func tiles(stats: Overview.Stats, day: Overview.Day, income: Overview.Income?) -> some View {
        let year = DayGrid.calendar.component(.year, from: .now)
        let thisYear = income?.years.first { $0.year == year }?.gross ?? 0
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible())], spacing: 12) {
            Tile(icon: "waveform.path.ecg", tint: Color(hex: 0xe36c9c), label: "Heute", value: Fmt.signed(day.gain), tone: Color.tone(day.gain), note: L("\(Fmt.signedPct(day.pct)) · \(day.up) im Plus, \(day.down) im Minus"))
            Tile(icon: "arrow.up.right", tint: .up, label: "Gewinn", value: Fmt.signed(stats.gain), tone: Color.tone(stats.gain), note: "TTWROR \(Fmt.signedPct(stats.twr))")
            Tile(icon: "eurosign.circle", tint: Color(hex: 0xf08a4b), label: "Dividenden \(String(year))", value: Fmt.eur(thisYear), note: L("gesamt \(Fmt.eur(stats.dividends))"))
            Tile(icon: "percent", tint: Color(hex: 0x9d8ff0), label: "Rendite pro Jahr", value: Fmt.pct(stats.irr), tone: Color.tone(stats.irr), note: L("IZF · größter Rückgang \(Fmt.pct1(stats.maxDrawdown))"), sensitive: false)
        }
    }

    @ViewBuilder private func movers(_ holdings: [Holding]) -> some View {
        let list = holdings.filter { $0.priced && $0.prevPrice > 0 }.sorted { abs($0.dayPct) > abs($1.dayPct) }.prefix(8)
        if !list.isEmpty {
            SectionTitle(text: "Bewegung heute")
            ScrollView(.horizontal) {
                HStack(spacing: 12) {
                    ForEach(list) { h in
                        NavigationLink(value: h) {
                            VStack(alignment: .leading, spacing: 10) {
                                HStack { Logo(isin: h.isin, name: h.name, size: 32); Spacer(); ChangePill(value: h.dayPct, text: Fmt.signedPct(h.dayPct)) }
                                Text(h.name).font(.subheadline.weight(.medium)).lineLimit(1)
                                Sparkline(values: h.spark, color: Color.tone(h.spark.last ?? 0 >= h.spark.first ?? 0 ? 1 : -1)).frame(height: 30)
                                Amount(text: Fmt.signed(h.dayGain)).font(.footnote.weight(.semibold)).foregroundStyle(Color.tone(h.dayGain))
                            }
                            .padding(14).frame(width: 178)
                            .background(Color.card, in: .rect(cornerRadius: 22, style: .continuous))
                            .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(Color.cardLine))
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .scrollIndicators(.hidden)
            .scrollClipDisabled()
        }
    }

    @ViewBuilder private func allocation(_ al: Overview.Allocation, total: Double) -> some View {
        let raw = split == "type" ? al.type : split == "region" ? al.region : al.sector
        let top = Array(raw.prefix(6)), rest = raw.dropFirst(6).reduce(0) { $0 + $1.value }
        let other = L("Weitere")
        let slices = top + (rest > 0 ? [Overview.Slice(key: other, value: rest)] : [])
        let sum = max(slices.reduce(0) { $0 + $1.value }, 1)
        SectionTitle(text: "Aufteilung")
        Card {
            VStack(spacing: 18) {
                Picker("Aufteilung", selection: $split) { Text("Art").tag("type"); Text("Region").tag("region"); Text("Branche").tag("sector") }.pickerStyle(.segmented)
                HStack(alignment: .center, spacing: 20) {
                    Chart(Array(slices.enumerated()), id: \.element.id) { i, s in
                        SectorMark(angle: .value("Wert", s.value), innerRadius: .ratio(0.64), angularInset: 1.5).cornerRadius(4)
                            .foregroundStyle(s.key == other ? Color.white.opacity(0.25) : Color.series[i % Color.series.count])
                    }
                    .frame(width: 124, height: 124)
                    VStack(alignment: .leading, spacing: 9) {
                        ForEach(Array(slices.enumerated()), id: \.element.id) { i, s in
                            HStack(spacing: 8) {
                                Circle().fill(s.key == other ? Color.white.opacity(0.25) : Color.series[i % Color.series.count]).frame(width: 8, height: 8)
                                Text(split == "type" ? Fmt.typeMany[s.key] ?? s.key : s.key).font(.footnote).lineLimit(1)
                                Spacer(minLength: 4)
                                Text(Fmt.pct1(s.value / sum)).font(.footnote.weight(.semibold)).monospacedDigit().foregroundStyle(Color.soft)
                            }
                        }
                    }
                }
            }
        }
        .animation(.smooth, value: split)
    }
}

struct Tile: View {
    var icon: String
    var tint: Color
    var label: LocalizedStringKey
    var value: String
    var tone: Color = .white
    var note: String
    var sensitive = true

    var body: some View {
        Card(padding: 16) {
            VStack(alignment: .leading, spacing: 10) {
                HStack(spacing: 8) {
                    Image(systemName: icon).font(.system(size: 13, weight: .semibold)).foregroundStyle(tint).frame(width: 28, height: 28).background(tint.opacity(0.16), in: .circle)
                    Text(label).font(.footnote).foregroundStyle(Color.soft).lineLimit(1).minimumScaleFactor(0.8)
                }
                Group { if sensitive { Amount(text: value) } else { Text(value).monospacedDigit() } }
                    .font(.title3.weight(.bold)).foregroundStyle(tone).lineLimit(1).minimumScaleFactor(0.6)
                Text(note).font(.caption).foregroundStyle(Color.faint).lineLimit(2, reservesSpace: true).frame(maxWidth: .infinity, alignment: .topLeading)
            }
        }
    }
}

import SwiftUI
import Charts

struct IncomeView: View {
    @Environment(Store.self) private var store
    @State private var year: Int?
    @State private var month: Int?

    var body: some View {
        Screen(title: "Dividenden") { o in
            if let income = o.income, let last = income.years.last {
                let picked = income.years.first { $0.year == year } ?? last
                let prev = income.years.first { $0.year == picked.year - 1 }
                summary(picked, prev: prev)
                years(income.years, picked: picked.year)
                months(picked, names: income.split)
                if !income.payers.isEmpty { payers(income.payers, colored: income.split != nil) }
                if !income.recent.isEmpty { recent(income.recent) }
            } else {
                ContentUnavailableView("Noch keine Dividenden", systemImage: "eurosign.circle", description: Text("Sobald Ausschüttungen oder Zinsen gebucht sind, erscheinen sie hier.")).padding(.top, 60)
            }
        }
    }

    /** One payer's share of a year. Without the split of the server the whole year is one part. */
    private struct Part: Identifiable { var id: Int; var months: [Double]; var total: Double { months.reduce(0, +) } }
    private func parts(_ y: Overview.Year) -> [Part] {
        guard let p = y.parts else { return [Part(id: 1, months: y.months)] }
        return p.enumerated().map { Part(id: $0.offset, months: $0.element) }
    }
    /** The largest payers keep their color across all charts, the sum of the others is gray. */
    private func color(_ part: Int) -> Color { part < Color.series.count ? Color.series[part] : Color(hex: 0x75746f) }

    @ViewBuilder private func summary(_ y: Overview.Year, prev: Overview.Year?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Erträge \(String(y.year))").font(.subheadline).foregroundStyle(Color.soft)
            Amount(text: Fmt.eur(y.gross)).font(.system(size: 40, weight: .bold, design: .rounded)).contentTransition(.numericText(value: y.gross)).lineLimit(1).minimumScaleFactor(0.6)
            HStack(spacing: 10) {
                if let p = prev, p.gross > 0 { ChangePill(value: y.gross / p.gross - 1, text: Fmt.signedPct(y.gross / p.gross - 1)); Text("zu \(String(p.year))").font(.subheadline).foregroundStyle(Color.faint) }
                Amount(text: L("netto \(Fmt.eur(y.net))")).font(.subheadline).foregroundStyle(Color.soft)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 4)
        .animation(.snappy, value: y.year)
    }

    @ViewBuilder private func years(_ list: [Overview.Year], picked: Int) -> some View {
        Card {
            VStack(alignment: .leading, spacing: 12) {
                Text("Pro Jahr").font(.subheadline.weight(.semibold))
                Chart(list) { y in
                    ForEach(parts(y).filter { $0.total != 0 }) { p in
                        BarMark(x: .value("Jahr", String(y.year)), y: .value("Brutto", p.total), width: .ratio(0.62))
                            .cornerRadius(2)
                            .foregroundStyle(color(p.id).opacity(y.year == picked ? 1 : 0.32))
                    }
                }
                .chartYAxis { AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { v in
                    AxisGridLine().foregroundStyle(Color.white.opacity(0.06))
                    if !store.hideAmounts { AxisValueLabel { if let d = v.as(Double.self) { Text(Fmt.axis(d)).foregroundStyle(Color.faint) } } }
                } }
                .chartXAxis { AxisMarks { _ in AxisValueLabel().foregroundStyle(Color.faint) } }
                .chartOverlay { proxy in
                    GeometryReader { geo in
                        Rectangle().fill(.clear).contentShape(.rect).onTapGesture { p in
                            guard let frame = proxy.plotFrame, let label: String = proxy.value(atX: p.x - geo[frame].origin.x), let y = Int(label) else { return }
                            // No animation here: Swift Charts fades the highlight back and forth when the bar colors animate.
                            year = y
                            month = nil
                        }
                    }
                }
                .frame(height: 150)
                .transaction(value: picked) { $0.animation = nil }
                .sensoryFeedback(.selection, trigger: year)
            }
        }
    }

    @ViewBuilder private func months(_ y: Overview.Year, names: [String]?) -> some View {
        let list = parts(y).filter { $0.total != 0 }
        Card {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    if let m = month { Text(verbatim: "\(Fmt.months[m]) \(y.year)") } else { Text("Monate \(String(y.year))") }
                    Spacer(minLength: 8)
                    Amount(text: Fmt.eur(month.map { y.months[$0] } ?? y.gross)).foregroundStyle(Color.soft)
                }
                .font(.subheadline.weight(.semibold))
                Chart(list) { p in
                    ForEach(Array(p.months.enumerated()).filter { $0.element != 0 }, id: \.offset) { i, v in
                        BarMark(x: .value("Monat", Fmt.months[i]), y: .value("Brutto", v), width: .ratio(0.6))
                            .cornerRadius(2)
                            .foregroundStyle(color(p.id).opacity(month == nil || month == i ? 1 : 0.32))
                    }
                }
                .chartXScale(domain: Fmt.months)
                .chartYAxis { AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { v in
                    AxisGridLine().foregroundStyle(Color.white.opacity(0.06))
                    if !store.hideAmounts { AxisValueLabel { if let d = v.as(Double.self) { Text(Fmt.axis(d)).foregroundStyle(Color.faint) } } }
                } }
                .chartXAxis { AxisMarks { v in AxisValueLabel { if let s = v.as(String.self) { Text(String(s.prefix(1))).foregroundStyle(Color.faint) } } } }
                .chartOverlay { proxy in
                    GeometryReader { geo in
                        // A tap picks a month for the list below, a second one goes back to the whole year.
                        Rectangle().fill(.clear).contentShape(.rect).onTapGesture { p in
                            guard let frame = proxy.plotFrame, let label: String = proxy.value(atX: p.x - geo[frame].origin.x), let i = Fmt.months.firstIndex(of: label) else { return }
                            month = month == i || y.months[i] == 0 ? nil : i
                        }
                    }
                }
                .frame(height: 130)
                .animation(.snappy, value: y.year)
                .transaction(value: month) { $0.animation = nil }
                .sensoryFeedback(.selection, trigger: month)
                if let names {
                    VStack(spacing: 8) {
                        ForEach(list) { p in
                            let v = month.map { p.months[$0] } ?? p.total
                            if v != 0 {
                                HStack(spacing: 8) {
                                    Circle().fill(color(p.id)).frame(width: 8, height: 8)
                                    Group { if p.id < names.count { Text(names[p.id]) } else { Text("Sonstige") } }.foregroundStyle(Color.soft).lineLimit(1)
                                    Spacer(minLength: 8)
                                    Amount(text: Fmt.eur(v))
                                }
                                .font(.footnote)
                            }
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder private func payers(_ list: [Overview.Payer], colored: Bool) -> some View {
        let top = list.first?.gross ?? 1
        SectionTitle(text: "Größte Zahler")
        Card {
            VStack(spacing: 14) {
                ForEach(Array(list.prefix(8).enumerated()), id: \.element.id) { i, p in
                    HStack(spacing: 12) {
                        Logo(isin: p.isin, name: p.name, size: 34)
                        VStack(alignment: .leading, spacing: 6) {
                            HStack { Text(p.name).font(.subheadline).lineLimit(1); Spacer(minLength: 8); Amount(text: Fmt.eur(p.gross)).font(.subheadline.weight(.semibold)) }
                            GeometryReader { g in Capsule().fill(color(colored ? i : 1)).frame(width: max(4, g.size.width * p.gross / max(top, 0.01))) }.frame(height: 4).background(Color.white.opacity(0.06), in: .capsule)
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder private func recent(_ list: [Overview.Payment]) -> some View {
        SectionTitle(text: "Letzte Zahlungen")
        Card(padding: 0) {
            LazyVStack(spacing: 0) {
                ForEach(Array(list.prefix(25).enumerated()), id: \.element.id) { i, p in
                    HStack(spacing: 12) {
                        Logo(isin: p.isin, name: p.name, size: 34)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(p.name).font(.subheadline.weight(.medium)).lineLimit(1)
                            Text(verbatim: "\(Fmt.activity[p.type] ?? p.type) · \(Fmt.day(p.date))").font(.caption).foregroundStyle(Color.faint)
                        }
                        Spacer(minLength: 8)
                        Amount(text: Fmt.eur(p.amount)).font(.subheadline.weight(.semibold))
                    }
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    if i < min(list.count, 25) - 1 { Divider().overlay(Color.cardLine).padding(.leading, 62) }
                }
            }
            .padding(.vertical, 4)
        }
    }
}

import SwiftUI
import Charts

struct IncomeView: View {
    @Environment(Store.self) private var store
    @State private var year: Int?

    var body: some View {
        Screen(title: "Dividenden") { o in
            if let income = o.income, let last = income.years.last {
                let picked = income.years.first { $0.year == year } ?? last
                let prev = income.years.first { $0.year == picked.year - 1 }
                summary(picked, prev: prev)
                years(income.years, picked: picked.year)
                months(picked)
                if !income.payers.isEmpty { payers(income.payers) }
                if !income.recent.isEmpty { recent(income.recent) }
            } else {
                ContentUnavailableView("Noch keine Dividenden", systemImage: "eurosign.circle", description: Text("Sobald Ausschüttungen oder Zinsen gebucht sind, erscheinen sie hier.")).padding(.top, 60)
            }
        }
    }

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
                    BarMark(x: .value("Jahr", String(y.year)), y: .value("Brutto", y.gross), width: .ratio(0.62))
                        .cornerRadius(5)
                        .foregroundStyle(y.year == picked ? Color(hex: 0xf08a4b) : Color(hex: 0xf08a4b).opacity(0.32))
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
                        }
                    }
                }
                .frame(height: 150)
                .transaction(value: picked) { $0.animation = nil }
                .sensoryFeedback(.selection, trigger: year)
            }
        }
    }

    @ViewBuilder private func months(_ y: Overview.Year) -> some View {
        Card {
            VStack(alignment: .leading, spacing: 12) {
                Text("Monate \(String(y.year))").font(.subheadline.weight(.semibold))
                Chart(Array(y.months.enumerated()), id: \.offset) { i, v in
                    BarMark(x: .value("Monat", Fmt.months[i]), y: .value("Brutto", v), width: .ratio(0.6)).cornerRadius(4).foregroundStyle(Color.up.opacity(v > 0 ? 0.9 : 0.2))
                }
                .chartXScale(domain: Fmt.months)
                .chartYAxis { AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { v in
                    AxisGridLine().foregroundStyle(Color.white.opacity(0.06))
                    if !store.hideAmounts { AxisValueLabel { if let d = v.as(Double.self) { Text(Fmt.axis(d)).foregroundStyle(Color.faint) } } }
                } }
                .chartXAxis { AxisMarks { v in AxisValueLabel { if let s = v.as(String.self) { Text(String(s.prefix(1))).foregroundStyle(Color.faint) } } } }
                .frame(height: 130)
                .animation(.snappy, value: y.year)
            }
        }
    }

    @ViewBuilder private func payers(_ list: [Overview.Payer]) -> some View {
        let top = list.first?.gross ?? 1
        SectionTitle(text: "Größte Zahler")
        Card {
            VStack(spacing: 14) {
                ForEach(list.prefix(8)) { p in
                    HStack(spacing: 12) {
                        Logo(isin: p.isin, name: p.name, size: 34)
                        VStack(alignment: .leading, spacing: 6) {
                            HStack { Text(p.name).font(.subheadline).lineLimit(1); Spacer(minLength: 8); Amount(text: Fmt.eur(p.gross)).font(.subheadline.weight(.semibold)) }
                            GeometryReader { g in Capsule().fill(Color(hex: 0xf08a4b)).frame(width: max(4, g.size.width * p.gross / max(top, 0.01))) }.frame(height: 4).background(Color.white.opacity(0.06), in: .capsule)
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

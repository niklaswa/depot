import SwiftUI

struct HoldingsView: View {
    enum Sort: String, CaseIterable, Identifiable { case value = "Wert", day = "Heute", gain = "Gewinn", name = "Name"; var id: String { rawValue }; var label: LocalizedStringKey { LocalizedStringKey(rawValue) } }
    @Environment(Store.self) private var store
    @State private var sort: Sort = .value
    @State private var query = ""
    @State private var showClosed = false

    private func sorted(_ list: [Holding]) -> [Holding] {
        let hits = query.isEmpty ? list : list.filter { $0.name.localizedCaseInsensitiveContains(query) || $0.isin.localizedCaseInsensitiveContains(query) }
        switch sort {
        case .value: return hits.sorted { $0.value > $1.value }
        case .day: return hits.sorted { $0.dayPct > $1.dayPct }
        case .gain: return hits.sorted { $0.gainPct > $1.gainPct }
        case .name: return hits.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }
        }
    }

    var body: some View {
        Screen(title: "Positionen") { o in
            let list = sorted(o.holdings ?? [])
            if list.isEmpty {
                ContentUnavailableView.search(text: query).padding(.top, 40)
            } else {
                Card(padding: 0) {
                    LazyVStack(spacing: 0) {
                        ForEach(Array(list.enumerated()), id: \.element.id) { i, h in
                            NavigationLink(value: h) { HoldingRow(holding: h, showDay: sort != .gain) }.buttonStyle(.plain)
                            if i < list.count - 1 { Divider().overlay(Color.cardLine).padding(.leading, 68) }
                        }
                    }
                }
            }
            if let closed = o.closed, !closed.isEmpty, query.isEmpty {
                DisclosureGroup(isExpanded: $showClosed) {
                    VStack(spacing: 0) {
                        ForEach(closed) { c in
                            HStack(spacing: 12) {
                                Logo(isin: c.isin, name: c.name, size: 34)
                                VStack(alignment: .leading, spacing: 2) { Text(c.name).font(.subheadline).lineLimit(1); Text("verkauft am \(Fmt.day(c.lastDate))").font(.caption).foregroundStyle(Color.faint) }
                                Spacer(minLength: 8)
                                Amount(text: Fmt.signed(c.realized + c.dividends)).font(.subheadline.weight(.semibold)).foregroundStyle(Color.tone(c.realized + c.dividends))
                            }
                            .padding(.vertical, 9)
                        }
                    }
                    .padding(.top, 6)
                } label: { Text("Geschlossene Positionen (\(closed.count))").font(.subheadline.weight(.medium)).foregroundStyle(Color.soft) }
                .tint(Color.soft)
                .padding(.horizontal, 4).padding(.top, 6)
            }
        }
        .searchable(text: $query, prompt: "Name oder ISIN")
        .navigationDestination(for: Holding.self) { HoldingDetailView(holding: $0) }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu { Picker("Sortierung", selection: $sort) { ForEach(Sort.allCases) { Text($0.label).tag($0) } } } label: { Image(systemName: "arrow.up.arrow.down") }
                    .accessibilityLabel("Sortierung")
            }
        }
    }
}

struct HoldingRow: View {
    var holding: Holding
    var showDay = true

    var body: some View {
        let h = holding
        HStack(spacing: 12) {
            Logo(isin: h.isin, name: h.name)
            VStack(alignment: .leading, spacing: 3) {
                Text(h.name).font(.subheadline.weight(.medium)).lineLimit(1)
                Text("\(Fmt.countShort(h.shares)) Stk. · \(Fmt.pct1(h.weight))").font(.caption).foregroundStyle(Color.faint).lineLimit(1)
            }
            .layoutPriority(-1)
            Spacer(minLength: 6)
            VStack(alignment: .trailing, spacing: 3) {
                Amount(text: Fmt.eur(h.value)).font(.subheadline.weight(.semibold))
                let v = showDay ? h.dayPct : h.gainPct
                Text(h.priced ? Fmt.signedPct(v) : L("kein Kurs")).font(.caption.weight(.medium)).monospacedDigit().foregroundStyle(h.priced ? Color.tone(v) : Color.faint)
            }
            .fixedSize()
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
        .contentShape(.rect)
    }
}

struct ActivityRow: View {
    var activity: Activity
    var showName = true

    private var icon: (String, Color) {
        switch activity.type {
        case "buy", "transfer_in": return ("arrow.down.left", Color(hex: 0x4a94f5))
        case "sell", "transfer_out": return ("arrow.up.right", Color(hex: 0xf08a4b))
        case "dividend", "interest": return ("eurosign", .up)
        default: return ("percent", Color.soft)
        }
    }

    var body: some View {
        let a = activity
        HStack(spacing: 12) {
            Image(systemName: icon.0).font(.system(size: 13, weight: .bold)).foregroundStyle(icon.1).frame(width: 34, height: 34).background(icon.1.opacity(0.15), in: .circle)
            VStack(alignment: .leading, spacing: 2) {
                Text(showName ? a.name : Fmt.activity[a.type] ?? a.type).font(.subheadline.weight(.medium)).lineLimit(1)
                // With the name on top there is no room for shares and price, the detail page has them.
                Text(showName ? "\(Fmt.activity[a.type] ?? a.type) · \(Fmt.day(a.date))" : Fmt.day(a.date) + (a.shares > 0 && a.price != nil ? " · \(Fmt.countShort(a.shares)) × \(Fmt.price(a.price ?? 0))" : ""))
                    .font(.caption).foregroundStyle(Color.faint).lineLimit(1).minimumScaleFactor(0.85)
            }
            .layoutPriority(-1)
            Spacer(minLength: 8)
            VStack(alignment: .trailing, spacing: 2) {
                Amount(text: Fmt.eur(a.type == "tax" ? a.tax : a.amount)).font(.subheadline.weight(.semibold))
                if let r = a.realized, a.type == "sell" { Amount(text: Fmt.signed(r)).font(.caption.weight(.medium)).foregroundStyle(Color.tone(r)) }
            }
            .fixedSize()
        }
        .padding(.vertical, 9)
    }
}

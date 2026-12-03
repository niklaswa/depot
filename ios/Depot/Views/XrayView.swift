import SwiftUI

/** Looks through the funds: the single stocks, countries, sectors and currencies behind them. */
struct XrayView: View {
    @Environment(Store.self) private var store
    @State private var data: Xray?
    @State private var hits: Xray?
    @State private var error: String?
    @State private var query = ""
    @State private var split = "countries"
    @State private var open: String?

    var body: some View {
        ScrollView {
            if let x = data {
                VStack(spacing: 16) {
                    if query.isEmpty {
                        tiles(x)
                        if !x.partial.isEmpty {
                            Text("Nur mit den zehn größten Titeln durchleuchtet: \(x.partial.joined(separator: ", ")). Der Rest steht als „Übrige Titel“ in der Liste.")
                                .font(.caption).foregroundStyle(Color.faint).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 4)
                        }
                        distribution(x)
                    }
                    if query.isEmpty { positions(x, total: x.total) }
                    else if let hits { positions(hits, total: x.total) }
                    else { ProgressView().padding(.top, 60) }
                }
                .padding(.horizontal, 16).padding(.bottom, 24)
            } else if let error {
                ContentUnavailableView("Keine Daten", systemImage: "wifi.slash", description: Text(error)).padding(.top, 80)
            } else {
                ProgressView().controlSize(.large).padding(.top, 120)
            }
        }
        .background(Color.canvas)
        .navigationTitle("X-Ray")
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Titel oder ISIN")
        .task { await load() }
        .task(id: query) {
            let q = query.trimmingCharacters(in: .whitespaces)
            guard !q.isEmpty else { hits = nil; return }
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled, let found = try? await store.xray(query: q) else { return }
            hits = found
        }
        .refreshable { await load(fresh: true) }
    }

    private func load(fresh: Bool = false) async {
        do { data = try await store.xray(fresh: fresh); error = nil }
        catch { if data == nil { self.error = (error as? URLError) != nil ? L("Keine Verbindung.") : error.localizedDescription } }
    }

    @ViewBuilder private func tiles(_ x: Xray) -> some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible())], spacing: 12) {
            Tile(icon: "square.stack.3d.up", tint: Color.series[0], label: "Einzeltitel", value: x.count.formatted(.number.locale(AppLanguage.locale)), note: L("\(x.overlap) davon hältst du auch direkt"), sensitive: false)
            Tile(icon: "chart.pie", tint: Color(hex: 0xe36c9c), label: "Größte 10 Titel", value: Fmt.pct1(x.total > 0 ? x.top10 / x.total : 0), note: L("Klumpenrisiko"), sensitive: false)
            Tile(icon: "shippingbox", tint: Color(hex: 0xf08a4b), label: "Über Fonds", value: Fmt.eur(x.fundValue), note: L("\(Fmt.pct1(x.fundValue > 0 ? x.namedValue / x.fundValue : 0)) davon Einzeltiteln zugeordnet"))
            Tile(icon: "checklist", tint: Color(hex: 0x9d8ff0), label: "Vollständige Listen", value: L("\(x.complete) von \(x.funds)"), note: x.at > 0 ? L("Stand ab \(Fmt.day(Date(timeIntervalSince1970: x.at / 1000)))") : L("Fonds im Depot"), sensitive: false)
        }
    }

    @ViewBuilder private func distribution(_ x: Xray) -> some View {
        let raw = split == "countries" ? x.countries : split == "sectors" ? x.sectors : x.currencies
        let top = Array(raw.prefix(8)), rest = raw.dropFirst(8).reduce(0) { $0 + $1.value }
        let rows = top + (rest > 0 ? [Overview.Slice(key: L("Weitere"), value: rest)] : [])
        let most = max(rows.map(\.value).max() ?? 1, 0.01)
        SectionTitle(text: "Verteilung")
        Card {
            VStack(spacing: 16) {
                Picker("Verteilung", selection: $split) { Text("Länder").tag("countries"); Text("Branchen").tag("sectors"); Text("Währungen").tag("currencies") }.pickerStyle(.segmented)
                VStack(spacing: 12) {
                    ForEach(rows) { s in
                        VStack(spacing: 6) {
                            HStack(spacing: 8) {
                                Text(s.key).font(.footnote).lineLimit(1)
                                Spacer(minLength: 8)
                                Amount(text: Fmt.eur0(s.value)).font(.footnote).foregroundStyle(Color.faint)
                                Text(Fmt.pct1(x.total > 0 ? s.value / x.total : 0)).font(.footnote.weight(.semibold)).monospacedDigit().frame(minWidth: 52, alignment: .trailing)
                            }
                            GeometryReader { g in
                                Capsule().fill(Color.white.opacity(0.06))
                                Capsule().fill(Color.series[0]).frame(width: max(4, g.size.width * s.value / most))
                            }
                            .frame(height: 5)
                        }
                    }
                }
            }
        }
        .animation(.smooth, value: split)
    }

    @ViewBuilder private func positions(_ x: Xray, total: Double) -> some View {
        SectionTitle(text: query.isEmpty ? "Einzeltitel" : "Treffer (\(x.matches))")
        if x.positions.isEmpty {
            ContentUnavailableView.search(text: query).padding(.top, 20)
        } else {
            Card(padding: 0) {
                LazyVStack(spacing: 0) {
                    ForEach(Array(x.positions.enumerated()), id: \.element.id) { i, p in
                        Button { withAnimation(.snappy(duration: 0.25)) { open = open == p.key ? nil : p.key } } label: { row(p, total: total) }
                            .buttonStyle(.plain).allowsHitTesting(!p.via.isEmpty)
                        if open == p.key {
                            VStack(spacing: 8) {
                                ForEach(p.via, id: \.self) { v in
                                    HStack(spacing: 8) {
                                        Text("über \(v.fund)").font(.caption).foregroundStyle(Color.soft).lineLimit(1)
                                        Spacer(minLength: 8)
                                        Amount(text: Fmt.eur(v.value)).font(.caption.weight(.medium)).foregroundStyle(Color.soft)
                                    }
                                }
                            }
                            .padding(.leading, 68).padding(.trailing, 16).padding(.bottom, 12)
                            .transition(.opacity)
                        }
                        if i < x.positions.count - 1 { Divider().overlay(Color.cardLine).padding(.leading, 68) }
                    }
                }
            }
            if x.matches > x.positions.count {
                Text(query.isEmpty ? "Die \(x.positions.count) größten von \(x.matches) Titeln. Die Suche findet alle." : "Die \(x.positions.count) größten von \(x.matches) Treffern.")
                    .font(.caption).foregroundStyle(Color.faint).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 4)
            }
        }
    }

    private func note(_ p: Xray.Position) -> String {
        if p.rest { return L("nicht aufgeschlüsselt") }
        let funds = p.via.count == 1 ? L("in 1 Fonds") : L("in \(p.via.count) Fonds")
        return p.via.isEmpty ? L("direkt gehalten") : p.direct > 0 ? L("direkt und \(funds)") : funds
    }

    @ViewBuilder private func row(_ p: Xray.Position, total: Double) -> some View {
        HStack(spacing: 12) {
            Logo(isin: p.isin, name: p.name, symbol: p.rest ? "ellipsis" : nil)
            VStack(alignment: .leading, spacing: 3) {
                Text(p.name).font(.subheadline.weight(p.direct > 0 ? .semibold : .regular)).lineLimit(1)
                Text(note(p)).font(.caption).foregroundStyle(Color.faint).lineLimit(1)
            }
            .layoutPriority(-1)
            Spacer(minLength: 6)
            VStack(alignment: .trailing, spacing: 3) {
                Amount(text: Fmt.eur(p.total)).font(.subheadline.weight(.semibold))
                Text(Fmt.pct(total > 0 ? p.total / total : 0)).font(.caption.weight(.medium)).monospacedDigit().foregroundStyle(Color.soft)
            }
            .fixedSize()
        }
        .padding(.horizontal, 16).padding(.vertical, 12)
        .contentShape(.rect)
    }
}

/** The entry on the overview that leads to the look-through. */
struct XrayLink: View {
    var body: some View {
        NavigationLink { XrayView() } label: {
            Card(padding: 16) {
                HStack(spacing: 12) {
                    Image(systemName: "square.stack.3d.up").font(.system(size: 15, weight: .semibold)).foregroundStyle(Color.series[0]).frame(width: 36, height: 36).background(Color.series[0].opacity(0.16), in: .circle)
                    VStack(alignment: .leading, spacing: 2) {
                        Text("X-Ray").font(.subheadline.weight(.semibold))
                        Text("Welche Einzeltitel in deinen Fonds stecken").font(.caption).foregroundStyle(Color.faint).lineLimit(1).minimumScaleFactor(0.85)
                    }
                    Spacer(minLength: 8)
                    Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Color.faint)
                }
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}

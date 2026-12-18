import SwiftUI

struct MoreView: View {
    @Environment(Store.self) private var store
    @State private var confirmSignOut = false
    @AppStorage("showEmptyAccounts") private var showEmpty = false

    var body: some View {
        Screen(title: "Mehr") { o in
            if let bank = o.bank, !bank.accounts.isEmpty, let stats = o.stats {
                if let h = bank.history, h.cash.count > 2 { WealthView(history: h, cashNow: bank.total, depotNow: stats.value) } else { wealth(bank, depot: stats.value) }
                accounts(bank)
            }
            if let acts = o.activities, !acts.isEmpty {
                SectionTitle(text: "Letzte Aktivitäten")
                Card(padding: 0) {
                    LazyVStack(spacing: 0) {
                        ForEach(Array(acts.prefix(12).enumerated()), id: \.element.id) { i, a in
                            ActivityRow(activity: a).padding(.horizontal, 16)
                            if i < min(acts.count, 12) - 1 { Divider().overlay(Color.cardLine).padding(.leading, 62) }
                        }
                        Divider().overlay(Color.cardLine)
                        NavigationLink { ActivitiesView() } label: {
                            HStack { Text("Alle anzeigen"); Spacer(); Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(Color.faint) }
                                .font(.subheadline.weight(.medium)).padding(16).contentShape(.rect)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            if o.user.owner, !store.demo {
                TrSyncCard()
                ScalableSyncCard()
                let linked = (o.bank?.accounts ?? []).filter { $0.consent == true }
                ForEach(Array(Set(linked.map(\.bank))).sorted(), id: \.self) { bank in BankSyncCard(accounts: linked.filter { $0.bank == bank }) }
            }
            SectionTitle(text: "Konto")
            Card {
                VStack(spacing: 16) {
                    HStack(spacing: 12) {
                        Text(String(o.user.name.prefix(1)).uppercased()).font(.headline).frame(width: 40, height: 40).background(Color.white.opacity(0.1), in: .circle)
                        VStack(alignment: .leading, spacing: 2) { Text(o.user.name).font(.subheadline.weight(.semibold)); Text(API.shared.base.host() ?? "").font(.caption).foregroundStyle(Color.faint) }
                        Spacer()
                    }
                    Divider().overlay(Color.cardLine)
                    Toggle(isOn: Bindable(store).hideAmounts) {
                        VStack(alignment: .leading, spacing: 2) { Text("Beträge verbergen").font(.subheadline); Text("Geht auch per Schütteln.").font(.caption).foregroundStyle(Color.faint) }
                    }
                    Divider().overlay(Color.cardLine)
                    Link(destination: API.shared.base) { HStack { Text("Website öffnen"); Spacer(); Image(systemName: "arrow.up.right").font(.footnote.weight(.semibold)) }.font(.subheadline) }
                    Divider().overlay(Color.cardLine)
                    Button(role: .destructive) { if store.demo { Task { await store.signOut() } } else { confirmSignOut = true } } label: { Text(store.demo ? LocalizedStringKey("Beispieldepot verlassen") : LocalizedStringKey("Abmelden")).font(.subheadline).frame(maxWidth: .infinity, alignment: .leading) }
                }
            }
            Text("Import, Steuern und weitere Analysen findest du auf der Website.").font(.caption).foregroundStyle(Color.faint).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 4)
        }
        .confirmationDialog("Dieses Gerät abmelden?", isPresented: $confirmSignOut, titleVisibility: .visible) {
            Button("Abmelden", role: .destructive) { TrLogin.clear(); ScalableAuth.clear(); Task { await store.signOut() } }
        }
    }

    @ViewBuilder private func wealth(_ bank: Overview.Bank, depot: Double) -> some View {
        let total = depot + bank.total, share = total > 0 ? max(0, min(1, depot / total)) : 0
        VStack(alignment: .leading, spacing: 8) {
            Text("Gesamtvermögen").font(.subheadline).foregroundStyle(Color.soft)
            Amount(text: Fmt.eur(total)).font(.system(size: 40, weight: .bold, design: .rounded)).lineLimit(1).minimumScaleFactor(0.6)
            GeometryReader { g in
                HStack(spacing: 2) {
                    Capsule().fill(Color.series[0]).frame(width: max(4, (g.size.width - 2) * share))
                    Capsule().fill(Color.series[1])
                }
            }
            .frame(height: 8).padding(.top, 6)
            HStack {
                Label { Amount(text: L("Depot \(Fmt.eur0(depot))")) } icon: { Circle().fill(Color.series[0]).frame(width: 8, height: 8) }
                Spacer()
                Label { Amount(text: L("Guthaben \(Fmt.eur0(bank.total))")) } icon: { Circle().fill(Color.series[1]).frame(width: 8, height: 8) }
            }
            .font(.footnote).foregroundStyle(Color.soft)
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 4)
    }

    @ViewBuilder private func accounts(_ bank: Overview.Bank) -> some View {
        let empty = bank.accounts.filter { abs($0.balance) < 0.005 }.count
        let list = showEmpty ? bank.accounts : bank.accounts.filter { abs($0.balance) >= 0.005 }
        HStack(alignment: .firstTextBaseline) {
            SectionTitle(text: "Bankkonten")
            if empty > 0 {
                Button { withAnimation(.snappy(duration: 0.25)) { showEmpty.toggle() } } label: {
                    Image(systemName: showEmpty ? "eye" : "eye.slash").font(.subheadline.weight(.medium)).foregroundStyle(Color.soft).frame(width: 44, height: 32, alignment: .trailing).contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(showEmpty ? Text("Leere Konten ausblenden") : Text("Leere Konten zeigen"))
            }
        }
        if !list.isEmpty {
            Card(padding: 0) {
                VStack(spacing: 0) {
                    ForEach(Array(list.enumerated()), id: \.element.id) { i, a in
                        HStack(spacing: 12) {
                            Logo(brand: a.brand, name: a.bank, size: 34, symbol: "building.columns")
                            VStack(alignment: .leading, spacing: 2) {
                                Text(a.name.isEmpty ? a.bank : a.name).font(.subheadline.weight(.medium)).lineLimit(1)
                                Text(a.bank).font(.caption).foregroundStyle(Color.faint).lineLimit(1)
                            }
                            Spacer(minLength: 8)
                            Amount(text: Fmt.eur(a.balance)).font(.subheadline.weight(.semibold))
                        }
                        .padding(.horizontal, 16).padding(.vertical, 11)
                        if i < list.count - 1 { Divider().overlay(Color.cardLine).padding(.leading, 62) }
                    }
                }
                .padding(.vertical, 4)
            }
        }
        if empty > 0, !showEmpty {
            Text("Ohne Guthaben ausgeblendet: \(empty)").font(.caption).foregroundStyle(Color.faint).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 4)
        }
    }
}

struct ActivitiesView: View {
    @Environment(Store.self) private var store
    @State private var filter = "all"

    var body: some View {
        let all = store.overview?.activities ?? []
        let list = all.filter { a in
            switch filter {
            case "trades": return ["buy", "sell", "transfer_in", "transfer_out"].contains(a.type)
            case "income": return a.type == "dividend" || a.type == "interest"
            default: return true
            }
        }
        ScrollView {
            VStack(spacing: 16) {
                Picker("Art", selection: $filter) { Text("Alle").tag("all"); Text("Handel").tag("trades"); Text("Erträge").tag("income") }.pickerStyle(.segmented)
                Card(padding: 0) {
                    LazyVStack(spacing: 0) {
                        ForEach(Array(list.enumerated()), id: \.element.id) { i, a in
                            ActivityRow(activity: a).padding(.horizontal, 16)
                            if i < list.count - 1 { Divider().overlay(Color.cardLine).padding(.leading, 62) }
                        }
                    }
                    .padding(.vertical, 4)
                }
                Text("Die letzten \(all.count) Aktivitäten. Ältere findest du auf der Website.").font(.caption).foregroundStyle(Color.faint)
            }
            .padding(.horizontal, 16).padding(.bottom, 24)
        }
        .background(Color.canvas)
        .navigationTitle("Aktivitäten")
        .navigationBarTitleDisplayMode(.inline)
    }
}

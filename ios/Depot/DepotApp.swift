import SwiftUI

@main
struct DepotApp: App {
    @State private var store = Store()
    @Environment(\.scenePhase) private var phase
    @State private var splash = Splash.Stage.playing

    var body: some Scene {
        WindowGroup {
            ZStack {
                Group {
                    if store.signedIn { RootView() } else { LoginView() }
                }
                // The app comes into focus as the logo opens. No scaling here: a transformed
                // navigation stack measures its safe area wrongly and jumps when the transform ends.
                .blur(radius: splash == .playing ? 10 : 0)
                if splash != .gone { Splash(ready: !store.signedIn || store.overview != nil || store.error != nil, stage: $splash) }
            }
            .environment(store)
            .preferredColorScheme(.dark)
            .tint(Color(hex: 0x4a94f5))
            .animation(.smooth, value: store.signedIn)
            .onChange(of: phase) { _, p in if p == .active { Task { await store.loadIfStale() } } }
        }
    }
}

struct RootView: View {
    @Environment(Store.self) private var store

    var body: some View {
        TabView {
            Tab("Übersicht", systemImage: "chart.line.uptrend.xyaxis") { NavigationStack { OverviewView() } }
            Tab("Positionen", systemImage: "list.bullet.rectangle") { NavigationStack { HoldingsView() } }
            Tab("Dividenden", systemImage: "eurosign.circle") { NavigationStack { IncomeView() } }
            Tab("Mehr", systemImage: "ellipsis.circle") { NavigationStack { MoreView() } }
        }
        .task { await store.load() }
        // Shaking the phone hides the amounts and brings them back.
        .onReceive(NotificationCenter.default.publisher(for: .deviceDidShake)) { _ in withAnimation(.snappy) { store.hideAmounts.toggle() } }
        .sensoryFeedback(.impact(weight: .medium), trigger: store.hideAmounts)
    }
}

extension Notification.Name { static let deviceDidShake = Notification.Name("deviceDidShake") }

extension UIWindow {
    open override func motionEnded(_ motion: UIEvent.EventSubtype, with event: UIEvent?) {
        super.motionEnded(motion, with: event)
        if motion == .motionShake { NotificationCenter.default.post(name: .deviceDidShake, object: nil) }
    }
}

/** Shared frame of the tab screens: dark canvas, pull to refresh, loading and empty states. */
struct Screen<Content: View>: View {
    @Environment(Store.self) private var store
    var title: LocalizedStringKey
    @ViewBuilder var content: (Overview) -> Content

    var body: some View {
        ScrollView {
            if let o = store.overview, o.empty != true {
                VStack(spacing: 16) {
                    if let e = store.error { Label(e, systemImage: "wifi.slash").font(.footnote).foregroundStyle(Color.soft).frame(maxWidth: .infinity, alignment: .leading) }
                    content(o)
                }
                .padding(.horizontal, 16).padding(.bottom, 24)
            } else if store.overview?.empty == true {
                ContentUnavailableView("Noch keine Aktivitäten", systemImage: "tray", description: Text("Importiere deine Belege auf der Website, dann erscheint dein Depot hier.")).padding(.top, 80)
            } else if let e = store.error {
                ContentUnavailableView("Keine Daten", systemImage: "wifi.slash", description: Text(e)).padding(.top, 80)
            } else {
                LineLoader().padding(.top, 140)
            }
        }
        .background(Color.canvas)
        .navigationTitle(title)
        .refreshable { await store.load(refreshPrices: true) }
    }
}

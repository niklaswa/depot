import Foundation

/** Localized text for places that need a String instead of a SwiftUI text key. */
func L(_ key: String.LocalizationValue) -> String { String(localized: key) }

enum AppLanguage {
    /** The language iOS picked for this app, set in Settings > Depot > Language. */
    static let code = Bundle.main.preferredLocalizations.first.map { String($0.prefix(2)) } ?? "de"
    static let isGerman = code == "de"
    static let locale = Locale(identifier: isGerman ? "de_DE" : "en_GB")
}

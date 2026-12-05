import Foundation

enum Fmt {
    private static let de = AppLanguage.locale
    private static let german = AppLanguage.isGerman
    private static func number(_ min: Int, _ max: Int) -> NumberFormatter {
        let f = NumberFormatter(); f.locale = de; f.numberStyle = .decimal; f.minimumFractionDigits = min; f.maximumFractionDigits = max; return f
    }
    private static let two = number(2, 2), zero = number(0, 0), shares = number(0, 4), short = number(0, 2), one = number(1, 1)
    private static let dayOut: DateFormatter = { let f = DateFormatter(); f.locale = de; f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = german ? "d. MMM yyyy" : "d MMM yyyy"; return f }()
    private static let monthOut: DateFormatter = { let f = DateFormatter(); f.locale = de; f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "MMM yy"; return f }()
    private static let timeOut: DateFormatter = { let f = DateFormatter(); f.locale = de; f.dateFormat = german ? "d. MMM, HH:mm" : "d MMM, HH:mm"; return f }()

    /** 1.234,56 € in German, €1,234.56 in English. */
    private static func money(_ v: Double, _ f: NumberFormatter) -> String {
        if german { return (f.string(from: NSNumber(value: v)) ?? "0") + " €" }
        return (v < 0 ? "-" : "") + "€" + (f.string(from: NSNumber(value: abs(v))) ?? "0")
    }
    static let unit = german ? " %" : "%"
    static func eur(_ v: Double) -> String { money(abs(v) < 0.005 ? 0 : v, two) }
    private static let fine = number(2, 4)
    /** Prices: below one euro the cents alone say too little, so up to four decimals are kept. */
    static func price(_ v: Double) -> String { v != 0 && abs(v) < 1 ? money(v, fine) : eur(v) }
    /** Decimals an axis needs so that neighbouring labels of this value range differ. */
    static func digits(_ values: [Double]) -> Int {
        guard let lo = values.min(), let hi = values.max() else { return 0 }
        let step = (hi > lo ? hi - lo : Swift.max(abs(hi), 1)) / 4
        return Swift.min(6, Swift.max(0, Int((-log10(step)).rounded(.up))))
    }
    static func axis(_ v: Double, digits: Int) -> String { digits > 0 ? number(digits, digits).string(from: NSNumber(value: v)) ?? "" : axis(v) }
    static func eur0(_ v: Double) -> String { money(v.rounded(), zero) }
    static func signed(_ v: Double) -> String { (v > 0.004 ? "+" : "") + eur(v) }
    static func signed0(_ v: Double) -> String { (v >= 0.5 ? "+" : "") + eur0(v) }
    static func pct(_ v: Double) -> String { (two.string(from: NSNumber(value: v * 100)) ?? "0") + unit }
    static func signedPct(_ v: Double) -> String { (v > 0.00004 ? "+" : "") + pct(v) }
    static func pct1(_ v: Double) -> String { (one.string(from: NSNumber(value: v * 100)) ?? "0") + unit }
    static func count(_ v: Double) -> String { shares.string(from: NSNumber(value: v)) ?? "0" }
    /** Share count for narrow rows: at most two decimals. */
    static func countShort(_ v: Double) -> String { short.string(from: NSNumber(value: v)) ?? "0" }
    static func day(_ d: Date) -> String { dayOut.string(from: d) }
    static func iso(_ d: Date) -> String { DayGrid.parser.string(from: d) }
    static func day(_ iso: String) -> String { DayGrid.parser.date(from: String(iso.prefix(10))).map(day) ?? iso }
    static func month(_ d: Date) -> String { monthOut.string(from: d) }
    static func time(_ ms: Double) -> String { ms > 0 ? timeOut.string(from: Date(timeIntervalSince1970: ms / 1000)) : L("noch nie") }
    /** Compact axis label: 185 Tsd. € */
    static func axis(_ v: Double) -> String {
        abs(v) >= 1_000_000 ? (one.string(from: NSNumber(value: v / 1_000_000)) ?? "") + (german ? " Mio." : "M") : abs(v) >= 10_000 ? (zero.string(from: NSNumber(value: v / 1000)) ?? "") + (german ? " Tsd." : "k") : zero.string(from: NSNumber(value: v)) ?? ""
    }

    static let typeOne = ["stock": L("Aktie"), "etf": "ETF", "fund": L("Fonds"), "derivative": L("Derivat"), "crypto": L("Krypto"), "bond": L("Anleihe"), "other": L("Sonstiges")]
    static let typeMany = ["stock": L("Aktien"), "etf": "ETFs", "fund": L("Fonds"), "derivative": L("Derivate"), "crypto": L("Krypto"), "bond": L("Anleihen"), "other": L("Sonstiges")]
    static let activity = ["buy": L("Kauf"), "sell": L("Verkauf"), "dividend": L("Dividende"), "interest": L("Zinsen"), "transfer_in": L("Einlieferung"), "transfer_out": L("Auslieferung"), "tax": L("Steuern")]
    static let months = german ? ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"] : ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
}

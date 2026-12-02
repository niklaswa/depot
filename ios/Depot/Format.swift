import Foundation

enum Fmt {
    private static let de = Locale(identifier: "de_DE")
    private static func number(_ min: Int, _ max: Int) -> NumberFormatter {
        let f = NumberFormatter(); f.locale = de; f.numberStyle = .decimal; f.minimumFractionDigits = min; f.maximumFractionDigits = max; return f
    }
    private static let two = number(2, 2), zero = number(0, 0), shares = number(0, 4), short = number(0, 2), one = number(1, 1)
    private static let dayOut: DateFormatter = { let f = DateFormatter(); f.locale = de; f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "d. MMM yyyy"; return f }()
    private static let monthOut: DateFormatter = { let f = DateFormatter(); f.locale = de; f.timeZone = TimeZone(identifier: "UTC"); f.dateFormat = "MMM yy"; return f }()
    private static let timeOut: DateFormatter = { let f = DateFormatter(); f.locale = de; f.dateFormat = "d. MMM, HH:mm"; return f }()

    static func eur(_ v: Double) -> String { (two.string(from: NSNumber(value: abs(v) < 0.005 ? 0 : v)) ?? "0,00") + " €" }
    static func eur0(_ v: Double) -> String { (zero.string(from: NSNumber(value: v.rounded())) ?? "0") + " €" }
    static func signed(_ v: Double) -> String { (v > 0.004 ? "+" : "") + eur(v) }
    static func signed0(_ v: Double) -> String { (v >= 0.5 ? "+" : "") + eur0(v) }
    static func pct(_ v: Double) -> String { (two.string(from: NSNumber(value: v * 100)) ?? "0,00") + " %" }
    static func signedPct(_ v: Double) -> String { (v > 0.00004 ? "+" : "") + pct(v) }
    static func pct1(_ v: Double) -> String { (one.string(from: NSNumber(value: v * 100)) ?? "0,0") + " %" }
    static func count(_ v: Double) -> String { shares.string(from: NSNumber(value: v)) ?? "0" }
    /** Share count for narrow rows: at most two decimals. */
    static func countShort(_ v: Double) -> String { short.string(from: NSNumber(value: v)) ?? "0" }
    static func day(_ d: Date) -> String { dayOut.string(from: d) }
    static func day(_ iso: String) -> String { DayGrid.parser.date(from: String(iso.prefix(10))).map(day) ?? iso }
    static func month(_ d: Date) -> String { monthOut.string(from: d) }
    static func time(_ ms: Double) -> String { ms > 0 ? timeOut.string(from: Date(timeIntervalSince1970: ms / 1000)) : "noch nie" }
    /** Compact axis label: 185 Tsd. € */
    static func axis(_ v: Double) -> String {
        abs(v) >= 1_000_000 ? (one.string(from: NSNumber(value: v / 1_000_000)) ?? "") + " Mio." : abs(v) >= 10_000 ? (zero.string(from: NSNumber(value: v / 1000)) ?? "") + " Tsd." : zero.string(from: NSNumber(value: v)) ?? ""
    }

    static let typeOne = ["stock": "Aktie", "etf": "ETF", "fund": "Fonds", "derivative": "Derivat", "crypto": "Krypto", "bond": "Anleihe", "other": "Sonstiges"]
    static let typeMany = ["stock": "Aktien", "etf": "ETFs", "fund": "Fonds", "derivative": "Derivate", "crypto": "Krypto", "bond": "Anleihen", "other": "Sonstiges"]
    static let activity = ["buy": "Kauf", "sell": "Verkauf", "dividend": "Dividende", "interest": "Zinsen", "transfer_in": "Einlieferung", "transfer_out": "Auslieferung", "tax": "Steuern"]
    static let months = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"]
}

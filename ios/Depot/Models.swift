import Foundation

struct Overview: Codable {
    struct User: Codable { var name: String; var owner: Bool }
    struct Stats: Codable {
        var value, invested, gain, netGain, priceGain, realized, dividends, interest, fees, taxes, twr, irr, maxDrawdown: Double
    }
    struct Day: Codable { var gain, pct: Double; var up, down: Int }
    struct Slice: Codable, Identifiable { var key: String; var value: Double; var id: String { key } }
    struct Allocation: Codable { var type, region, sector: [Slice] }
    /** `parts` splits the months by payer, in the order of `Income.split`; one more row than names sums up the others. */
    struct Year: Codable, Identifiable { var year: Int; var gross, net: Double; var months: [Double]; var parts: [[Double]]?; var id: Int { year } }
    struct Payer: Codable, Identifiable { var isin: String?; var name: String; var gross: Double; var id: String { isin ?? name } }
    struct Payment: Codable, Identifiable { var id, type, date: String; var isin: String?; var name: String; var amount, tax: Double }
    struct Income: Codable { var years: [Year]; var split: [String]?; var payers: [Payer]; var recent: [Payment] }
    struct Account: Codable, Identifiable { var uid, bank, name: String; var brand: String?; var balance, at: Double; var consent, expired: Bool?; var id: String { uid } }
    /** Total wealth per day from `start` on: cash, depot value, and what of the depot was paid in. */
    struct History: Codable {
        struct Late: Codable { var name, first: String }
        var start: String
        var cash, depot, paid: [Double]
        var partial: [Late]?
    }
    struct Bank: Codable { var accounts: [Account]; var total: Double; var history: History? }
    struct Closed: Codable, Identifiable { var isin, name, type: String; var realized, dividends: Double; var lastDate: String; var id: String { isin } }

    var user: User
    var today: String
    var pricesAt: Double
    var empty: Bool?
    var start: String?
    var value, invested, twr, gain: [Double]?
    /** Days on which money moved: day index, bought, sold, dividends. */
    var flows: [[Double]]?
    var stats: Stats?
    var day: Day?
    var holdings: [Holding]?
    var closed: [Closed]?
    var allocation: Allocation?
    var income: Income?
    var activities: [Activity]?
    var bank: Bank?
}

struct Holding: Codable, Identifiable, Hashable {
    var isin, name, type: String
    var shares, price, prevPrice, value, cost, avgPrice, unrealized, realized, dividends, weight: Double
    var priced: Bool
    var spark: [Double]
    var id: String { isin }
    var dayPct: Double { prevPrice > 0 ? price / prevPrice - 1 : 0 }
    var dayGain: Double { prevPrice > 0 ? shares * (price - prevPrice) : 0 }
    var gainPct: Double { cost > 0 ? unrealized / cost : 0 }
}

/** The look-through of all funds, computed by the server. */
struct Xray: Codable {
    struct Via: Codable, Hashable { var fund: String; var value: Double }
    struct Position: Codable, Identifiable { var key, name: String; var isin: String?; var direct, total: Double; var rest: Bool; var via: [Via]; var id: String { key } }
    var total, fundValue, namedValue, top10, at: Double
    var count, overlap, complete, funds, matches: Int
    struct Source: Codable, Hashable { var name, isin: String; var value: Double }
    var partial: [String]
    var sources: [Source]?
    var positions: [Position]
    var countries, sectors, currencies: [Overview.Slice]
    /** Countries with their place on the map, and the land mask the globe is drawn from. */
    struct Spot: Codable { var iso, key: String; var lat, lon, value: Double; var from: [Origin] }
    struct Origin: Codable { var name: String; var value: Double }
    struct Globe: Codable { var land: [String]; var spots: [Spot] }
    var globe: Globe?
}

/** The history of every position on a thinned day grid. Event rows are [frame, holding index, amount]. */
struct LapseData: Codable {
    struct Item: Codable { var isin, name, type: String; var values: [Double] }
    var days: [String]
    var value, invested: [Double]
    var holdings: [Item]
    var buys, sells, dividends: [[Double]]
}

struct Activity: Codable, Identifiable, Hashable {
    var id, type, date: String
    var isin: String?
    var name: String
    var shares: Double
    var price: Double?
    var amount, fee, tax: Double
    var realized: Double?
}

/** A purchase that is still held, at today's price. */
struct Lot: Codable, Identifiable, Hashable {
    var id, date, type: String
    var bought, shares, price, cost, value, gain, pct: Double
    var estimated: Bool
}

struct HoldingDetail: Codable {
    var isin, name, type: String
    var wkn, symbol, country, sector, market: String?
    var shares, price, prevPrice, value, cost, avgPrice, unrealized, realized, dividends, fees, taxes, twr: Double
    var priced: Bool
    var start: String
    var prices, shareCount: [Double]
    var activities: [Activity]
    var lots: [Lot]?
}

/** A day grid: day `i` is `start` plus `i` days. */
struct DayGrid {
    let start: Date
    let count: Int
    static let calendar: Calendar = { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone(identifier: "UTC")!; return c }()
    static let parser: DateFormatter = { let f = DateFormatter(); f.calendar = calendar; f.timeZone = calendar.timeZone; f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd"; return f }()

    init(start: String, count: Int) { self.start = Self.parser.date(from: start) ?? .now; self.count = count }
    func date(_ i: Int) -> Date { start.addingTimeInterval(Double(i) * 86400) }
    func index(of date: Date) -> Int { min(max(Int((date.timeIntervalSince(start) / 86400).rounded()), 0), count - 1) }
}

enum ChartRange: String, CaseIterable, Identifiable {
    case w1 = "1W", m1 = "1M", m3 = "3M", m6 = "6M", ytd = "YTD", y1 = "1J", y3 = "3J", max = "Max"
    var id: String { rawValue }
    /** German counts years with J, the other languages get their own letter from the catalog. */
    var label: String { self == .y1 ? L("1J") : self == .y3 ? L("3J") : rawValue }

    /** Index of the last day before the range, `-1` for everything. */
    func anchor(in grid: DayGrid) -> Int {
        let last = grid.date(grid.count - 1), cal = DayGrid.calendar
        let from: Date?
        switch self {
        case .w1: from = cal.date(byAdding: .day, value: -7, to: last)
        case .m1: from = cal.date(byAdding: .month, value: -1, to: last)
        case .m3: from = cal.date(byAdding: .month, value: -3, to: last)
        case .m6: from = cal.date(byAdding: .month, value: -6, to: last)
        case .ytd: from = cal.date(from: DateComponents(year: cal.component(.year, from: last) - 1, month: 12, day: 31))
        case .y1: from = cal.date(byAdding: .year, value: -1, to: last)
        case .y3: from = cal.date(byAdding: .year, value: -3, to: last)
        case .max: from = nil
        }
        guard let from, from > grid.start else { return -1 }
        return grid.index(of: from)
    }
}

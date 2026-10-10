import AppKit
import FastlightCore

/// The promo video's frames (`--snapshot <dir> --typing`, see promo/): each
/// demo query typed one character at a time, so the video can show results
/// updating on every keystroke. Extensions answer through the real host, as
/// in the other snapshots; files are made up and filtered per prefix the way
/// fsearch would, roughly.
extension Snapshot {
    struct Frame {
        var query: String
        var files: [FileItem]
        var selection = 0
        /// Send the scene's `arm` action before this frame.
        var arm = false
    }

    struct TypingScene {
        var name: String
        var frames: [Frame]
        var state: FileSearchState = .ready(fullDiskAccess: true)
        var access = "authorized"
        var arm: (ext: String, name: String, item: String)?
    }

    /// Every prefix of `query` (only the whole of it when `typed` is false),
    /// then a frame per selection in `selections`, then an armed frame.
    static func typed(_ name: String, _ query: String, files: [FileItem] = [], typed: Bool = true,
                      selections: [Int] = [], arm: (ext: String, name: String, item: String)? = nil) -> TypingScene {
        let lengths = typed ? Array(0...query.count) : [query.count]
        var frames = lengths.map { n -> Frame in
            let q = String(query.prefix(n))
            return Frame(query: q, files: q.trimmingCharacters(in: .whitespaces).isEmpty ? [] : files.filter { matches($0, q) })
        }
        for sel in selections {
            var last = frames[frames.count - 1]
            last.selection = sel
            frames.append(last)
        }
        if arm != nil {
            var last = frames[frames.count - 1]
            last.arm = true
            last.selection = 0
            frames.append(last)
        }
        return TypingScene(name: name, frames: frames, arm: arm)
    }

    static var typingScenes: [TypingScene] {
        let byName = Dictionary(uniqueKeysWithValues: scenes.map { ($0.name, $0.files) })
        let home = NSHomeDirectory()
        let day: TimeInterval = 86_400
        func f(_ rel: String, dir: Bool = false, size: UInt64 = 0, ago: TimeInterval) -> FileItem {
            FileItem(path: "\(home)/\(rel)", isDirectory: dir, size: dir ? nil : size, modified: Date().addingTimeInterval(-ago))
        }
        func g(_ rel: String, _ line: Int, _ text: String) -> FileItem {
            FileItem(path: "\(home)/\(rel)", isDirectory: false, line: line, snippet: text)
        }
        let grep = [g("src/site/main.js", 12, "// TODO: preload the next shot")] + (byName["grep"] ?? [])
            + [g("src/fastlight/scripts/dmg.sh", 9, "# TODO: notarize the dmg")]
        let typo = [
            f("src/fsearch/src/main.rs", size: 4_211, ago: 3600 * 5),
            f("src/advent-2025/day07/src/main.rs", size: 2_034, ago: 40 * day),
            f("src/blog/server/src/main.rs", size: 6_870, ago: 12 * day),
            f("Documents/Notes/maintenance.md", size: 1_420, ago: 8 * day),
        ]
        let system = (ext: "com.elboletaire.fastlight.system", name: "arm", item: "restart")
        return [
            typed("term", "term", files: byName["apps"] ?? []),
            typed("invoice", "invoice", files: byName["files"] ?? [], selections: [1, 2]),
            typed("typo", "mian.rs", files: typo),
            typed("filter", "invoice ext:pdf mtime:<30d", files: byName["files"] ?? []),
            typed("grep", "grep:TODO ext:swift", files: grep),
            typed("calc", "1920*1080"),
            typed("convert-units", "10 km in mi"),
            typed("convert-days", "days until dec 25"),
            typed("emoji", ":tada"),
            typed("web-domain", "github.com"),
            typed("web-search", "web swift concurrency"),
            typed("define", "define serendipity"),
            typed("pane-bluetooth", "bluetooth"),
            typed("pane-fda", "full disk access"),
            typed("shortcuts", "sc translate"),
            typed("system-dark", "dark mode"),
            typed("system-restart", "restart", arm: system),
            typed("contacts", "elena", files: [f("Documents/Northwind/Elena - brand deck.key", size: 18_400_000, ago: 4 * day)]),
            typed("contact-keyword", "contact elena"),
            typed("calendar", "cal "),
            typed("reminders", "remind "),
            typed("bc", "bc 2*21"),
            // The same panel in each language (`--language ca --only l10n`).
            typed("l10n-days", "days until dec 25", typed: false),
        ]
    }

    /// Roughly fsearch: every word in the name (forgiving one swapped pair of
    /// letters), `grep:` in the matching line, `ext:` as a prefix of the
    /// extension (so the list narrows while it's typed), `mtime:<Nd` by
    /// date once its unit is typed. Other filters pass.
    private static func matches(_ file: FileItem, _ query: String) -> Bool {
        var words: [String] = []
        var grep = false
        var tokens = query.lowercased().split(separator: " ")
        // A filter half typed ("invoice ex") is no word to match yet.
        if tokens.count > 1, let last = tokens.last, !last.contains(":"), !query.hasSuffix(" "),
           ["ext", "mtime", "grep", "size", "type", "kind"].contains(where: { $0.hasPrefix(last) }) {
            tokens.removeLast()
        }
        for token in tokens {
            let parts = token.split(separator: ":", maxSplits: 1, omittingEmptySubsequences: false)
            guard parts.count == 2 else {
                words.append(String(token))
                continue
            }
            let value = String(parts[1])
            switch parts[0] {
            case "grep":
                grep = true
                guard !value.isEmpty, let line = file.snippet?.lowercased(), line.contains(value) else { return false }
            case "ext":
                guard !file.isDirectory, (file.path as NSString).pathExtension.lowercased().hasPrefix(value) else { return false }
            case "mtime":
                if value.hasPrefix("<"), value.hasSuffix("d"), let days = Double(value.dropFirst().dropLast()),
                   let modified = file.modified, Date().timeIntervalSince(modified) > days * 86_400 { return false }
            default:
                break
            }
        }
        if !grep, file.snippet != nil { return false }
        let name = file.name.lowercased()
        return words.allSatisfy { w in
            if name.contains(w) { return true }
            let c = Array(w)
            return c.indices.dropLast().contains { i in
                var t = c
                t.swapAt(i, i + 1)
                return name.contains(String(t))
            }
        }
    }
}

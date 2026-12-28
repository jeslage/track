import AppKit
import SwiftUI
import TrackKit

struct MenuView: View {
  let store: Store
  /// The form's text and flags (see MenuForm: `@State` can't be used without Xcode).
  let form: MenuForm
  @FocusState private var searchFocused: Bool
  /// Below this many projects the list is short enough to scan, so there is no search field.
  private static let searchThreshold = 6
  /// ⌘1 to ⌘9 pick the first nine rows and ⌘0 the tenth; while nothing is typed those are the most recently tracked.
  private static let shortcuts = 10

  /// The digit for a row: 1 to 9, then 0 for the tenth; nil beyond that.
  private static func shortcutDigit(at index: Int) -> Int? {
    index < shortcuts ? (index + 1) % 10 : nil
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      if store.binaryMissing {
        Label("track not found", systemImage: "exclamationmark.triangle")
          .font(.headline)
        Text("Install it with `bun run install-bin`, or set TRACK_BIN, then reopen this menu.")
          .font(.callout).foregroundStyle(.secondary)
      } else {
        header
        if let prompt = store.idlePrompt { idleQuestion(prompt) }
        if store.syncState == .loginRevoked {
          // Syncing has stopped and nothing else will say so: the CLI's background sync is silent.
          Label(Format.sync(.loginRevoked) ?? "", systemImage: "exclamationmark.triangle.fill")
            .font(.callout).foregroundStyle(.orange)
            .fixedSize(horizontal: false, vertical: true)
        }
        if let message = store.message {
          Text(message.text)
            .font(.callout)
            .foregroundStyle(message.isError ? Color.red : Color.secondary)
            .fixedSize(horizontal: false, vertical: true)
        }
        Divider()
        projectList
      }
      Divider()
      profileLine
      HStack(alignment: .firstTextBaseline) {
        Text("Today \(Format.long(ms: store.snapshot.todayMs))").font(.caption).foregroundStyle(.secondary)
        Spacer(minLength: 8)
        syncLine
      }
      footer
    }
    .padding(14)
    .frame(width: 340)
    .task { await store.refresh() }
  }

  @ViewBuilder private var header: some View {
    if let running = store.snapshot.running {
      VStack(alignment: .leading, spacing: 6) {
        HStack(alignment: .center, spacing: 8) {
          VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 8) {
              KeyChip(key: running.key, hex: running.client?.color, width: KeyChip.width(for: [running.key]))
              Text(running.project).font(.headline).lineLimit(1)
            }
            if let client = running.client {
              Text(client.name).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
          }
          Spacer(minLength: 8)
          TimelineView(.periodic(from: .now, by: 1)) { context in
            Text(Format.clock(ms: Format.elapsedMs(since: running.startedAt, now: context.date)))
              .font(.system(.title, design: .rounded).monospacedDigit())
          }
          if !(running.forgotten || form.askingStopTime) { stopButton }
        }
        if let text = running.description, !text.isEmpty {
          Text(text).font(.callout).foregroundStyle(.secondary)
        }
        let needsStopTime = running.forgotten || form.askingStopTime
        if needsStopTime { stopTimeControls(running) }
      }
    } else {
      VStack(alignment: .leading, spacing: 3) {
        Label("Not tracking", systemImage: "circle").font(.headline)
        Text("Pick a project to start").font(.caption).foregroundStyle(.secondary)
      }
    }
  }

  /// A search-field look on a plain TextField (magnifier, clear button, capsule), so the key handling stays in SwiftUI.
  private var searchField: some View {
    HStack(spacing: 6) {
      Image(systemName: "magnifyingglass").foregroundStyle(.secondary)
      TextField("Search projects (key, name or client)", text: form.binding(\.search))
        .textFieldStyle(.plain)
        .focused($searchFocused)
      if !form.search.isEmpty {
        Button { form.search = "" } label: {
          Image(systemName: "xmark.circle.fill").foregroundStyle(.secondary)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Clear search")
      }
    }
    .padding(.horizontal, 10)
    .padding(.vertical, 6)
    .background(.quaternary.opacity(0.6), in: Capsule())
    .overlay(Capsule().strokeBorder(searchFocused ? Color.accentColor.opacity(0.6) : .clear, lineWidth: 1.5))
  }

  /// A round, icon-only stop button (glass on macOS 26+).
  private var stopButton: some View {
    Button { stop() } label: {
      Image(systemName: "stop.fill").font(.system(size: 16)).frame(width: 20, height: 20)
    }
    .buttonBorderShape(.circle)
    .modifier(GlassButtonStyle())
    .controlSize(.large)
    .help("Stop")
    .accessibilityLabel("Stop timer")
    .disabled(store.busy)
  }

  /// After a long break with the timer running: keep it, end it where the break began, or cut the break out.
  private func idleQuestion(_ prompt: IdlePrompt) -> some View {
    let since = prompt.awaySince.formatted(date: .omitted, time: .shortened)
    let away = Format.long(ms: Int(prompt.duration * 1000))
    return VStack(alignment: .leading, spacing: 6) {
      Label("You were away for \(away)", systemImage: "moon.zzz.fill").font(.callout.weight(.medium))
      Text("No activity since \(since), and the timer kept running.")
        .font(.caption).foregroundStyle(.secondary)
      HStack {
        Button("Keep") { store.keepIdleTime() }
        Spacer()
        Button("Stop at \(since)") { Task { await store.stopAtIdleStart(prompt) } }
        Button("Remove \(away)") { Task { await store.discardIdleTime(prompt) } }
          .keyboardShortcut(.defaultAction)
      }
      .controlSize(.small)
      .disabled(store.busy)
    }
    .padding(8)
    .background(Color.orange.opacity(0.12), in: RoundedRectangle(cornerRadius: 6))
  }

  /// A forgotten timer asks when work really ended before stopping.
  private func stopTimeControls(_ running: RunningTimer) -> some View {
    VStack(alignment: .leading, spacing: 6) {
      Label("Running for a long time. Forgot to stop?", systemImage: "exclamationmark.triangle.fill")
        .font(.callout).foregroundStyle(.orange)
      TextField("When did you stop? e.g. 17:30 (empty = now)", text: form.binding(\.stopTime))
        .textFieldStyle(.roundedBorder)
        .onSubmit { stop() }
      HStack {
        if form.askingStopTime && !running.forgotten { Button("Cancel") { form.askingStopTime = false } }
        Spacer()
        Button("Stop", action: stop).keyboardShortcut(.defaultAction)
      }
    }
    .disabled(store.busy)
  }

  /// Projects to pick from: the one already running is the header, so it isn't offered again.
  private var available: [ProjectInfo] {
    store.projects.filter { $0.key != store.snapshot.running?.key }
  }

  private var projectList: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(store.snapshot.running == nil ? LocalizedStringKey("Start") : LocalizedStringKey("Switch to")).font(.caption).foregroundStyle(.secondary)
      if available.isEmpty {
        Text(store.projects.isEmpty ? LocalizedStringKey("No projects yet. Create one with `track project add`.") : LocalizedStringKey("No other projects."))
          .font(.callout).foregroundStyle(.secondary)
      } else {
        let searchable = available.count > Self.searchThreshold
        let matches = ProjectSearch.filter(available, query: searchable ? form.search : "")
        // While searching, the first match is the one Return picks, unless the arrow keys or the pointer chose another.
        let highlighted = form.hoveredKey ?? (form.search.isEmpty ? nil : matches.first?.key)
        if searchable {
          searchField
            .onSubmit { if let project = target(in: matches) { begin(project) } }
            .onKeyPress(.downArrow) { move(in: matches, by: 1) }
            .onKeyPress(.upArrow) { move(in: matches, by: -1) }
            .onKeyPress(.escape) {
              guard !form.search.isEmpty else { return .ignored }
              form.search = ""
              return .handled
            }
            .onChange(of: form.search) { form.hoveredKey = nil }
            .onChange(of: form.focusTick) { searchFocused = true }
            .onAppear { searchFocused = true }
        }
        if matches.isEmpty {
          Text("No project matches \u{201C}\(form.search)\u{201D}.").font(.callout).foregroundStyle(.secondary)
        } else {
          ScrollViewReader { proxy in
            ScrollView {
              VStack(alignment: .leading, spacing: 2) {
                ForEach(Array(matches.enumerated()), id: \.element.id) { index, project in
                  Button {
                    begin(project)
                  } label: {
                    ProjectRow(
                      project: project, keyWidth: keyWidth, shortcut: Self.shortcutDigit(at: index),
                      hovering: highlighted == project.key, onHover: { form.hover(project.key, $0) })
                  }
                  .buttonStyle(.plain)
                  .background {
                    if let digit = Self.shortcutDigit(at: index) {
                      Button("") { begin(project) }
                        .keyboardShortcut(KeyEquivalent(Character("\(digit)")), modifiers: .command)
                        .opacity(0).allowsHitTesting(false)
                    }
                  }
                  .id(project.key)
                }
              }
            }
            .frame(maxHeight: 220)
            // The rows pad their content by 6 so the hover fill has room; widening the list by the same amount
            // puts the keys and client names back in line with the search field and the dividers.
            .padding(.horizontal, -ProjectRow.inset)
            .onChange(of: highlighted) { if let key = highlighted { proxy.scrollTo(key) } }
          }
        }
      }
    }
    .disabled(store.busy)
  }

  /// What Return picks: the row the arrow keys or pointer chose, else the first match.
  private func target(in matches: [ProjectInfo]) -> ProjectInfo? {
    matches.first { $0.key == form.hoveredKey } ?? matches.first
  }

  /// Arrow keys step through the matches (starting from the first one when nothing is chosen yet).
  private func move(in matches: [ProjectInfo], by step: Int) -> KeyPress.Result {
    guard !matches.isEmpty else { return .ignored }
    let current = matches.firstIndex { $0.key == (form.hoveredKey ?? matches.first?.key) } ?? 0
    form.hoveredKey = matches[min(max(current + step, 0), matches.count - 1)].key
    return .handled
  }

  /// Width of every key chip: the longest key, measured, so `MA-1` and `ACME-12` chips are the same size.
  private var keyWidth: CGFloat {
    KeyChip.width(for: available.map(\.key))
  }

  /// Which profile the CLI is using; nothing for the default one.
  @ViewBuilder private var profileLine: some View {
    if let profile = store.profile {
      Label("Profile \(profile)", systemImage: "person.2").font(.caption).foregroundStyle(.secondary)
    }
  }

  /// The global shortcut, on the right of the sync line.
  /// Changes waiting, or when it last synced. Quiet when sync isn't set up; a revoked login has its own warning above.
  @ViewBuilder private var syncLine: some View {
    let state = store.syncState
    if state != .loginRevoked, let text = Format.sync(state) {
      let waiting: Bool = { if case .pending = state { return true } else { return false } }()
      TimelineView(.periodic(from: .now, by: 30)) { context in
        Label(Format.sync(state, now: context.date) ?? text, systemImage: waiting ? "arrow.up.circle" : "checkmark.icloud")
          .font(.caption)
          .foregroundStyle(waiting ? Color.orange : Color.secondary)
      }
    }
  }

  private var footer: some View {
    HStack(spacing: 0) {
      if let open = form.openDashboard {
        footerButton("Open dashboard", id: "dashboard") { open() }
      } else if let address = ProcessInfo.processInfo.environment["TRACK_DASHBOARD_URL"] ?? store.snapshot.server,
        let url = URL(string: address)
      {
        footerButton("Open dashboard", id: "dashboard") { NSWorkspace.shared.open(url) }
      }
      Spacer()
      footerButton("Settings…", id: "settings") { form.openSettings?() }.keyboardShortcut(",")
      footerButton("Quit", id: "quit") { form.quit?() ?? NSApplication.shared.terminate(nil) }.keyboardShortcut("q")
    }
    // Same trick as the project list: the hover fill needs room, so widen by it to keep the text on the margin.
    .padding(.horizontal, -ProjectRow.inset)
  }

  /// A quiet text button with the project list's grey hover.
  private func footerButton(_ title: LocalizedStringKey, id: String, action: @escaping () -> Void) -> some View {
    Button(action: action) {
      Text(title)
        .font(.callout)
        .foregroundStyle(.primary)
        .padding(.vertical, 3)
        .padding(.horizontal, ProjectRow.inset)
        .background(form.hoveredAction == id ? Color.primary.opacity(0.08) : .clear, in: RoundedRectangle(cornerRadius: 5))
        .contentShape(Rectangle())
    }
    .buttonStyle(.plain)
    .onHover { form.hoverAction(id, $0) }
  }

  private func begin(_ project: ProjectInfo) {
    Task {
      await store.startTimer(project: project.key)
      if store.message?.isError != true {
        form.search = ""
        form.hoveredKey = nil
      }
    }
  }

  private func stop() {
    let at = form.stopTime
    Task {
      await store.stopTimer(at: at)
      if store.message?.isError != true {
        form.stopTime = ""
        form.askingStopTime = false
      }
    }
  }
}

/// Columns: key chip (fixed width) | title (takes the rest) | client (fixed width, right aligned).
private struct ProjectRow: View {
  let project: ProjectInfo
  let keyWidth: CGFloat
  let shortcut: Int?
  let hovering: Bool
  let onHover: (Bool) -> Void

  /// Space between the hover fill's edge and the row's content.
  static let inset: CGFloat = 6

  var body: some View {
    HStack(spacing: 8) {
      KeyChip(key: project.key, hex: project.client?.color, width: keyWidth)
      // The ⌘ hint shows after the title while the row is under the pointer or highlighted, so the layout never moves.
      HStack(spacing: 6) {
        Text(project.name).lineLimit(1)
        if hovering, let shortcut {
          Text("⌘\(shortcut)").font(.caption).foregroundStyle(.tertiary).fixedSize()
        }
        Spacer(minLength: 0)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      Text(project.client?.name ?? "")
        .font(.caption)
        .foregroundStyle(.secondary)
        .lineLimit(1)
        .frame(width: 90, alignment: .trailing)
    }
    .padding(.vertical, 4)
    .padding(.horizontal, Self.inset)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(hovering ? Color.primary.opacity(0.08) : .clear, in: RoundedRectangle(cornerRadius: 5))
    .contentShape(Rectangle())
    .onHover(perform: onHover)
  }
}

/// The project key as a chip tinted with the client's color (grey without one), like the dashboard's `ProjectKey`:
/// background at 15%, text mixed toward the foreground so it reads on light and dark backgrounds.
private struct KeyChip: View {
  static let font = NSFont.systemFont(ofSize: 11, weight: .medium)
  static let padding: CGFloat = 6

  let key: String
  let hex: String?
  let width: CGFloat

  static func width(for keys: [String]) -> CGFloat {
    let widest = keys.map { ($0 as NSString).size(withAttributes: [.font: font]).width }.max() ?? 40
    return ceil(widest) + 2 * padding
  }

  var body: some View {
    let base = hex.flatMap(Format.rgb(hex:)).map { NSColor(red: $0.r, green: $0.g, blue: $0.b, alpha: 1) } ?? .secondaryLabelColor
    // Resolved per appearance, so the mix follows light and dark mode.
    let text = NSColor(name: nil) { _ in base.blended(withFraction: 0.3, of: .labelColor) ?? base }
    Text(key)
      .font(Font(Self.font))
      .lineLimit(1)
      .foregroundStyle(Color(nsColor: text))
      .frame(width: width)
      .padding(.vertical, 3)
      .background(Color(nsColor: base).opacity(0.15), in: RoundedRectangle(cornerRadius: 5))
  }
}

/// The system's glass button on macOS 26 and later, the bordered one before.
private struct GlassButtonStyle: ViewModifier {
  func body(content: Content) -> some View {
    if #available(macOS 26, *) {
      content.buttonStyle(.glass)
    } else {
      content.buttonStyle(.bordered)
    }
  }
}

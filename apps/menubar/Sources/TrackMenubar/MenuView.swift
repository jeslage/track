import AppKit
import SwiftUI
import TrackKit

struct MenuView: View {
  let store: Store
  /// The form's text and flags (see MenuForm: `@State` can't be used without Xcode).
  let form: MenuForm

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
        syncLine
        Spacer(minLength: 8)
        hotkeyHint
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
        HStack(spacing: 8) {
          Image(nsImage: dotImage(hex: running.client?.color, size: 12))
          VStack(alignment: .leading, spacing: 1) {
            Text("\(running.key) \(running.project)").font(.headline)
            if let client = running.client { Text(client.name).font(.caption).foregroundStyle(.secondary) }
          }
          Spacer()
          TimelineView(.periodic(from: .now, by: 1)) { context in
            Text(Format.clock(ms: Format.elapsedMs(since: running.startedAt, now: context.date)))
              .font(.system(.title3, design: .rounded).monospacedDigit())
          }
        }
        if let text = running.description, !text.isEmpty {
          Text(text).font(.callout).foregroundStyle(.secondary)
        }
        let needsStopTime = running.forgotten || form.askingStopTime
        HStack {
          Text("Today \(Format.long(ms: store.snapshot.todayMs))").font(.caption).foregroundStyle(.secondary)
          Spacer()
          if !needsStopTime { Button("Stop") { stop() }.disabled(store.busy) }
        }
        if needsStopTime { stopTimeControls(running) }
      }
    } else {
      VStack(alignment: .leading, spacing: 4) {
        Label("Not tracking", systemImage: "circle").font(.headline)
        Text("Today \(Format.long(ms: store.snapshot.todayMs))").font(.caption).foregroundStyle(.secondary)
      }
    }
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

  private var projectList: some View {
    VStack(alignment: .leading, spacing: 6) {
      Text(store.snapshot.running == nil ? "Start" : "Switch to").font(.caption).foregroundStyle(.secondary)
      TextField("What are you working on? (optional)", text: form.binding(\.description))
        .textFieldStyle(.roundedBorder)
      if store.projects.isEmpty {
        Text("No projects yet. Create one with `track project add`.").font(.callout).foregroundStyle(.secondary)
      } else {
        ScrollView {
          VStack(alignment: .leading, spacing: 2) {
            ForEach(store.projects) { project in
              Button {
                begin(project)
              } label: {
                ProjectRow(
                  project: project, keyWidth: keyWidth, current: project.key == store.snapshot.running?.key,
                  hovering: form.hoveredKey == project.key, onHover: { form.hover(project.key, $0) })
              }
                .buttonStyle(.plain)
            }
          }
        }
        .frame(maxHeight: 220)
      }
    }
    .disabled(store.busy)
  }

  /// Width of the key column: the longest key, so every title starts at the same x (callout monospaced ≈ 8 pt a character).
  private var keyWidth: CGFloat {
    CGFloat(store.projects.map(\.key.count).max() ?? 5) * 8
  }

  /// Which profile the CLI is using; nothing for the default one.
  @ViewBuilder private var profileLine: some View {
    if let profile = store.profile {
      Label("Profile \(profile)", systemImage: "person.2").font(.caption).foregroundStyle(.secondary)
    }
  }

  /// The global shortcut, on the right of the sync line.
  @ViewBuilder private var hotkeyHint: some View {
    if let label = form.hotkeyLabel {
      Text("Open with \(label)").font(.caption).foregroundStyle(.tertiary).lineLimit(1)
    }
  }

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
    HStack {
      if let address = ProcessInfo.processInfo.environment["TRACK_DASHBOARD_URL"] ?? store.snapshot.server,
        let url = URL(string: address)
      {
        Button("Open dashboard") { NSWorkspace.shared.open(url) }
      }
      Spacer()
      Button("Settings…") { form.openSettings?() }.keyboardShortcut(",")
      Button("Quit") { NSApplication.shared.terminate(nil) }.keyboardShortcut("q")
    }
    .buttonStyle(.link)
  }

  private func begin(_ project: ProjectInfo) {
    let text = form.description.trimmingCharacters(in: .whitespacesAndNewlines)
    Task {
      await store.startTimer(project: project.key, description: text)
      if store.message?.isError != true { form.description = "" }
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

/// Columns: dot | key (fixed width) | title (takes the rest) | client (fixed width, right aligned) | check.
private struct ProjectRow: View {
  let project: ProjectInfo
  let keyWidth: CGFloat
  let current: Bool
  let hovering: Bool
  let onHover: (Bool) -> Void

  var body: some View {
    HStack(spacing: 8) {
      Image(nsImage: dotImage(hex: project.client?.color, size: 9))
        .frame(width: 9)
      Text(project.key)
        .font(.callout.monospaced())
        .foregroundStyle(.secondary)
        .lineLimit(1)
        .frame(width: keyWidth, alignment: .leading)
      Text(project.name)
        .lineLimit(1)
        .frame(maxWidth: .infinity, alignment: .leading)
      Text(project.client?.name ?? "")
        .font(.caption)
        .foregroundStyle(.secondary)
        .lineLimit(1)
        .frame(width: 90, alignment: .trailing)
      Image(systemName: "checkmark")
        .foregroundStyle(.secondary)
        .opacity(current ? 1 : 0)
        .frame(width: 12)
    }
    .padding(.vertical, 4)
    .padding(.horizontal, 6)
    .frame(maxWidth: .infinity, alignment: .leading)
    .background(hovering ? Color.primary.opacity(0.08) : .clear, in: RoundedRectangle(cornerRadius: 5))
    .contentShape(Rectangle())
    .onHover(perform: onHover)
  }
}

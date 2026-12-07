import AppKit

// Plain AppKit entry point: an NSStatusItem with a glass panel. SwiftUI's MenuBarExtra didn't update its label or
// react to clicks reliably, and AppKit lets the item be checked from inside the process (see SelfTest.swift).
MainActor.assumeIsolated {
  let app = NSApplication.shared
  let delegate = AppDelegate()
  app.delegate = delegate
  app.setActivationPolicy(.accessory)  // no dock icon, also when run without the app bundle
  app.run()
}

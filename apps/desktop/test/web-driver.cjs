// A plain Chromium window (no preload, so the page is the web app) that follows a script of steps and prints what it saw.
//   TRACK_STEPS='[{"url":"http://localhost:3100/login","wait":"Sign in"},{"js":"...","wait":"Dashboard","shot":"/tmp/a.png"}]'
// Each step: `url` (navigate), `js` (run in the page), `wait` (text that must show up), `shot` (png path). One session, so
// cookies carry from step to step. Prints one JSON line per step: { text, url }. Exits 1 when a wait times out.
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");

app.commandLine.appendSwitch("lang", "en-US");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  const steps = JSON.parse(process.env.TRACK_STEPS ?? "[]");
  const win = new BrowserWindow({ width: 1200, height: 800, show: false });
  win.webContents.on("console-message", (...args) => {
    const [a, b, c] = args;
    const d = a && a.message !== undefined ? a : { level: b, message: c };
    if (String(d.level).match(/error|warn|2|3/)) console.log(`page ${d.level}: ${d.message}`);
  });
  // Uncaught exceptions and console errors, from the devtools protocol (the console-message event differs between Electron versions).
  await win.loadURL("about:blank");
  win.webContents.debugger.attach("1.3");
  win.webContents.debugger.on("message", (_e, method, params) => {
    if (method === "Runtime.exceptionThrown")
      console.log(`page exception: ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
    if (method === "Runtime.consoleAPICalled" && params.type === "error")
      console.log(`page error: ${params.args.map((a) => a.value ?? a.description).join(" ")}`);
    if (method === "Log.entryAdded" && params.entry.level === "error")
      console.log(`page log: ${params.entry.text} ${params.entry.url ?? ""}`);
  });
  await win.webContents.debugger.sendCommand("Runtime.enable");
  await win.webContents.debugger.sendCommand("Log.enable");
  let failed = false;
  for (const step of steps) {
    if (step.url) {
      await win.loadURL(step.url);
    }
    if (step.js) {
      const result = await win.webContents.executeJavaScript(step.js);
      if (result !== undefined) console.log(`js ${JSON.stringify(result)}`);
    }
    let text = "";
    for (let i = 0; i < 80; i++) {
      text = await win.webContents.executeJavaScript("document.body.innerText");
      if (!step.wait || text.includes(step.wait)) break;
      await sleep(250);
    }
    if (step.wait && !text.includes(step.wait)) failed = true;
    await sleep(step.settle ?? 600);
    if (step.shot) fs.writeFileSync(step.shot, (await win.webContents.capturePage()).toPNG());
    console.log(
      `step ${JSON.stringify({ text, url: win.webContents.getURL(), ok: !step.wait || text.includes(step.wait) })}`,
    );
    if (failed) break;
  }
  try {
    win.webContents.debugger.detach();
  } catch {}
  app.exit(failed ? 1 : 0);
});

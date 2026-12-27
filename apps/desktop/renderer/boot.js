// Placeholder until the SPA exists: shows the clients tree and the running timers through the bridge.
const call = async (name, input) => {
  const envelope = await window.track.invoke(name, input);
  if (!envelope.ok) throw new Error(envelope.message);
  return envelope.data;
};
async function show() {
  const [tree, timers] = await Promise.all([call("clients.tree"), call("timers.running")]);
  document.getElementById("out").textContent = JSON.stringify({ tree, timers }, null, 2);
  window.__smoke = { clients: tree.length, running: timers.length };
}
window.track.onChange(show);
show();

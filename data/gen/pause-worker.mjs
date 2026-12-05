// Dev aid: attach to a node inspector port, pause the running JS and print the stack (find a busy loop).
//   node data/gen/pause-worker.mjs 9239
import http from "node:http";
import WebSocket from "ws";

const port = process.argv[2] ?? "9239";
const list = await new Promise((res, rej) => http.get(`http://127.0.0.1:${port}/json/list`, (r) => { let b = ""; r.on("data", (d) => (b += d)); r.on("end", () => res(JSON.parse(b))); }).on("error", rej));
const ws = new WebSocket(list[0].webSocketDebuggerUrl);
const urls = {}; let id = 0; const send = (method, params = {}) => ws.send(JSON.stringify({ id: ++id, method, params }));
ws.on("open", () => { send("Debugger.enable"); send("Debugger.pause"); });
ws.on("message", (m) => {
  const msg = JSON.parse(m);
  if (msg.method === "Debugger.scriptParsed") urls[msg.params.scriptId] = msg.params.url;
  if (msg.method === "Debugger.paused") {
    const fr = msg.params.callFrames; console.log("frames:", fr.length);
    const show = (f) => `${f.functionName || "(anon)"}  ${(urls[f.location.scriptId] || f.url || "?").replace(/^file:\/\/\//, "").split("/").slice(-3).join("/")}:${f.location.lineNumber + 1}`;
    fr.slice(0, 6).forEach((f) => console.log("top ", show(f))); fr.filter((f, i) => i >= 6).map(show).filter((x, i, a) => a.indexOf(x) === i).slice(-25).forEach((x) => console.log("uniq", x));
    send("Debugger.resume"); setTimeout(() => process.exit(0), 300);
  }
});
setTimeout(() => { console.log("no pause event"); process.exit(1); }, 15000);

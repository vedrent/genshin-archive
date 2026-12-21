import express from "express";
import { fileURLToPath } from "node:url";
import { openArchive } from "./database/archive.js";
import { apiRoutes } from "./routes/api.js";
import { pageRoutes } from "./routes/pages.js";

const host = "127.0.0.1";
const portText = process.env.PORT ?? "3000";
const port = Number(portText);
if (!/^\d{1,5}$/.test(portText) || port < 1 || port > 65535) throw new Error("PORT должен быть целым числом от 1 до 65535.");
const expected = new Set([`${host}:${port}`, `localhost:${port}`]);
if (port === 80) {
  expected.add(host);
  expected.add("localhost");
}

const archive = openArchive();
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({
    "Content-Security-Policy": "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer"
  });
  if (!expected.has(req.get("host"))) return res.status(400).type("text").send("Используйте локальный адрес Genshin Archive.");
  next();
});
app.use("/assets", express.static(fileURLToPath(new URL("./public", import.meta.url)), { index: false, redirect: false }));
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.use("/api", apiRoutes(archive));
app.use(pageRoutes(archive));

const server = app.listen(port, host, error => {
  if (error) {
    archive.close();
    console.error(`Не удалось запустить сервер: ${error.message}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Genshin Archive: http://${host}:${port}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.close(() => archive.close()));
}

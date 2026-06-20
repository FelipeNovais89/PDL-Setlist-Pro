import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";

async function startServer() {
  const db = new Database("setlist.db");

  // Initialize database
  db.exec(`
    CREATE TABLE IF NOT EXISTS songs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      artist TEXT,
      content TEXT NOT NULL,
      original_key TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS setlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      date TEXT,
      song_ids TEXT, -- JSON array of song IDs
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.get("/api/songs", (req, res) => {
    const songs = db.prepare("SELECT * FROM songs ORDER BY title ASC").all();
    res.json(songs);
  });

  app.post("/api/songs", (req, res) => {
    const { title, artist, content, original_key } = req.body;
    const result = db.prepare(
      "INSERT INTO songs (title, artist, content, original_key) VALUES (?, ?, ?, ?)"
    ).run(title, artist, content, original_key);
    res.json({ id: result.lastInsertRowid });
  });

  app.put("/api/songs/:id", (req, res) => {
    const { title, artist, content, original_key } = req.body;
    db.prepare(
      "UPDATE songs SET title = ?, artist = ?, content = ?, original_key = ? WHERE id = ?"
    ).run(title, artist, content, original_key, req.params.id);
    res.json({ success: true });
  });

  app.delete("/api/songs/:id", (req, res) => {
    db.prepare("DELETE FROM songs WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  app.get("/api/setlists", (req, res) => {
    const setlists = db.prepare("SELECT * FROM setlists ORDER BY created_at DESC").all();
    res.json(setlists.map((s: any) => ({ ...s, song_ids: JSON.parse(s.song_ids || "[]") })));
  });

  app.post("/api/setlists", (req, res) => {
    const { name, date, song_ids } = req.body;
    const result = db.prepare(
      "INSERT INTO setlists (name, date, song_ids) VALUES (?, ?, ?)"
    ).run(name, date, JSON.stringify(song_ids));
    res.json({ id: result.lastInsertRowid });
  });

  app.put("/api/setlists/:id", (req, res) => {
    const { name, date, song_ids } = req.body;
    db.prepare(
      "UPDATE setlists SET name = ?, date = ?, song_ids = ? WHERE id = ?"
    ).run(name, date, JSON.stringify(song_ids), req.params.id);
    res.json({ success: true });
  });

  app.delete("/api/setlists/:id", (req, res) => {
    db.prepare("DELETE FROM setlists WHERE id = ?").run(req.params.id);
    res.json({ success: true });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*all", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

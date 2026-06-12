const Database = require("better-sqlite3");
const path = require("path");

const DB_PATH = path.join(__dirname, "wordle.db");
const db = new Database(DB_PATH);

db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function initDB() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      email TEXT UNIQUE,
      is_premium INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS user_stats (
      user_id INTEGER PRIMARY KEY,
      played INTEGER DEFAULT 0,
      wins INTEGER DEFAULT 0,
      current_streak INTEGER DEFAULT 0,
      max_streak INTEGER DEFAULT 0,
      distribution TEXT DEFAULT '{"1":0,"2":0,"3":0,"4":0,"5":0,"6":0}',
      last_play_date TEXT,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS word_memory (
      user_id INTEGER NOT NULL,
      word TEXT NOT NULL,
      memory_score REAL DEFAULT 1.0,
      half_life_hours REAL DEFAULT 24,
      last_reviewed DATETIME,
      review_count INTEGER DEFAULT 0,
      best_guess INTEGER,
      PRIMARY KEY (user_id, word),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS daily_word (
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      word TEXT NOT NULL,
      PRIMARY KEY (user_id, date),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token TEXT UNIQUE NOT NULL,
      expires_at DATETIME NOT NULL,
      used INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS daily_plays (
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      play_count INTEGER DEFAULT 0,
      PRIMARY KEY (user_id, date),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  try { db.exec("ALTER TABLE users ADD COLUMN email TEXT"); } catch {}
  try { db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL"); } catch {}
  try { db.exec("ALTER TABLE users ADD COLUMN is_premium INTEGER DEFAULT 0"); } catch {}

  const createUser = db.prepare(`
    INSERT OR IGNORE INTO users (username, password_hash) VALUES (?, ?)
  `);
  const bcrypt = require("bcryptjs");
  createUser.run("demo", bcrypt.hashSync("demo123", 10));
}

function createUser(username, passwordHash, email = null) {
  const stmt = db.prepare(
    "INSERT INTO users (username, password_hash, email) VALUES (?, ?, ?)"
  );
  const result = stmt.run(username, passwordHash, email);
  db.prepare(
    "INSERT INTO user_stats (user_id) VALUES (?)"
  ).run(result.lastInsertRowid);
  return { id: Number(result.lastInsertRowid), username, email };
}

function getUserByUsername(username) {
  return db.prepare("SELECT * FROM users WHERE username = ?").get(username);
}

function getUserById(id) {
  return db.prepare("SELECT id, username, email, created_at FROM users WHERE id = ?").get(id);
}

function getStats(userId) {
  let stats = db
    .prepare("SELECT * FROM user_stats WHERE user_id = ?")
    .get(userId);
  if (!stats) {
    db.prepare("INSERT INTO user_stats (user_id) VALUES (?)").run(userId);
    stats = {
      user_id: userId,
      played: 0,
      wins: 0,
      current_streak: 0,
      max_streak: 0,
      distribution: '{"1":0,"2":0,"3":0,"4":0,"5":0,"6":0}',
      last_play_date: null,
      updated_at: new Date().toISOString()
    };
  }
  return formatStats(stats);
}

function updateStats(userId, played, wins, currentStreak, maxStreak, distribution) {
  db.prepare(`
    UPDATE user_stats
    SET played = ?, wins = ?, current_streak = ?, max_streak = ?,
        distribution = ?, last_play_date = ?, updated_at = CURRENT_TIMESTAMP
    WHERE user_id = ?
  `).run(played, wins, currentStreak, maxStreak, JSON.stringify(distribution), new Date().toISOString().slice(0, 10), userId);
  return getStats(userId);
}

function mergeStats(userId, localStats) {
  const current = getStats(userId);
  const dist = typeof current.distribution === "string"
    ? JSON.parse(current.distribution)
    : (current.distribution || {});
  if (localStats.distribution) {
    for (let i = 1; i <= 6; i++) {
      dist[i] = (dist[i] || 0) + (localStats.distribution[i] || 0);
    }
  }
  const newStats = {
    played: current.played + (localStats.played || 0),
    wins: current.wins + (localStats.wins || 0),
    currentStreak: Math.max(current.current_streak, localStats.currentStreak || 0),
    maxStreak: Math.max(current.max_streak, localStats.maxStreak || 0),
    distribution: dist
  };
  return updateStats(userId, newStats.played, newStats.wins, newStats.currentStreak, newStats.maxStreak, newStats.distribution);
}

function getLeaderboard(limit = 20) {
  const rows = db.prepare(`
    SELECT u.username, s.played, s.wins, s.max_streak
    FROM user_stats s JOIN users u ON s.user_id = u.id
    ORDER BY s.wins DESC, s.played ASC
    LIMIT ?
  `).all(limit);

  return rows.map((r) => ({
    username: r.username,
    played: r.played,
    wins: r.wins,
    maxStreak: r.max_streak,
    winPct: r.played > 0 ? Math.round((r.wins / r.played) * 100) : 0
  }));
}

function formatStats(stats) {
  return {
    played: stats.played,
    wins: stats.wins,
    currentStreak: stats.current_streak,
    maxStreak: stats.max_streak,
    distribution: typeof stats.distribution === "string"
      ? JSON.parse(stats.distribution)
      : stats.distribution
  };
}

// ─── Word Memory (SRS) ──────────────────────────────────────────────────────

function upsertWordMemory(userId, word, memoryScore, halfLifeHours) {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO word_memory (user_id, word, memory_score, half_life_hours, last_reviewed, review_count, best_guess)
    VALUES (?, ?, ?, ?, ?, 1, NULL)
    ON CONFLICT(user_id, word) DO UPDATE SET
      memory_score = excluded.memory_score,
      half_life_hours = excluded.half_life_hours,
      last_reviewed = excluded.last_reviewed,
      review_count = word_memory.review_count + 1
  `).run(userId, word, memoryScore, halfLifeHours, now);
}

function updateWordFeedback(userId, word, guessCount, won) {
  const now = new Date().toISOString();
  if (!won) {
    db.prepare(`
      INSERT INTO word_memory (user_id, word, memory_score, half_life_hours, last_reviewed, review_count, best_guess)
      VALUES (?, ?, 0.5, 4, ?, 1, NULL)
      ON CONFLICT(user_id, word) DO UPDATE SET
        memory_score = 0.5,
        half_life_hours = 4,
        last_reviewed = excluded.last_reviewed,
        review_count = word_memory.review_count + 1
    `).run(userId, word, now);
  } else {
    const row = db.prepare("SELECT half_life_hours, best_guess FROM word_memory WHERE user_id = ? AND word = ?").get(userId, word);
    const oldH = row ? row.half_life_hours : 24;
    const oldBest = row ? row.best_guess : null;
    const multiplier = { 1: 4.0, 2: 2.5, 3: 1.5, 4: 1.0, 5: 0.7, 6: 0.5 }[guessCount] || 1.0;
    const newH = Math.round(oldH * multiplier);
    const newBest = oldBest === null ? guessCount : Math.min(oldBest, guessCount);
    db.prepare(`
      INSERT INTO word_memory (user_id, word, memory_score, half_life_hours, last_reviewed, review_count, best_guess)
      VALUES (?, ?, 1.0, ?, ?, 1, ?)
      ON CONFLICT(user_id, word) DO UPDATE SET
        memory_score = 1.0,
        half_life_hours = excluded.half_life_hours,
        last_reviewed = excluded.last_reviewed,
        review_count = word_memory.review_count + 1,
        best_guess = excluded.best_guess
    `).run(userId, word, newH, now, newBest);
  }
}

function getReviewCandidates(userId, wordPool, count) {
  const rows = db.prepare(
    "SELECT word, memory_score, half_life_hours, last_reviewed FROM word_memory WHERE user_id = ?"
  ).all(userId);

  if (rows.length === 0) return null;

  const now = new Date();
  const scored = rows.map(r => {
    const t = (now - new Date(r.last_reviewed + "Z")) / (1000 * 3600);
    const current = r.memory_score * Math.pow(2, -t / r.half_life_hours);
    return { word: r.word, current };
  });

  scored.sort((a, b) => a.current - b.current);
  return scored.slice(0, count).map(s => s.word);
}

function getNewWordCandidates(userId, wordPool) {
  const seen = new Set(
    db.prepare("SELECT word FROM word_memory WHERE user_id = ?").all(userId).map(r => r.word)
  );
  const unseen = wordPool.filter(w => !seen.has(w));
  return unseen;
}

function getAllWordMemory(userId) {
  return db.prepare(
    "SELECT word, memory_score, half_life_hours, last_reviewed, review_count, best_guess FROM word_memory WHERE user_id = ?"
  ).all(userId);
}

function getDailyWordForUser(userId, date) {
  const row = db.prepare("SELECT word FROM daily_word WHERE user_id = ? AND date = ?").get(userId, date);
  return row ? row.word : null;
}

function setDailyWordForUser(userId, date, word) {
  db.prepare("INSERT OR REPLACE INTO daily_word (user_id, date, word) VALUES (?, ?, ?)").run(userId, date, word);
}

function getUserByEmail(email) {
  return db.prepare("SELECT * FROM users WHERE email = ?").get(email);
}

function createResetToken(userId, token, expiresAt) {
  db.prepare("INSERT INTO password_resets (user_id, token, expires_at) VALUES (?, ?, ?)").run(userId, token, expiresAt);
}

function getResetByToken(token) {
  return db.prepare("SELECT * FROM password_resets WHERE token = ? AND used = 0").get(token);
}

function markResetUsed(token) {
  db.prepare("UPDATE password_resets SET used = 1 WHERE token = ?").run(token);
}

function updatePassword(userId, passwordHash) {
  db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(passwordHash, userId);
}

function setPremium(userId) {
  db.prepare("UPDATE users SET is_premium = 1 WHERE id = ?").run(userId);
}

function getPremiumStatus(userId) {
  const row = db.prepare("SELECT is_premium FROM users WHERE id = ?").get(userId);
  return row ? row.is_premium === 1 : false;
}

function getDailyPlayCount(userId, date) {
  const row = db.prepare("SELECT play_count FROM daily_plays WHERE user_id = ? AND date = ?").get(userId, date);
  return row ? row.play_count : 0;
}

function incrementDailyPlayCount(userId, date) {
  db.prepare(`
    INSERT INTO daily_plays (user_id, date, play_count) VALUES (?, ?, 1)
    ON CONFLICT(user_id, date) DO UPDATE SET play_count = play_count + 1
  `).run(userId, date);
}

module.exports = {
  initDB,
  createUser,
  getUserByUsername,
  getUserById,
  getUserByEmail,
  getStats,
  updateStats,
  mergeStats,
  getLeaderboard,
  upsertWordMemory,
  updateWordFeedback,
  getReviewCandidates,
  getNewWordCandidates,
  getAllWordMemory,
  getDailyWordForUser,
  setDailyWordForUser,
  createResetToken,
  getResetByToken,
  markResetUsed,
  updatePassword,
  setPremium,
  getPremiumStatus,
  getDailyPlayCount,
  incrementDailyPlayCount
};

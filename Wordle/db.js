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

    CREATE TABLE IF NOT EXISTS vocab_books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      is_default INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, name),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS vocab_book_words (
      book_id INTEGER NOT NULL,
      word_en TEXT NOT NULL,
      word_zh TEXT NOT NULL,
      sort_order INTEGER DEFAULT 0,
      PRIMARY KEY (book_id, word_en),
      FOREIGN KEY (book_id) REFERENCES vocab_books(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS vocab_progress (
      user_id INTEGER NOT NULL,
      word_en TEXT NOT NULL,
      word_zh TEXT NOT NULL,
      mode TEXT NOT NULL,
      associations TEXT,
      emoji TEXT,
      total_reviews INTEGER DEFAULT 0,
      correct_reviews INTEGER DEFAULT 0,
      wrong_reviews INTEGER DEFAULT 0,
      last_reviewed TEXT,
      PRIMARY KEY (user_id, word_en, mode),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS check_ins (
      user_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      sessions INTEGER DEFAULT 0,
      PRIMARY KEY (user_id, date),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS detective_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      mode TEXT NOT NULL,
      score INTEGER DEFAULT 0,
      correct INTEGER DEFAULT 0,
      total INTEGER DEFAULT 0,
      stars INTEGER DEFAULT 0,
      combo INTEGER DEFAULT 0,
      played_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS detective_stats (
      user_id INTEGER PRIMARY KEY,
      total_cases INTEGER DEFAULT 0,
      total_score INTEGER DEFAULT 0,
      total_stars INTEGER DEFAULT 0,
      best_combo INTEGER DEFAULT 0,
      current_combo INTEGER DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS word_bank (
      user_id INTEGER NOT NULL,
      word_en TEXT NOT NULL,
      word_zh TEXT,
      modes TEXT NOT NULL DEFAULT '[]',
      test_count INTEGER DEFAULT 1,
      last_tested DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, word_en),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);

  try { db.exec("ALTER TABLE users ADD COLUMN email TEXT"); } catch {}
  try { db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL"); } catch {}
  try { db.exec("ALTER TABLE users ADD COLUMN is_premium INTEGER DEFAULT 0"); } catch {}
  try { db.exec("ALTER TABLE user_stats ADD COLUMN selected_book_id INTEGER"); } catch {}

  const dailyCols = db.prepare("PRAGMA table_info(daily_word)").all();
  if (!dailyCols.some((c) => c.name === "book_id")) {
    db.exec(`
      CREATE TABLE daily_word_new (
        user_id INTEGER NOT NULL,
        date TEXT NOT NULL,
        book_id INTEGER NOT NULL DEFAULT 0,
        word TEXT NOT NULL,
        PRIMARY KEY (user_id, date, book_id),
        FOREIGN KEY (user_id) REFERENCES users(id)
      );
      INSERT INTO daily_word_new (user_id, date, book_id, word)
        SELECT user_id, date, 0, word FROM daily_word;
      DROP TABLE daily_word;
      ALTER TABLE daily_word_new RENAME TO daily_word;
    `);
  }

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

function getDailyWordForUser(userId, date, bookId) {
  const row = db.prepare("SELECT word FROM daily_word WHERE user_id = ? AND date = ? AND book_id = ?").get(userId, date, bookId);
  return row ? row.word : null;
}

function setDailyWordForUser(userId, date, bookId, word) {
  db.prepare("INSERT OR REPLACE INTO daily_word (user_id, date, book_id, word) VALUES (?, ?, ?, ?)").run(userId, date, bookId, word);
}

function getSelectedBookId(userId) {
  const row = db.prepare("SELECT selected_book_id FROM user_stats WHERE user_id = ?").get(userId);
  return row && row.selected_book_id ? Number(row.selected_book_id) : null;
}

function setSelectedBookId(userId, bookId) {
  db.prepare("UPDATE user_stats SET selected_book_id = ? WHERE user_id = ?").run(bookId, userId);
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

// ─── Vocab Books (Alice Mode) ────────────────────────────────────────────────

function initDefaultBook(userId) {
  const existing = db.prepare("SELECT id FROM vocab_books WHERE user_id = ? AND is_default = 1").get(userId);
  if (existing) return Number(existing.id);
  const result = db.prepare("INSERT INTO vocab_books (user_id, name, is_default) VALUES (?, ?, 1)").run(userId, "我的词汇");
  const bookId = Number(result.lastInsertRowid);
  const pref = db.prepare("SELECT selected_book_id FROM user_stats WHERE user_id = ?").get(userId);
  if (!pref || !pref.selected_book_id) {
    db.prepare("UPDATE user_stats SET selected_book_id = ? WHERE user_id = ?").run(bookId, userId);
  }
  return bookId;
}

function getBooks(userId) {
  const books = db.prepare("SELECT * FROM vocab_books WHERE user_id = ? ORDER BY is_default DESC, created_at").all(userId);
  return books.map(b => {
    const count = db.prepare("SELECT COUNT(*) as cnt FROM vocab_book_words WHERE book_id = ?").get(b.id);
    return { ...b, id: Number(b.id), wordCount: count.cnt };
  });
}

function getBookByIdAndUser(bookId, userId) {
  const book = db.prepare("SELECT * FROM vocab_books WHERE id = ? AND user_id = ?").get(Number(bookId), userId);
  if (!book) return null;
  const count = db.prepare("SELECT COUNT(*) as cnt FROM vocab_book_words WHERE book_id = ?").get(book.id);
  return { ...book, id: Number(book.id), wordCount: count.cnt };
}

function getBookWords(bookId) {
  return db.prepare("SELECT word_en, word_zh FROM vocab_book_words WHERE book_id = ? ORDER BY sort_order").all(bookId);
}

function createBook(userId, name) {
  const stmt = db.prepare("INSERT INTO vocab_books (user_id, name) VALUES (?, ?)");
  const result = stmt.run(userId, name);
  return { id: Number(result.lastInsertRowid), name, is_default: 0 };
}

function deleteBook(bookId, userId) {
  const book = db.prepare("SELECT * FROM vocab_books WHERE id = ? AND user_id = ?").get(bookId, userId);
  if (!book || book.is_default) return false;
  db.prepare("DELETE FROM vocab_books WHERE id = ? AND user_id = ?").run(bookId, userId);
  return true;
}

function addWordToBook(bookId, wordEn, wordZh) {
  const en = wordEn.toLowerCase().trim();
  const zh = wordZh.trim();
  const maxOrder = db.prepare("SELECT COALESCE(MAX(sort_order), 0) as max_order FROM vocab_book_words WHERE book_id = ?").get(bookId);
  db.prepare("INSERT OR IGNORE INTO vocab_book_words (book_id, word_en, word_zh, sort_order) VALUES (?, ?, ?, ?)").run(bookId, en, zh, maxOrder.max_order + 1);
}

function removeWordFromBook(bookId, wordEn) {
  const result = db.prepare("DELETE FROM vocab_book_words WHERE book_id = ? AND word_en = ?").run(bookId, wordEn);
  return result.changes > 0;
}

function getBookWordCount(bookId) {
  const result = db.prepare("SELECT COUNT(*) as cnt FROM vocab_book_words WHERE book_id = ?").get(bookId);
  return result.cnt;
}

// ─── Vocab Progress (Alice Mode) ─────────────────────────────────────────────

function getVocabProgress(userId, mode) {
  return db.prepare("SELECT * FROM vocab_progress WHERE user_id = ? AND mode = ?").all(userId, mode);
}

function upsertVocabProgress(userId, wordEn, wordZh, mode, associations, emoji) {
  db.prepare(`
    INSERT INTO vocab_progress (user_id, word_en, word_zh, mode, associations, emoji, last_reviewed)
    VALUES (?, ?, ?, ?, ?, ?, date('now'))
    ON CONFLICT(user_id, word_en, mode) DO UPDATE SET
      associations = excluded.associations,
      emoji = excluded.emoji,
      last_reviewed = date('now')
  `).run(userId, wordEn, wordZh, mode, associations, emoji);
}

function updateVocabReview(userId, wordEn, mode, correct) {
  if (correct) {
    db.prepare(`
      UPDATE vocab_progress SET total_reviews = total_reviews + 1, correct_reviews = correct_reviews + 1, last_reviewed = date('now')
      WHERE user_id = ? AND word_en = ? AND mode = ?
    `).run(userId, wordEn, mode);
  } else {
    db.prepare(`
      UPDATE vocab_progress SET total_reviews = total_reviews + 1, wrong_reviews = wrong_reviews + 1, last_reviewed = date('now')
      WHERE user_id = ? AND word_en = ? AND mode = ?
    `).run(userId, wordEn, mode);
  }
}

// ─── Check-ins (Alice Mode) ──────────────────────────────────────────────────

function checkIn(userId, date) {
  db.prepare(`
    INSERT INTO check_ins (user_id, date, sessions) VALUES (?, ?, 1)
    ON CONFLICT(user_id, date) DO UPDATE SET sessions = sessions + 1
  `).run(userId, date);
}

function getCheckIns(userId) {
  return db.prepare("SELECT date, sessions FROM check_ins WHERE user_id = ? ORDER BY date").all(userId);
}

// ─── Detective Mode (Sean Mode) ──────────────────────────────────────────────

function getDetectiveStats(userId) {
  let stats = db.prepare("SELECT * FROM detective_stats WHERE user_id = ?").get(userId);
  if (!stats) {
    db.prepare("INSERT INTO detective_stats (user_id) VALUES (?)").run(userId);
    stats = { user_id: userId, total_cases: 0, total_score: 0, total_stars: 0, best_combo: 0, current_combo: 0 };
  }
  return stats;
}

function updateDetectiveStats(userId, session) {
  const current = getDetectiveStats(userId);
  db.prepare(`
    UPDATE detective_stats SET
      total_cases = total_cases + ?,
      total_score = total_score + ?,
      total_stars = total_stars + ?,
      best_combo = MAX(best_combo, ?),
      current_combo = ?
    WHERE user_id = ?
  `).run(session.total, session.score, session.stars, session.combo, session.combo, userId);
}

function addDetectiveSession(userId, session) {
  db.prepare(`
    INSERT INTO detective_sessions (user_id, mode, score, correct, total, stars, combo)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(userId, session.mode, session.score, session.correct, session.total, session.stars, session.combo);
}

function getDetectiveHistory(userId, limit) {
  return db.prepare("SELECT * FROM detective_sessions WHERE user_id = ? ORDER BY played_at DESC LIMIT ?").all(userId, limit || 10);
}

// ─── Word Bank ─────────────────────────────────────────────────────────────

function recordWordBank(userId, wordEn, wordZh, mode) {
  const word = wordEn.toLowerCase().trim();
  if (!word || !mode) return;
  const existing = db.prepare("SELECT modes, word_zh FROM word_bank WHERE user_id = ? AND word_en = ?").get(userId, word);
  if (existing) {
    const modes = JSON.parse(existing.modes);
    if (!modes.includes(mode)) modes.push(mode);
    const zh = wordZh || existing.word_zh || null;
    db.prepare(`
      UPDATE word_bank SET modes = ?, test_count = test_count + 1, last_tested = datetime('now'), word_zh = COALESCE(?, word_zh)
      WHERE user_id = ? AND word_en = ?
    `).run(JSON.stringify(modes), zh, userId, word);
  } else {
    db.prepare(`
      INSERT INTO word_bank (user_id, word_en, word_zh, modes, test_count, last_tested)
      VALUES (?, ?, ?, ?, 1, datetime('now'))
    `).run(userId, word, wordZh || null, JSON.stringify([mode]));
  }
}

function syncWordBankFromLegacy(userId) {
  const vocabRows = db.prepare(`
    SELECT word_en, MAX(word_zh) as word_zh, GROUP_CONCAT(DISTINCT mode) as modes,
           SUM(total_reviews) as test_count, MAX(last_reviewed) as last_tested
    FROM vocab_progress WHERE user_id = ? GROUP BY word_en
  `).all(userId);

  for (const row of vocabRows) {
    const word = row.word_en.toLowerCase();
    const exists = db.prepare("SELECT 1 FROM word_bank WHERE user_id = ? AND word_en = ?").get(userId, word);
    if (exists) continue;
    const modes = row.modes.split(",");
    db.prepare(`
      INSERT INTO word_bank (user_id, word_en, word_zh, modes, test_count, last_tested)
      VALUES (?, ?, ?, ?, ?, COALESCE(?, datetime('now')))
    `).run(userId, word, row.word_zh, JSON.stringify(modes), row.test_count || 1, row.last_tested);
  }

  const memoryRows = db.prepare("SELECT word FROM word_memory WHERE user_id = ?").all(userId);
  for (const row of memoryRows) {
    const word = row.word.toLowerCase();
    const existing = db.prepare("SELECT modes FROM word_bank WHERE user_id = ? AND word_en = ?").get(userId, word);
    if (existing) {
      const modes = JSON.parse(existing.modes);
      if (!modes.includes("wordle")) {
        modes.push("wordle");
        db.prepare("UPDATE word_bank SET modes = ? WHERE user_id = ? AND word_en = ?").run(JSON.stringify(modes), userId, word);
      }
      continue;
    }
    db.prepare(`
      INSERT INTO word_bank (user_id, word_en, word_zh, modes, test_count, last_tested)
      VALUES (?, ?, NULL, ?, 1, datetime('now'))
    `).run(userId, word, JSON.stringify(["wordle"]));
  }
}

function getWordBank(userId) {
  syncWordBankFromLegacy(userId);
  return db.prepare(
    "SELECT word_en, word_zh, modes, test_count, last_tested FROM word_bank WHERE user_id = ? ORDER BY last_tested DESC"
  ).all(userId).map(r => ({ ...r, modes: JSON.parse(r.modes) }));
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
  getSelectedBookId,
  setSelectedBookId,
  createResetToken,
  getResetByToken,
  markResetUsed,
  updatePassword,
  setPremium,
  getPremiumStatus,
  getDailyPlayCount,
  incrementDailyPlayCount,
  initDefaultBook,
  getBooks,
  getBookByIdAndUser,
  getBookWords,
  createBook,
  deleteBook,
  addWordToBook,
  removeWordFromBook,
  getBookWordCount,
  getVocabProgress,
  upsertVocabProgress,
  updateVocabReview,
  checkIn,
  getCheckIns,
  getDetectiveStats,
  updateDetectiveStats,
  addDetectiveSession,
  getDetectiveHistory,
  recordWordBank,
  getWordBank
};

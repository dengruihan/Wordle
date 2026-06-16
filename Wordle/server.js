require("dotenv").config();
const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const path = require("path");
const crypto = require("crypto");
const db = require("./db");
const { sendResetEmail } = require("./mailer");

const app = express();
const PORT = process.env.PORT || 3000;
// 更新代码后请重启：cd Wordle && npm start
const JWT_SECRET = process.env.JWT_SECRET || "wordle-secret-key-change-in-production";

db.initDB();

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..')));

// ─── Vocab book Wordle pool ───────────────────────────────────────────────────

function filterWordlePool(words) {
  return words
    .map((w) => (typeof w === "string" ? w : w.word_en).toLowerCase().trim())
    .filter((w) => w.length === 5 && /^[a-z]+$/.test(w));
}

function getBookWordlePool(userId, bookId) {
  if (!bookId) return [];
  const book = db.getBookByIdAndUser(bookId, userId);
  if (!book) return [];
  return filterWordlePool(db.getBookWords(bookId));
}

function resolveBookId(req) {
  const raw = req.query?.bookId ?? req.body?.bookId;
  if (raw !== undefined && raw !== null && raw !== "") {
    const id = parseInt(raw, 10);
    if (Number.isFinite(id)) return id;
  }
  if (req.userId) {
    const pref = db.getSelectedBookId(req.userId);
    if (pref) return pref;
    return db.initDefaultBook(req.userId);
  }
  return null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getToday() {
  return new Date().toISOString().slice(0, 10);
}

function hashCode(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash + char) | 0;
  }
  return hash < 0 ? -hash : hash;
}

function getDailyWord(wordPool) {
  if (!wordPool || wordPool.length === 0) return null;
  const date = getToday();
  return wordPool[hashCode(date) % wordPool.length];
}

function selectDailyWord(userId, bookId, wordPool) {
  const today = getToday();

  const cached = db.getDailyWordForUser(userId, today, bookId);
  if (cached) return cached;

  if (!wordPool || wordPool.length === 0) return null;

  const seedBase = hashCode(userId + ":" + today + ":" + bookId);
  const reviewCandidates = db.getReviewCandidates(userId, wordPool, 5);
  const newCandidates = db.getNewWordCandidates(userId, wordPool);
  const canPickNew = seedBase % 2 === 0;

  let word;
  if (!reviewCandidates) {
    if (newCandidates.length === 0) word = getDailyWord(wordPool);
    else word = newCandidates[hashCode(userId + today + "n") % newCandidates.length];
  } else if (canPickNew && newCandidates.length > 0) {
    word = newCandidates[hashCode(userId + today + "n") % newCandidates.length];
  } else {
    word = reviewCandidates[hashCode(userId + today + "r") % reviewCandidates.length];
  }

  db.setDailyWordForUser(userId, today, bookId, word);
  return word;
}

function evaluateGuess(guess, solution) {
  const result = Array(5).fill("absent");
  const solArr = solution.split("");
  const guessArr = guess.split("");
  const used = Array(5).fill(false);

  for (let i = 0; i < 5; i++) {
    if (guessArr[i] === solArr[i]) {
      result[i] = "correct";
      used[i] = true;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (result[i] === "correct") continue;
    for (let j = 0; j < 5; j++) {
      if (!used[j] && guessArr[i] === solArr[j]) {
        result[i] = "present";
        used[j] = true;
        break;
      }
    }
  }
  return result;
}

// ─── Auth Middleware ──────────────────────────────────────────────────────────

function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "No token provided" });
  }
  try {
    const token = header.split(" ")[1];
    const decoded = jwt.verify(token, JWT_SECRET);
    req.userId = decoded.id;
    req.username = decoded.username;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid token" });
  }
}

function optionalAuth(req, res, next) {
  const header = req.headers.authorization;
  if (header && header.startsWith("Bearer ")) {
    try {
      const token = header.split(" ")[1];
      const decoded = jwt.verify(token, JWT_SECRET);
      req.userId = decoded.id;
      req.username = decoded.username;
    } catch { /* ignore */ }
  }
  next();
}

// ─── API Routes ───────────────────────────────────────────────────────────────

// Get today's info (with personalized word for authenticated users)
app.get("/api/today", optionalAuth, (req, res) => {
  const today = getToday();
  if (!req.userId) {
    return res.status(401).json({ error: "Login required" });
  }
  const bookId = resolveBookId(req);
  const wordPool = getBookWordlePool(req.userId, bookId);
  if (wordPool.length === 0) {
    return res.json({ date: today, error: "no_wordle_words" });
  }
  const word = selectDailyWord(req.userId, bookId, wordPool);
  res.json({ date: today, word, bookId });
});

// Submit a guess
app.post("/api/guess", optionalAuth, (req, res) => {
  const { guess } = req.body;
  if (!guess || typeof guess !== "string" || guess.length !== 5) {
    return res.status(400).json({ error: "Invalid guess format" });
  }

  if (!req.userId) {
    return res.status(401).json({ error: "Login required" });
  }

  const bookId = resolveBookId(req);
  const wordPool = getBookWordlePool(req.userId, bookId);
  const validSet = new Set(wordPool);
  const lower = guess.toLowerCase();
  if (!validSet.has(lower)) {
    return res.json({ valid: false, evaluation: null });
  }

  const solution = selectDailyWord(req.userId, bookId, wordPool);
  if (!solution) {
    return res.json({ error: "no_wordle_words" });
  }
  const evaluation = evaluateGuess(lower, solution);
  const won = lower === solution;

  return res.json({
    valid: true,
    evaluation,
    won,
    solution: won ? solution : undefined
  });
});

// Get solution (only for completed games)
app.post("/api/solution", optionalAuth, (req, res) => {
  const { date } = req.body;
  if (date !== getToday()) {
    return res.status(400).json({ error: "Can only get solution for today" });
  }
  if (!req.userId) {
    return res.status(401).json({ error: "Login required" });
  }
  const bookId = resolveBookId(req);
  const wordPool = getBookWordlePool(req.userId, bookId);
  if (wordPool.length === 0) {
    return res.json({ error: "no_wordle_words" });
  }
  const solution = selectDailyWord(req.userId, bookId, wordPool);
  res.json({ solution });
});

// Word feedback (SRS update)
app.post("/api/word/feedback", optionalAuth, (req, res) => {
  const { word, guessCount, won } = req.body;
  if (!word || !guessCount || won === undefined) {
    return res.status(400).json({ error: "word, guessCount, won required" });
  }
  if (req.userId) {
    db.updateWordFeedback(req.userId, word, guessCount, won);
    db.recordWordBank(req.userId, word, null, "wordle");
  }
  return res.json({ ok: true });
});

// Get next word (feedback + select next)
app.post("/api/word/next", optionalAuth, (req, res) => {
  if (!req.userId) {
    return res.status(401).json({ error: "Login required" });
  }

  const bookId = resolveBookId(req);
  const wordPool = getBookWordlePool(req.userId, bookId);
  if (wordPool.length === 0) {
    return res.json({ error: "no_wordle_words" });
  }

  const { word } = req.body;
  const seedBase = hashCode(req.userId + ":" + getToday() + ":" + Date.now());
  const reviewCandidates = (db.getReviewCandidates(req.userId, wordPool, 10) || []).filter(w => w !== word);
  const newCandidates = db.getNewWordCandidates(req.userId, wordPool).filter(w => w !== word);
  const canPickNew = seedBase % 2 === 0;

  if (newCandidates.length === 0 && reviewCandidates.length === 0) {
    return res.json({ done: true });
  }

  let next;
  if (reviewCandidates.length === 0) {
    next = newCandidates[hashCode(req.userId + "n2") % newCandidates.length];
  } else if (canPickNew && newCandidates.length > 0) {
    next = newCandidates[hashCode(req.userId + "n2") % newCandidates.length];
  } else {
    next = reviewCandidates[hashCode(req.userId + "r2") % reviewCandidates.length];
  }

  return res.json({ word: next });
});

// ─── Auth Routes ──────────────────────────────────────────────────────────────

app.post("/api/auth/register", (req, res) => {
  const { username, password, email } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password required" });
  }
  if (username.length < 2 || username.length > 20) {
    return res.status(400).json({ error: "Username must be 2-20 characters" });
  }
  if (password.length < 4) {
    return res.status(400).json({ error: "Password must be at least 4 characters" });
  }
  if (email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: "Invalid email format" });
    }
    const existingEmail = db.getUserByEmail(email);
    if (existingEmail) {
      return res.status(409).json({ error: "Email already registered" });
    }
  }

  const existing = db.getUserByUsername(username);
  if (existing) {
    return res.status(409).json({ error: "Username already taken" });
  }

  const hash = bcrypt.hashSync(password, 10);
  const user = db.createUser(username, hash, email || null);
  const bookId = db.initDefaultBook(user.id);
  db.setSelectedBookId(user.id, bookId);
  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: "30d" });

  res.json({ token, user: { id: user.id, username: user.username, email: user.email } });
});

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password required" });
  }

  const user = db.getUserByUsername(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid username or password" });
  }

  const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: "30d" });
  const isPremium = db.getPremiumStatus(user.id);
  res.json({ token, user: { id: user.id, username: user.username, email: user.email, isPremium } });
});

app.get("/api/auth/me", authMiddleware, (req, res) => {
  const user = db.getUserById(req.userId);
  if (!user) return res.status(404).json({ error: "User not found" });
  const isPremium = db.getPremiumStatus(req.userId);
  res.json({ user: { ...user, isPremium } });
});

// Word memory (learned words)
app.get("/api/words/memory", authMiddleware, (req, res) => {
  const words = db.getAllWordMemory(req.userId);
  res.json({ words });
});

// ─── Stats Routes ─────────────────────────────────────────────────────────────

app.get("/api/stats", authMiddleware, (req, res) => {
  const stats = db.getStats(req.userId);
  res.json({ stats });
});

app.post("/api/stats/sync", authMiddleware, (req, res) => {
  const { stats: localStats } = req.body;
  if (!localStats) return res.status(400).json({ error: "Stats required" });
  const merged = db.mergeStats(req.userId, localStats);
  res.json({ stats: merged });
});

app.post("/api/stats/update", authMiddleware, (req, res) => {
  const { stats: newStats } = req.body;
  if (!newStats) return res.status(400).json({ error: "Stats required" });

  const current = db.getStats(req.userId);
  const dist = { ...current.distribution };

  const updated = {
    played: (current.played || 0) + (newStats.played || 0),
    wins: (current.wins || 0) + (newStats.wins || 0),
    currentStreak: Math.max(current.currentStreak || 0, newStats.currentStreak || 0),
    maxStreak: Math.max(current.maxStreak || 0, newStats.maxStreak || 0),
    distribution: dist
  };

  if (newStats.distribution) {
    for (let i = 1; i <= 6; i++) {
      updated.distribution[i] = (dist[i] || 0) + (newStats.distribution[i] || 0);
    }
  }

  const result = db.updateStats(
    req.userId,
    updated.played,
    updated.wins,
    updated.currentStreak,
    updated.maxStreak,
    updated.distribution
  );
  res.json({ stats: result });
});

app.get("/api/leaderboard", (req, res) => {
  const leaderboard = db.getLeaderboard(20);
  res.json({ leaderboard });
});

// ─── Password Reset ─────────────────────────────────────────────────────────

app.post("/api/auth/forgot-password", (req, res) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: "Email required" });

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return res.status(400).json({ error: "Invalid email format" });
  }

  const user = db.getUserByEmail(email);
  if (!user) return res.json({ ok: true, message: "If this email exists, a reset link has been sent." });

  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  db.createResetToken(user.id, token, expiresAt);

  const resetLink = `${req.protocol}://${req.get("host")}/?reset=${token}`;
  sendResetEmail(email, resetLink).then(result => {
    if (result.success) {
      res.json({ ok: true, message: "Reset link sent to your email.", link: result.link || undefined });
    } else {
      res.status(500).json({ error: "Failed to send email. Please try again later." });
    }
  });
});

app.post("/api/auth/reset-password", (req, res) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword) return res.status(400).json({ error: "Token and new password required" });
  if (newPassword.length < 4) return res.status(400).json({ error: "Password must be at least 4 characters" });

  const reset = db.getResetByToken(token);
  if (!reset) return res.status(400).json({ error: "Invalid or expired reset link" });

  if (new Date(reset.expires_at) < new Date()) {
    return res.status(400).json({ error: "Reset link has expired" });
  }

  const hash = bcrypt.hashSync(newPassword, 10);
  db.updatePassword(reset.user_id, hash);
  db.markResetUsed(token);

  res.json({ ok: true, message: "Password reset successful" });
});

// ─── Payment ────────────────────────────────────────────────────────────────

app.get("/api/payment/status", authMiddleware, (req, res) => {
  const isPremium = db.getPremiumStatus(req.userId);
  res.json({ isPremium });
});

app.post("/api/payment/subscribe", authMiddleware, (req, res) => {
  db.setPremium(req.userId);
  res.json({ ok: true, isPremium: true });
});

// ─── Daily Play Limit ───────────────────────────────────────────────────────

const FREE_DAILY_LIMIT = 3;

app.get("/api/play/check", optionalAuth, (req, res) => {
  if (!req.userId) return res.json({ allowed: true, remaining: null });

  const isPremium = db.getPremiumStatus(req.userId);
  if (isPremium) return res.json({ allowed: true, remaining: null, isPremium: true });

  const today = getToday();
  const count = db.getDailyPlayCount(req.userId, today);
  const remaining = Math.max(0, FREE_DAILY_LIMIT - count);

  res.json({ allowed: remaining > 0, remaining, limit: FREE_DAILY_LIMIT });
});

app.post("/api/play/record", authMiddleware, (req, res) => {
  const today = getToday();
  db.incrementDailyPlayCount(req.userId, today);
  const count = db.getDailyPlayCount(req.userId, today);
  const isPremium = db.getPremiumStatus(req.userId);
  const remaining = isPremium ? null : Math.max(0, FREE_DAILY_LIMIT - count);
  res.json({ count, remaining });
});

// ─── User Dashboard ─────────────────────────────────────────────────────────

function calcStreak(dates) {
  if (!dates || !dates.length) return 0;
  const set = new Set(dates);
  let streak = 0;
  let d = new Date();
  const today = getToday();
  if (!set.has(today)) d.setDate(d.getDate() - 1);
  while (true) {
    const s = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if (set.has(s)) { streak++; d.setDate(d.getDate() - 1); }
    else break;
  }
  return streak;
}

app.get("/api/user/dashboard", authMiddleware, (req, res) => {
  const checkIns = db.getCheckIns(req.userId);
  const checkInDates = checkIns.map(c => c.date);
  const streak = calcStreak(checkInDates);
  const wordleStats = db.getStats(req.userId);
  const detectiveStats = db.getDetectiveStats(req.userId);
  const vocabAssoc = db.getVocabProgress(req.userId, 'association');
  const vocabEmoji = db.getVocabProgress(req.userId, 'emoji');
  const vocabLearned = vocabAssoc.length + vocabEmoji.length;
  const vocabMastered = [...vocabAssoc, ...vocabEmoji].filter(v => v.total_reviews >= 3 && v.correct_reviews / (v.total_reviews || 1) >= 0.7).length;

  res.json({
    checkInDates,
    streak,
    totalSessions: checkIns.reduce((sum, c) => sum + c.sessions, 0),
    wordleStats,
    detectiveStats,
    vocabLearned,
    vocabMastered
  });
});

app.get("/api/user/preferences", authMiddleware, (req, res) => {
  const defaultBookId = db.initDefaultBook(req.userId);
  const selectedBookId = db.getSelectedBookId(req.userId) || defaultBookId;
  res.json({ selectedBookId });
});

app.put("/api/user/preferences", authMiddleware, (req, res) => {
  const { selectedBookId } = req.body;
  if (!selectedBookId) {
    return res.status(400).json({ error: "selectedBookId required" });
  }
  const book = db.getBookByIdAndUser(selectedBookId, req.userId);
  if (!book) return res.status(404).json({ error: "Book not found" });
  db.setSelectedBookId(req.userId, selectedBookId);
  res.json({ selectedBookId });
});

// ─── Vocab Books (Alice Mode) ───────────────────────────────────────────────

app.get("/api/vocab/books", authMiddleware, (req, res) => {
  db.initDefaultBook(req.userId);
  const books = db.getBooks(req.userId);
  res.json({ books });
});

app.get("/api/vocab/books/:id/words", authMiddleware, (req, res) => {
  const bookId = parseInt(req.params.id, 10);
  if (!Number.isFinite(bookId)) {
    return res.status(400).json({ error: "Invalid book id" });
  }
  db.initDefaultBook(req.userId);
  const book = db.getBookByIdAndUser(bookId, req.userId);
  if (!book) return res.status(404).json({ error: "Book not found" });
  const words = db.getBookWords(bookId);
  res.json({ words });
});

app.get("/api/vocab/books/:id/wordle-pool", authMiddleware, (req, res) => {
  const bookId = parseInt(req.params.id, 10);
  if (!Number.isFinite(bookId)) {
    return res.status(400).json({ error: "Invalid book id" });
  }
  db.initDefaultBook(req.userId);
  const book = db.getBookByIdAndUser(bookId, req.userId);
  if (!book) return res.status(404).json({ error: "Book not found" });
  const words = getBookWordlePool(req.userId, bookId);
  res.json({ words, count: words.length, bookId });
});

app.post("/api/vocab/books", authMiddleware, (req, res) => {
  const { name } = req.body;
  if (!name || name.trim().length === 0) {
    return res.status(400).json({ error: "Book name required" });
  }
  try {
    const book = db.createBook(req.userId, name.trim());
    res.json({ book });
  } catch (e) {
    res.status(409).json({ error: "Book name already exists" });
  }
});

app.delete("/api/vocab/books/:id", authMiddleware, (req, res) => {
  const bookId = parseInt(req.params.id);
  const deleted = db.deleteBook(bookId, req.userId);
  if (!deleted) return res.status(400).json({ error: "Cannot delete default book or book not found" });
  res.json({ ok: true });
});

app.post("/api/vocab/books/:id/words", authMiddleware, (req, res) => {
  const bookId = parseInt(req.params.id);
  const { en, zh } = req.body;
  if (!en || !zh) return res.status(400).json({ error: "Both en and zh required" });
  db.addWordToBook(bookId, en.trim(), zh.trim());
  res.json({ ok: true });
});

app.delete("/api/vocab/books/:id/words/:word", authMiddleware, (req, res) => {
  const bookId = parseInt(req.params.id);
  const word = req.params.word;
  const removed = db.removeWordFromBook(bookId, word);
  if (!removed) return res.status(400).json({ error: "Word not found" });
  res.json({ ok: true });
});

// ─── Vocab Progress (Alice Mode) ────────────────────────────────────────────

app.get("/api/vocab/progress/:mode", authMiddleware, (req, res) => {
  const mode = req.params.mode;
  if (!['association', 'emoji'].includes(mode)) {
    return res.status(400).json({ error: "Invalid mode" });
  }
  const progress = db.getVocabProgress(req.userId, mode);
  res.json({ progress });
});

app.post("/api/vocab/progress", authMiddleware, (req, res) => {
  const { wordEn, wordZh, mode, associations, emoji } = req.body;
  if (!wordEn || !wordZh || !mode) {
    return res.status(400).json({ error: "wordEn, wordZh, mode required" });
  }
  db.upsertVocabProgress(req.userId, wordEn, wordZh, mode, associations || null, emoji || null);
  db.recordWordBank(req.userId, wordEn, wordZh, mode);
  res.json({ ok: true });
});

app.post("/api/vocab/review", authMiddleware, (req, res) => {
  const { wordEn, mode, correct } = req.body;
  if (!wordEn || !mode || correct === undefined) {
    return res.status(400).json({ error: "wordEn, mode, correct required" });
  }
  db.updateVocabReview(req.userId, wordEn, mode, !!correct);
  db.recordWordBank(req.userId, wordEn, null, mode);
  res.json({ ok: true });
});

// ─── Check-ins (Alice Mode) ─────────────────────────────────────────────────

app.post("/api/vocab/checkin", authMiddleware, (req, res) => {
  const { date } = req.body;
  if (!date) return res.status(400).json({ error: "Date required" });
  db.checkIn(req.userId, date);
  res.json({ ok: true });
});

app.get("/api/vocab/checkins", authMiddleware, (req, res) => {
  const checkIns = db.getCheckIns(req.userId);
  res.json({ checkIns });
});

// ─── Word Bank ───────────────────────────────────────────────────────────────

app.get("/api/vocab/wordbank", authMiddleware, (req, res) => {
  const words = db.getWordBank(req.userId);
  res.json({ words, total: words.length });
});

app.post("/api/vocab/wordbank", authMiddleware, (req, res) => {
  const { wordEn, wordZh, mode } = req.body;
  if (!wordEn || !mode) {
    return res.status(400).json({ error: "wordEn and mode required" });
  }
  const validModes = ["association", "emoji", "detective", "wordle"];
  if (!validModes.includes(mode)) {
    return res.status(400).json({ error: "Invalid mode" });
  }
  db.recordWordBank(req.userId, wordEn, wordZh || null, mode);
  res.json({ ok: true });
});

// ─── Detective Mode (Sean Mode) ─────────────────────────────────────────────

app.get("/api/detective/stats", authMiddleware, (req, res) => {
  const stats = db.getDetectiveStats(req.userId);
  res.json({ stats });
});

app.post("/api/detective/session", authMiddleware, (req, res) => {
  const { mode, score, correct, total, stars, combo } = req.body;
  if (!mode || score === undefined || correct === undefined || total === undefined) {
    return res.status(400).json({ error: "mode, score, correct, total required" });
  }
  const session = { mode, score, correct, total, stars: stars || 0, combo: combo || 0 };
  db.addDetectiveSession(req.userId, session);
  db.updateDetectiveStats(req.userId, session);
  const stats = db.getDetectiveStats(req.userId);
  res.json({ stats });
});

app.get("/api/detective/history", authMiddleware, (req, res) => {
  const limit = parseInt(req.query.limit) || 10;
  const history = db.getDetectiveHistory(req.userId, limit);
  res.json({ history });
});

// ─── Start Server ─────────────────────────────────────────────────────────────

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Wordle server running at http://localhost:${PORT}`);
});

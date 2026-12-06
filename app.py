import os
import json
import sqlite3
import hashlib
from flask import Flask, render_template, request, jsonify

app = Flask(__name__)
DB_PATH = "dosje.db"

def init_db():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute("""
        CREATE TABLE IF NOT EXISTS players (
            nickname TEXT PRIMARY KEY,
            password_hash TEXT NOT NULL
        )
    """)
    c.execute("""
        CREATE TABLE IF NOT EXISTS scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nickname TEXT NOT NULL,
            day_num INTEGER NOT NULL,
            score INTEGER NOT NULL,
            time_sec INTEGER NOT NULL,
            won INTEGER NOT NULL,
            UNIQUE(nickname, day_num)
        )
    """)
    conn.commit()
    conn.close()

def hash_pw(pw: str) -> str:
    return hashlib.sha256(pw.strip().encode("utf-8")).hexdigest()

with open("cases.json", "r", encoding="utf-8") as f:
    CASES = json.load(f)

@app.route("/")
def index():
    return render_template("index.html", cases_json=json.dumps(CASES, ensure_ascii=False))

@app.route("/api/auth", methods=["POST"])
def auth_player():
    data = request.json or {}
    nick = (data.get("nickname") or "").strip()[:18]
    password = (data.get("password") or "").strip()

    if len(nick) < 2:
        return jsonify({"ok": False, "error": "Nadimak mora imati barem 2 znaka."}), 400
    if len(password) < 3:
        return jsonify({"ok": False, "error": "Lozinka mora imati barem 3 znaka."}), 400

    pw_hash = hash_pw(password)
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute("SELECT nickname, password_hash FROM players WHERE LOWER(nickname) = LOWER(?)", (nick,))
    row = c.fetchone()

    if row is None:
        c.execute("INSERT INTO players (nickname, password_hash) VALUES (?, ?)", (nick, pw_hash))
        conn.commit()
        conn.close()
        return jsonify({"ok": True, "nickname": nick, "created": True})
    else:
        db_nick, db_hash = row
        conn.close()
        if db_hash != pw_hash:
            return jsonify({"ok": False, "error": "Pogrešna lozinka za ovaj detektivski nadimak."}), 401
        return jsonify({"ok": True, "nickname": db_nick, "created": False})

@app.route("/api/submit", methods=["POST"])
def submit_score():
    data = request.json or {}
    nick = (data.get("nickname") or "").strip()[:18]
    day_num = int(data.get("day_num", 1))
    score = int(data.get("score", 0))
    time_sec = int(data.get("time_sec", 0))
    won = 1 if data.get("won") else 0

    if not nick:
        return jsonify({"error": "Nedostaje nadimak"}), 400

    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute("""
        INSERT OR IGNORE INTO scores (nickname, day_num, score, time_sec, won)
        VALUES (?, ?, ?, ?, ?)
    """, (nick, day_num, score, time_sec, won))
    conn.commit()
    conn.close()
    return jsonify({"status": "ok"})

@app.route("/api/leaderboard")
def leaderboard():
    day_num = int(request.args.get("day", 1))
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()

    c.execute("""
        SELECT nickname, score, time_sec, won
        FROM scores
        WHERE day_num = ?
        ORDER BY score DESC, time_sec ASC
        LIMIT 20
    """, (day_num,))
    daily = [{"nickname": r[0], "score": r[1], "time_sec": r[2], "won": bool(r[3])} for r in c.fetchall()]

    c.execute("""
        SELECT nickname, SUM(score) as total_score, COUNT(*) as games_played
        FROM scores
        GROUP BY nickname
        ORDER BY total_score DESC
        LIMIT 20
    """)
    overall = [{"nickname": r[0], "total_score": r[1], "games_played": r[2]} for r in c.fetchall()]

    conn.close()
    return jsonify({"daily": daily, "overall": overall})

@app.route("/api/player/<nickname>")
def player_stats(nickname):
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute("""
        SELECT day_num, score, time_sec, won
        FROM scores
        WHERE nickname = ?
        ORDER BY day_num ASC
    """, (nickname,))
    history = [{"day_num": r[0], "score": r[1], "time_sec": r[2], "won": bool(r[3])} for r in c.fetchall()]
    conn.close()
    return jsonify({"nickname": nickname, "history": history})

if __name__ == "__main__":
    init_db()
    app.run(debug=True)
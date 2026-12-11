import os
import json
import sqlite3
import hashlib
import secrets
from datetime import datetime, date, timedelta
from flask import Flask, render_template, request, jsonify

app = Flask(__name__)
DB_PATH = "dosje.db"


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def hash_password(password: str, salt: str) -> str:
    return hashlib.sha256((salt + password).encode("utf-8")).hexdigest()


def init_db():
    conn = get_db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS players (
            nickname TEXT PRIMARY KEY,
            pass_salt TEXT NOT NULL,
            pass_hash TEXT NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS results (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nickname TEXT NOT NULL,
            day_num INTEGER NOT NULL,
            score INTEGER NOT NULL,
            time_sec INTEGER NOT NULL,
            won INTEGER NOT NULL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(nickname, day_num)
        )
    """)
    conn.commit()
    conn.close()


@app.route("/")
def index():
    with open("cases.json", "r", encoding="utf-8") as f:
        cases_data = json.load(f)
    return render_template("index.html", cases_json=json.dumps(cases_data, ensure_ascii=False))


@app.route("/api/auth", methods=["POST"])
def auth_player():
    data = request.get_json()
    nickname = (data.get("nickname") or "").strip()[:18]
    password = (data.get("password") or "").strip()

    if len(nickname) < 2:
        return jsonify({"ok": False, "error": "Nadimak mora imati barem 2 znaka."}), 400
    if len(password) < 4:
        return jsonify({"ok": False, "error": "Lozinka mora imati barem 4 znaka."}), 400

    conn = get_db()
    row = conn.execute(
        "SELECT nickname, pass_salt, pass_hash FROM players WHERE LOWER(nickname) = LOWER(?)",
        (nickname,)
    ).fetchone()

    if row:
        if hash_password(password, row["pass_salt"]) != row["pass_hash"]:
            conn.close()
            return jsonify({"ok": False, "error": "Pogrešna lozinka za ovaj detektivski nadimak."}), 401
        canonical_nick = row["nickname"]
        conn.close()
        return jsonify({"ok": True, "nickname": canonical_nick, "is_new": False})

    salt = secrets.token_hex(16)
    p_hash = hash_password(password, salt)
    conn.execute(
        "INSERT INTO players (nickname, pass_salt, pass_hash) VALUES (?, ?, ?)",
        (nickname, salt, p_hash)
    )
    conn.commit()
    conn.close()
    return jsonify({"ok": True, "nickname": nickname, "is_new": True})


@app.route("/api/submit", methods=["POST"])
def submit_result():
    data = request.get_json()
    nickname = (data.get("nickname") or "").strip()[:18]
    day_num = int(data.get("day_num", 1))
    score = int(data.get("score", 0))
    time_sec = int(data.get("time_sec", 0))
    won = 1 if data.get("won") else 0

    if not nickname:
        return jsonify({"ok": False, "error": "Nedostaje nadimak"}), 400

    conn = get_db()
    conn.execute("""
        INSERT OR IGNORE INTO results (nickname, day_num, score, time_sec, won)
        VALUES (?, ?, ?, ?, ?)
    """, (nickname, day_num, score, time_sec, won))
    conn.commit()
    conn.close()
    return jsonify({"ok": True})


@app.route("/api/leaderboard")
def leaderboard():
    day_num = int(request.args.get("day", 1))
    today = date.today()
    monday = today - timedelta(days=today.weekday())
    monday_str = monday.strftime("%Y-%m-%d 00:00:00")

    conn = get_db()
    daily = conn.execute("""
        SELECT nickname, score, time_sec
        FROM results
        WHERE day_num = ? AND won = 1
        ORDER BY score DESC, time_sec ASC
        LIMIT 15
    """, (day_num,)).fetchall()

    weekly = conn.execute("""
        SELECT nickname, SUM(score) as weekly_score, COUNT(*) as games_played
        FROM results
        WHERE won = 1 AND created_at >= ?
        GROUP BY nickname
        ORDER BY weekly_score DESC, MIN(time_sec) ASC
        LIMIT 15
    """, (monday_str,)).fetchall()

    overall = conn.execute("""
        SELECT nickname, SUM(score) as total_score, COUNT(*) as games_played
        FROM results
        WHERE won = 1
        GROUP BY nickname
        ORDER BY total_score DESC, MIN(time_sec) ASC
        LIMIT 15
    """).fetchall()
    conn.close()

    return jsonify({
        "daily": [dict(r) for r in daily],
        "weekly": [dict(r) for r in weekly],
        "overall": [dict(r) for r in overall]
    })


@app.route("/api/player/<nickname>")
def player_stats(nickname):
    conn = get_db()
    rows = conn.execute("""
        SELECT day_num, score, time_sec, won
        FROM results
        WHERE LOWER(nickname) = LOWER(?)
        ORDER BY day_num ASC
    """, (nickname.strip(),)).fetchall()
    conn.close()
    return jsonify({"history": [dict(r) for r in rows]})


if __name__ == "__main__":
    init_db()
    app.run(debug=True, port=5000)
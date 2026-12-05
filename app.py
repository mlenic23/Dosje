import sqlite3
import json
from datetime import date
from flask import Flask, render_template, request, jsonify

app = Flask(__name__)
DB_NAME = "dosje.db"

# POSTAVI DATUM KADA IGRA KREĆE (Godina, Mjesec, Dan)
# Na ovaj datum otključava se Dosje #1, sutra Dosje #2 itd.
START_DATE = date(2026, 11, 5)

with open("cases.json", "r", encoding="utf-8") as f:
    ALL_CASES = json.load(f)

def get_unlocked_day():
    days_passed = (date.today() - START_DATE).days + 1
    if days_passed < 1:
        return 1
    if days_passed > len(ALL_CASES):
        return len(ALL_CASES)
    return days_passed

def init_db():
    with sqlite3.connect(DB_NAME) as conn:
        c = conn.cursor()
        c.execute('''
            CREATE TABLE IF NOT EXISTS scores (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                nickname TEXT NOT NULL,
                day_num INTEGER NOT NULL,
                score INTEGER NOT NULL,
                time_sec INTEGER NOT NULL,
                won INTEGER NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(nickname, day_num)
            )
        ''')
        conn.commit()

@app.route("/")
def index():
    max_day = get_unlocked_day()
    # Šaljemo SAMO slučajeve do današnjeg dana — budući su skriveni na serveru!
    available_cases = [c for c in ALL_CASES if c["day"] <= max_day]
    return render_template(
        "index.html",
        cases_json=json.dumps(available_cases),
        current_day=max_day,
        total_cases=len(ALL_CASES)
    )

@app.route("/api/submit", methods=["POST"])
def submit_score():
    data = request.json
    nickname = data.get("nickname", "").strip()
    day_num = int(data.get("day_num", 1))
    score = int(data.get("score", 0))
    time_sec = int(data.get("time_sec", 0))
    won = 1 if data.get("won") else 0

    if day_num > get_unlocked_day():
        return jsonify({"error": "Slučaj još nije otključan"}), 403

    if not nickname or len(nickname) > 20:
        return jsonify({"error": "Neispravan nadimak"}), 400

    with sqlite3.connect(DB_NAME) as conn:
        c = conn.cursor()
        c.execute('''
            INSERT OR IGNORE INTO scores (nickname, day_num, score, time_sec, won)
            VALUES (?, ?, ?, ?, ?)
        ''', (nickname, day_num, score, time_sec, won))
        conn.commit()

    return jsonify({"status": "ok"})

@app.route("/api/leaderboard", methods=["GET"])
def get_leaderboard():
    day_num = int(request.args.get("day", 1))
    with sqlite3.connect(DB_NAME) as conn:
        conn.row_factory = sqlite3.Row
        c = conn.cursor()
        c.execute('''
            SELECT nickname, score, time_sec, won
            FROM scores WHERE day_num = ?
            ORDER BY score DESC, time_sec ASC LIMIT 15
        ''', (day_num,))
        daily = [dict(row) for row in c.fetchall()]

        c.execute('''
            SELECT nickname, SUM(score) as total_score, COUNT(day_num) as games_played, SUM(won) as wins
            FROM scores GROUP BY nickname
            ORDER BY total_score DESC, games_played DESC LIMIT 15
        ''')
        overall = [dict(row) for row in c.fetchall()]

    return jsonify({"daily": daily, "overall": overall})

@app.route("/api/player/<nickname>", methods=["GET"])
def get_player_stats(nickname):
    with sqlite3.connect(DB_NAME) as conn:
        conn.row_factory = sqlite3.Row
        c = conn.cursor()
        c.execute('SELECT day_num, score, time_sec, won FROM scores WHERE nickname = ? ORDER BY day_num ASC', (nickname,))
        history = [dict(row) for row in c.fetchall()]
    return jsonify({"history": history})

if __name__ == "__main__":
    init_db()
    app.run(debug=True)
import os, re, socket, sqlite3
from flask import Flask, request, jsonify, g

app = Flask(__name__)
DB_PATH = os.environ.get("DB_PATH", "/data/recruitment.db")
CONTAINER_ID = socket.gethostname()
PASS_THRESHOLD = 70

def init_db():
    folder = os.path.dirname(DB_PATH)
    if folder:
        os.makedirs(folder, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.executescript("""
    CREATE TABLE IF NOT EXISTS divisions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL UNIQUE,
        quota INTEGER NOT NULL DEFAULT 5
    );
    CREATE TABLE IF NOT EXISTS candidates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        nim TEXT NOT NULL UNIQUE,
        division_id INTEGER NOT NULL REFERENCES divisions(id),
        portfolio_url TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Terdaftar',
        score INTEGER,
        notes TEXT DEFAULT '',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    """)
    for d in ["Acara", "Humas", "Dokumentasi", "Konsumsi", "Perlengkapan"]:
        conn.execute("INSERT OR IGNORE INTO divisions(name) VALUES (?)", (d,))
    conn.commit()
    conn.close()

def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH, timeout=10)
        g.db.row_factory = sqlite3.Row
    return g.db

@app.teardown_appcontext
def close_db(_):
    conn = g.pop("db", None)
    if conn:
        conn.close()

init_db()

def ok(data, code=200):
    return jsonify({"container_id": CONTAINER_ID, "data": data}), code

def err(msg, code):
    return jsonify({"container_id": CONTAINER_ID, "error": msg}), code

@app.after_request
def add_header(resp):
    resp.headers["X-Handled-By"] = CONTAINER_ID
    return resp

QUERY = """SELECT c.*, d.name AS division FROM candidates c
           JOIN divisions d ON d.id = c.division_id"""

@app.get("/health")
def health():
    return ok({"status": "healthy"})

@app.get("/divisions")
def divisions():
    rows = db().execute("SELECT * FROM divisions").fetchall()
    return ok([dict(r) for r in rows])

@app.get("/candidates")
def list_candidates():
    sql, params = QUERY + " WHERE 1=1", []
    if request.args.get("division_id"):
        sql += " AND c.division_id = ?"; params.append(request.args["division_id"])
    if request.args.get("status"):
        sql += " AND c.status = ?"; params.append(request.args["status"])
    rows = db().execute(sql + " ORDER BY c.id DESC", params).fetchall()
    return ok([dict(r) for r in rows])

@app.post("/register")
def register():
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        return err("Body harus berupa JSON", 400)
    name = str(d.get("name", "")).strip()
    nim = str(d.get("nim", "")).strip()
    url = str(d.get("portfolio_url", "")).strip()
    div = d.get("division_id")
    if len(name) < 3:
        return err("Nama minimal 3 karakter", 400)
    if not re.fullmatch(r"\d{8,20}", nim):
        return err("NIM harus berupa angka (8-20 digit)", 400)
    if not re.match(r"^https?://", url):
        return err("portfolio_url harus diawali http:// atau https://", 400)
    if isinstance(div, bool) or not isinstance(div, int) or not db().execute(
            "SELECT 1 FROM divisions WHERE id=?", (div,)).fetchone():
        return err("division_id tidak valid", 400)
    try:
        cur = db().execute(
            "INSERT INTO candidates(name,nim,division_id,portfolio_url) VALUES (?,?,?,?)",
            (name, nim, div, url))
        db().commit()
    except sqlite3.IntegrityError:
        return err("NIM sudah terdaftar", 400)
    row = db().execute(QUERY + " WHERE c.id=?", (cur.lastrowid,)).fetchone()
    return ok(dict(row), 201)

@app.put("/candidates/<int:cid>/score")
def score(cid):
    d = request.get_json(silent=True) or {}
    s = d.get("score")
    if isinstance(s, bool) or not isinstance(s, int) or not 0 <= s <= 100:
        return err("score harus integer 0-100", 400)
    if not db().execute("SELECT 1 FROM candidates WHERE id=?", (cid,)).fetchone():
        return err("Kandidat tidak ditemukan", 404)
    status = "Lulus" if s >= PASS_THRESHOLD else "Tidak Lulus"
    db().execute("UPDATE candidates SET score=?, status=?, notes=? WHERE id=?",
                 (s, status, str(d.get("notes", ""))[:500], cid))
    db().commit()
    row = db().execute(QUERY + " WHERE c.id=?", (cid,)).fetchone()
    return ok(dict(row))

@app.delete("/candidates/<int:cid>")
def delete_candidate(cid):
    cur = db().execute("DELETE FROM candidates WHERE id=?", (cid,))
    db().commit()
    if cur.rowcount == 0:
        return err("Kandidat tidak ditemukan", 404)
    return ok({"deleted": cid})

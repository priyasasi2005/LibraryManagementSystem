"""
Library Management System - Backend
Flask + SQLite REST API
"""
from flask import Flask, request, jsonify, g
import sqlite3
import os
from datetime import datetime, timedelta

DB_PATH = os.path.join(os.path.dirname(__file__), "library.db")

app = Flask(__name__)

LOAN_PERIOD_DAYS = 14


@app.after_request
def add_cors_headers(response):
    # Allow the frontend (opened as a static file or served separately) to call this API
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
    return response


@app.route("/api/<path:_path>", methods=["OPTIONS"])
def cors_preflight(_path):
    return "", 204


# ---------------------------------------------------------------------------
# Database helpers
# ---------------------------------------------------------------------------
def get_db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def close_db(exception=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db():
    db = sqlite3.connect(DB_PATH)
    db.executescript(
        """
        CREATE TABLE IF NOT EXISTS books (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            author TEXT NOT NULL,
            isbn TEXT UNIQUE,
            category TEXT,
            total_copies INTEGER NOT NULL DEFAULT 1,
            available_copies INTEGER NOT NULL DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS members (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            phone TEXT,
            joined_date TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            book_id INTEGER NOT NULL,
            member_id INTEGER NOT NULL,
            issue_date TEXT NOT NULL,
            due_date TEXT NOT NULL,
            return_date TEXT,
            status TEXT NOT NULL DEFAULT 'issued',
            FOREIGN KEY (book_id) REFERENCES books (id) ON DELETE CASCADE,
            FOREIGN KEY (member_id) REFERENCES members (id) ON DELETE CASCADE
        );
        """
    )
    db.commit()
    db.close()


# ---------------------------------------------------------------------------
# Books
# ---------------------------------------------------------------------------
@app.route("/api/books", methods=["GET"])
def get_books():
    db = get_db()
    search = request.args.get("search", "").strip()
    if search:
        like = f"%{search}%"
        rows = db.execute(
            "SELECT * FROM books WHERE title LIKE ? OR author LIKE ? OR isbn LIKE ? ORDER BY id DESC",
            (like, like, like),
        ).fetchall()
    else:
        rows = db.execute("SELECT * FROM books ORDER BY id DESC").fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/books", methods=["POST"])
def add_book():
    data = request.get_json(force=True)
    title = (data.get("title") or "").strip()
    author = (data.get("author") or "").strip()
    isbn = (data.get("isbn") or "").strip() or None
    category = (data.get("category") or "").strip()
    copies = int(data.get("total_copies") or 1)

    if not title or not author:
        return jsonify({"error": "Title and author are required"}), 400
    if copies < 1:
        return jsonify({"error": "Total copies must be at least 1"}), 400

    db = get_db()
    try:
        cur = db.execute(
            "INSERT INTO books (title, author, isbn, category, total_copies, available_copies) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (title, author, isbn, category, copies, copies),
        )
        db.commit()
    except sqlite3.IntegrityError:
        return jsonify({"error": "A book with this ISBN already exists"}), 409

    new_book = db.execute("SELECT * FROM books WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(dict(new_book)), 201


@app.route("/api/books/<int:book_id>", methods=["PUT"])
def update_book(book_id):
    db = get_db()
    book = db.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    if not book:
        return jsonify({"error": "Book not found"}), 404

    data = request.get_json(force=True)
    title = (data.get("title") or book["title"]).strip()
    author = (data.get("author") or book["author"]).strip()
    isbn = data.get("isbn", book["isbn"])
    category = data.get("category", book["category"])
    new_total = int(data.get("total_copies", book["total_copies"]))

    issued_out = book["total_copies"] - book["available_copies"]
    if new_total < issued_out:
        return jsonify({"error": f"Cannot set total below {issued_out} copies currently on loan"}), 400

    new_available = book["available_copies"] + (new_total - book["total_copies"])

    db.execute(
        "UPDATE books SET title=?, author=?, isbn=?, category=?, total_copies=?, available_copies=? WHERE id=?",
        (title, author, isbn, category, new_total, new_available, book_id),
    )
    db.commit()
    updated = db.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    return jsonify(dict(updated))


@app.route("/api/books/<int:book_id>", methods=["DELETE"])
def delete_book(book_id):
    db = get_db()
    active = db.execute(
        "SELECT COUNT(*) c FROM transactions WHERE book_id=? AND status='issued'", (book_id,)
    ).fetchone()["c"]
    if active:
        return jsonify({"error": "Cannot delete a book that is currently issued"}), 400

    db.execute("DELETE FROM books WHERE id = ?", (book_id,))
    db.commit()
    return jsonify({"message": "Book deleted"})


# ---------------------------------------------------------------------------
# Members
# ---------------------------------------------------------------------------
@app.route("/api/members", methods=["GET"])
def get_members():
    db = get_db()
    rows = db.execute("SELECT * FROM members ORDER BY id DESC").fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/members", methods=["POST"])
def add_member():
    data = request.get_json(force=True)
    name = (data.get("name") or "").strip()
    email = (data.get("email") or "").strip()
    phone = (data.get("phone") or "").strip()

    if not name or not email:
        return jsonify({"error": "Name and email are required"}), 400

    db = get_db()
    try:
        cur = db.execute(
            "INSERT INTO members (name, email, phone, joined_date) VALUES (?, ?, ?, ?)",
            (name, email, phone, datetime.now().strftime("%Y-%m-%d")),
        )
        db.commit()
    except sqlite3.IntegrityError:
        return jsonify({"error": "A member with this email already exists"}), 409

    new_member = db.execute("SELECT * FROM members WHERE id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(dict(new_member)), 201


@app.route("/api/members/<int:member_id>", methods=["DELETE"])
def delete_member(member_id):
    db = get_db()
    active = db.execute(
        "SELECT COUNT(*) c FROM transactions WHERE member_id=? AND status='issued'", (member_id,)
    ).fetchone()["c"]
    if active:
        return jsonify({"error": "Cannot delete a member with books currently on loan"}), 400

    db.execute("DELETE FROM members WHERE id = ?", (member_id,))
    db.commit()
    return jsonify({"message": "Member deleted"})


# ---------------------------------------------------------------------------
# Issue / Return / Transactions
# ---------------------------------------------------------------------------
@app.route("/api/transactions", methods=["GET"])
def get_transactions():
    db = get_db()
    rows = db.execute(
        """
        SELECT t.*, b.title AS book_title, b.author AS book_author, m.name AS member_name
        FROM transactions t
        JOIN books b ON b.id = t.book_id
        JOIN members m ON m.id = t.member_id
        ORDER BY t.id DESC
        """
    ).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/issue", methods=["POST"])
def issue_book():
    data = request.get_json(force=True)
    book_id = data.get("book_id")
    member_id = data.get("member_id")

    db = get_db()
    book = db.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    member = db.execute("SELECT * FROM members WHERE id = ?", (member_id,)).fetchone()

    if not book:
        return jsonify({"error": "Book not found"}), 404
    if not member:
        return jsonify({"error": "Member not found"}), 404
    if book["available_copies"] < 1:
        return jsonify({"error": "No available copies of this book"}), 400

    issue_date = datetime.now()
    due_date = issue_date + timedelta(days=LOAN_PERIOD_DAYS)

    db.execute(
        "INSERT INTO transactions (book_id, member_id, issue_date, due_date, status) "
        "VALUES (?, ?, ?, ?, 'issued')",
        (book_id, member_id, issue_date.strftime("%Y-%m-%d"), due_date.strftime("%Y-%m-%d")),
    )
    db.execute("UPDATE books SET available_copies = available_copies - 1 WHERE id = ?", (book_id,))
    db.commit()
    return jsonify({"message": f"'{book['title']}' issued to {member['name']}", "due_date": due_date.strftime("%Y-%m-%d")}), 201


@app.route("/api/return/<int:transaction_id>", methods=["POST"])
def return_book(transaction_id):
    db = get_db()
    txn = db.execute("SELECT * FROM transactions WHERE id = ?", (transaction_id,)).fetchone()
    if not txn:
        return jsonify({"error": "Transaction not found"}), 404
    if txn["status"] == "returned":
        return jsonify({"error": "This book has already been returned"}), 400

    today = datetime.now().strftime("%Y-%m-%d")
    db.execute(
        "UPDATE transactions SET status='returned', return_date=? WHERE id=?",
        (today, transaction_id),
    )
    db.execute(
        "UPDATE books SET available_copies = available_copies + 1 WHERE id = ?",
        (txn["book_id"],),
    )
    db.commit()

    late = today > txn["due_date"]
    return jsonify({"message": "Book returned" + (" (late)" if late else ""), "late": late})


# ---------------------------------------------------------------------------
# Dashboard stats
# ---------------------------------------------------------------------------
@app.route("/api/stats", methods=["GET"])
def get_stats():
    db = get_db()
    total_books = db.execute("SELECT COALESCE(SUM(total_copies),0) c FROM books").fetchone()["c"]
    available_books = db.execute("SELECT COALESCE(SUM(available_copies),0) c FROM books").fetchone()["c"]
    total_members = db.execute("SELECT COUNT(*) c FROM members").fetchone()["c"]
    issued = db.execute("SELECT COUNT(*) c FROM transactions WHERE status='issued'").fetchone()["c"]
    today = datetime.now().strftime("%Y-%m-%d")
    overdue = db.execute(
        "SELECT COUNT(*) c FROM transactions WHERE status='issued' AND due_date < ?", (today,)
    ).fetchone()["c"]

    return jsonify(
        {
            "total_books": total_books,
            "available_books": available_books,
            "total_members": total_members,
            "issued_books": issued,
            "overdue_books": overdue,
        }
    )


if __name__ == "__main__":
    init_db()
    app.run(debug=True, port=5000)

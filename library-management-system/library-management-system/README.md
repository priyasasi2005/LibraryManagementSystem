# Stacks — Library Management System

A full-stack library management system: a Python (Flask) REST API backend
with a SQLite database, and a plain HTML/CSS/JavaScript frontend.

## Features

- **Catalog** — add, search, and remove books (title, author, category, ISBN, copies)
- **Members** — add and remove library members
- **Circulation** — issue a book to a member, and return it (14-day loan period)
- **Ledger** — full history of every loan, with overdue flagging
- **Dashboard** — live counts of titles, available copies, members, active loans, and overdue items

## Project structure

```
library-management-system/
├── backend/
│   ├── app.py              # Flask app + REST API
│   ├── requirements.txt
│   └── library.db          # created automatically on first run
└── frontend/
    ├── index.html
    ├── style.css
    └── script.js
```

## Running it

### 1. Backend

```bash
cd backend
pip install -r requirements.txt
python app.py
```

This starts the API at `http://127.0.0.1:5000` and creates `library.db`
automatically on first run (with empty `books`, `members`, and
`transactions` tables).

### 2. Frontend

The frontend is plain static files — no build step. Easiest option:

```bash
cd frontend
python -m http.server 8000
```

Then open `http://127.0.0.1:8000` in your browser. (You can also just
double-click `index.html` to open it directly — the backend already sends
permissive CORS headers so it will still work.)

Make sure the backend is running first — the sidebar shows a
"connected" / "backend offline" indicator so you can tell at a glance.

## API reference

| Method | Endpoint                    | Description                          |
|--------|------------------------------|---------------------------------------|
| GET    | `/api/books?search=`         | List / search books                   |
| POST   | `/api/books`                  | Add a book                            |
| PUT    | `/api/books/<id>`             | Update a book                         |
| DELETE | `/api/books/<id>`             | Remove a book (blocked if on loan)    |
| GET    | `/api/members`                | List members                          |
| POST   | `/api/members`                | Add a member                          |
| DELETE | `/api/members/<id>`           | Remove a member (blocked if on loan)  |
| POST   | `/api/issue`                  | Issue a book `{book_id, member_id}`   |
| POST   | `/api/return/<transaction_id>`| Return a book                         |
| GET    | `/api/transactions`           | Full loan history                     |
| GET    | `/api/stats`                  | Dashboard counters                    |

## Notes / next steps

This is a solid starting point. Natural extensions if you want to keep going:
- Authentication (librarian login) so the app isn't wide open
- Fines calculation for overdue books
- Pagination for large catalogs
- Book cover images / richer metadata (publisher, year, etc.)
- Swap SQLite for Postgres/MySQL for multi-user production use

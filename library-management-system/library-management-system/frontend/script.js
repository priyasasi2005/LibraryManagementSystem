const API = "http://127.0.0.1:5000/api";

let booksCache = [];
let membersCache = [];

// ---------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------
function showToast(message, isError = false) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.className = "toast show" + (isError ? " error" : "");
  setTimeout(() => toast.classList.remove("show"), 3200);
}

async function api(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data;
}

function fmtDate(d) {
  if (!d) return "—";
  return d;
}

function isOverdue(due, status) {
  if (status !== "issued") return false;
  return due < new Date().toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------
// Navigation
// ---------------------------------------------------------------------
document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`view-${btn.dataset.view}`).classList.add("active");
    refreshView(btn.dataset.view);
  });
});

function refreshView(view) {
  if (view === "dashboard") loadStats();
  if (view === "books") loadBooks();
  if (view === "members") loadMembers();
  if (view === "issue") { loadIssueForm(); loadActiveLoans(); }
  if (view === "transactions") loadTransactions();
}

// ---------------------------------------------------------------------
// Connection check
// ---------------------------------------------------------------------
async function checkConnection() {
  const dot = document.getElementById("conn-dot");
  const label = document.getElementById("conn-label");
  try {
    await api("/stats");
    dot.className = "conn-dot ok";
    label.textContent = "connected";
  } catch {
    dot.className = "conn-dot bad";
    label.textContent = "backend offline";
  }
}

// ---------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------
async function loadStats() {
  try {
    const s = await api("/stats");
    document.getElementById("stat-total-books").textContent = s.total_books;
    document.getElementById("stat-available").textContent = s.available_books;
    document.getElementById("stat-members").textContent = s.total_members;
    document.getElementById("stat-issued").textContent = s.issued_books;
    document.getElementById("stat-overdue").textContent = s.overdue_books;

    const txns = await api("/transactions");
    const body = document.getElementById("recent-txns");
    const recent = txns.slice(0, 6);
    body.innerHTML = recent.length
      ? recent.map(rowRecent).join("")
      : `<tr><td colspan="5" class="empty">No circulation activity yet.</td></tr>`;
  } catch (e) {
    showToast(e.message, true);
  }
}

function rowRecent(t) {
  const overdue = isOverdue(t.due_date, t.status);
  const statusBadge = t.status === "returned"
    ? `<span class="badge badge-returned">Returned</span>`
    : overdue
      ? `<span class="badge badge-overdue">Overdue</span>`
      : `<span class="badge badge-issued">Issued</span>`;
  return `<tr>
    <td>${t.book_title}</td>
    <td>${t.member_name}</td>
    <td>${fmtDate(t.issue_date)}</td>
    <td>${fmtDate(t.due_date)}</td>
    <td>${statusBadge}</td>
  </tr>`;
}

// ---------------------------------------------------------------------
// Books
// ---------------------------------------------------------------------
async function loadBooks(search = "") {
  try {
    const books = await api(`/books${search ? `?search=${encodeURIComponent(search)}` : ""}`);
    booksCache = books;
    const body = document.getElementById("books-table");
    body.innerHTML = books.length
      ? books.map(rowBook).join("")
      : `<tr><td colspan="6" class="empty">No books found.</td></tr>`;

    body.querySelectorAll("[data-delete-book]").forEach((btn) => {
      btn.addEventListener("click", () => deleteBook(btn.dataset.deleteBook, btn.dataset.title));
    });
  } catch (e) {
    showToast(e.message, true);
  }
}

function rowBook(b) {
  return `<tr>
    <td>${b.title}</td>
    <td>${b.author}</td>
    <td>${b.category || "—"}</td>
    <td>${b.isbn || "—"}</td>
    <td>${b.available_copies} / ${b.total_copies}</td>
    <td><button class="btn-small danger" data-delete-book="${b.id}" data-title="${b.title}">Remove</button></td>
  </tr>`;
}

async function deleteBook(id, title) {
  if (!confirm(`Remove "${title}" from the catalog?`)) return;
  try {
    await api(`/books/${id}`, { method: "DELETE" });
    showToast("Book removed");
    loadBooks(document.getElementById("book-search").value.trim());
  } catch (e) {
    showToast(e.message, true);
  }
}

document.getElementById("book-search").addEventListener("input", (e) => {
  loadBooks(e.target.value.trim());
});

document.getElementById("book-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/books", {
      method: "POST",
      body: JSON.stringify({
        title: document.getElementById("f-title").value,
        author: document.getElementById("f-author").value,
        category: document.getElementById("f-category").value,
        isbn: document.getElementById("f-isbn").value,
        total_copies: document.getElementById("f-copies").value,
      }),
    });
    showToast("Book added to catalog");
    closeModal("book-modal");
    e.target.reset();
    loadBooks();
  } catch (e2) {
    showToast(e2.message, true);
  }
});

// ---------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------
async function loadMembers() {
  try {
    const members = await api("/members");
    membersCache = members;
    const body = document.getElementById("members-table");
    body.innerHTML = members.length
      ? members.map(rowMember).join("")
      : `<tr><td colspan="5" class="empty">No members yet.</td></tr>`;

    body.querySelectorAll("[data-delete-member]").forEach((btn) => {
      btn.addEventListener("click", () => deleteMember(btn.dataset.deleteMember, btn.dataset.name));
    });
  } catch (e) {
    showToast(e.message, true);
  }
}

function rowMember(m) {
  return `<tr>
    <td>${m.name}</td>
    <td>${m.email}</td>
    <td>${m.phone || "—"}</td>
    <td>${fmtDate(m.joined_date)}</td>
    <td><button class="btn-small danger" data-delete-member="${m.id}" data-name="${m.name}">Remove</button></td>
  </tr>`;
}

async function deleteMember(id, name) {
  if (!confirm(`Remove ${name} from members?`)) return;
  try {
    await api(`/members/${id}`, { method: "DELETE" });
    showToast("Member removed");
    loadMembers();
  } catch (e) {
    showToast(e.message, true);
  }
}

document.getElementById("member-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/members", {
      method: "POST",
      body: JSON.stringify({
        name: document.getElementById("m-name").value,
        email: document.getElementById("m-email").value,
        phone: document.getElementById("m-phone").value,
      }),
    });
    showToast("Member added");
    closeModal("member-modal");
    e.target.reset();
    loadMembers();
  } catch (e2) {
    showToast(e2.message, true);
  }
});

// ---------------------------------------------------------------------
// Issue / Return
// ---------------------------------------------------------------------
async function loadIssueForm() {
  try {
    const [books, members] = await Promise.all([api("/books"), api("/members")]);
    booksCache = books;
    membersCache = members;

    const bookSelect = document.getElementById("issue-book");
    const available = books.filter((b) => b.available_copies > 0);
    bookSelect.innerHTML = available.length
      ? available.map((b) => `<option value="${b.id}">${b.title} (${b.available_copies} available)</option>`).join("")
      : `<option disabled selected>No copies available</option>`;

    const memberSelect = document.getElementById("issue-member");
    memberSelect.innerHTML = members.length
      ? members.map((m) => `<option value="${m.id}">${m.name}</option>`).join("")
      : `<option disabled selected>No members yet</option>`;
  } catch (e) {
    showToast(e.message, true);
  }
}

async function loadActiveLoans() {
  try {
    const txns = await api("/transactions");
    const active = txns.filter((t) => t.status === "issued");
    const body = document.getElementById("active-loans");
    body.innerHTML = active.length
      ? active.map(rowActiveLoan).join("")
      : `<tr><td colspan="4" class="empty">Nothing currently on loan.</td></tr>`;

    body.querySelectorAll("[data-return]").forEach((btn) => {
      btn.addEventListener("click", () => returnBook(btn.dataset.return));
    });
  } catch (e) {
    showToast(e.message, true);
  }
}

function rowActiveLoan(t) {
  const overdue = isOverdue(t.due_date, t.status);
  return `<tr>
    <td>${t.book_title}</td>
    <td>${t.member_name}</td>
    <td>${overdue ? `<span class="badge badge-overdue">${t.due_date}</span>` : t.due_date}</td>
    <td><button class="btn-small" data-return="${t.id}">Return</button></td>
  </tr>`;
}

document.getElementById("issue-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const bookId = document.getElementById("issue-book").value;
  const memberId = document.getElementById("issue-member").value;
  if (!bookId || !memberId) return;
  try {
    const res = await api("/issue", {
      method: "POST",
      body: JSON.stringify({ book_id: bookId, member_id: memberId }),
    });
    showToast(res.message);
    loadIssueForm();
    loadActiveLoans();
  } catch (e2) {
    showToast(e2.message, true);
  }
});

async function returnBook(txnId) {
  try {
    const res = await api(`/return/${txnId}`, { method: "POST" });
    showToast(res.message);
    loadIssueForm();
    loadActiveLoans();
  } catch (e) {
    showToast(e.message, true);
  }
}

// ---------------------------------------------------------------------
// Transactions ledger
// ---------------------------------------------------------------------
async function loadTransactions() {
  try {
    const txns = await api("/transactions");
    const body = document.getElementById("all-txns");
    body.innerHTML = txns.length
      ? txns.map(rowLedger).join("")
      : `<tr><td colspan="6" class="empty">No transactions yet.</td></tr>`;
  } catch (e) {
    showToast(e.message, true);
  }
}

function rowLedger(t) {
  const overdue = isOverdue(t.due_date, t.status);
  const statusBadge = t.status === "returned"
    ? `<span class="badge badge-returned">Returned</span>`
    : overdue
      ? `<span class="badge badge-overdue">Overdue</span>`
      : `<span class="badge badge-issued">Issued</span>`;
  return `<tr>
    <td>${t.book_title}</td>
    <td>${t.member_name}</td>
    <td>${fmtDate(t.issue_date)}</td>
    <td>${fmtDate(t.due_date)}</td>
    <td>${fmtDate(t.return_date)}</td>
    <td>${statusBadge}</td>
  </tr>`;
}

// ---------------------------------------------------------------------
// Modals
// ---------------------------------------------------------------------
function openModal(id) { document.getElementById(id).classList.add("open"); }
function closeModal(id) { document.getElementById(id).classList.remove("open"); }

document.getElementById("open-add-book").addEventListener("click", () => openModal("book-modal"));
document.getElementById("open-add-member").addEventListener("click", () => openModal("member-modal"));
document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => closeModal(btn.dataset.close));
});
document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
  backdrop.addEventListener("click", (e) => {
    if (e.target === backdrop) backdrop.classList.remove("open");
  });
});

// ---------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------
checkConnection();
loadStats();

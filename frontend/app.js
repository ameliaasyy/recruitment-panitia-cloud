const API = "/api";
const $ = (id) => document.getElementById(id);

function esc(s) {
  const d = document.createElement("div");
  d.textContent = s ?? "";
  return d.innerHTML;
}

function showMsg(text, type) {
  const m = $("msg");
  m.textContent = text;
  m.className = "msg " + type;
}

async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const body = await res.json();
  if (body.container_id) $("served-by").textContent = body.container_id;
  if (!res.ok) throw new Error(body.error || "Terjadi kesalahan");
  return body.data;
}

async function loadDivisions() {
  const divs = await api("/divisions");
  const opts = divs.map((d) => `<option value="${d.id}">${esc(d.name)}</option>`).join("");
  $("division").innerHTML = opts;
  $("f-division").innerHTML = '<option value="">Semua divisi</option>' + opts;
}

async function loadCandidates() {
  const q = new URLSearchParams();
  if ($("f-division").value) q.set("division_id", $("f-division").value);
  if ($("f-status").value) q.set("status", $("f-status").value);
  const rows = await api("/candidates" + (q.toString() ? "?" + q : ""));
  $("rows").innerHTML = rows.map((c) => `
    <tr>
      <td>${esc(c.name)}</td>
      <td>${esc(c.nim)}</td>
      <td>${esc(c.division)}</td>
      <td><a href="${esc(c.portfolio_url)}" target="_blank" rel="noopener">Link</a></td>
      <td><span class="badge ${c.status.split(" ")[0]}">${esc(c.status)}</span></td>
      <td>${c.score ?? "-"}</td>
      <td>
        <button class="score" data-act="score" data-id="${c.id}">Beri Skor</button>
        <button class="danger" data-act="del" data-id="${c.id}">Hapus</button>
      </td>
    </tr>`).join("") || '<tr><td colspan="7">Belum ada kandidat</td></tr>';
}

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/register", {
      method: "POST",
      body: JSON.stringify({
        name: $("name").value,
        nim: $("nim").value,
        division_id: Number($("division").value),
        portfolio_url: $("portfolio").value,
      }),
    });
    showMsg("Pendaftaran berhasil", "ok");
    e.target.reset();
    loadCandidates();
  } catch (err) {
    showMsg(err.message, "error");
  }
});

$("rows").addEventListener("click", async (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const id = btn.dataset.id;
  try {
    if (btn.dataset.act === "score") {
      const v = prompt("Masukkan skor (0-100):");
      if (v === null) return;
      await api(`/candidates/${id}/score`, {
        method: "PUT",
        body: JSON.stringify({ score: Number(v) }),
      });
    } else if (confirm("Hapus kandidat ini?")) {
      await api(`/candidates/${id}`, { method: "DELETE" });
    }
    loadCandidates();
  } catch (err) {
    alert(err.message);
  }
});

$("f-division").addEventListener("change", loadCandidates);
$("f-status").addEventListener("change", loadCandidates);

loadDivisions().then(loadCandidates).catch((e) => showMsg(e.message, "error"));
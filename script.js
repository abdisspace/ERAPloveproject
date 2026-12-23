/* ---------- setup ---------- */

const cfg = window.APP_CONFIG || {};
if (!cfg.SUPABASE_URL || cfg.SUPABASE_URL.includes("YOUR-PROJECT")) {
  document.body.innerHTML = `<p style="padding:2rem">Isi SUPABASE_URL dan SUPABASE_ANON_KEY di config.js dulu.</p>`;
  throw new Error("Missing Supabase config");
}
const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
const BUCKET = "photos";

const SWEET_LINES = [
  "Every small goal we reach is proof that we're growing together.",
  "You are the best goal I've ever found.",
  "Slowly is okay, as long as we're walking together.",
  "I want your midnights, your New Year's Day mess, and everything in between.",
  "Let's make our dreams come true, one checkmark at a time.",
];
const OPTIONS = {
  who: ["Abi", "Eko", "Together"],
  category: ["Food", "Places", "Activities", "Trips", "Home", "Gifts", "Other"],
  area: ["Money", "Home", "Travel", "Health", "Us", "Other"],
  status: ["Not started", "In progress", "Done"],
};
const EVAL_STATUS = ["Open", "Working on it", "Resolved"];

/* ---------- helpers ---------- */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const esc = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);
const formatDate = (iso) =>
  new Date(`${iso}T00:00`).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
const todayISO = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/* ---------- state (mirrors the database) ---------- */

let data = { goals: [], evaluations: [], albums: [] };
let activeTerm = "short";
let openAlbumId = null;
let currentPhoto = null;
let started = false;
const statFilters = { short: null, long: null };

const goalForm = $("#goal-form");
const field = (name) => goalForm.elements.namedItem(name);

/* ---------- auth ---------- */

function showAuth() {
  $("#auth-view").hidden = false;
  $("#app").hidden = true;
}

function showAuthError(message) {
  const el = $("#auth-error");
  el.textContent = message;
  el.hidden = false;
}

async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (session) startApp();
  else showAuth();

  sb.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") showAuth();
    if (session && !started) startApp();
  });

  $("#auth-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(e.target));
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) showAuthError(error.message);
  });

  $("#signup-btn").addEventListener("click", async () => {
    const form = $("#auth-form");
    if (!form.reportValidity()) return;
    const { email, password } = Object.fromEntries(new FormData(form));
    const { error } = await sb.auth.signUp({ email, password });
    showAuthError(error ? error.message : "Account created. If email confirmation is on, confirm it first, then sign in.");
  });

  $("#signout-btn").addEventListener("click", () => sb.auth.signOut());
}

/* ---------- data ---------- */

const fromGoal = (r) => ({
  id: r.id, term: r.term, title: r.title,
  who: r.who || "", category: r.category || "", area: r.area || "",
  due: r.due || "", status: r.status, notes: r.notes || "",
});

const fromEval = (r) => ({
  id: r.id, issue: r.issue, lesson: r.lesson || "", improvement: r.improvement || "",
  who: r.who || "", status: r.status, date: r.entry_date,
});

async function loadAll() {
  const [goals, evals, albums, photos] = await Promise.all([
    sb.from("goals").select("*").order("created_at"),
    sb.from("evaluations").select("*").order("created_at", { ascending: false }),
    sb.from("albums").select("*").order("created_at", { ascending: false }),
    sb.from("album_photos").select("*").order("created_at"),
  ]);
  const failed = [goals, evals, albums, photos].find((r) => r.error);
  if (failed) {
    console.error(failed.error);
    alert(`Couldn't load data: ${failed.error.message}`);
    return;
  }

  const urls = {};
  const paths = photos.data.map((p) => p.storage_path);
  if (paths.length) {
    const { data: signed, error } = await sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (!error) signed.forEach((s) => { urls[s.path] = s.signedUrl; });
  }

  data.goals = goals.data.map(fromGoal);
  data.evaluations = evals.data.map(fromEval);
  data.albums = albums.data.map((a) => ({
    id: a.id,
    name: a.name,
    date: a.album_date || "",
    photos: photos.data
      .filter((p) => p.album_id === a.id)
      .map((p) => ({ id: p.id, path: p.storage_path, url: urls[p.storage_path] || "" })),
  }));

  renderAll();
}

// Runs a write, then reloads so every screen matches the database
async function write(request, message) {
  const { error } = await request;
  if (error) {
    alert(`${message}: ${error.message}`);
    return false;
  }
  await loadAll();
  return true;
}

function subscribeToChanges() {
  sb.channel("couple")
    .on("postgres_changes", { event: "*", schema: "public" }, () => loadAll())
    .subscribe();
}

/* ---------- views ---------- */

function showView(name) {
  $$(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${name}`));
  $$(".tab").forEach((t) => t.classList.toggle("is-active", t.dataset.view === name));
  renderAll();
}

function renderAll() {
  renderDashboard();
  renderGoals();
  renderStatList("short");
  renderStatList("long");
  renderAlbums();
  renderEvaluations();
}

/* ---------- dashboard ---------- */

function renderDashboard() {
  for (const term of ["short", "long"]) {
    const list = data.goals.filter((g) => g.term === term);
    const total = list.length;
    const done = list.filter((g) => g.status === "Done").length;
    const pct = percent(done, total);

    $(`#${term}-total`).textContent = total;
    $(`#${term}-done`).textContent = done;
    $(`#${term}-progress`).textContent = `${pct}%`;
    $(`#${term}-bar`).innerHTML = `
      <div class="bar"><span style="width:${pct}%"></span></div>
      <p class="muted">${done} of ${total} done</p>`;

    const upcoming = list
      .filter((g) => g.status !== "Done" && g.due)
      .sort((a, b) => a.due.localeCompare(b.due))
      .slice(0, 4);
    $(`#${term}-upcoming`).innerHTML = upcoming.length
      ? upcoming.map((g) => `<li><strong>${esc(g.title)}</strong> <span class="muted">${formatDate(g.due)}</span></li>`).join("")
      : `<li class="muted">Add a due date to see what's next.</li>`;

    const keyOf = term === "short" ? (g) => g.category : (g) => g.area;
    const counts = {};
    list.forEach((g) => {
      const key = keyOf(g);
      if (key) counts[key] = (counts[key] || 0) + 1;
    });
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...entries.map(([, n]) => n));
    $(`#${term}-breakdown`).innerHTML = entries.length
      ? entries.map(([label, n]) => `
          <div class="row-bar">
            <span>${esc(label)}</span>
            <div class="bar"><span style="width:${(n / max) * 100}%"></span></div>
            <span class="muted">${n}</span>
          </div>`).join("")
      : `<p class="muted">No goals yet.</p>`;
  }
}

function renderStatList(term) {
  const panel = $(`#stat-panel-${term}`);
  const filter = statFilters[term];
  if (!filter) {
    panel.hidden = true;
    return;
  }
  const tests = {
    all: (g) => g.term === term,
    done: (g) => g.term === term && g.status === "Done",
    open: (g) => g.term === term && g.status !== "Done",
  };
  const titles = { all: "All goals", done: "Done", open: "Still open" };
  const label = term === "short" ? "short term" : "long term";
  const list = data.goals.filter(tests[filter]).sort(sortGoals);
  panel.hidden = false;
  $(`#stat-title-${term}`).textContent = `${titles[filter]}, ${label} (${list.length})`;
  $(`#stat-list-${term}`).innerHTML = list.length
    ? list.map(goalItem).join("")
    : `<li class="empty">Nothing here yet.</li>`;
}

/* ---------- goals ---------- */

const sortGoals = (a, b) =>
  (a.status === "Done") - (b.status === "Done") || (a.due || "9999").localeCompare(b.due || "9999");

function goalItem(g) {
  const meta = g.term === "short" ? `${esc(g.who)} · ${esc(g.category)}` : esc(g.area);
  const due = g.due ? ` · due ${formatDate(g.due)}` : "";
  return `
    <li class="goal ${g.status === "Done" ? "is-done" : ""}" data-id="${g.id}">
      <div>
        <h3>${esc(g.title)}</h3>
        <p class="muted">${meta}${due}</p>
        ${g.notes ? `<p class="notes">${esc(g.notes)}</p>` : ""}
      </div>
      <div class="goal-side">
        <select data-action="status" aria-label="Status">
          ${OPTIONS.status.map((s) => `<option ${s === g.status ? "selected" : ""}>${s}</option>`).join("")}
        </select>
        <button class="btn ghost" data-action="edit" type="button">Edit</button>
        <button class="btn ghost" data-action="delete" type="button">Delete</button>
      </div>
    </li>`;
}

function renderGoals() {
  $$(".seg").forEach((b) => b.classList.toggle("is-active", b.dataset.term === activeTerm));
  const list = data.goals.filter((g) => g.term === activeTerm).sort(sortGoals);
  $("#goal-list").innerHTML = list.length
    ? list.map(goalItem).join("")
    : `<li class="empty">No ${activeTerm} term goals yet. Add one above.</li>`;
}

function syncFormTerm() {
  goalForm.dataset.term = field("term").value;
}

function resetForm() {
  goalForm.reset();
  field("goalId").value = "";
  field("term").value = activeTerm;
  syncFormTerm();
  $("#form-title").textContent = "Add a goal";
  $("#cancel-edit").hidden = true;
}

function fillForm(goal) {
  field("goalId").value = goal.id;
  field("title").value = goal.title;
  field("term").value = goal.term;
  field("who").value = goal.who || OPTIONS.who[0];
  field("category").value = goal.category || OPTIONS.category[0];
  field("area").value = goal.area || OPTIONS.area[0];
  field("due").value = goal.due || "";
  field("status").value = goal.status;
  field("notes").value = goal.notes || "";
  syncFormTerm();
  $("#form-title").textContent = "Edit goal";
  $("#cancel-edit").hidden = false;
  goalForm.scrollIntoView({ behavior: "smooth", block: "start" });
}

function setupGoals() {
  const fillSelect = (name, values) => {
    field(name).innerHTML = values.map((v) => `<option>${v}</option>`).join("");
  };
  fillSelect("who", OPTIONS.who);
  fillSelect("category", OPTIONS.category);
  fillSelect("area", OPTIONS.area);
  fillSelect("status", OPTIONS.status);
  field("term").addEventListener("change", syncFormTerm);

  goalForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(goalForm));
    const isShort = f.term === "short";
    const row = {
      term: f.term,
      title: f.title.trim(),
      who: isShort ? f.who : null,
      category: isShort ? f.category : null,
      area: isShort ? null : f.area,
      due: f.due || null,
      status: f.status,
      notes: f.notes.trim() || null,
    };
    const request = f.goalId
      ? sb.from("goals").update(row).eq("id", f.goalId)
      : sb.from("goals").insert(row);
    if (await write(request, "Couldn't save goal")) {
      activeTerm = f.term;
      resetForm();
    }
  });

  $("#cancel-edit").addEventListener("click", resetForm);

  $$(".seg").forEach((b) =>
    b.addEventListener("click", () => {
      activeTerm = b.dataset.term;
      resetForm();
      renderGoals();
    })
  );

  for (const sel of ["#goal-list", "#stat-list-short", "#stat-list-long"]) {
    $(sel).addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-action]");
      if (!btn) return;
      const id = btn.closest(".goal").dataset.id;
      const goal = data.goals.find((g) => g.id === id);
      if (!goal) return;

      if (btn.dataset.action === "edit") {
        activeTerm = goal.term;
        showView("goals");
        fillForm(goal);
      }
      if (btn.dataset.action === "delete" && confirm(`Delete "${goal.title}"?`)) {
        await write(sb.from("goals").delete().eq("id", id), "Couldn't delete goal");
      }
    });

    $(sel).addEventListener("change", async (e) => {
      if (e.target.dataset.action !== "status") return;
      const id = e.target.closest(".goal").dataset.id;
      await write(sb.from("goals").update({ status: e.target.value }).eq("id", id), "Couldn't update status");
    });
  }

  resetForm();
}

/* ---------- dashboard stat cards ---------- */

function setupStatCards() {
  $$(".stat[data-filter]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const { term, filter } = btn.dataset;
      statFilters[term] = statFilters[term] === filter ? null : filter;
      $$(`.stat[data-term="${term}"]`).forEach((s) =>
        s.classList.toggle("is-active", s.dataset.filter === statFilters[term])
      );
      renderStatList(term);
    })
  );

  $$(".stat-close").forEach((btn) =>
    btn.addEventListener("click", () => {
      const term = btn.dataset.term;
      statFilters[term] = null;
      $$(`.stat[data-term="${term}"]`).forEach((s) => s.classList.remove("is-active"));
      renderStatList(term);
    })
  );
}

/* ---------- albums ---------- */

const currentAlbum = () => data.albums.find((a) => a.id === openAlbumId);

function renderAlbums() {
  if (openAlbumId && currentAlbum()) {
    renderAlbumDetail();
    return;
  }
  openAlbumId = null;
  $("#album-list-wrap").hidden = false;
  $("#album-detail").hidden = true;

  $("#album-grid").innerHTML = data.albums.length
    ? data.albums.map((a) => {
        const cover = a.photos[0]?.url;
        return `
          <button class="album-card" data-album="${a.id}" type="button">
            <div class="cover" style="${cover ? `background-image:url("${cover}")` : ""}"></div>
            <strong>${esc(a.name)}</strong>
            <span class="muted">${a.date ? formatDate(a.date) + " · " : ""}${a.photos.length} photos</span>
          </button>`;
      }).join("")
    : `<p class="muted">No albums yet. Make one for a trip, a date, or a random Tuesday.</p>`;
}

function renderAlbumDetail() {
  const album = currentAlbum();
  $("#album-list-wrap").hidden = true;
  $("#album-detail").hidden = false;
  $("#album-name").textContent = album.name;
  $("#album-meta").textContent = `${album.date ? formatDate(album.date) + " · " : ""}${album.photos.length} photos`;

  $("#photo-grid").innerHTML = album.photos.length
    ? album.photos.map((p) => `
        <button class="photo" data-photo="${p.id}" type="button">
          <img src="${p.url}" alt="Photo from ${esc(album.name)}" loading="lazy">
        </button>`).join("")
    : `<p class="muted">No photos yet. Add some moments.</p>`;
}

function compressImage(file, maxSize = 1280, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Could not compress image"))),
        "image/jpeg",
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read this image"));
    };
    img.src = url;
  });
}

function setupAlbums() {
  $("#album-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const ok = await write(
      sb.from("albums").insert({ name: f.name.trim(), album_date: f.date || null }),
      "Couldn't create album"
    );
    if (ok) e.target.reset();
  });

  $("#album-grid").addEventListener("click", (e) => {
    const card = e.target.closest("[data-album]");
    if (!card) return;
    openAlbumId = card.dataset.album;
    renderAlbums();
  });

  $("#back-albums").addEventListener("click", () => {
    openAlbumId = null;
    renderAlbums();
  });

  $("#photo-input").addEventListener("change", async (e) => {
    const album = currentAlbum();
    if (!album) return;
    $("#album-meta").textContent = "Uploading…";
    for (const file of [...e.target.files]) {
      try {
        const blob = await compressImage(file);
        const path = `${album.id}/${crypto.randomUUID()}.jpg`;
        const upload = await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg" });
        if (upload.error) throw upload.error;
        const insert = await sb.from("album_photos").insert({ album_id: album.id, storage_path: path });
        if (insert.error) throw insert.error;
      } catch (err) {
        alert(`${file.name}: ${err.message}`);
      }
    }
    e.target.value = "";
    await loadAll();
  });

  $("#photo-grid").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-photo]");
    const album = currentAlbum();
    if (!btn || !album) return;
    currentPhoto = album.photos.find((p) => p.id === btn.dataset.photo);
    if (!currentPhoto) return;
    $("#lightbox-img").src = currentPhoto.url;
    $("#lightbox").showModal();
  });

  $("#lb-close").addEventListener("click", () => $("#lightbox").close());

  $("#lb-delete").addEventListener("click", async () => {
    if (!currentPhoto || !confirm("Delete this photo?")) return;
    await sb.storage.from(BUCKET).remove([currentPhoto.path]);
    $("#lightbox").close();
    await write(sb.from("album_photos").delete().eq("id", currentPhoto.id), "Couldn't delete photo");
  });
}

/* ---------- evaluation ---------- */

function evalRow(label, text) {
  return text ? `<p class="eval-row"><strong>${label}</strong> ${esc(text)}</p>` : "";
}

function evalItem(entry) {
  return `
    <li class="goal ${entry.status === "Resolved" ? "is-done" : ""}" data-id="${entry.id}">
      <div>
        ${evalRow("Issue", entry.issue)}
        ${evalRow("Lesson", entry.lesson)}
        ${evalRow("Improvement area", entry.improvement)}
        <p class="muted">${esc(entry.who)} · ${formatDate(entry.date)}</p>
      </div>
      <div class="goal-side">
        <select data-action="eval-status" aria-label="Status">
          ${EVAL_STATUS.map((s) => `<option ${s === entry.status ? "selected" : ""}>${s}</option>`).join("")}
        </select>
        <button class="btn ghost" data-action="eval-delete" type="button">Delete</button>
      </div>
    </li>`;
}

function renderEvaluations() {
  const entries = [...data.evaluations].sort((a, b) => b.date.localeCompare(a.date));
  $("#eval-list").innerHTML = entries.length
    ? entries.map(evalItem).join("")
    : `<li class="empty">No entries yet. What happened, and what did you learn?</li>`;
}

function setupEvaluation() {
  const form = $("#eval-form");
  const fillSelect = (name, values) => {
    form.elements.namedItem(name).innerHTML = values.map((v) => `<option>${v}</option>`).join("");
  };
  fillSelect("who", OPTIONS.who);
  fillSelect("status", EVAL_STATUS);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const issue = f.issue.trim();
    if (!issue) return;
    const ok = await write(
      sb.from("evaluations").insert({
        issue,
        lesson: f.lesson.trim() || null,
        improvement: f.improvement.trim() || null,
        who: f.who,
        status: f.status,
        entry_date: todayISO(),
      }),
      "Couldn't save entry"
    );
    if (ok) form.reset();
  });

  const list = $("#eval-list");
  list.addEventListener("click", async (e) => {
    const btn = e.target.closest('button[data-action="eval-delete"]');
    if (!btn || !confirm("Delete this entry?")) return;
    const id = btn.closest(".goal").dataset.id;
    await write(sb.from("evaluations").delete().eq("id", id), "Couldn't delete entry");
  });

  list.addEventListener("change", async (e) => {
    if (e.target.dataset.action !== "eval-status") return;
    const id = e.target.closest(".goal").dataset.id;
    await write(sb.from("evaluations").update({ status: e.target.value }).eq("id", id), "Couldn't update status");
  });
}

/* ---------- sky sparkles ---------- */

const SPARKLE_SVG = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 0C12.6 7.4 16.6 11.4 24 12C16.6 12.6 12.6 16.6 12 24C11.4 16.6 7.4 12.6 0 12C7.4 11.4 11.4 7.4 12 0Z" fill="#FFC93C"/>
  </svg>`;

function spawnStars() {
  const sky = $(".sky");
  const count = window.innerWidth < 700 ? 10 : 18;
  for (let i = 0; i < count; i++) {
    const star = document.createElement("span");
    const size = 14 + Math.random() * 12;
    star.className = "star";
    star.style.left = `${Math.random() * 96}%`;
    star.style.top = `${Math.random() * 96}%`;
    star.style.width = star.style.height = `${size}px`;
    star.style.animationDelay = `${-Math.random() * 4}s`;
    star.style.animationDuration = `${2.2 + Math.random() * 2.5}s`;
    star.innerHTML = SPARKLE_SVG;
    sky.appendChild(star);
  }
}

/* ---------- start ---------- */

function startApp() {
  started = true;
  $("#auth-view").hidden = true;
  $("#app").hidden = false;

  $("#sweet-note").textContent = SWEET_LINES[new Date().getDate() % SWEET_LINES.length];
  setupGoals();
  setupStatCards();
  setupAlbums();
  setupEvaluation();
  $$(".tab").forEach((t) => t.addEventListener("click", () => showView(t.dataset.view)));

  subscribeToChanges();
  loadAll();
  // Fallback: refresh every 15 seconds so both screens stay in sync
  setInterval(loadAll, 15000);
}

spawnStars();
boot();

(() => {
  const $ = (id) => document.getElementById(id);

  const STORAGE_KEY_NOTES = "aurastudy_notes_v1";
  const STORAGE_KEY_LYRICS = "aurastudy_lyrics_v1";
  const STORAGE_KEY_PREFS = "aurastudy_listen_prefs_v5";
  const STORAGE_KEY_ACCOUNT = "aurastudy_account_v1";
  const STORAGE_KEY_CLOUD = "aurastudy_cloud_v1";

  const state = {
    notes: [],
    activeNoteId: null,
    view: "notes",
    audioUrl: null,
    audioFile: null,
    bgUrl: null,
    parsedLyrics: [],
    lastLyricText: "",
    swapTimer: null,
    syncOffset: 0,
    stampIndex: 0,
    bgFit: "cover",
    lastVolume: 0.85,
    mode: "light",
    account: {
      name: "Student",
      nickname: "",
      email: "",
      status: "",
      bio: "",
      avatarData: "",
      geminiKey: "",
    },
    currentQuiz: [],
    quizAnswered: {},
  };

  const audio = $("audio-el");
  const lyricsInput = $("lyrics-input");
  const seekBar = $("seek-bar");
  const volBar = $("volume-bar");

  let toastTimer = null;
  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.remove("is-hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("is-hidden"), 2800);
  }

  // ---------- Theme & Mode (Visual Swatch Picker) ----------
  // The default accent is black or white, so the interface stays neutral.
  // Colors here are the light-mode accent for each option.
  const PALETTES = [
    { id: "ink", name: "Sage", colors: ["#437151"] },
    { id: "green", name: "Pine", colors: ["#2F5D50"] },
    { id: "blue", name: "Slate", colors: ["#4A6B82"] },
    { id: "amber", name: "Terracotta", colors: ["#9A5A2F"] },
  ];

  function renderPaletteGrids(activeId) {
    const grid = $("modal-palette-grid");
    if (!grid) return;
    grid.innerHTML = "";
    PALETTES.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `swatch${p.id === activeId ? " is-active" : ""}`;
      btn.style.background = p.colors[0];
      btn.title = p.name;
      btn.setAttribute("aria-label", p.name);
      btn.setAttribute("aria-pressed", String(p.id === activeId));
      btn.addEventListener("click", () => applyTheme(p.id));
      grid.appendChild(btn);
    });
  }

  function applyTheme(theme) {
    const valid = PALETTES.some((p) => p.id === theme) ? theme : "ink";
    document.documentElement.setAttribute("data-theme", valid);
    renderPaletteGrids(valid);
    savePrefs();
  }

  function applyMode(mode) {
    state.mode = mode === "light" ? "light" : "dark";
    document.documentElement.setAttribute("data-mode", state.mode);
    document.querySelector('meta[name="theme-color"]').content = state.mode === "light" ? "#F7F5F0" : "#141413";
    $("mode-toggle-btn").textContent = state.mode === "light" ? "Switch to dark" : "Switch to light";
    savePrefs();
  }

  // ---------- Profile menu ----------
  function setProfileMenuOpen(open) {
    $("profile-menu").classList.toggle("is-hidden", !open);
    $("account-btn").setAttribute("aria-expanded", String(open));
  }

  $("account-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    const opening = $("profile-menu").classList.contains("is-hidden");
    if (opening) syncAccountUI();
    setProfileMenuOpen(opening);
  });
  document.addEventListener("click", (e) => {
    if (!$("profile-menu").contains(e.target) && !$("account-btn").contains(e.target)) {
      setProfileMenuOpen(false);
    }
  });
  $("menu-open-settings").addEventListener("click", () => {
    setProfileMenuOpen(false);
    openSettings();
  });
  $("menu-edit-profile").addEventListener("click", () => {
    setProfileMenuOpen(false);
    openSettings("settings-profile");
  });
  $("menu-export-notes").addEventListener("click", () => {
    setProfileMenuOpen(false);
    $("export-notes-btn").click();
  });

  $("mode-toggle-btn").addEventListener("click", () => {
    applyMode(state.mode === "dark" ? "light" : "dark");
  });

  // ---------- Account Modal ----------
  function loadAccount() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_ACCOUNT) || "{}");
      state.account = { ...state.account, ...saved };
    } catch {
      // ignore
    }
    syncAccountUI();
  }

  function renderAvatarEl(el, dataUrl, fallbackInitial) {
    if (!el) return;
    if (dataUrl) {
      el.innerHTML = `<img src="${dataUrl}" alt="Profile" />`;
    } else {
      el.textContent = fallbackInitial;
    }
  }

  function syncAccountUI() {
    const displayLabel = (state.account.nickname || state.account.name || "Student").trim();
    const initial = displayLabel.charAt(0).toUpperCase() || "S";
    renderAvatarEl($("header-avatar"), state.account.avatarData, initial);
    renderAvatarEl($("modal-avatar"), state.account.avatarData, initial);
    renderAvatarEl($("menu-avatar"), state.account.avatarData, initial);
    if ($("remove-avatar-btn")) {
      $("remove-avatar-btn").classList.toggle("is-hidden", !state.account.avatarData);
    }
    $("profile-menu-name").textContent = displayLabel;
    $("profile-menu-meta").textContent = state.account.email || state.account.status || "";
    $("acct-name").value = state.account.name || "";
    if ($("acct-nickname")) $("acct-nickname").value = state.account.nickname || "";
    $("acct-email").value = state.account.email || "";
    if ($("acct-status")) $("acct-status").value = state.account.status || "";
    $("acct-bio").value = state.account.bio || "";
    if ($("acct-gemini-key")) $("acct-gemini-key").value = state.account.geminiKey || "";
  }

  if ($("upload-avatar-btn")) {
    $("upload-avatar-btn").addEventListener("click", () => $("avatar-upload-input").click());
  }
  if ($("avatar-upload-input")) {
    $("avatar-upload-input").addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        state.account.avatarData = String(reader.result || "");
        syncAccountUI();
        showToast("Photo selected. Save changes to keep it.");
      };
      reader.readAsDataURL(file);
    });
  }
  if ($("remove-avatar-btn")) {
    $("remove-avatar-btn").addEventListener("click", () => {
      state.account.avatarData = "";
      syncAccountUI();
    });
  }

  function setAccountModalOpen(open) {
    $("account-modal").classList.toggle("is-hidden", !open);
  }

  function openSettings(sectionId) {
    syncAccountUI();
    syncCloudUI();
    setAccountModalOpen(true);
    if (sectionId) $(sectionId).scrollIntoView({ block: "start" });
  }
  $("close-account-btn").addEventListener("click", () => setAccountModalOpen(false));
  $("account-modal").addEventListener("click", (e) => {
    if (e.target === $("account-modal")) setAccountModalOpen(false);
  });

  $("save-account-btn").addEventListener("click", () => {
    state.account = {
      name: $("acct-name").value.trim() || "Student",
      nickname: $("acct-nickname") ? $("acct-nickname").value.trim() : "",
      email: $("acct-email").value.trim(),
      status: $("acct-status") ? $("acct-status").value.trim() : "",
      bio: $("acct-bio").value.trim(),
      avatarData: state.account.avatarData || "",
      geminiKey: $("acct-gemini-key") ? $("acct-gemini-key").value.trim() : state.account.geminiKey,
    };
    localStorage.setItem(STORAGE_KEY_ACCOUNT, JSON.stringify(state.account));
    readCloudInputs();
    scheduleCloudSave();
    syncAccountUI();
    setAccountModalOpen(false);
    showToast("Changes saved");
  });

  $("export-notes-btn").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(state.notes, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "aurastudy-notes.json";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Notes exported as JSON");
  });

  $("clear-data-btn").addEventListener("click", () => {
    if (!confirm("Reset all saved notes, lyrics, and settings?")) return;
    localStorage.clear();
    location.reload();
  });

  // ---------- Listen Drawer ----------
  function setDrawerOpen(open) {
    const drawer = $("settings-drawer");
    drawer.classList.toggle("is-open", open);
    drawer.setAttribute("aria-hidden", String(!open));
    $("toggle-drawer-btn").setAttribute("aria-expanded", String(open));
  }

  $("toggle-drawer-btn").addEventListener("click", () => {
    setDrawerOpen(!$("settings-drawer").classList.contains("is-open"));
  });
  $("close-drawer-btn").addEventListener("click", () => setDrawerOpen(false));

  // ---------- Views ----------
  function setView(view) {
    state.view = view;
    ["notes", "listen", "focus"].forEach((v) => {
      $(`view-${v}`).classList.toggle("is-hidden", v !== view);
      $(`tab-${v}`).classList.toggle("is-active", v === view);
      if (v === view) $(`tab-${v}`).setAttribute("aria-current", "page");
      else $(`tab-${v}`).removeAttribute("aria-current");
    });
    document.body.classList.toggle("listen-mode", view === "listen");
    if (view !== "focus") document.body.classList.remove("zen");
    if (view !== "listen") setDrawerOpen(false);
    updateMiniPlayerVisibility();
  }

  $("tab-notes").addEventListener("click", () => setView("notes"));
  $("tab-listen").addEventListener("click", () => setView("listen"));
  $("back-to-notes-btn").addEventListener("click", () => setView("notes"));
  $("mini-open-btn").addEventListener("click", () => setView("listen"));

  function updateMiniPlayerVisibility() {
    const show = state.view !== "listen" && Boolean(state.audioUrl);
    $("mini-player").classList.toggle("is-hidden", !show);
  }

  // ---------- Visual Prefs ----------
  function savePrefs() {
    const prefs = {
      theme: document.documentElement.getAttribute("data-theme") || "ink",
      mode: state.mode,
      dark: Number($("bg-dark").value),
      fit: state.bgFit,
      lyricSize: $("lyric-size-select").value,
      lyricAnim: $("lyric-anim-select") ? $("lyric-anim-select").value : "glitch-snap",
      offset: state.syncOffset,
    };
    localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(prefs));
  }

  function loadPrefs() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_PREFS) || "{}");
      const savedTheme = PALETTES.some((p) => p.id === saved.theme) ? saved.theme : "ink";
      document.documentElement.setAttribute("data-theme", savedTheme);
      renderPaletteGrids(savedTheme);
      if (saved.mode) applyMode(saved.mode);
      if (typeof saved.dark === "number") $("bg-dark").value = saved.dark;
      if (saved.fit === "contain" || saved.fit === "cover") state.bgFit = saved.fit;
      if (saved.lyricSize) $("lyric-size-select").value = saved.lyricSize;
      if (saved.lyricAnim && $("lyric-anim-select")) $("lyric-anim-select").value = saved.lyricAnim;
      if (typeof saved.offset === "number") state.syncOffset = saved.offset;
    } catch {
      // ignore
    }
    applyVisualPrefs();
  }

  function applyVisualPrefs() {
    const dark = Number($("bg-dark").value);
    $("dark-val").textContent = `${dark}%`;
    $("stage-bg").style.backgroundSize = state.bgFit;
    $("stage-overlay").style.backgroundColor = `rgba(0, 0, 0, ${dark / 100})`;
    $("bg-fit-btn").textContent = state.bgFit === "cover" ? "Cover" : "Contain";
    const size = $("lyric-size-select").value;
    $("lyrics-stage").className = `lyrics-stage lyric-size-${size}`;
    $("offset-label").textContent = `${state.syncOffset >= 0 ? "+" : ""}${state.syncOffset.toFixed(1)}s`;
  }

  $("bg-dark").addEventListener("input", () => { applyVisualPrefs(); savePrefs(); });
  $("lyric-size-select").addEventListener("change", () => { applyVisualPrefs(); savePrefs(); });
  if ($("lyric-anim-select")) $("lyric-anim-select").addEventListener("change", () => { savePrefs(); });
  $("bg-fit-btn").addEventListener("click", () => {
    state.bgFit = state.bgFit === "cover" ? "contain" : "cover";
    applyVisualPrefs();
    savePrefs();
  });

  // ---------- Study Notes ----------
  function loadNotes() {
    try {
      state.notes = JSON.parse(localStorage.getItem(STORAGE_KEY_NOTES) || "[]");
    } catch {
      state.notes = [];
    }
    if (state.notes.length === 0) {
      state.notes.push({
        id: crypto.randomUUID(),
        title: "Welcome to AuraStudy",
        tags: "guide, focus",
        body: "Notes are saved in this browser.\n\nTo make key notes from a PDF, image, or document, add a Gemini API key in Settings, then choose Import file.\n\nOn the Listen tab, add a cover, an audio file, and lyrics to follow along while you study.",
        updatedAt: Date.now(),
      });
      persistNotes();
    }
    state.activeNoteId = state.notes[0].id;
    renderNotesList();
    loadActiveNoteIntoEditor();
  }

  function persistNotes() {
    localStorage.setItem(STORAGE_KEY_NOTES, JSON.stringify(state.notes));
    $("save-status").textContent = "Saved";
    scheduleCloudSave();
  }

  function renderNotesList() {
    const query = $("note-search").value.trim().toLowerCase();
    const list = $("notes-list");
    list.innerHTML = "";

    const filtered = state.notes
      .filter((n) => {
        if (!query) return true;
        return (
          n.title.toLowerCase().includes(query) ||
          n.body.toLowerCase().includes(query) ||
          (n.tags || "").toLowerCase().includes(query)
        );
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);

    if (filtered.length === 0) {
      list.innerHTML = `<p class="note-item-preview">No matching notes.</p>`;
      return;
    }

    for (const note of filtered) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `note-item${note.id === state.activeNoteId ? " is-active" : ""}`;
      btn.innerHTML = `
        <div class="note-item-title">${escapeHtml(note.title || "Untitled Note")}</div>
        <div class="note-item-preview">${escapeHtml(note.body || "Empty note")}</div>
      `;
      btn.addEventListener("click", () => {
        state.activeNoteId = note.id;
        renderNotesList();
        loadActiveNoteIntoEditor();
      });
      list.appendChild(btn);
    }
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function loadActiveNoteIntoEditor() {
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    if (!note) return;
    $("note-title").value = note.title;
    $("note-tags").value = note.tags || "";
    $("note-body").value = note.body;
  }

  function updateActiveNote() {
    const note = state.notes.find((n) => n.id === state.activeNoteId);
    if (!note) return;
    note.title = $("note-title").value;
    note.tags = $("note-tags").value;
    note.body = $("note-body").value;
    note.updatedAt = Date.now();
    $("save-status").textContent = "Saving...";
    persistNotes();
    renderNotesList();
  }

  $("note-title").addEventListener("input", updateActiveNote);
  $("note-tags").addEventListener("input", updateActiveNote);
  $("note-body").addEventListener("input", updateActiveNote);
  $("note-search").addEventListener("input", renderNotesList);

  $("new-note-btn").addEventListener("click", () => {
    const newNote = { id: crypto.randomUUID(), title: "New Study Note", tags: "", body: "", updatedAt: Date.now() };
    state.notes.unshift(newNote);
    state.activeNoteId = newNote.id;
    persistNotes();
    renderNotesList();
    loadActiveNoteIntoEditor();
    $("note-title").focus();
  });

  $("delete-note-btn").addEventListener("click", () => {
    if (state.notes.length <= 1) {
      showToast("Keep at least one note");
      return;
    }
    state.notes = state.notes.filter((n) => n.id !== state.activeNoteId);
    state.activeNoteId = state.notes[0].id;
    persistNotes();
    renderNotesList();
    loadActiveNoteIntoEditor();
    showToast("Note deleted");
  });

  // ---------- PDF / Image / Doc Extractor (Gemini API) ----------
  $("extract-doc-btn").addEventListener("click", () => $("doc-upload-input").click());

  function setExtractStatus(visible, text = "") {
    $("extract-status").classList.toggle("is-hidden", !visible);
    if (text) $("extract-status-text").textContent = text;
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        resolve(res.split(",")[1] || "");
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function extractTextFromPdf(file) {
    if (!window.pdfjsLib) throw new Error("PDF.js failed to load. Check your internet connection.");
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const buffer = await file.arrayBuffer();
    const pdf = await window.pdfjsLib.getDocument({ data: buffer }).promise;
    const chunks = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      chunks.push(content.items.map((item) => item.str).join(" "));
    }
    return chunks.join("\n\n");
  }

  async function extractTextFromDocx(file) {
    if (!window.mammoth) throw new Error("Mammoth.js failed to load. Check your internet connection.");
    const buffer = await file.arrayBuffer();
    const result = await window.mammoth.extractRawText({ arrayBuffer: buffer });
    return result.value || "";
  }

  async function callGeminiCondense({ text, imageBase64, mimeType, apiKey }) {
    const prompt =
      "You are a strict study note condenser. Extract all facts from the provided content and remove all unnecessary filler words. " +
      "Output ONLY two sections:\n" +
      "1) Word - Meaning\n" +
      "Format each line strictly as: Term - short meaning\n" +
      "2) Key Notes\n" +
      "Concise bullet points.\n" +
      "STRICT RULE: Use ONLY words, terms, and facts that appear in the provided PDF, document, or image. Do NOT invent or add outside information." +
      (text ? `\n\nSOURCE CONTENT:\n${text}` : "");

    return await callGemini(prompt, { imageBase64, mimeType, apiKeyOverride: apiKey });
  }

  $("doc-upload-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const apiKey = (state.account.geminiKey || "").trim();
    if (!apiKey) {
      setAccountModalOpen(true);
      showToast("Add your Gemini API key in Settings first");
      return;
    }

    try {
      setExtractStatus(true, `Processing "${file.name}"...`);
      let condensed = "";

      if (file.type.startsWith("image/")) {
        const b64 = await fileToBase64(file);
        condensed = await callGeminiCondense({ imageBase64: b64, mimeType: file.type, apiKey });
      } else if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
        const text = await extractTextFromPdf(file);
        condensed = await callGeminiCondense({ text, apiKey });
      } else if (/\.docx$/i.test(file.name)) {
        const text = await extractTextFromDocx(file);
        condensed = await callGeminiCondense({ text, apiKey });
      } else {
        const text = await file.text();
        condensed = await callGeminiCondense({ text, apiKey });
      }

      if (!condensed) throw new Error("No text could be generated from this file.");

      const newNote = {
        id: crypto.randomUUID(),
        title: file.name.replace(/\.[^/.]+$/, ""),
        tags: "extracted, key-notes",
        body: condensed,
        updatedAt: Date.now(),
      };
      state.notes.unshift(newNote);
      state.activeNoteId = newNote.id;
      persistNotes();
      renderNotesList();
      loadActiveNoteIntoEditor();
      showToast(`Created condensed notes from "${file.name}"`);
    } catch (err) {
      showToast(err.message || "Failed to extract document");
    } finally {
      setExtractStatus(false);
    }
  });

  // ---------- Instant Zero-Delay GLITCH Text Transition ----------
  const LYRIC_ANIMS = ["anim-glitch-snap", "anim-glitch-slice", "anim-glitch-flicker", "anim-glitch-none"];

  function setSingleLyric(text) {
    if (text === state.lastLyricText) return;
    state.lastLyricText = text;
    $("mini-lyric").textContent = text;

    const wrap = $("lyric-glass-card");
    const el = $("lyric-active");
    const sel = $("lyric-anim-select") ? $("lyric-anim-select").value : "glitch-snap";
    const animClass = `anim-${sel}`;

    clearTimeout(state.swapTimer);
    el.textContent = text;
    wrap.classList.remove("is-exiting", "is-visible", ...LYRIC_ANIMS);
    wrap.classList.add(animClass);
    void wrap.offsetWidth; // trigger reflow immediately — 0ms delay
    wrap.classList.add("is-visible");
  }

  function parseLyrics(raw) {
    const lines = raw.split(/\r?\n/);
    const timed = [];
    const timeRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

    for (const line of lines) {
      const matches = [...line.matchAll(timeRegex)];
      const text = line.replace(timeRegex, "").trim();
      if (!text && matches.length === 0) continue;

      if (matches.length > 0) {
        for (const m of matches) {
          const min = Number(m[1]);
          const sec = Number(m[2]);
          const ms = m[3] ? Number(m[3].padEnd(3, "0")) : 0;
          timed.push({ time: min * 60 + sec + ms / 1000, text: text || "♪" });
        }
      }
    }

    timed.sort((a, b) => a.time - b.time);
    state.parsedLyrics = timed;
    renderLyricsAtTime(audio.currentTime || 0);
  }

  function setLyricNeighbors(idx) {
    const lines = state.parsedLyrics;
    $("lyric-prev").textContent = idx - 1 >= 0 ? lines[idx - 1].text : "";
    $("lyric-next").textContent = idx + 1 < lines.length ? lines[idx + 1].text : "";
  }

  function renderLyricsAtTime(currentTime) {
    if (state.parsedLyrics.length === 0) {
      setLyricNeighbors(-2);
      setSingleLyric(
        lyricsInput.value.trim()
          ? "Press S to stamp lines, or sync with AI in Track setup"
          : "Add audio and lyrics to start"
      );
      return;
    }

    const t = currentTime + state.syncOffset;
    let activeIdx = -1;
    for (let i = 0; i < state.parsedLyrics.length; i++) {
      if (state.parsedLyrics[i].time <= t) activeIdx = i;
      else break;
    }

    setLyricNeighbors(activeIdx);
    setSingleLyric(activeIdx >= 0 ? state.parsedLyrics[activeIdx].text : "♪");
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function formatLrcTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const cs = Math.floor((sec % 1) * 100);
    return `[${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}]`;
  }

  function setSyncStatus(visible, text = "") {
    const el = $("sync-status");
    if (!el) return;
    el.classList.toggle("is-hidden", !visible);
    if (text) el.textContent = text;
  }

  function evenSpaceAutoSync(rawLines) {
    const duration = Number.isFinite(audio.duration) && audio.duration > 5 ? audio.duration : rawLines.length * 4;
    const step = (duration - 2) / rawLines.length;
    const synced = rawLines.map((line, i) => `${formatLrcTime(i * step)} ${line}`).join("\n");
    lyricsInput.value = synced;
    localStorage.setItem(STORAGE_KEY_LYRICS, synced);
    parseLyrics(synced);
    return { count: rawLines.length, duration };
  }

  $("auto-sync-btn").addEventListener("click", async () => {
    const rawLines = lyricsInput.value
      .split(/\r?\n/)
      .map((l) => l.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, "").trim())
      .filter(Boolean);

    const apiKey = (state.account.geminiKey || "").trim();

    // Use Gemini API to listen to the MP3 and return accurate LRC timestamps
    if (state.audioFile && apiKey) {
      const btn = $("auto-sync-btn");
      const maxInlineBytes = 19 * 1024 * 1024; // ~19MB inline data limit
      if (state.audioFile.size > maxInlineBytes) {
        if (rawLines.length > 0) {
          const { count, duration } = evenSpaceAutoSync(rawLines);
          showToast(`MP3 is over 19MB — evenly synced ${count} lines (${formatTime(duration)})`);
        } else {
          showToast("MP3 is over 19MB for AI sync. Paste lyrics first to evenly sync.");
        }
        return;
      }

      try {
        btn.disabled = true;
        setSyncStatus(true, "Listening to MP3 & syncing lyrics with Gemini...");
        const b64 = await fileToBase64(state.audioFile);
        const mimeType = state.audioFile.type || "audio/mpeg";

        const prompt = rawLines.length > 0
          ? "Listen carefully to this audio track and synchronize the EXACT lyrics provided below to the vocal timings. " +
            "Output ONLY valid LRC format lines like [mm:ss.xx] lyric line. Do not add commentary, headers, or markdown code fences.\n\n" +
            "LYRICS TO SYNC:\n" + rawLines.join("\n")
          : "Listen carefully to this audio track, transcribe the sung/spoken lyrics, and output accurate timestamps in standard LRC format: [mm:ss.xx] lyric line. " +
            "Output ONLY the LRC lines with no commentary or markdown code fences.";

        const raw = await callGemini(prompt, { imageBase64: b64, mimeType });
        const cleaned = raw
          .replace(/^```[a-z]*\s*/i, "")
          .replace(/```$/i, "")
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => /\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/.test(l))
          .join("\n");

        if (!cleaned) throw new Error("Gemini did not return timed LRC lines.");

        lyricsInput.value = cleaned;
        localStorage.setItem(STORAGE_KEY_LYRICS, cleaned);
        parseLyrics(cleaned);
        showToast(`AI Auto-Synced ${state.parsedLyrics.length} lines from MP3!`);
      } catch (err) {
        if (rawLines.length > 0) {
          const { count, duration } = evenSpaceAutoSync(rawLines);
          showToast(`AI sync unavailable — evenly synced ${count} lines (${formatTime(duration)})`);
        } else {
          showToast(err.message || "AI Auto-Sync failed");
        }
      } finally {
        btn.disabled = false;
        setSyncStatus(false);
      }
      return;
    }

    // Fallback when no MP3 is loaded yet or no API key is set
    if (rawLines.length === 0) {
      showToast(state.audioFile ? "Add your Gemini API key in Settings to transcribe and sync" : "Upload an MP3 or paste lyrics first to Auto-Sync");
      return;
    }
    const { count, duration } = evenSpaceAutoSync(rawLines);
    showToast(`Auto-synced ${count} lines across ${formatTime(duration)}`);
  });

  function stampCurrentLine() {
    const lines = lyricsInput.value.split(/\r?\n/);
    if (!lyricsInput.value.trim()) {
      showToast("Add lyrics lines before stamping");
      return;
    }
    if (state.stampIndex >= lines.length) state.stampIndex = 0;
    while (state.stampIndex < lines.length && !lines[state.stampIndex].trim()) state.stampIndex++;
    if (state.stampIndex >= lines.length) {
      state.stampIndex = 0;
      showToast("Reached end of lyrics — reset to top");
      return;
    }
    const clean = lines[state.stampIndex].replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, "").trim();
    lines[state.stampIndex] = `${formatLrcTime(audio.currentTime || 0)} ${clean}`;
    state.stampIndex++;

    const updated = lines.join("\n");
    lyricsInput.value = updated;
    localStorage.setItem(STORAGE_KEY_LYRICS, updated);
    parseLyrics(updated);
    showToast(`Stamped line ${state.stampIndex} at ${formatTime(audio.currentTime || 0)}`);
  }

  $("stamp-line-btn").addEventListener("click", stampCurrentLine);

  $("offset-minus-btn").addEventListener("click", () => {
    state.syncOffset = Math.round((state.syncOffset - 0.2) * 10) / 10;
    applyVisualPrefs();
    savePrefs();
    renderLyricsAtTime(audio.currentTime || 0);
  });
  $("offset-plus-btn").addEventListener("click", () => {
    state.syncOffset = Math.round((state.syncOffset + 0.2) * 10) / 10;
    applyVisualPrefs();
    savePrefs();
    renderLyricsAtTime(audio.currentTime || 0);
  });

  lyricsInput.addEventListener("input", () => {
    localStorage.setItem(STORAGE_KEY_LYRICS, lyricsInput.value);
    parseLyrics(lyricsInput.value);
    scheduleCloudSave();
  });

  // ---------- Media Loading ----------
  function handleImageFile(file) {
    if (state.bgUrl) URL.revokeObjectURL(state.bgUrl);
    state.bgUrl = URL.createObjectURL(file);
    $("stage-bg").style.backgroundImage = `url("${state.bgUrl}")`;
    showToast(`Loaded cover image "${file.name}"`);
  }

  function handleAudioFile(file) {
    if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
    state.audioFile = file;
    state.audioUrl = URL.createObjectURL(file);
    audio.src = state.audioUrl;
    audio.volume = Number(volBar.value);
    const title = file.name.replace(/\.[^/.]+$/, "");
    $("stage-song-label").textContent = file.name;
    $("player-song-title").textContent = title;
    $("mini-title").textContent = title;
    updateMiniPlayerVisibility();
    showToast(`Loaded "${file.name}"`);
  }

  function handleLrcFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      lyricsInput.value = text;
      localStorage.setItem(STORAGE_KEY_LYRICS, text);
      parseLyrics(text);
      showToast(`Loaded lyrics "${file.name}"`);
    };
    reader.readAsText(file);
  }

  $("upload-bg-btn").addEventListener("click", () => $("listen-bg-input").click());
  $("listen-bg-input").addEventListener("change", (e) => { const f = e.target.files?.[0]; if (f) handleImageFile(f); });
  $("upload-mp3-btn").addEventListener("click", () => $("listen-audio-input").click());
  $("listen-audio-input").addEventListener("change", (e) => { const f = e.target.files?.[0]; if (f) handleAudioFile(f); });
  $("upload-lrc-btn").addEventListener("click", () => $("listen-lrc-input").click());
  $("listen-lrc-input").addEventListener("change", (e) => { const f = e.target.files?.[0]; if (f) handleLrcFile(f); });

  const stage = $("listen-stage");
  ["dragenter", "dragover"].forEach((evt) => {
    stage.addEventListener(evt, (e) => { e.preventDefault(); $("drop-indicator").classList.remove("is-hidden"); });
  });
  ["dragleave", "drop"].forEach((evt) => {
    stage.addEventListener(evt, (e) => { e.preventDefault(); $("drop-indicator").classList.add("is-hidden"); });
  });
  stage.addEventListener("drop", (e) => {
    for (const file of [...(e.dataTransfer?.files || [])]) {
      if (file.type.startsWith("image/")) handleImageFile(file);
      else if (file.type.startsWith("audio/") || /\.(mp3|m4a|wav|ogg)$/i.test(file.name)) handleAudioFile(file);
      else if (/\.(lrc|txt)$/i.test(file.name)) handleLrcFile(file);
    }
  });

  function togglePlay() {
    if (!state.audioUrl) { showToast("Upload an audio file in Settings first"); return; }
    if (audio.paused) audio.play(); else audio.pause();
  }

  $("audio-play-btn").addEventListener("click", togglePlay);
  $("mini-play-btn").addEventListener("click", togglePlay);
  const PLAY_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>';
  const PAUSE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" fill="currentColor"/></svg>';
  function setPlayIcon(btn, playing) {
    btn.innerHTML = playing ? PAUSE_ICON : PLAY_ICON;
    btn.setAttribute("aria-label", playing ? "Pause" : "Play");
  }
  audio.addEventListener("play", () => { setPlayIcon($("audio-play-btn"), true); setPlayIcon($("mini-play-btn"), true); });
  audio.addEventListener("pause", () => { setPlayIcon($("audio-play-btn"), false); setPlayIcon($("mini-play-btn"), false); });

  // Skip buttons, 5 seconds each way
  $("skip-back-btn").addEventListener("click", () => {
    audio.currentTime = Math.max(0, (audio.currentTime || 0) - 5);
  });
  $("skip-fwd-btn").addEventListener("click", () => {
    audio.currentTime = Math.min(audio.duration || Infinity, (audio.currentTime || 0) + 5);
  });
  audio.addEventListener("loadedmetadata", () => { $("time-total").textContent = formatTime(audio.duration); seekBar.max = audio.duration || 100; });
  audio.addEventListener("timeupdate", () => {
    $("time-current").textContent = formatTime(audio.currentTime);
    seekBar.value = audio.currentTime || 0;
    renderLyricsAtTime(audio.currentTime || 0);
  });
  seekBar.addEventListener("input", () => { audio.currentTime = Number(seekBar.value); });
  volBar.addEventListener("input", () => {
    audio.volume = Number(volBar.value);
    $("mute-btn").textContent = audio.volume === 0 ? "Unmute" : "Mute";
  });
  $("mute-btn").addEventListener("click", () => {
    if (audio.volume > 0) { state.lastVolume = audio.volume; audio.volume = 0; volBar.value = 0; $("mute-btn").textContent = "Unmute"; }
    else { audio.volume = state.lastVolume || 0.85; volBar.value = audio.volume; $("mute-btn").textContent = "Mute"; }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      setDrawerOpen(false); setAccountModalOpen(false); setProfileMenuOpen(false);
      $("quiz-modal").classList.add("is-hidden"); setZen(false);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    const modalOpen = !$("quiz-modal").classList.contains("is-hidden") || !$("account-modal").classList.contains("is-hidden");
    if (modalOpen) return;
    // Keyboard users keep native Space on a focused button.
    if (tag === "BUTTON" && e.code === "Space") {
      if (document.activeElement.matches(":focus-visible")) return;
      document.activeElement.blur();
    }
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.code === "Space") { e.preventDefault(); if (e.repeat) return; if (state.view === "focus") toggleTimer(); else togglePlay(); }
    else if (e.key.toLowerCase() === "r" && state.view === "focus") resetTimer();
    else if (e.key.toLowerCase() === "s" && state.view === "listen") { e.preventDefault(); stampCurrentLine(); }
    else if (e.key === "ArrowLeft" && state.audioUrl) audio.currentTime = Math.max(0, audio.currentTime - 5);
    else if (e.key === "ArrowRight" && state.audioUrl) audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
  });


  // ---------- Auto Gemini Summarize & Quiz ----------
  async function callGemini(prompt, { imageBase64 = null, mimeType = "image/png", apiKeyOverride = null } = {}) {
    const apiKey = (apiKeyOverride || state.account.geminiKey || "").trim();
    if (!apiKey) throw new Error("No Gemini API key set. Add one in Settings.");
    const parts = [{ text: prompt }];
    if (imageBase64) parts.push({ inline_data: { mime_type: mimeType, data: imageBase64 } });

    const defaultModels = ["gemini-3.5-flash-lite", "gemini-4-hydrogen", "gemini-4-neon", "gemini-4-carbon"];
    let modelsToTry = [...defaultModels];

    // Dynamically query the models endpoint so the app always uses a model enabled for your exact API key
    try {
      const listResp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
      );
      if (listResp.ok) {
        const listData = await listResp.json();
        const supported = (listData.models || [])
          .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
          .map((m) => String(m.name || "").replace(/^models\//, ""))
          .filter((name) => name && !/tts|image|embedding|transcribe|live/i.test(name));
        if (supported.length > 0) {
          // Prefer fast general-purpose models first, then any remaining supported models
          const preferred = defaultModels.filter((d) => supported.includes(d));
          const others = supported.filter((s) => !preferred.includes(s));
          modelsToTry = [...preferred, ...others];
        }
      }
    } catch {
      // Fallback to defaultModels if listing fails
    }

    let lastError = "";
    for (const model of modelsToTry.slice(0, 6)) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contents: [{ parts }] }),
      });
      if (resp.ok) {
        const data = await resp.json();
        const out = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
        if (out) return out;
      } else {
        const errText = await resp.text();
        lastError = `Gemini API (${resp.status}, ${model}): ${errText.slice(0, 140)}`;
        if (resp.status !== 404 && resp.status !== 400) throw new Error(lastError);
      }
    }
    throw new Error(lastError || "No compatible Gemini model available for this API key.");
  }

  async function autoSummarizeCurrentNote() {
    const body = $("note-body").value.trim();
    if (!body) {
      showToast("Write or import note content first");
      return;
    }
    try {
      setExtractStatus(true, "Auto-summarizing note with Gemini...");
      const prompt =
        "Condense the following study note into ONLY two sections:\n" +
        "1) Word - Meaning (each line: Term - short meaning)\n" +
        "2) Key Notes (concise bullet points)\n" +
        "Remove filler words and keep ONLY facts and terms present in the source text.\n\n" +
        "SOURCE NOTE:\n" + body;
      const summary = await callGemini(prompt);
      if (summary) {
        $("note-body").value = summary;
        updateActiveNote();
        showToast("Auto-summary ready!");
      }
    } catch (err) {
      showToast(err.message || "Summarize failed");
    } finally {
      setExtractStatus(false);
    }
  }

  function renderQuizModal(questions) {
    state.currentQuiz = questions;
    state.quizAnswered = {};
    const body = $("quiz-body");
    body.innerHTML = "";
    $("quiz-score").textContent = `Score: 0 / ${questions.length}`;

    questions.forEach((item, qIdx) => {
      const card = document.createElement("div");
      card.className = "quiz-card";
      const qEl = document.createElement("div");
      qEl.className = "quiz-q";
      qEl.textContent = `${qIdx + 1}. ${item.question}`;
      card.appendChild(qEl);

      const optsWrap = document.createElement("div");
      optsWrap.className = "quiz-options";
      const expEl = document.createElement("div");
      expEl.className = "quiz-exp is-hidden";
      expEl.textContent = item.explanation ? `Answer: ${item.answer} — ${item.explanation}` : `Answer: ${item.answer}`;

      (item.options || []).forEach((opt) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "quiz-opt";
        btn.textContent = opt;
        btn.addEventListener("click", () => {
          if (state.quizAnswered[qIdx] !== undefined) return;
          const isCorrect = opt.trim().toLowerCase() === String(item.answer).trim().toLowerCase();
          state.quizAnswered[qIdx] = isCorrect;
          btn.classList.add(isCorrect ? "is-correct" : "is-wrong");
          if (!isCorrect) {
            [...optsWrap.children].forEach((child) => {
              if (child.textContent.trim().toLowerCase() === String(item.answer).trim().toLowerCase()) {
                child.classList.add("is-correct");
              }
            });
          }
          expEl.classList.remove("is-hidden");
          const correctCount = Object.values(state.quizAnswered).filter(Boolean).length;
          $("quiz-score").textContent = `Score: ${correctCount} / ${questions.length}`;
        });
        optsWrap.appendChild(btn);
      });

      card.appendChild(optsWrap);
      card.appendChild(expEl);
      body.appendChild(card);
    });

    $("quiz-modal").classList.remove("is-hidden");
  }

  async function autoGenerateQuizFromNote() {
    const body = $("note-body").value.trim();
    if (!body) {
      showToast("Write or import note content first");
      return;
    }
    try {
      setExtractStatus(true, "Generating interactive quiz with Gemini...");
      const prompt =
        "Create a 5-question multiple choice quiz strictly from the provided study note. " +
        "Return ONLY valid JSON (no markdown fences) as an array of objects with keys: " +
        'question (string), options (array of 4 strings), answer (exact matching string from options), explanation (short string).\n\n' +
        "SOURCE NOTE:\n" + body;
      const raw = await callGemini(prompt);
      const cleaned = raw.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const parsed = JSON.parse(cleaned);
      if (!Array.isArray(parsed) || parsed.length === 0) throw new Error("Empty quiz returned");
      renderQuizModal(parsed);
    } catch (err) {
      showToast(err.message || "Could not generate quiz");
    } finally {
      setExtractStatus(false);
    }
  }

  if ($("ai-summarize-btn")) $("ai-summarize-btn").addEventListener("click", autoSummarizeCurrentNote);
  if ($("ai-quiz-btn")) $("ai-quiz-btn").addEventListener("click", autoGenerateQuizFromNote);
  if ($("close-quiz-btn")) $("close-quiz-btn").addEventListener("click", () => $("quiz-modal").classList.add("is-hidden"));
  if ($("quiz-regen-btn")) $("quiz-regen-btn").addEventListener("click", autoGenerateQuizFromNote);
  if ($("quiz-save-note-btn")) {
    $("quiz-save-note-btn").addEventListener("click", () => {
      if (!state.currentQuiz.length) return;
      const text = state.currentQuiz
        .map((q, i) => `${i + 1}. ${q.question}\n   Answer: ${q.answer}`)
        .join("\n\n");
      const newNote = {
        id: crypto.randomUUID(),
        title: `${$("note-title").value || "Study"} — Quiz`,
        tags: "quiz, ai",
        body: text,
        updatedAt: Date.now(),
      };
      state.notes.unshift(newNote);
      state.activeNoteId = newNote.id;
      persistNotes();
      renderNotesList();
      loadActiveNoteIntoEditor();
      $("quiz-modal").classList.add("is-hidden");
      showToast("Quiz saved as a new note");
    });
  }

  // ---------- Cloud save ----------
  // Snapshots are encrypted with AES-GCM using a key derived from the sync key (PBKDF2).
  // The server stores only ciphertext, a revision number, and a timestamp.
  // Each save names the revision it was based on, so a stale device cannot overwrite newer data.
  const SNAPSHOT_VERSION = 1;
  const SNAPSHOT_ITERATIONS = 250000;
  const CLOUD_AUTOSAVE_DELAY_MS = 3000;
  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder();
  let cloudState = { url: "", key: "", revision: 0, savedAt: "", auto: false };
  let cloudAutoTimer = null;
  let cloudBusy = false;

  function loadCloudConfig() {
    try {
      cloudState = { ...cloudState, ...JSON.parse(localStorage.getItem(STORAGE_KEY_CLOUD) || "{}") };
    } catch {
      // ignore a damaged config and keep the defaults
    }
  }

  function persistCloudConfig() {
    localStorage.setItem(STORAGE_KEY_CLOUD, JSON.stringify(cloudState));
  }

  function setCloudStatus(text, isError = false) {
    paintSync(isError ? "Not synced" : /^(Saving|Checking)/.test(text) ? "Syncing" : /^(Saved to|Last saved|Restored)/.test(text) ? "Synced" : "Local only");
    const el = $("cloud-status");
    if (!el) return;
    el.textContent = text;
    el.classList.toggle("is-error", isError);
  }

  function readCloudInputs() {
    cloudState.url = ($("cloud-url").value || "").trim().replace(/\/+$/, "");
    cloudState.key = $("cloud-key").value || "";
    cloudState.auto = $("cloud-auto").checked;
    persistCloudConfig();
  }

  // A fetch that never gets a response throws a TypeError. Say what that means.
  function cloudErrorText(err, fallback) {
    if (err instanceof TypeError) return "Can't reach the sync server. Check the address and your connection.";
    return err.message || fallback;
  }

  function cloudConfigReady() {
    if (!cloudState.url || !cloudState.key) return false;
    try {
      new URL(cloudState.url);
      return true;
    } catch {
      return false;
    }
  }

  function syncCloudUI() {
    $("cloud-url").value = cloudState.url || "";
    $("cloud-key").value = cloudState.key || "";
    $("cloud-auto").checked = Boolean(cloudState.auto);
    if (!cloudConfigReady()) {
      setCloudStatus("Not connected yet. Add a server address and a sync key.");
    } else if (cloudState.savedAt) {
      setCloudStatus(`Last saved to cloud ${new Date(cloudState.savedAt).toLocaleString()}`);
    } else {
      setCloudStatus("Connected. Nothing has been saved to the cloud yet.");
    }
    refreshMenuCloudStatus();
  }

  function refreshMenuCloudStatus() {
    const el = $("menu-cloud-status");
    if (!el) return;
    if (!cloudConfigReady()) el.textContent = "Cloud save is off";
    else if (cloudState.savedAt) el.textContent = `Saved to cloud ${new Date(cloudState.savedAt).toLocaleString()}`;
    else el.textContent = "Not saved to cloud yet";
  }

  function bytesToBase64(bytes) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(binary);
  }

  function base64ToBytes(b64) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  async function deriveSnapshotKey(passphrase, salt) {
    const base = await crypto.subtle.importKey("raw", textEncoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: SNAPSHOT_ITERATIONS, hash: "SHA-256" },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  // The server addresses snapshots by this hash, which reveals nothing about the key itself.
  async function syncIdFor(passphrase) {
    const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode("aurastudy-sync-id:" + passphrase));
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  async function encryptSnapshot(snapshot, passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveSnapshotKey(passphrase, salt);
    const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, textEncoder.encode(JSON.stringify(snapshot)));
    return {
      v: SNAPSHOT_VERSION,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      data: bytesToBase64(new Uint8Array(cipher)),
    };
  }

  async function decryptSnapshot(envelope, passphrase) {
    const key = await deriveSnapshotKey(passphrase, base64ToBytes(envelope.salt));
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: base64ToBytes(envelope.iv) },
      key,
      base64ToBytes(envelope.data)
    );
    return JSON.parse(textDecoder.decode(plain));
  }

  // What leaves the device: notes, lyric text, display preferences, and profile fields.
  // The Gemini key and profile photo stay on each device.
  function buildSnapshot() {
    savePrefs();
    const account = { ...state.account };
    delete account.geminiKey;
    delete account.avatarData;
    return {
      app: "aurastudy",
      notes: state.notes,
      lyrics: lyricsInput.value,
      prefs: JSON.parse(localStorage.getItem(STORAGE_KEY_PREFS) || "{}"),
      account,
    };
  }

  async function pushToCloud({ silent = false } = {}) {
    readCloudInputs();
    if (!cloudConfigReady()) {
      if (!silent) showToast("Add a valid sync server address and key first");
      return false;
    }
    if (cloudBusy) {
      scheduleCloudSave();
      return false;
    }
    cloudBusy = true;
    setCloudStatus("Saving to cloud...");
    try {
      const envelope = await encryptSnapshot(buildSnapshot(), cloudState.key);
      const id = await syncIdFor(cloudState.key);
      const resp = await fetch(`${cloudState.url}/v1/snapshots/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseRevision: cloudState.revision, envelope }),
      });
      if (resp.status === 409) {
        setCloudStatus("The cloud has newer changes from another device. Restore them before saving again.", true);
        if (!silent) showToast("Restore from cloud first, so nothing gets overwritten");
        return false;
      }
      if (!resp.ok) throw new Error(`Cloud save failed (${resp.status})`);
      const result = await resp.json();
      cloudState.revision = result.revision;
      cloudState.savedAt = result.savedAt;
      persistCloudConfig();
      refreshMenuCloudStatus();
      setCloudStatus(`Saved to cloud at ${new Date(result.savedAt).toLocaleTimeString()}`);
      if (!silent) showToast("Saved to cloud");
      return true;
    } catch (err) {
      const text = cloudErrorText(err, "Cloud save failed");
      setCloudStatus(text, true);
      if (!silent) showToast(text);
      return false;
    } finally {
      cloudBusy = false;
    }
  }

  async function restoreFromCloud() {
    readCloudInputs();
    if (!cloudConfigReady()) {
      showToast("Add a valid sync server address and key first");
      return;
    }
    setCloudStatus("Checking the cloud...");
    try {
      const id = await syncIdFor(cloudState.key);
      const resp = await fetch(`${cloudState.url}/v1/snapshots/${id}`);
      if (resp.status === 404) {
        setCloudStatus("No cloud copy exists for this sync key yet. Check that it matches your other device.");
        return;
      }
      if (!resp.ok) throw new Error(`Cloud restore failed (${resp.status})`);
      const stored = await resp.json();
      const snapshot = await decryptSnapshot(stored.envelope, cloudState.key).catch(() => null);
      if (!snapshot || !Array.isArray(snapshot.notes)) {
        setCloudStatus("Could not open the cloud copy. The sync key may be wrong.", true);
        showToast("Could not open the cloud copy");
        return;
      }
      if (!confirm("Replace the notes, lyrics, and settings on this device with the cloud copy?")) {
        setCloudStatus("Restore cancelled. Nothing was changed.");
        return;
      }
      localStorage.setItem(STORAGE_KEY_NOTES, JSON.stringify(snapshot.notes));
      localStorage.setItem(STORAGE_KEY_LYRICS, snapshot.lyrics || "");
      localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(snapshot.prefs || {}));
      // Keep this device's own Gemini key and photo.
      const merged = {
        ...state.account,
        ...(snapshot.account || {}),
        geminiKey: state.account.geminiKey || "",
        avatarData: state.account.avatarData || "",
      };
      localStorage.setItem(STORAGE_KEY_ACCOUNT, JSON.stringify(merged));
      cloudState.revision = stored.revision;
      cloudState.savedAt = stored.savedAt;
      persistCloudConfig();
      refreshMenuCloudStatus();
      location.reload();
    } catch (err) {
      const text = cloudErrorText(err, "Cloud restore failed");
      setCloudStatus(text, true);
      showToast(text);
    }
  }

  function scheduleCloudSave() {
    if (cloudConfigReady()) paintSync(cloudState.auto ? "Syncing" : "Not synced");
    if (!cloudState.auto || !cloudConfigReady()) return;
    clearTimeout(cloudAutoTimer);
    cloudAutoTimer = setTimeout(() => pushToCloud({ silent: true }), CLOUD_AUTOSAVE_DELAY_MS);
  }

  $("cloud-save-btn").addEventListener("click", () => pushToCloud());
  $("cloud-restore-btn").addEventListener("click", () => restoreFromCloud());
  $("cloud-auto").addEventListener("change", () => {
    readCloudInputs();
    scheduleCloudSave();
  });

  ["cloud-url", "cloud-key"].forEach((id) => {
    $(id).addEventListener("input", () => setCloudStatus("Not saved yet. Choose Save changes to keep them."));
  });

  loadCloudConfig();
  loadAccount();
  loadPrefs();
  loadNotes();
  syncCloudUI();
  const savedLyrics = localStorage.getItem(STORAGE_KEY_LYRICS) || "";
  if (savedLyrics) {
    lyricsInput.value = savedLyrics;
    parseLyrics(savedLyrics);
  }

  // ---------- Offline App (PWA Service Worker) ----------
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }


  // ---------- v21: Online / Offline Status Note ----------
  function updateNetworkStatus() {
    const pill = $("network-status");
    const text = $("network-status-text");
    if (!pill || !text) return;
    const online = navigator.onLine;
    pill.classList.toggle("is-online", online);
    pill.classList.toggle("is-offline", !online);
    text.textContent = online ? "Online" : "Offline";
    pill.title = online
      ? "Online — saved data & optional AI features available"
      : "Offline — running on saved local data only";
  }
  updateNetworkStatus();
  window.addEventListener("online", updateNetworkStatus);
  window.addEventListener("offline", updateNetworkStatus);

  // ---------- v21: One-Tap PWA Install Prompt ----------
  let deferredInstallPrompt = null;
  const installBtn = $("install-app-btn");
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installBtn) installBtn.classList.remove("is-hidden");
  });
  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      installBtn.classList.add("is-hidden");
    });
  }
  window.addEventListener("appinstalled", () => {
    if (installBtn) installBtn.classList.add("is-hidden");
  });


  // ---------- v22: Offline Multi-Format Text Extractor ----------
  function decodeXmlText(xmlStr) {
    return String(xmlStr || "")
      .replace(/<w:tab\s*\/>/gi, "\t")
      .replace(/<w:br[^>]*/gi, "\n")
      .replace(/<\/w:p>/gi, "\n")
      .replace(/<text:p[^>]*>/gi, "\n")
      .replace(/<text:h[^>]*>/gi, "\n\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/[ \t]+/g, " ")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function extractPdfTextOfflineFallback(arrayBuffer) {
    try {
      const bytes = new Uint8Array(arrayBuffer);
      const raw = new TextDecoder("latin1").decode(bytes);
      const chunks = [];
      const parenRegex = /\(([^()\\]{1,400})\)/g;
      let m;
      while ((m = parenRegex.exec(raw)) !== null) {
        const cleaned = m[1]
          .replace(/\\([()\\])/g, "$1")
          .replace(/\\n/g, "\n")
          .replace(/\\r/g, " ")
          .replace(/[^\x20-\x7E\n]/g, " ")
          .trim();
        if (cleaned.length >= 2 && /[A-Za-z0-9]/.test(cleaned)) {
          chunks.push(cleaned);
        }
      }
      return chunks.join(" ").replace(/\s{2,}/g, " ").trim();
    } catch (_) {
      return "";
    }
  }

  async function extractZipDocumentOffline(file, kind) {
    if (typeof JSZip === "undefined") return "";
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const parts = [];
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);

    if (kind === "docx") {
      const docXml = zip.file("word/document.xml");
      if (docXml) parts.push(decodeXmlText(await docXml.async("string")));
    } else if (kind === "odt") {
      const contentXml = zip.file("content.xml");
      if (contentXml) parts.push(decodeXmlText(await contentXml.async("string")));
    } else if (kind === "epub") {
      const htmlFiles = names
        .filter((n) => /\.(x?html|htm)$/i.test(n) && !/nav|toc/i.test(n))
        .sort();
      for (const name of htmlFiles.slice(0, 40)) {
        const txt = decodeXmlText(await zip.files[name].async("string"));
        if (txt) parts.push(txt);
      }
    }
    return parts.join("\n\n").trim();
  }

  window.AuraOfflineExtract = async function (file) {
    const name = (file.name || "").toLowerCase();
    const ext = name.includes(".") ? name.split(".").pop() : "";

    if (["txt", "md", "csv", "tsv", "json", "lrc", "srt", "vtt", "xml", "log", "rtf"].includes(ext)) {
      const text = await file.text();
      if (ext === "rtf") {
        return text
          .replace(/\par[d]?/g, "\n")
          .replace(/\'[0-9a-fA-F]{2}/g, " ")
          .replace(/\\[a-z]+[-]?\d*\s?/gi, " ")
          .replace(/[{}]/g, "")
          .replace(/\n{3,}/g, "\n\n")
          .trim();
      }
      return text.trim();
    }

    if (["html", "htm"].includes(ext)) {
      const html = await file.text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      return (doc.body && doc.body.innerText ? doc.body.innerText : decodeXmlText(html)).trim();
    }

    if (ext === "docx") {
      if (typeof mammoth !== "undefined") {
        try {
          const res = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
          if (res && res.value && res.value.trim()) return res.value.trim();
        } catch (_) {}
      }
      return await extractZipDocumentOffline(file, "docx");
    }
    if (ext === "odt") return await extractZipDocumentOffline(file, "odt");
    if (ext === "epub") return await extractZipDocumentOffline(file, "epub");

    if (ext === "pdf" || file.type === "application/pdf") {
      if (window.pdfjsLib && typeof window.pdfjsLib.getDocument === "function") {
        try {
          const buf = await file.arrayBuffer();
          const pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
          const pages = [];
          for (let i = 1; i <= Math.min(pdf.numPages, 30); i++) {
            const page = await pdf.getPage(i);
            const content = await page.getTextContent();
            pages.push(content.items.map((it) => it.str).join(" "));
          }
          const joined = pages.join("\n\n").trim();
          if (joined) return joined;
        } catch (_) {}
      }
      const fallback = extractPdfTextOfflineFallback(await file.arrayBuffer());
      if (fallback) return fallback;
      throw new Error("Could not extract text from this PDF offline.");
    }

    if (file.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "bmp", "gif"].includes(ext)) {
      if (typeof Tesseract !== "undefined" && typeof Tesseract.recognize === "function") {
        const result = await Tesseract.recognize(file, "eng");
        const out = (result && result.data && result.data.text ? result.data.text : "").trim();
        if (out) return out;
      }
      throw new Error("Offline image OCR requires Tesseract language data to be cached first while online.");
    }

    return (await file.text()).trim();
  };


  // ---------- v27: Sync dot ----------
  function paintSync(next) {
    const el = $("sync-dot");
    if (next) el.dataset.sync = next;
    const label = navigator.onLine ? el.dataset.sync || "Local only" : "Offline";
    el.dataset.state = el.title = el.lastElementChild.textContent = label;
  }
  window.addEventListener("online", () => paintSync());
  window.addEventListener("offline", () => paintSync());
  paintSync();

  // ---------- v27: Theme follows the system until you choose ----------
  const MODE_KEY = "aurastudy_mode_choice";
  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  if (!localStorage.getItem(MODE_KEY)) {
    const old = JSON.parse(localStorage.getItem(STORAGE_KEY_PREFS) || "{}").mode;
    localStorage.setItem(MODE_KEY, old === "dark" ? "dark" : "system");
  }
  function syncMode() {
    const c = localStorage.getItem(MODE_KEY);
    applyMode(c === "light" || c === "dark" ? c : darkQuery.matches ? "dark" : "light");
  }
  darkQuery.addEventListener("change", syncMode);
  $("theme-btn").addEventListener("click", () => {
    applyMode(state.mode === "dark" ? "light" : "dark");
    localStorage.setItem(MODE_KEY, state.mode);
  });
  $("mode-toggle-btn").addEventListener("click", () => localStorage.setItem(MODE_KEY, state.mode));
  syncMode();

  // ---------- v27: Focus timer and streak ----------
  const MINUTES = { focus: 25, break: 5 };
  const timer = { phase: "focus", left: 25 * 60000, end: 0, tick: null };
  const dayKey = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toLocaleDateString("en-CA"); };
  const readJson = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } };

  function paintTimer() {
    const sec = Math.ceil(timer.left / 1000);
    $("clock").textContent = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
    $("arc").style.strokeDashoffset = 1 - timer.left / (MINUTES[timer.phase] * 60000);
    $("timer-go").textContent = timer.tick ? "Pause" : "Start";
    $("timer-phase").textContent = timer.phase === "focus" ? "Take a break" : "Back to focus";
    $("dial").classList.toggle("is-running", Boolean(timer.tick));
    $("dial").classList.toggle("is-break", timer.phase === "break");
    const s = readJson("aurastudy_streak_v1", {});
    const n = s.last === dayKey() || s.last === dayKey(-1) ? s.n : 0;
    $("streak").textContent = n ? `${n}-day study streak` : "Finish a session to start a streak";
  }
  function stopTimer() { clearInterval(timer.tick); timer.tick = null; }
  function setPhase(phase) { stopTimer(); timer.phase = phase; timer.left = MINUTES[phase] * 60000; paintTimer(); }
  function resetTimer() { setPhase(timer.phase); }
  function step() {
    timer.left = Math.max(0, timer.end - Date.now());
    if (timer.left) return paintTimer();
    const finished = timer.phase;
    if (finished === "focus") {
      const s = readJson("aurastudy_streak_v1", {});
      if (s.last !== dayKey()) localStorage.setItem("aurastudy_streak_v1", JSON.stringify({ last: dayKey(), n: s.last === dayKey(-1) ? s.n + 1 : 1 }));
    }
    setPhase(finished === "focus" ? "break" : "focus");
    showToast(finished === "focus" ? "Session complete. Rest your eyes for five minutes." : "Break over. Start when you’re ready.");
    $("dial").classList.remove("is-done");
    void $("dial").offsetWidth;
    $("dial").classList.add("is-done");
  }
  function toggleTimer() {
    $("dial").classList.remove("is-done");
    if (timer.tick) { timer.left = Math.max(0, timer.end - Date.now()); stopTimer(); }
    else { timer.end = Date.now() + timer.left; timer.tick = setInterval(step, 250); }
    paintTimer();
  }
  function setZen(on) {
    document.body.classList.toggle("zen", on);
    $("zen-btn").setAttribute("aria-pressed", String(on));
    $("zen-btn").textContent = on ? "Exit focus mode" : "Focus mode";
  }
  $("tab-focus").addEventListener("click", () => setView("focus"));
  $("timer-go").addEventListener("click", toggleTimer);
  $("timer-reset").addEventListener("click", resetTimer);
  $("timer-phase").addEventListener("click", () => setPhase(timer.phase === "focus" ? "break" : "focus"));
  $("zen-btn").addEventListener("click", () => setZen(!document.body.classList.contains("zen")));
  paintTimer();

  // ---------- v27: Tasks (stored on this device) ----------
  const tasks = readJson("aurastudy_tasks_v1", []);
  const saveTasks = () => localStorage.setItem("aurastudy_tasks_v1", JSON.stringify(tasks));
  function addTaskRow(task) {
    const li = document.createElement("li");
    li.className = "task";
    li.innerHTML = '<label><input type="checkbox"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="1" y="1" width="18" height="18" rx="5"/><path pathLength="1" d="M5 10.5l3.5 3.5L15 7"/></svg><span></span></label><button type="button" class="text-btn">Remove</button>';
    const box = li.querySelector("input");
    box.checked = task.done;
    li.querySelector("span").textContent = task.text;
    box.addEventListener("change", () => { task.done = box.checked; saveTasks(); });
    li.querySelector("button").addEventListener("click", () => { tasks.splice(tasks.indexOf(task), 1); li.remove(); saveTasks(); });
    $("task-list").appendChild(li);
  }
  $("task-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("task-input").value.trim();
    if (!text) return;
    const task = { text, done: false };
    tasks.push(task); saveTasks(); addTaskRow(task);
    $("task-input").value = "";
  });
  tasks.forEach(addTaskRow);

})();

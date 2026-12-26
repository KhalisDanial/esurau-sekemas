(() => {
  const cfg = window.ESURAU_CONFIG;
  const db = window.db;
  const MY_TZ = "Asia/Kuala_Lumpur";

  // DOM Elements
  const barcodeInput = document.getElementById("barcode-input");
  const purposePillsEl = document.getElementById("purpose-pills");
  const feedbackBox = document.getElementById("feedback-box");
  const feedbackTitle = document.getElementById("feedback-title");
  const feedbackDetail = document.getElementById("feedback-detail");
  const recentList = document.getElementById("recent-list");
  const sessionCountEl = document.getElementById("session-count");

  // Guest Modal Elements
  const guestModal = document.getElementById("guest-modal");
  const openGuestBtn = document.getElementById("open-guest-btn");
  const closeGuestBtn = document.getElementById("close-guest-btn");
  const cancelGuestBtn = document.getElementById("cancel-guest-btn");
  const guestForm = document.getElementById("guest-form");
  const guestNameInput = document.getElementById("guest-name");
  const guestInfoInput = document.getElementById("guest-info");
  const guestPurposeSelect = document.getElementById("guest-purpose");
  const submitGuestBtn = document.getElementById("submit-guest-btn");

  // App State
  let activePurpose = cfg.purposes[0] || "Penggunaan Surau";
  let isProcessing = false;
  let sessionCount = 0;
  let feedbackTimer = null;
  let audioCtx = null;
  const recentScanTimestamps = new Map(); // barcode -> timestamp ms

  // ==========================================
  // LIVE CLOCK (MALAYSIA TIME)
  // ==========================================
  function updateClock() {
    const now = new Date();
    document.getElementById("live-time").textContent = now.toLocaleTimeString("ms-MY", {
      timeZone: MY_TZ,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false
    });
    document.getElementById("live-date").textContent = now.toLocaleDateString("ms-MY", {
      timeZone: MY_TZ,
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });
  }
  updateClock();
  setInterval(updateClock, 1000);

  // ==========================================
  // AUDIO FEEDBACK (REUSABLE AUDIOCONTEXT)
  // ==========================================
  function playBeep(type = "success") {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!audioCtx) {
        audioCtx = new AudioCtx();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume();
      }

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === "success") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, audioCtx.currentTime);
        osc.frequency.setValueAtTime(1175, audioCtx.currentTime + 0.08);
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.18);
      } else {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(220, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.15, audioCtx.currentTime);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.25);
      }
    } catch (_) {
      // Ignore if browser blocks audio before first user interaction
    }
  }

  // ==========================================
  // PURPOSE PILLS & MODAL DROPDOWN
  // ==========================================
  function renderPurposes() {
    purposePillsEl.innerHTML = "";
    guestPurposeSelect.innerHTML = "";

    cfg.purposes.forEach((purpose) => {
      // Kiosk pill
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "purpose-pill" + (purpose === activePurpose ? " active" : "");
      btn.textContent = purpose;
      btn.addEventListener("click", () => {
        activePurpose = purpose;
        renderPurposes();
        focusScanner();
      });
      purposePillsEl.appendChild(btn);

      // Guest dropdown option
      const opt = document.createElement("option");
      opt.value = purpose;
      opt.textContent = purpose;
      guestPurposeSelect.appendChild(opt);
    });
  }
  renderPurposes();

  // ==========================================
  // UI HELPERS
  // ==========================================
  function setFeedback(status, title, detail, autoReset = false) {
    clearTimeout(feedbackTimer);
    feedbackBox.className = `feedback-box ${status}`;
    feedbackTitle.textContent = title;
    feedbackDetail.textContent = detail;

    if (autoReset) {
      feedbackTimer = setTimeout(() => {
        feedbackBox.className = "feedback-box idle";
        feedbackTitle.textContent = "Menunggu Imbasan";
        feedbackDetail.textContent = "Imbas kad E-SEKEMAS untuk merekod penggunaan surau.";
      }, 5000);
    }
  }

  function addToRecentFeed(record) {
    if (sessionCount === 0) {
      recentList.innerHTML = "";
    }
    sessionCount += 1;
    sessionCountEl.textContent = sessionCount;

    const timeStr = new Date().toLocaleTimeString("ms-MY", {
      timeZone: MY_TZ,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });

    const li = document.createElement("li");
    li.className = "recent-item";
    li.innerHTML = `
      <div>
        <div class="recent-name">${escapeHtml(record.full_name)}</div>
        <div class="recent-meta">
          ${escapeHtml(record.class_or_info || "-")} &bull; ${escapeHtml(record.purpose)} &bull; ${timeStr}
        </div>
      </div>
      <span class="type-tag type-${escapeHtml(record.user_type)}">${escapeHtml(record.user_type)}</span>
    `;
    recentList.prepend(li);

    // Keep DOM lightweight on long kiosk sessions (max 50 visible items)
    while (recentList.children.length > 50) {
      recentList.removeChild(recentList.lastElementChild);
    }
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isModalOpen() {
    return !guestModal.classList.contains("hidden");
  }

  function focusScanner() {
    if (!isModalOpen()) {
      barcodeInput.focus();
    }
  }

  // Keep scanner focused when clicking empty kiosk areas
  document.addEventListener("click", (e) => {
    if (!isModalOpen() && !e.target.closest("a, button, input, select")) {
      focusScanner();
    }
  });

  // ==========================================
  // LOOKUP PERSON IN EXISTING TABLES
  // ==========================================
  async function lookupBarcode(barcode) {
    // 1. Check Students table
    if (cfg.students && cfg.students.table) {
      const s = cfg.students;
      const cols = [s.barcodeCol, s.nameCol, s.infoCol].filter(Boolean).join(", ");
      let query = db.from(s.table).select(cols).eq(s.barcodeCol, barcode);
      if (cfg.schoolId && s.schoolCol) {
        query = query.eq(s.schoolCol, cfg.schoolId);
      }

      const { data, error } = await query.maybeSingle();
      if (error) throw new Error(`Ralat jadual murid (${s.table}): ${error.message}`);
      if (data) {
        return {
          user_type: "murid",
          barcode,
          full_name: data[s.nameCol],
          class_or_info: s.infoCol ? data[s.infoCol] : ""
        };
      }
    }

    // 2. Check Staff/Teachers table
    if (cfg.staff && cfg.staff.table) {
      const t = cfg.staff;
      const cols = [t.barcodeCol, t.nameCol, t.infoCol].filter(Boolean).join(", ");
      let query = db.from(t.table).select(cols).eq(t.barcodeCol, barcode);
      if (cfg.schoolId && t.schoolCol) {
        query = query.eq(t.schoolCol, cfg.schoolId);
      }

      const { data, error } = await query.maybeSingle();
      if (error) throw new Error(`Ralat jadual guru (${t.table}): ${error.message}`);
      if (data) {
        return {
          user_type: "guru",
          barcode,
          full_name: data[t.nameCol],
          class_or_info: t.infoCol && data[t.infoCol] ? data[t.infoCol] : "Guru / Staf"
        };
      }
    }

    return null;
  }

  // ==========================================
  // INSERT LOG INTO SURAU_LOGS
  // ==========================================
  async function insertSurauLog(payload) {
    const { error } = await db.from("surau_logs").insert([payload]);
    if (error) throw new Error(`Gagal simpan rekod: ${error.message}`);
  }

  // ==========================================
  // HANDLE BARCODE SCAN
  // ==========================================
  async function handleScan(rawCode) {
    const barcode = rawCode.trim().toUpperCase();
    if (!barcode || isProcessing) return;

    // Duplicate cooldown check
    const lastScan = recentScanTimestamps.get(barcode);
    const cooldownMs = (cfg.cooldownMinutes || 3) * 60 * 1000;
    if (lastScan && Date.now() - lastScan < cooldownMs) {
      playBeep("error");
      setFeedback(
        "warning",
        "Imbasan Berulang Dikesan",
        `Barkod ${barcode} baru sahaja direkodkan. Sila tunggu ${cfg.cooldownMinutes} minit sebelum imbas semula.`,
        true
      );
      return;
    }

    isProcessing = true;
    setFeedback("idle", "Menyemak Barkod...", `Mencari rekod untuk ${barcode}`);

    try {
      const person = await lookupBarcode(barcode);

      if (!person) {
        playBeep("error");
        setFeedback(
          "error",
          "Barkod Tidak Didaftarkan",
          `Tiada rekod murid atau guru bagi barkod "${barcode}". Jika pelawat, sila guna butang Daftar Tetamu.`,
          true
        );
        return;
      }

      const logRecord = {
        user_type: person.user_type,
        barcode: person.barcode,
        full_name: person.full_name,
        class_or_info: person.class_or_info || "-",
        purpose: activePurpose
      };

      await insertSurauLog(logRecord);
      recentScanTimestamps.set(barcode, Date.now());

      playBeep("success");
      setFeedback(
        "success",
        `Kehadiran Direkod: ${logRecord.full_name}`,
        `${logRecord.user_type.toUpperCase()} (${logRecord.class_or_info}) • ${logRecord.purpose}`,
        true
      );
      addToRecentFeed(logRecord);
    } catch (err) {
      console.error(err);
      playBeep("error");
      setFeedback("error", "Ralat Sistem", err.message, true);
    } finally {
      isProcessing = false;
      focusScanner();
    }
  }

  barcodeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const val = barcodeInput.value;
      barcodeInput.value = "";
      handleScan(val);
    }
  });

  // ==========================================
  // GUEST MODAL LOGIC
  // ==========================================
  function openGuestModal() {
    guestPurposeSelect.value = activePurpose;
    guestModal.classList.remove("hidden");
    guestNameInput.focus();
  }

  function closeGuestModal() {
    guestModal.classList.add("hidden");
    guestForm.reset();
    focusScanner();
  }

  openGuestBtn.addEventListener("click", openGuestModal);
  closeGuestBtn.addEventListener("click", closeGuestModal);
  cancelGuestBtn.addEventListener("click", closeGuestModal);

  // Close modal when clicking outside the dialog card or pressing Escape
  guestModal.addEventListener("click", (e) => {
    if (e.target === guestModal) {
      closeGuestModal();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isModalOpen()) {
      closeGuestModal();
    }
  });

  guestForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fullName = guestNameInput.value.trim();
    const info = guestInfoInput.value.trim();
    const purpose = guestPurposeSelect.value;

    if (!fullName || !info) return;

    submitGuestBtn.disabled = true;
    submitGuestBtn.textContent = "Menyimpan...";

    try {
      const logRecord = {
        user_type: "tetamu",
        barcode: null,
        full_name: fullName,
        class_or_info: info,
        purpose: purpose
      };

      await insertSurauLog(logRecord);
      playBeep("success");
      closeGuestModal();
      setFeedback(
        "success",
        `Tetamu Direkod: ${logRecord.full_name}`,
        `TETAMU (${logRecord.class_or_info}) • ${logRecord.purpose}`,
        true
      );
      addToRecentFeed(logRecord);
    } catch (err) {
      console.error(err);
      playBeep("error");
      alert("Gagal merekod tetamu: " + err.message);
    } finally {
      submitGuestBtn.disabled = false;
      submitGuestBtn.textContent = "Rekod Kehadiran";
    }
  });
})();

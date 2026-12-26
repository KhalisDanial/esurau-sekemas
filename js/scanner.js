(() => {
  const cfg = window.ESURAU_CONFIG;
  const db = window.db;
  const MY_TZ = "Asia/Kuala_Lumpur";
  const COOLDOWN_STORAGE_KEY = "esurau_scan_cooldowns_v1";

  // Visitor Trigger Barcodes
  const VIS_GUEST_CODE = String(cfg.visitorBarcodes?.guest || "VIS-TETAMU").trim().toUpperCase();
  const VIS_CONTRACTOR_CODE = String(cfg.visitorBarcodes?.contractor || "VIS-KERJA").trim().toUpperCase();
  const VIS_VIP_CODE = String(cfg.visitorBarcodes?.vip || "VIS-VIP").trim().toUpperCase();

  // Main DOM Elements
  const barcodeInput = document.getElementById("barcode-input");
  const purposePillsEl = document.getElementById("purpose-pills");
  const feedbackBox = document.getElementById("feedback-box");
  const feedbackTitle = document.getElementById("feedback-title");
  const feedbackDetail = document.getElementById("feedback-detail");
  const recentList = document.getElementById("recent-list");
  const sessionCountEl = document.getElementById("session-count");

  // 1. Normal Guest MCQ Modal Elements
  const guestMcqModal = document.getElementById("guest-mcq-modal");
  const closeGuestMcqBtn = document.getElementById("close-guest-mcq-btn");
  const cancelGuestMcqBtn = document.getElementById("cancel-guest-mcq-btn");
  const guestMcqForm = document.getElementById("guest-mcq-form");
  const guestGenderOptionsEl = document.getElementById("guest-gender-options");
  const guestRelationOptionsEl = document.getElementById("guest-relation-options");
  const guestReasonOptionsEl = document.getElementById("guest-reason-options");
  const guestMcqError = document.getElementById("guest-mcq-error");
  const submitGuestMcqBtn = document.getElementById("submit-guest-mcq-btn");

  // 2. Contractor Modal Elements
  const contractorModal = document.getElementById("contractor-modal");
  const closeContractorBtn = document.getElementById("close-contractor-btn");
  const cancelContractorBtn = document.getElementById("cancel-contractor-btn");
  const contractorForm = document.getElementById("contractor-form");
  const contractorNameInput = document.getElementById("contractor-name");
  const contractorCompanyInput = document.getElementById("contractor-company");
  const contractorPurposeInput = document.getElementById("contractor-purpose");
  const submitContractorBtn = document.getElementById("submit-contractor-btn");

  // 3. VIP Modal Elements
  const vipModal = document.getElementById("vip-modal");
  const closeVipBtn = document.getElementById("close-vip-btn");
  const cancelVipBtn = document.getElementById("cancel-vip-btn");
  const vipFormView = document.getElementById("vip-form-view");
  const vipWelcomeView = document.getElementById("vip-welcome-view");
  const vipWelcomeName = document.getElementById("vip-welcome-name");
  const vipWelcomeRole = document.getElementById("vip-welcome-role");
  const vipDoneBtn = document.getElementById("vip-done-btn");
  const vipForm = document.getElementById("vip-form");
  const vipTitleSelect = document.getElementById("vip-title");
  const vipNameInput = document.getElementById("vip-name");
  const vipRoleInput = document.getElementById("vip-role");
  const vipAgencyInput = document.getElementById("vip-agency");
  const vipPurposeChipsEl = document.getElementById("vip-purpose-chips");
  const vipPurposeInput = document.getElementById("vip-purpose");
  const vipNoteInput = document.getElementById("vip-note");
  const submitVipBtn = document.getElementById("submit-vip-btn");

  // App State
  let activePurpose = cfg.purposes[0] || "Penggunaan Surau";
  let isProcessing = false;
  let sessionCount = 0;
  let feedbackTimer = null;
  let vipWelcomeTimer = null;
  let audioCtx = null;

  // Normal Guest MCQ State
  let selectedGender = "";
  let selectedRelation = "";
  let selectedReason = "";

  const cooldownMinutes = cfg.cooldownMinutes || 5;
  const cooldownMs = cooldownMinutes * 60 * 1000;
  const recentScanTimestamps = loadCooldownCache();

  // ==========================================
  // COOLDOWN CACHE (SURVIVES PAGE REFRESH)
  // ==========================================
  function loadCooldownCache() {
    const map = new Map();
    try {
      const raw = localStorage.getItem(COOLDOWN_STORAGE_KEY);
      if (!raw) return map;
      const parsed = JSON.parse(raw);
      const now = Date.now();
      Object.entries(parsed).forEach(([code, ts]) => {
        if (typeof ts === "number" && now - ts < cooldownMs) {
          map.set(code, ts);
        }
      });
    } catch (_) {
      // Fallback to in-memory Map
    }
    return map;
  }

  function saveCooldownTimestamp(barcode, timestampMs = Date.now()) {
    recentScanTimestamps.set(barcode, timestampMs);
    const now = Date.now();
    const cleaned = {};
    recentScanTimestamps.forEach((ts, code) => {
      if (now - ts < cooldownMs) {
        cleaned[code] = ts;
      } else {
        recentScanTimestamps.delete(code);
      }
    });
    try {
      localStorage.setItem(COOLDOWN_STORAGE_KEY, JSON.stringify(cleaned));
    } catch (_) {
      // Ignore storage errors
    }
  }

  function formatRemainingTime(totalSeconds) {
    const secs = Math.max(1, Math.ceil(totalSeconds));
    const mins = Math.floor(secs / 60);
    const remSecs = secs % 60;
    if (mins > 0 && remSecs > 0) return `${mins} minit ${remSecs} saat`;
    if (mins > 0) return `${mins} minit`;
    return `${remSecs} saat`;
  }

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
  // AUDIO FEEDBACK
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

      const now = audioCtx.currentTime;

      if (type === "vip") {
        // Gentle ceremonial 3-note chime (C5 -> E5 -> G5)
        [523.25, 659.25, 783.99].forEach((freq, i) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(freq, now + i * 0.11);
          gain.gain.setValueAtTime(0.14, now + i * 0.11);
          gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.35);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now + i * 0.11);
          osc.stop(now + i * 0.11 + 0.36);
        });
        return;
      }

      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === "success") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.setValueAtTime(1175, now + 0.08);
        gain.gain.setValueAtTime(0.15, now);
        osc.start();
        osc.stop(now + 0.18);
      } else {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(220, now);
        gain.gain.setValueAtTime(0.15, now);
        osc.start();
        osc.stop(now + 0.25);
      }
    } catch (_) {
      // Ignore if browser blocks audio before first interaction
    }
  }

  // ==========================================
  // RENDER PURPOSE PILLS & VIP CHIPS
  // ==========================================
  function renderPurposes() {
    purposePillsEl.innerHTML = "";
    cfg.purposes.forEach((purpose) => {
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
    });
  }
  renderPurposes();

  function renderMcqGroup(container, options, currentVal, onSelect) {
    container.innerHTML = "";
    options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mcq-option" + (opt === currentVal ? " active" : "");
      btn.textContent = opt;
      btn.addEventListener("click", () => {
        guestMcqError.classList.add("hidden");
        onSelect(opt);
      });
      container.appendChild(btn);
    });
  }

  function renderAllGuestMcqOptions() {
    const opts = cfg.guestOptions || {
      genders: ["Muslimin", "Muslimat"],
      relations: ["Ibu Bapa Murid", "Saudara / Waris Murid", "Lain-lain"],
      reasons: ["Solat", "Menunggu", "Berehat", "Program / Aktiviti Surau", "Lain-lain"]
    };

    renderMcqGroup(guestGenderOptionsEl, opts.genders, selectedGender, (val) => {
      selectedGender = val;
      renderAllGuestMcqOptions();
    });
    renderMcqGroup(guestRelationOptionsEl, opts.relations, selectedRelation, (val) => {
      selectedRelation = val;
      renderAllGuestMcqOptions();
    });
    renderMcqGroup(guestReasonOptionsEl, opts.reasons, selectedReason, (val) => {
      selectedReason = val;
      renderAllGuestMcqOptions();
    });
  }

  function renderVipPurposeChips() {
    vipPurposeChipsEl.innerHTML = "";
    const list = cfg.vipPurposes || [
      "Lawatan Rasmi",
      "Pemantauan / Naziran",
      "Penceramah / Program Surau",
      "Solat / Ziarah"
    ];

    list.forEach((label) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "vip-chip" + (vipPurposeInput.value.trim() === label ? " active" : "");
      btn.textContent = label;
      btn.addEventListener("click", () => {
        vipPurposeInput.value = label;
        renderVipPurposeChips();
      });
      vipPurposeChipsEl.appendChild(btn);
    });
  }

  vipPurposeInput.addEventListener("input", renderVipPurposeChips);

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
        feedbackDetail.textContent = "Imbas kad E-SEKEMAS atau barkod pelawat untuk merekod penggunaan surau.";
      }, 5000);
    }
  }

  function getFeedTag(record) {
    const info = String(record.class_or_info || "");
    if (record.user_type === "tetamu") {
      if (info.startsWith("[VIP]")) {
        return { cls: "type-vip", label: "VIP", cleanInfo: info.replace(/^\[VIP\]\s*/, "") };
      }
      if (info.startsWith("[Kontraktor]")) {
        return { cls: "type-kontraktor", label: "Kontraktor", cleanInfo: info.replace(/^\[Kontraktor\]\s*/, "") };
      }
      return { cls: "type-tetamu", label: "Tetamu", cleanInfo: info || "-" };
    }
    return {
      cls: `type-${record.user_type}`,
      label: record.user_type,
      cleanInfo: info || "-"
    };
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

    const tag = getFeedTag(record);
    const li = document.createElement("li");
    li.className = "recent-item";
    li.innerHTML = `
      <div>
        <div class="recent-name">${escapeHtml(record.full_name)}</div>
        <div class="recent-meta">
          ${escapeHtml(tag.cleanInfo)} &bull; ${escapeHtml(record.purpose)} &bull; ${timeStr}
        </div>
      </div>
      <span class="type-tag ${escapeHtml(tag.cls)}">${escapeHtml(tag.label)}</span>
    `;
    recentList.prepend(li);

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
    return (
      !guestMcqModal.classList.contains("hidden") ||
      !contractorModal.classList.contains("hidden") ||
      !vipModal.classList.contains("hidden")
    );
  }

  function focusScanner() {
    if (!isModalOpen()) {
      barcodeInput.focus();
    }
  }

  document.addEventListener("click", (e) => {
    if (!isModalOpen() && !e.target.closest("a, button, input, select")) {
      focusScanner();
    }
  });

  // ==========================================
  // MODAL OPEN / CLOSE CONTROLLERS
  // ==========================================
  function openGuestMcqModal() {
    barcodeInput.blur();
    selectedGender = "";
    selectedRelation = "";
    selectedReason = "";
    guestMcqError.classList.add("hidden");
    renderAllGuestMcqOptions();
    guestMcqModal.classList.remove("hidden");
  }

  function closeGuestMcqModal() {
    guestMcqModal.classList.add("hidden");
    guestMcqError.classList.add("hidden");
    focusScanner();
  }

  function openContractorModal() {
    contractorForm.reset();
    contractorModal.classList.remove("hidden");
    contractorNameInput.focus();
  }

  function closeContractorModal() {
    contractorModal.classList.add("hidden");
    contractorForm.reset();
    focusScanner();
  }

  function openVipModal() {
    clearTimeout(vipWelcomeTimer);
    vipForm.reset();
    vipPurposeInput.value = (cfg.vipPurposes && cfg.vipPurposes[0]) || "Lawatan Rasmi";
    renderVipPurposeChips();
    vipWelcomeView.classList.add("hidden");
    vipFormView.classList.remove("hidden");
    vipModal.classList.remove("hidden");
    vipNameInput.focus();
  }

  function closeVipModal() {
    clearTimeout(vipWelcomeTimer);
    vipModal.classList.add("hidden");
    vipForm.reset();
    vipWelcomeView.classList.add("hidden");
    vipFormView.classList.remove("hidden");
    focusScanner();
  }

  function closeAllModals() {
    if (!guestMcqModal.classList.contains("hidden")) closeGuestMcqModal();
    if (!contractorModal.classList.contains("hidden")) closeContractorModal();
    if (!vipModal.classList.contains("hidden")) closeVipModal();
  }

  closeGuestMcqBtn.addEventListener("click", closeGuestMcqModal);
  cancelGuestMcqBtn.addEventListener("click", closeGuestMcqModal);
  guestMcqModal.addEventListener("click", (e) => {
    if (e.target === guestMcqModal) closeGuestMcqModal();
  });

  closeContractorBtn.addEventListener("click", closeContractorModal);
  cancelContractorBtn.addEventListener("click", closeContractorModal);
  contractorModal.addEventListener("click", (e) => {
    if (e.target === contractorModal) closeContractorModal();
  });

  closeVipBtn.addEventListener("click", closeVipModal);
  cancelVipBtn.addEventListener("click", closeVipModal);
  vipDoneBtn.addEventListener("click", closeVipModal);
  vipModal.addEventListener("click", (e) => {
    if (e.target === vipModal) closeVipModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isModalOpen()) {
      closeAllModals();
    }
  });

  // ==========================================
  // DATABASE OPERATIONS
  // ==========================================
  async function lookupBarcode(barcode) {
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

  async function insertSurauLog(payload) {
    const { error } = await db.from("surau_logs").insert([payload]);
    if (error) throw new Error(error.message);
  }

  // ==========================================
  // HANDLE BARCODE SCAN
  // ==========================================
  async function handleScan(rawCode) {
    const barcode = rawCode.trim().toUpperCase();
    if (!barcode || isProcessing || isModalOpen()) return;

    // 1. Intercept special visitor barcodes (no 5-minute cooldown)
    if (barcode === VIS_GUEST_CODE) {
      openGuestMcqModal();
      return;
    }
    if (barcode === VIS_CONTRACTOR_CODE) {
      openContractorModal();
      return;
    }
    if (barcode === VIS_VIP_CODE) {
      openVipModal();
      return;
    }

    // 2. Fast client-side 5-minute duplicate cooldown check (Murid & Guru)
    const lastScan = recentScanTimestamps.get(barcode);
    if (lastScan && Date.now() - lastScan < cooldownMs) {
      const remainingSecs = (cooldownMs - (Date.now() - lastScan)) / 1000;
      playBeep("error");
      setFeedback(
        "warning",
        "Imbasan Berulang Dikesan",
        `Barkod ${barcode} baru sahaja direkodkan. Sila tunggu ${formatRemainingTime(remainingSecs)} sebelum imbas semula.`,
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
          `Tiada rekod murid atau guru bagi barkod "${barcode}". Jika pelawat, sila imbas barkod pelawat yang disediakan di kaunter.`,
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
      saveCooldownTimestamp(barcode, Date.now());

      playBeep("success");
      setFeedback(
        "success",
        `Kehadiran Direkod: ${logRecord.full_name}`,
        `${logRecord.user_type.toUpperCase()} (${logRecord.class_or_info}) • ${logRecord.purpose}`,
        true
      );
      addToRecentFeed(logRecord);
    } catch (err) {
      const cooldownMatch = String(err.message || "").match(/COOLDOWN_ACTIVE:(\d+)/);
      if (cooldownMatch) {
        const secsLeft = parseInt(cooldownMatch[1], 10);
        saveCooldownTimestamp(barcode, Date.now() - (cooldownMs - secsLeft * 1000));
        playBeep("error");
        setFeedback(
          "warning",
          "Imbasan Berulang Dikesan",
          `Barkod ${barcode} baru sahaja direkodkan. Sila tunggu ${formatRemainingTime(secsLeft)} sebelum imbas semula.`,
          true
        );
        return;
      }

      console.error(err);
      playBeep("error");
      setFeedback("error", "Ralat Sistem", `Gagal simpan rekod: ${err.message}`, true);
    } finally {
      isProcessing = false;
      focusScanner();
    }
  }

  // Force live uppercase input while preserving cursor position
  barcodeInput.addEventListener("input", () => {
    const start = barcodeInput.selectionStart;
    const end = barcodeInput.selectionEnd;
    const upper = barcodeInput.value.toUpperCase();
    if (barcodeInput.value !== upper) {
      barcodeInput.value = upper;
      if (start !== null && end !== null) {
        barcodeInput.setSelectionRange(start, end);
      }
    }
  });

  barcodeInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const val = barcodeInput.value;
      barcodeInput.value = "";
      handleScan(val);
    }
  });

  // ==========================================
  // MODAL FORM SUBMISSIONS
  // ==========================================

  // 1. Normal Guest MCQ Submit (auto-numbered via Supabase RPC)
  guestMcqForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!selectedGender || !selectedRelation || !selectedReason) {
      guestMcqError.classList.remove("hidden");
      return;
    }

    submitGuestMcqBtn.disabled = true;
    submitGuestMcqBtn.textContent = "Menyimpan...";

    try {
      const classOrInfo = `${selectedGender} • ${selectedRelation}`;
      const { data, error } = await db.rpc("record_surau_guest", {
        p_class_or_info: classOrInfo,
        p_purpose: selectedReason
      });

      if (error) throw new Error(error.message);

      const logRecord = {
        user_type: "tetamu",
        barcode: data?.barcode || null,
        full_name: data?.full_name || "Tetamu",
        class_or_info: classOrInfo,
        purpose: selectedReason
      };

      playBeep("success");
      closeGuestMcqModal();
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
      submitGuestMcqBtn.disabled = false;
      submitGuestMcqBtn.textContent = "Sahkan & Rekod";
    }
  });

  // 2. Contractor Submit
  contractorForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fullName = contractorNameInput.value.trim();
    const company = contractorCompanyInput.value.trim();
    const purpose = contractorPurposeInput.value.trim();
    if (!fullName || !company || !purpose) return;

    submitContractorBtn.disabled = true;
    submitContractorBtn.textContent = "Menyimpan...";

    try {
      const logRecord = {
        user_type: "tetamu",
        barcode: null,
        full_name: fullName,
        class_or_info: `[Kontraktor] ${company}`,
        purpose: purpose
      };

      await insertSurauLog(logRecord);
      playBeep("success");
      closeContractorModal();
      setFeedback(
        "success",
        `Kontraktor Direkod: ${logRecord.full_name}`,
        `KONTRAKTOR (${company}) • ${logRecord.purpose}`,
        true
      );
      addToRecentFeed(logRecord);
    } catch (err) {
      console.error(err);
      playBeep("error");
      alert("Gagal merekod kontraktor: " + err.message);
    } finally {
      submitContractorBtn.disabled = false;
      submitContractorBtn.textContent = "Rekod Kehadiran";
    }
  });

  // 3. Ceremonial VIP Submit
  vipForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = vipTitleSelect.value.trim();
    const name = vipNameInput.value.trim();
    const role = vipRoleInput.value.trim();
    const agency = vipAgencyInput.value.trim();
    const purpose = vipPurposeInput.value.trim();
    const note = vipNoteInput.value.trim();
    if (!name || !role || !agency || !purpose) return;

    submitVipBtn.disabled = true;
    submitVipBtn.textContent = "Merekod Kunjungan...";

    try {
      const fullName = title ? `${title} ${name}` : name;
      const classOrInfo = `[VIP] ${role} (${agency})`;
      const finalPurpose = note ? `${purpose} — "${note}"` : purpose;

      const logRecord = {
        user_type: "tetamu",
        barcode: null,
        full_name: fullName,
        class_or_info: classOrInfo,
        purpose: finalPurpose
      };

      await insertSurauLog(logRecord);
      playBeep("vip");

      // Show ceremonial welcome screen
      vipWelcomeName.textContent = fullName;
      vipWelcomeRole.textContent = `${role}, ${agency}`;
      vipFormView.classList.add("hidden");
      vipWelcomeView.classList.remove("hidden");

      setFeedback(
        "vip",
        `Selamat Datang, ${fullName}`,
        `TETAMU KEHORMAT • ${role} (${agency})`,
        true
      );
      addToRecentFeed(logRecord);

      clearTimeout(vipWelcomeTimer);
      vipWelcomeTimer = setTimeout(() => {
        closeVipModal();
      }, 4500);
    } catch (err) {
      console.error(err);
      playBeep("error");
      alert("Gagal merekod kunjungan kehormat: " + err.message);
    } finally {
      submitVipBtn.disabled = false;
      submitVipBtn.textContent = "Sahkan Kunjungan Hormat";
    }
  });
})();

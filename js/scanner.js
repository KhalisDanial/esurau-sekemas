(() => {
  const cfg = window.ESURAU_CONFIG;
  const db = window.db;
  const MY_TZ = "Asia/Kuala_Lumpur";
  const COOLDOWN_STORAGE_KEY = "esurau_scan_cooldowns_v1";
  const INACTIVITY_TIMEOUT_MS = 90 * 1000;

  // Visitor Trigger Barcodes
  const VIS_GUEST_CODE = String(cfg.visitorBarcodes?.guest || "VIS-TETAMU").trim().toUpperCase();
  const VIS_CONTRACTOR_CODE = String(cfg.visitorBarcodes?.contractor || "VIS-KERJA").trim().toUpperCase();
  const VIS_VIP_CODE = String(cfg.visitorBarcodes?.vip || "VIS-VIP").trim().toUpperCase();

  // Main Kiosk DOM Elements
  const barcodeInput = document.getElementById("barcode-input");
  const purposePillsEl = document.getElementById("purpose-pills");
  const feedbackBox = document.getElementById("feedback-box");
  const feedbackTitle = document.getElementById("feedback-title");
  const feedbackDetail = document.getElementById("feedback-detail");
  const recentList = document.getElementById("recent-list");
  const sessionCountEl = document.getElementById("session-count");

  // 0. Full-Screen Teacher Wizard Elements
  const teacherScreen = document.getElementById("teacher-screen");
  const closeTeacherScreenBtn = document.getElementById("close-teacher-screen-btn");
  const teacherStepLabel = document.getElementById("teacher-step-label");
  const teacherProgressBar = document.getElementById("teacher-progress-bar");
  const teacherQuestionView = document.getElementById("teacher-question-view");
  const teacherGreeting = document.getElementById("teacher-greeting");
  const teacherQuestionTitle = document.getElementById("teacher-question-title");
  const teacherQuestionSub = document.getElementById("teacher-question-sub");
  const teacherOptionsGrid = document.getElementById("teacher-options-grid");
  const teacherBackBtn = document.getElementById("teacher-back-btn");
  const teacherDoneView = document.getElementById("teacher-done-view");
  const teacherDoneName = document.getElementById("teacher-done-name");
  const teacherDoneSummary = document.getElementById("teacher-done-summary");
  const teacherDoneBtn = document.getElementById("teacher-done-btn");

  // 1. Full-Screen Normal Guest Wizard Elements
  const guestScreen = document.getElementById("guest-screen");
  const closeGuestScreenBtn = document.getElementById("close-guest-screen-btn");
  const guestStepLabel = document.getElementById("guest-step-label");
  const guestProgressBar = document.getElementById("guest-progress-bar");
  const guestQuestionView = document.getElementById("guest-question-view");
  const guestQuestionTitle = document.getElementById("guest-question-title");
  const guestQuestionSub = document.getElementById("guest-question-sub");
  const guestOptionsGrid = document.getElementById("guest-options-grid");
  const guestBackBtn = document.getElementById("guest-back-btn");
  const guestDoneView = document.getElementById("guest-done-view");
  const guestDoneId = document.getElementById("guest-done-id");
  const guestDoneSummary = document.getElementById("guest-done-summary");
  const guestDoneBtn = document.getElementById("guest-done-btn");

  // 2. Full-Screen Contractor Elements
  const contractorScreen = document.getElementById("contractor-screen");
  const closeContractorScreenBtn = document.getElementById("close-contractor-screen-btn");
  const contractorFormView = document.getElementById("contractor-form-view");
  const contractorForm = document.getElementById("contractor-form");
  const contractorNameInput = document.getElementById("contractor-name");
  const contractorCompanyInput = document.getElementById("contractor-company");
  const contractorPurposeInput = document.getElementById("contractor-purpose");
  const cancelContractorBtn = document.getElementById("cancel-contractor-btn");
  const submitContractorBtn = document.getElementById("submit-contractor-btn");
  const contractorDoneView = document.getElementById("contractor-done-view");
  const contractorDoneName = document.getElementById("contractor-done-name");
  const contractorDoneMeta = document.getElementById("contractor-done-meta");
  const contractorDoneBtn = document.getElementById("contractor-done-btn");

  // 3. Full-Screen Ceremonial VIP Elements
  const vipScreen = document.getElementById("vip-screen");
  const closeVipScreenBtn = document.getElementById("close-vip-screen-btn");
  const vipFormView = document.getElementById("vip-form-view");
  const vipForm = document.getElementById("vip-form");
  const vipTitleSelect = document.getElementById("vip-title");
  const vipNameInput = document.getElementById("vip-name");
  const vipRoleInput = document.getElementById("vip-role");
  const vipAgencyInput = document.getElementById("vip-agency");
  const vipPurposeChipsEl = document.getElementById("vip-purpose-chips");
  const vipPurposeInput = document.getElementById("vip-purpose");
  const vipNoteInput = document.getElementById("vip-note");
  const cancelVipBtn = document.getElementById("cancel-vip-btn");
  const submitVipBtn = document.getElementById("submit-vip-btn");
  const vipWelcomeView = document.getElementById("vip-welcome-view");
  const vipWelcomeName = document.getElementById("vip-welcome-name");
  const vipWelcomeRole = document.getElementById("vip-welcome-role");
  const vipDoneBtn = document.getElementById("vip-done-btn");

  // App State
  let activePurpose = cfg.purposes[0] || "Penggunaan Surau";
  let isProcessing = false;
  let isSubmittingTeacher = false;
  let isSubmittingGuest = false;
  let sessionCount = 0;
  let feedbackTimer = null;
  let autoCloseTimer = null;
  let inactivityTimer = null;
  let audioCtx = null;

  // Teacher Wizard State
  let activeTeacher = null;
  let teacherStep = "mode"; // "mode" | "standard" | "stream" | "purpose"
  let teacherMode = "";     // "alone" | "class"
  let teacherStandard = "";
  let teacherClassFull = "";
  let teacherSubmitted = false;

  // Normal Guest Wizard State
  let guestStepIndex = 0;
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
  // PURPOSE PILLS & VIP CHIPS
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
        resetInactivityTimer();
      });
      vipPurposeChipsEl.appendChild(btn);
    });
  }
  vipPurposeInput.addEventListener("input", renderVipPurposeChips);

  // ==========================================
  // FULL-SCREEN TEACHER WIZARD (TEA-*)
  // ==========================================
  function getPurposeIcon(label) {
    const t = String(label || "").toLowerCase();
    if (t.includes("solat")) return "🕌";
    if (t.includes("pdp") || t.includes("kelas")) return "📚";
    if (t.includes("quran")) return "📖";
    if (t.includes("program")) return "🎯";
    return "✨";
  }

  function renderTeacherStep() {
    if (!activeTeacher) return;

    const standards = cfg.teacherOptions?.standards || [1, 2, 3, 4, 5, 6];
    const streams = cfg.teacherOptions?.streams || ["Ibnu Sina", "Ibnu Majah"];
    const purposes = cfg.purposes || [
      "Solat / Penggunaan Surau",
      "PdP / Kelas Agama",
      "Bacaan Al-Quran",
      "Program Surau"
    ];

    teacherGreeting.textContent = `Selamat Datang, ${activeTeacher.full_name} (${activeTeacher.barcode})`;
    teacherOptionsGrid.innerHTML = "";

    if (teacherStep === "mode") {
      teacherStepLabel.textContent = "Langkah 1";
      teacherProgressBar.style.width = "30%";
      teacherQuestionTitle.textContent = "Adakah anda masuk sendiri atau membawa kelas?";
      teacherQuestionSub.textContent = "Sentuh satu pilihan di bawah untuk meneruskan.";
      teacherBackBtn.classList.add("hidden");
      teacherOptionsGrid.className = "fs-options-grid fs-cols-2";

      const modeChoices = [
        { value: "alone", icon: "👤", title: "Masuk Sendiri", desc: "Kehadiran guru / staf sahaja" },
        { value: "class", icon: "👩‍🏫", title: "Membawa Kelas", desc: "Mewakili murid kelas (Tahun 1 - 6)" }
      ];

      modeChoices.forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fs-option-card" + (teacherMode === item.value ? " active" : "");
        btn.innerHTML = `
          <span class="fs-option-icon" aria-hidden="true">${item.icon}</span>
          <span class="fs-option-text">${escapeHtml(item.title)}</span>
          <span class="fs-option-sub">${escapeHtml(item.desc)}</span>
        `;
        btn.addEventListener("click", () => {
          resetInactivityTimer();
          teacherMode = item.value;
          if (item.value === "alone") {
            teacherStandard = "";
            teacherClassFull = "";
            teacherStep = "purpose";
          } else {
            teacherStep = "standard";
          }
          renderTeacherStep();
        });
        teacherOptionsGrid.appendChild(btn);
      });
      return;
    }

    if (teacherStep === "standard") {
      teacherStepLabel.textContent = "Langkah 2 daripada 4";
      teacherProgressBar.style.width = "50%";
      teacherQuestionTitle.textContent = "Pilih Tahun / Darjah";
      teacherQuestionSub.textContent = "Pilih tahun bagi kelas yang dibawa ke surau.";
      teacherBackBtn.classList.remove("hidden");
      teacherOptionsGrid.className = "fs-options-grid fs-cols-standard";

      standards.forEach((std) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fs-option-card fs-option-compact" + (String(teacherStandard) === String(std) ? " active" : "");
        btn.innerHTML = `
          <span class="fs-option-num">${escapeHtml(std)}</span>
          <span class="fs-option-text">Tahun ${escapeHtml(std)}</span>
        `;
        btn.addEventListener("click", () => {
          resetInactivityTimer();
          teacherStandard = String(std);
          teacherStep = "stream";
          renderTeacherStep();
        });
        teacherOptionsGrid.appendChild(btn);
      });
      return;
    }

    if (teacherStep === "stream") {
      teacherStepLabel.textContent = "Langkah 3 daripada 4";
      teacherProgressBar.style.width = "75%";
      teacherQuestionTitle.textContent = `Pilih Kelas (Tahun ${teacherStandard})`;
      teacherQuestionSub.textContent = "Pilih aliran kelas yang dibawa ke surau.";
      teacherBackBtn.classList.remove("hidden");
      teacherOptionsGrid.className = "fs-options-grid fs-cols-2";

      streams.forEach((stream) => {
        const fullClass = `${teacherStandard} ${stream}`;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fs-option-card" + (teacherClassFull === fullClass ? " active" : "");
        btn.innerHTML = `
          <span class="fs-option-icon" aria-hidden="true">🏫</span>
          <span class="fs-option-text">${escapeHtml(fullClass)}</span>
        `;
        btn.addEventListener("click", () => {
          resetInactivityTimer();
          teacherClassFull = fullClass;
          teacherStep = "purpose";
          renderTeacherStep();
        });
        teacherOptionsGrid.appendChild(btn);
      });
      return;
    }

    if (teacherStep === "purpose") {
      const isClassMode = teacherMode === "class";
      teacherStepLabel.textContent = isClassMode ? "Langkah 4 daripada 4" : "Langkah 2 daripada 2";
      teacherProgressBar.style.width = isClassMode ? "92%" : "80%";
      teacherQuestionTitle.textContent = "Apakah tujuan masuk ke surau?";
      teacherQuestionSub.textContent = isClassMode
        ? `Membawa Kelas: ${teacherClassFull} — Sentuh tujuan untuk merekod.`
        : "Masuk Sendiri — Sentuh tujuan untuk merekod.";
      teacherBackBtn.classList.remove("hidden");
      teacherOptionsGrid.className = "fs-options-grid fs-cols-auto";

      purposes.forEach((purpose) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fs-option-card";
        btn.innerHTML = `
          <span class="fs-option-icon" aria-hidden="true">${getPurposeIcon(purpose)}</span>
          <span class="fs-option-text">${escapeHtml(purpose)}</span>
        `;
        btn.addEventListener("click", () => handleTeacherSubmit(purpose, btn));
        teacherOptionsGrid.appendChild(btn);
      });
    }
  }

  async function handleTeacherSubmit(selectedPurpose, btnEl) {
    if (isSubmittingTeacher || !activeTeacher) return;
    resetInactivityTimer();
    isSubmittingTeacher = true;

    const allBtns = teacherOptionsGrid.querySelectorAll("button");
    allBtns.forEach((b) => { b.disabled = true; });
    btnEl.classList.add("active");
    const textEl = btnEl.querySelector(".fs-option-text");
    if (textEl) textEl.textContent = "Menyimpan...";

    const classOrInfo = teacherMode === "class"
      ? `Membawa Kelas: ${teacherClassFull}`
      : "Guru / Staf (Sendiri)";

    const logRecord = {
      user_type: "guru",
      barcode: activeTeacher.barcode,
      full_name: activeTeacher.full_name,
      class_or_info: classOrInfo,
      purpose: selectedPurpose
    };

    try {
      await insertSurauLog(logRecord);
      saveCooldownTimestamp(activeTeacher.barcode, Date.now());
      teacherSubmitted = true;

      playBeep("success");
      setFeedback(
        "success",
        `Kehadiran Direkod: ${logRecord.full_name}`,
        `GURU (${logRecord.class_or_info}) • ${logRecord.purpose}`,
        true
      );
      addToRecentFeed(logRecord);

      // Show Full-Screen Confirmation
      teacherStepLabel.textContent = "Selesai";
      teacherProgressBar.style.width = "100%";
      teacherDoneName.textContent = logRecord.full_name;
      teacherDoneSummary.textContent = `${logRecord.class_or_info} • ${logRecord.purpose}`;
      teacherQuestionView.classList.add("hidden");
      teacherDoneView.classList.remove("hidden");

      clearTimeout(autoCloseTimer);
      autoCloseTimer = setTimeout(closeTeacherScreen, 3500);
    } catch (err) {
      const cooldownMatch = String(err.message || "").match(/COOLDOWN_ACTIVE:(\d+)/);
      if (cooldownMatch) {
        const secsLeft = parseInt(cooldownMatch[1], 10);
        const teacherCode = activeTeacher.barcode;
        saveCooldownTimestamp(teacherCode, Date.now() - (cooldownMs - secsLeft * 1000));
        teacherSubmitted = true; // Keep the warning feedback banner on close
        closeTeacherScreen();
        playBeep("error");
        setFeedback(
          "warning",
          "Imbasan Berulang Dikesan",
          `Barkod ${teacherCode} baru sahaja direkodkan. Sila tunggu ${formatRemainingTime(secsLeft)} sebelum imbas semula.`,
          true
        );
        return;
      }

      console.error(err);
      playBeep("error");
      alert("Gagal merekod kehadiran guru: " + err.message);
      renderTeacherStep();
    } finally {
      isSubmittingTeacher = false;
    }
  }

  teacherBackBtn.addEventListener("click", () => {
    if (isSubmittingTeacher) return;
    resetInactivityTimer();

    if (teacherStep === "purpose") {
      teacherStep = teacherMode === "class" ? "stream" : "mode";
    } else if (teacherStep === "stream") {
      teacherStep = "standard";
    } else if (teacherStep === "standard") {
      teacherStep = "mode";
    }
    renderTeacherStep();
  });

  // ==========================================
  // FULL-SCREEN NORMAL GUEST WIZARD (VIS-TETAMU)
  // ==========================================
  function getGuestOptionIcon(label) {
    const t = String(label || "").toLowerCase();
    if (t.includes("muslimin")) return "👳‍♂️";
    if (t.includes("muslimat")) return "🧕";
    if (t.includes("ibu bapa")) return "👨‍👩‍👧";
    if (t.includes("saudara") || t.includes("waris")) return "🤝";
    if (t.includes("solat")) return "🕌";
    if (t.includes("menunggu")) return "⏳";
    if (t.includes("berehat")) return "🪑";
    if (t.includes("program") || t.includes("aktiviti")) return "📖";
    return "✨";
  }

  function getGuestSteps() {
    const opts = cfg.guestOptions || {
      genders: ["Muslimin", "Muslimat"],
      relations: ["Ibu Bapa Murid", "Saudara / Waris Murid", "Lain-lain"],
      reasons: ["Solat", "Menunggu", "Berehat", "Program / Aktiviti Surau", "Lain-lain"]
    };

    return [
      {
        title: "Sila pilih jantina anda",
        sub: "Sentuh satu pilihan di bawah untuk meneruskan.",
        options: opts.genders,
        colsClass: "fs-cols-2",
        getValue: () => selectedGender,
        setValue: (v) => { selectedGender = v; }
      },
      {
        title: "Kategori / Hubungan dengan Sekolah?",
        sub: "Siapakah anda sebagai pengunjung surau hari ini?",
        options: opts.relations,
        colsClass: "fs-cols-3",
        getValue: () => selectedRelation,
        setValue: (v) => { selectedRelation = v; }
      },
      {
        title: "Apakah tujuan anda masuk ke surau?",
        sub: "Sentuh pilihan di bawah untuk merekod kehadiran anda.",
        options: opts.reasons,
        colsClass: "fs-cols-auto",
        getValue: () => selectedReason,
        setValue: (v) => { selectedReason = v; }
      }
    ];
  }

  function renderGuestStep() {
    const steps = getGuestSteps();
    const step = steps[guestStepIndex];
    const totalSteps = steps.length;
    const pct = Math.round(((guestStepIndex + 1) / totalSteps) * 100);

    guestStepLabel.textContent = `Langkah ${guestStepIndex + 1} daripada ${totalSteps}`;
    guestProgressBar.style.width = `${pct}%`;
    guestQuestionTitle.textContent = step.title;
    guestQuestionSub.textContent = step.sub;
    guestBackBtn.classList.toggle("hidden", guestStepIndex === 0);

    guestOptionsGrid.className = `fs-options-grid ${step.colsClass}`;
    guestOptionsGrid.innerHTML = "";

    const currentVal = step.getValue();
    step.options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "fs-option-card" + (opt === currentVal ? " active" : "");
      btn.innerHTML = `
        <span class="fs-option-icon" aria-hidden="true">${getGuestOptionIcon(opt)}</span>
        <span class="fs-option-text">${escapeHtml(opt)}</span>
      `;
      btn.addEventListener("click", () => handleGuestOptionTap(opt, btn));
      guestOptionsGrid.appendChild(btn);
    });
  }

  async function handleGuestOptionTap(value, btnEl) {
    if (isSubmittingGuest) return;
    resetInactivityTimer();

    const steps = getGuestSteps();
    steps[guestStepIndex].setValue(value);

    // Advance if not on final step
    if (guestStepIndex < steps.length - 1) {
      guestStepIndex += 1;
      renderGuestStep();
      return;
    }

    // Final step: save immediately
    isSubmittingGuest = true;
    const allBtns = guestOptionsGrid.querySelectorAll("button");
    allBtns.forEach((b) => { b.disabled = true; });
    btnEl.classList.add("active");
    const textEl = btnEl.querySelector(".fs-option-text");
    if (textEl) textEl.textContent = "Menyimpan...";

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
      setFeedback(
        "success",
        `Tetamu Direkod: ${logRecord.full_name}`,
        `TETAMU (${logRecord.class_or_info}) • ${logRecord.purpose}`,
        true
      );
      addToRecentFeed(logRecord);

      // Show Full-Screen Thank You screen
      guestStepLabel.textContent = "Selesai";
      guestProgressBar.style.width = "100%";
      guestDoneId.textContent = logRecord.full_name;
      guestDoneSummary.textContent = `${logRecord.class_or_info} • ${logRecord.purpose}`;
      guestQuestionView.classList.add("hidden");
      guestDoneView.classList.remove("hidden");

      clearTimeout(autoCloseTimer);
      autoCloseTimer = setTimeout(closeGuestScreen, 3500);
    } catch (err) {
      console.error(err);
      playBeep("error");
      alert("Gagal merekod tetamu: " + err.message);
      renderGuestStep();
    } finally {
      isSubmittingGuest = false;
    }
  }

  guestBackBtn.addEventListener("click", () => {
    if (isSubmittingGuest || guestStepIndex <= 0) return;
    resetInactivityTimer();
    guestStepIndex -= 1;
    renderGuestStep();
  });

  // ==========================================
  // UI HELPERS
  // ==========================================
  function resetIdleFeedback() {
    clearTimeout(feedbackTimer);
    feedbackBox.className = "feedback-box idle";
    feedbackTitle.textContent = "Menunggu Imbasan";
    feedbackDetail.textContent = "Imbas kad E-SEKEMAS atau barkod pelawat untuk merekod penggunaan surau.";
  }

  function setFeedback(status, title, detail, autoReset = false) {
    clearTimeout(feedbackTimer);
    feedbackBox.className = `feedback-box ${status}`;
    feedbackTitle.textContent = title;
    feedbackDetail.textContent = detail;

    if (autoReset) {
      feedbackTimer = setTimeout(resetIdleFeedback, 5000);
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

  function isOverlayOpen() {
    return (
      !teacherScreen.classList.contains("hidden") ||
      !guestScreen.classList.contains("hidden") ||
      !contractorScreen.classList.contains("hidden") ||
      !vipScreen.classList.contains("hidden")
    );
  }

  function focusScanner() {
    if (!isOverlayOpen()) {
      barcodeInput.focus();
    }
  }

  function clearOverlayTimers() {
    clearTimeout(autoCloseTimer);
    clearTimeout(inactivityTimer);
  }

  function resetInactivityTimer() {
    clearTimeout(inactivityTimer);
    if (isOverlayOpen()) {
      inactivityTimer = setTimeout(closeAllOverlays, INACTIVITY_TIMEOUT_MS);
    }
  }

  document.addEventListener("click", (e) => {
    if (isOverlayOpen()) {
      resetInactivityTimer();
      return;
    }
    if (!e.target.closest("a, button, input, select")) {
      focusScanner();
    }
  });

  document.addEventListener("input", () => {
    if (isOverlayOpen()) resetInactivityTimer();
  });

  // ==========================================
  // FULL-SCREEN OPEN / CLOSE CONTROLLERS
  // ==========================================
  function openTeacherScreen(person) {
    clearOverlayTimers();
    barcodeInput.blur();
    activeTeacher = person;
    teacherStep = "mode";
    teacherMode = "";
    teacherStandard = "";
    teacherClassFull = "";
    teacherSubmitted = false;
    isSubmittingTeacher = false;

    teacherDoneView.classList.add("hidden");
    teacherQuestionView.classList.remove("hidden");
    renderTeacherStep();

    document.body.classList.add("overlay-open");
    teacherScreen.classList.remove("hidden");
    teacherScreen.scrollTop = 0;
    resetInactivityTimer();
  }

  function closeTeacherScreen() {
    clearOverlayTimers();
    const shouldResetFeedback = !teacherSubmitted;
    teacherScreen.classList.add("hidden");
    teacherDoneView.classList.add("hidden");
    teacherQuestionView.classList.remove("hidden");
    activeTeacher = null;
    teacherSubmitted = false;
    document.body.classList.remove("overlay-open");
    if (shouldResetFeedback) {
      resetIdleFeedback();
    }
    focusScanner();
  }

  function openGuestScreen() {
    clearOverlayTimers();
    barcodeInput.blur();
    guestStepIndex = 0;
    selectedGender = "";
    selectedRelation = "";
    selectedReason = "";
    isSubmittingGuest = false;

    guestDoneView.classList.add("hidden");
    guestQuestionView.classList.remove("hidden");
    renderGuestStep();

    document.body.classList.add("overlay-open");
    guestScreen.classList.remove("hidden");
    guestScreen.scrollTop = 0;
    resetInactivityTimer();
  }

  function closeGuestScreen() {
    clearOverlayTimers();
    guestScreen.classList.add("hidden");
    guestDoneView.classList.add("hidden");
    guestQuestionView.classList.remove("hidden");
    document.body.classList.remove("overlay-open");
    focusScanner();
  }

  function openContractorScreen() {
    clearOverlayTimers();
    barcodeInput.blur();
    contractorForm.reset();
    contractorDoneView.classList.add("hidden");
    contractorFormView.classList.remove("hidden");

    document.body.classList.add("overlay-open");
    contractorScreen.classList.remove("hidden");
    contractorScreen.scrollTop = 0;
    contractorNameInput.focus();
    resetInactivityTimer();
  }

  function closeContractorScreen() {
    clearOverlayTimers();
    contractorScreen.classList.add("hidden");
    contractorForm.reset();
    contractorDoneView.classList.add("hidden");
    contractorFormView.classList.remove("hidden");
    document.body.classList.remove("overlay-open");
    focusScanner();
  }

  function openVipScreen() {
    clearOverlayTimers();
    barcodeInput.blur();
    vipForm.reset();
    vipPurposeInput.value = (cfg.vipPurposes && cfg.vipPurposes[0]) || "Lawatan Rasmi";
    renderVipPurposeChips();
    vipWelcomeView.classList.add("hidden");
    vipFormView.classList.remove("hidden");

    document.body.classList.add("overlay-open");
    vipScreen.classList.remove("hidden");
    vipScreen.scrollTop = 0;
    vipNameInput.focus();
    resetInactivityTimer();
  }

  function closeVipScreen() {
    clearOverlayTimers();
    vipScreen.classList.add("hidden");
    vipForm.reset();
    vipWelcomeView.classList.add("hidden");
    vipFormView.classList.remove("hidden");
    document.body.classList.remove("overlay-open");
    focusScanner();
  }

  function closeAllOverlays() {
    if (!teacherScreen.classList.contains("hidden")) closeTeacherScreen();
    if (!guestScreen.classList.contains("hidden")) closeGuestScreen();
    if (!contractorScreen.classList.contains("hidden")) closeContractorScreen();
    if (!vipScreen.classList.contains("hidden")) closeVipScreen();
  }

  closeTeacherScreenBtn.addEventListener("click", closeTeacherScreen);
  teacherDoneBtn.addEventListener("click", closeTeacherScreen);

  closeGuestScreenBtn.addEventListener("click", closeGuestScreen);
  guestDoneBtn.addEventListener("click", closeGuestScreen);

  closeContractorScreenBtn.addEventListener("click", closeContractorScreen);
  cancelContractorBtn.addEventListener("click", closeContractorScreen);
  contractorDoneBtn.addEventListener("click", closeContractorScreen);

  closeVipScreenBtn.addEventListener("click", closeVipScreen);
  cancelVipBtn.addEventListener("click", closeVipScreen);
  vipDoneBtn.addEventListener("click", closeVipScreen);

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOverlayOpen()) {
      closeAllOverlays();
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
    if (!barcode || isProcessing || isOverlayOpen()) return;

    // 1. Intercept special visitor barcodes (no 5-minute cooldown)
    if (barcode === VIS_GUEST_CODE) {
      openGuestScreen();
      return;
    }
    if (barcode === VIS_CONTRACTOR_CODE) {
      openContractorScreen();
      return;
    }
    if (barcode === VIS_VIP_CODE) {
      openVipScreen();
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

      // 3. Teachers (TEA-*) open full-screen interactive wizard
      if (person.user_type === "guru") {
        setFeedback("idle", "Menunggu Pengesahan Guru", `${person.full_name} sedang melengkapkan pilihan kehadiran.`);
        openTeacherScreen(person);
        return;
      }

      // 4. Students (STU-*) log immediately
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
  // FORM SUBMISSIONS (CONTRACTOR & VIP)
  // ==========================================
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

      setFeedback(
        "success",
        `Kontraktor Direkod: ${logRecord.full_name}`,
        `KONTRAKTOR (${company}) • ${logRecord.purpose}`,
        true
      );
      addToRecentFeed(logRecord);

      contractorDoneName.textContent = fullName;
      contractorDoneMeta.textContent = `${company} • ${purpose}`;
      contractorFormView.classList.add("hidden");
      contractorDoneView.classList.remove("hidden");
      contractorScreen.scrollTop = 0;

      clearTimeout(autoCloseTimer);
      autoCloseTimer = setTimeout(closeContractorScreen, 3500);
    } catch (err) {
      console.error(err);
      playBeep("error");
      alert("Gagal merekod kontraktor: " + err.message);
    } finally {
      submitContractorBtn.disabled = false;
      submitContractorBtn.textContent = "Sahkan & Rekod Kehadiran";
    }
  });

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

      setFeedback(
        "vip",
        `Selamat Datang, ${fullName}`,
        `TETAMU KEHORMAT • ${role} (${agency})`,
        true
      );
      addToRecentFeed(logRecord);

      vipWelcomeName.textContent = fullName;
      vipWelcomeRole.textContent = `${role}, ${agency}`;
      vipFormView.classList.add("hidden");
      vipWelcomeView.classList.remove("hidden");
      vipScreen.scrollTop = 0;

      clearTimeout(autoCloseTimer);
      autoCloseTimer = setTimeout(closeVipScreen, 5500);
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

(() => {
  const cfg = window.ESURAU_CONFIG;
  const db = window.db;

  // Views & Auth Elements
  const loginView = document.getElementById("login-view");
  const dashboardView = document.getElementById("dashboard-view");
  const loginForm = document.getElementById("login-form");
  const loginEmailInput = document.getElementById("login-email");
  const loginPasswordInput = document.getElementById("login-password");
  const loginSubmitBtn = document.getElementById("login-submit-btn");
  const loginErrorBox = document.getElementById("login-error");
  const loginErrorText = document.getElementById("login-error-text");
  const adminEmailDisplay = document.getElementById("admin-email-display");
  const logoutBtn = document.getElementById("logout-btn");

  // Filter Elements
  const filterStart = document.getElementById("filter-start");
  const filterEnd = document.getElementById("filter-end");
  const filterType = document.getElementById("filter-type");
  const filterPurpose = document.getElementById("filter-purpose");
  const filterSearch = document.getElementById("filter-search");
  const btnToday = document.getElementById("btn-today");
  const btnMonth = document.getElementById("btn-month");
  const btnRefresh = document.getElementById("btn-refresh");
  const btnCsv = document.getElementById("btn-csv");
  const btnPrint = document.getElementById("btn-print");

  // KPI, Chart Image, Signature & Table Elements
  const kpiTotal = document.getElementById("kpi-total");
  const kpiMurid = document.getElementById("kpi-murid");
  const kpiGuru = document.getElementById("kpi-guru");
  const kpiTetamu = document.getElementById("kpi-tetamu");
  const kpiTetamuSub = document.getElementById("kpi-tetamu-sub");
  const dailyChartImg = document.getElementById("daily-chart-img");
  const purposeChartImg = document.getElementById("purpose-chart-img");
  const tableCount = document.getElementById("table-count");
  const logsTbody = document.getElementById("logs-tbody");
  const printRangeLabel = document.getElementById("print-range-label");
  const sigAdminName = document.getElementById("sig-admin-name");
  const sigAdminRole = document.getElementById("sig-admin-role");

  // State
  let fetchedLogs = [];
  let filteredLogs = [];
  let dailyChartInstance = null;
  let purposeChartInstance = null;
  let realtimeChannel = null;
  let realtimeRenderTimer = null;
  let activeLoadId = 0;

  // ==========================================
  // DATE & FORMAT HELPERS (MALAYSIA TIMEZONE)
  // ==========================================
  function getMalaysiaDateStr(dateObj = new Date()) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kuala_Lumpur",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(dateObj);
  }

  function formatMalaysiaTime(isoString) {
    if (!isoString) return "-";
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return "-";
    return d.toLocaleTimeString("ms-MY", {
      timeZone: "Asia/Kuala_Lumpur",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
  }

  function setMonthRange() {
    const today = getMalaysiaDateStr();
    const firstOfMonth = today.slice(0, 8) + "01";
    filterStart.value = firstOfMonth;
    filterEnd.value = today;
  }

  function setTodayRange() {
    const today = getMalaysiaDateStr();
    filterStart.value = today;
    filterEnd.value = today;
  }

  function populatePurposeFilter() {
    const allPurposes = new Set([
      ...(cfg.purposes || []),
      ...(cfg.guestOptions?.reasons || []),
      ...(cfg.vipPurposes || [])
    ]);

    allPurposes.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p;
      opt.textContent = p;
      filterPurpose.appendChild(opt);
    });
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isVipRow(row) {
    return row.user_type === "tetamu" && String(row.class_or_info || "").startsWith("[VIP]");
  }

  function isContractorRow(row) {
    return row.user_type === "tetamu" && String(row.class_or_info || "").startsWith("[Kontraktor]");
  }

  function getCategoryDisplay(row) {
    const info = String(row.class_or_info || "");
    if (isVipRow(row)) {
      return {
        tagClass: "type-vip",
        tagLabel: "VIP",
        cleanInfo: info.replace(/^\[VIP\]\s*/, "")
      };
    }
    if (isContractorRow(row)) {
      return {
        tagClass: "type-kontraktor",
        tagLabel: "Kontraktor",
        cleanInfo: info.replace(/^\[Kontraktor\]\s*/, "")
      };
    }
    return {
      tagClass: `type-${row.user_type}`,
      tagLabel: row.user_type,
      cleanInfo: info || "-"
    };
  }

  function getBasePurpose(purposeStr) {
    const raw = String(purposeStr || "").trim();
    if (!raw) return "Lain-lain";
    const splitIdx = raw.indexOf(" — ");
    return splitIdx !== -1 ? raw.slice(0, splitIdx).trim() : raw;
  }

  function isWithinSelectedDates(logDate) {
    const start = filterStart.value;
    const end = filterEnd.value;
    if (start && logDate < start) return false;
    if (end && logDate > end) return false;
    return true;
  }

  // ==========================================
  // SUPABASE REALTIME SUBSCRIPTION
  // ==========================================
  function unsubscribeRealtime() {
    if (realtimeChannel) {
      db.removeChannel(realtimeChannel);
      realtimeChannel = null;
    }
  }

  function scheduleRealtimeRender() {
    clearTimeout(realtimeRenderTimer);
    realtimeRenderTimer = setTimeout(() => {
      applyLocalFilters(false);
    }, 250);
  }

  function subscribeRealtime() {
    unsubscribeRealtime();

    realtimeChannel = db
      .channel("esurau-logs-live")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "surau_logs" },
        (payload) => {
          const newRow = payload.new;
          if (!newRow || !isWithinSelectedDates(newRow.log_date)) return;
          if (fetchedLogs.some((r) => String(r.id) === String(newRow.id))) return;

          fetchedLogs.unshift(newRow);
          fetchedLogs.sort((a, b) => new Date(b.scanned_at) - new Date(a.scanned_at));
          scheduleRealtimeRender();
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "surau_logs" },
        (payload) => {
          const oldId = payload.old?.id;
          if (oldId == null) return;

          const beforeLen = fetchedLogs.length;
          fetchedLogs = fetchedLogs.filter((r) => String(r.id) !== String(oldId));
          if (fetchedLogs.length !== beforeLen) {
            scheduleRealtimeRender();
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "surau_logs" },
        (payload) => {
          const updated = payload.new;
          if (!updated) return;

          fetchedLogs = fetchedLogs.filter((r) => String(r.id) !== String(updated.id));
          if (isWithinSelectedDates(updated.log_date)) {
            fetchedLogs.unshift(updated);
            fetchedLogs.sort((a, b) => new Date(b.scanned_at) - new Date(a.scanned_at));
          }
          scheduleRealtimeRender();
        }
      )
      .subscribe();
  }

  // ==========================================
  // AUTHENTICATION & PROFILE LOOKUP
  // ==========================================
  function isAllowedAdmin(email) {
    const normalized = String(email || "").trim().toLowerCase();
    return (cfg.adminEmails || []).map((e) => e.toLowerCase()).includes(normalized);
  }

  function showLoginError(msg) {
    loginErrorText.textContent = msg;
    loginErrorBox.classList.remove("hidden");
  }

  function hideLoginError() {
    loginErrorBox.classList.add("hidden");
  }

  async function fetchAdminProfile(userId) {
    try {
      const { data, error } = await db
        .from("profiles")
        .select("full_name, role")
        .eq("id", userId)
        .maybeSingle();

      if (error) {
        console.warn("Gagal memuatkan profil admin:", error.message);
        return null;
      }
      return data;
    } catch (err) {
      console.warn("Ralat profil admin:", err);
      return null;
    }
  }

  async function applySession(session) {
    if (!session || !session.user) {
      unsubscribeRealtime();
      loginView.classList.remove("hidden");
      dashboardView.classList.add("hidden");
      logoutBtn.classList.add("hidden");
      adminEmailDisplay.classList.add("hidden");
      adminEmailDisplay.textContent = "";
      adminEmailDisplay.removeAttribute("title");
      return;
    }

    const email = session.user.email;
    if (!isAllowedAdmin(email)) {
      unsubscribeRealtime();
      await db.auth.signOut();
      showLoginError(`Akaun ${email} tidak dibenarkan mengakses Panel Admin E-Surau.`);
      return;
    }

    hideLoginError();

    const profile = await fetchAdminProfile(session.user.id);
    const displayName = profile?.full_name?.trim() || email;
    const displayRole = profile?.role?.trim() || "Penyelaras / Admin E-Surau";

    adminEmailDisplay.textContent = displayName;
    adminEmailDisplay.title = email;
    adminEmailDisplay.classList.remove("hidden");

    if (sigAdminName) sigAdminName.textContent = displayName;
    if (sigAdminRole) sigAdminRole.textContent = displayRole;

    logoutBtn.classList.remove("hidden");
    loginView.classList.add("hidden");
    dashboardView.classList.remove("hidden");

    await loadLogs();
    subscribeRealtime();
  }

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    hideLoginError();

    const email = loginEmailInput.value.trim();
    const password = loginPasswordInput.value;

    if (!isAllowedAdmin(email)) {
      showLoginError("E-mel ini tidak didaftarkan sebagai admin E-Surau.");
      return;
    }

    loginSubmitBtn.disabled = true;
    loginSubmitBtn.textContent = "Menyemak...";

    try {
      const { data, error } = await db.auth.signInWithPassword({ email, password });
      if (error) {
        showLoginError("Log masuk gagal: " + error.message);
      } else {
        await applySession(data.session);
      }
    } finally {
      loginSubmitBtn.disabled = false;
      loginSubmitBtn.textContent = "Log Masuk";
    }
  });

  logoutBtn.addEventListener("click", async () => {
    unsubscribeRealtime();
    await db.auth.signOut();
    loginForm.reset();
    await applySession(null);
  });

  // ==========================================
  // DATA FETCHING & FILTERING
  // ==========================================
  async function loadLogs() {
    const myLoadId = ++activeLoadId;
    const start = filterStart.value;
    const end = filterEnd.value;

    logsTbody.innerHTML = `<tr><td colspan="8" class="empty-state">Memuatkan data...</td></tr>`;

    try {
      const PAGE_SIZE = 1000;
      let allRows = [];
      let from = 0;

      while (true) {
        let query = db
          .from("surau_logs")
          .select("*")
          .order("scanned_at", { ascending: false })
          .range(from, from + PAGE_SIZE - 1);

        if (start) query = query.gte("log_date", start);
        if (end) query = query.lte("log_date", end);

        const { data, error } = await query;

        // Ignore stale response if a newer loadLogs() already started
        if (myLoadId !== activeLoadId) return;

        if (error) {
          logsTbody.innerHTML = `<tr><td colspan="8" class="empty-state">Ralat memuatkan data: ${escapeHtml(error.message)}</td></tr>`;
          return;
        }

        allRows = allRows.concat(data || []);
        if (!data || data.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }

      if (myLoadId !== activeLoadId) return;
      fetchedLogs = allRows;
      applyLocalFilters(true);
    } catch (err) {
      if (myLoadId !== activeLoadId) return;
      console.error("Ralat rangkaian loadLogs:", err);
      logsTbody.innerHTML = `<tr><td colspan="8" class="empty-state">Ralat sambungan: ${escapeHtml(err.message || err)}</td></tr>`;
    }
  }

  function applyLocalFilters(animateCharts = true) {
    const typeVal = filterType.value;
    const purposeVal = filterPurpose.value;
    const searchVal = filterSearch.value.trim().toLowerCase();

    filteredLogs = fetchedLogs.filter((row) => {
      if (typeVal === "murid" && row.user_type !== "murid") return false;
      if (typeVal === "guru" && row.user_type !== "guru") return false;
      if (typeVal === "tetamu" && row.user_type !== "tetamu") return false;
      if (typeVal === "tetamu_umum" && !(row.user_type === "tetamu" && !isVipRow(row) && !isContractorRow(row))) return false;
      if (typeVal === "kontraktor" && !isContractorRow(row)) return false;
      if (typeVal === "vip" && !isVipRow(row)) return false;

      if (purposeVal !== "all" && getBasePurpose(row.purpose) !== purposeVal) return false;
      if (searchVal) {
        const hay = `${row.full_name} ${row.class_or_info || ""} ${row.barcode || ""} ${row.purpose || ""}`.toLowerCase();
        if (!hay.includes(searchVal)) return false;
      }
      return true;
    });

    printRangeLabel.textContent = `Tempoh: ${filterStart.value || "-"} hingga ${filterEnd.value || "-"} | Jumlah Rekod: ${filteredLogs.length}`;

    // Render KPIs and Table first so chart errors can never block the records list
    renderKpis();
    renderTable();
    renderCharts(animateCharts);
  }

  // ==========================================
  // RENDER KPI CARDS
  // ==========================================
  function renderKpis() {
    const total = filteredLogs.length;
    const murid = filteredLogs.filter((r) => r.user_type === "murid").length;
    const guru = filteredLogs.filter((r) => r.user_type === "guru").length;
    const tetamuRows = filteredLogs.filter((r) => r.user_type === "tetamu");
    const vipCount = tetamuRows.filter(isVipRow).length;
    const kontraktorCount = tetamuRows.filter(isContractorRow).length;
    const umumCount = tetamuRows.length - vipCount - kontraktorCount;

    kpiTotal.textContent = total;
    kpiMurid.textContent = murid;
    kpiGuru.textContent = guru;
    kpiTetamu.textContent = tetamuRows.length;
    if (kpiTetamuSub) {
      kpiTetamuSub.textContent = `Umum: ${umumCount} • Kontraktor: ${kontraktorCount} • VIP: ${vipCount}`;
    }
    tableCount.textContent = `${total} rekod`;
  }

  // ==========================================
  // RENDER CHARTS & PRINT SNAPSHOTS
  // ==========================================
  function syncPrintChartImages() {
    try {
      if (dailyChartInstance && dailyChartImg && dailyChartInstance.ctx) {
        dailyChartImg.src = dailyChartInstance.toBase64Image("image/png", 1);
      }
      if (purposeChartInstance && purposeChartImg && purposeChartInstance.ctx) {
        purposeChartImg.src = purposeChartInstance.toBase64Image("image/png", 1);
      }
    } catch (err) {
      console.warn("Gagal jana imej cetakan carta:", err);
    }
  }

  function safeDestroyChart(canvasId, instance) {
    try {
      if (instance) instance.destroy();
      const existing = typeof Chart !== "undefined" ? Chart.getChart(canvasId) : null;
      if (existing) existing.destroy();
    } catch (err) {
      console.warn(`Gagal kosongkan carta ${canvasId}:`, err);
    }
  }

  function renderCharts(animate = true) {
    if (typeof Chart === "undefined") {
      console.error("Chart.js gagal dimuatkan daripada CDN.");
      return;
    }

    const animationOpt = animate ? { onComplete: syncPrintChartImages } : false;

    // 1. Daily Usage Bar Chart
    try {
      const dailyMap = {};
      filteredLogs.forEach((r) => {
        dailyMap[r.log_date] = (dailyMap[r.log_date] || 0) + 1;
      });
      const dailyLabels = Object.keys(dailyMap).sort();
      const dailyValues = dailyLabels.map((d) => dailyMap[d]);

      safeDestroyChart("daily-chart", dailyChartInstance);
      dailyChartInstance = new Chart(document.getElementById("daily-chart"), {
        type: "bar",
        data: {
          labels: dailyLabels,
          datasets: [
            {
              label: "Bilangan Pengguna",
              data: dailyValues,
              backgroundColor: "#10b981",
              borderRadius: 6,
              maxBarThickness: 48
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: 2,
          animation: animationOpt,
          plugins: { legend: { display: false } },
          scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
        }
      });
    } catch (err) {
      console.error("Ralat carta harian:", err);
    }

    // 2. Purpose Breakdown Doughnut Chart
    try {
      const purposeMap = {};
      filteredLogs.forEach((r) => {
        const key = getBasePurpose(r.purpose);
        purposeMap[key] = (purposeMap[key] || 0) + 1;
      });
      const purposeLabels = Object.keys(purposeMap);
      const purposeValues = purposeLabels.map((k) => purposeMap[k]);

      safeDestroyChart("purpose-chart", purposeChartInstance);
      purposeChartInstance = new Chart(document.getElementById("purpose-chart"), {
        type: "doughnut",
        data: {
          labels: purposeLabels,
          datasets: [
            {
              data: purposeValues,
              backgroundColor: [
                "#059669",
                "#2563eb",
                "#d97706",
                "#7c3aed",
                "#e11d48",
                "#0891b2",
                "#65a30d",
                "#c026d3",
                "#ea580c",
                "#475569"
              ]
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          devicePixelRatio: 2,
          animation: animationOpt,
          plugins: {
            legend: { position: "bottom" }
          }
        }
      });
    } catch (err) {
      console.error("Ralat carta tujuan:", err);
    }

    if (!animate) {
      syncPrintChartImages();
    }
  }

  // ==========================================
  // RENDER TABLE & DELETE RECORD
  // ==========================================
  function renderTable() {
    if (filteredLogs.length === 0) {
      logsTbody.innerHTML = `<tr><td colspan="8" class="empty-state">Tiada rekod ditemui bagi tapisan ini.</td></tr>`;
      return;
    }

    logsTbody.innerHTML = filteredLogs
      .map((row, idx) => {
        const cat = getCategoryDisplay(row);
        return `
        <tr>
          <td>${idx + 1}</td>
          <td>${escapeHtml(row.log_date)}</td>
          <td>${formatMalaysiaTime(row.scanned_at)}</td>
          <td><strong>${escapeHtml(row.full_name)}</strong></td>
          <td><span class="type-tag ${escapeHtml(cat.tagClass)}">${escapeHtml(cat.tagLabel)}</span></td>
          <td>${escapeHtml(cat.cleanInfo)}</td>
          <td>${escapeHtml(row.purpose || "-")}</td>
          <td class="no-print">
            <button type="button" class="btn-delete" data-id="${row.id}">Padam</button>
          </td>
        </tr>
      `;
      })
      .join("");
  }

  logsTbody.addEventListener("click", async (e) => {
    const btn = e.target.closest(".btn-delete");
    if (!btn) return;

    const id = btn.dataset.id;
    if (!confirm("Padam rekod kehadiran ini secara kekal?")) return;

    const { error } = await db.from("surau_logs").delete().eq("id", id);
    if (error) {
      alert("Gagal memadam rekod: " + error.message);
      return;
    }
    await loadLogs();
  });

  // ==========================================
  // EXPORT CSV & PRINT PDF
  // ==========================================
  btnCsv.addEventListener("click", () => {
    if (filteredLogs.length === 0) {
      alert("Tiada rekod untuk dieksport.");
      return;
    }

    const headers = ["Bil", "Tarikh", "Masa", "Nama Penuh", "Kategori", "Barkod", "Kelas / Maklumat", "Tujuan"];
    const rows = filteredLogs.map((r, i) => {
      const cat = getCategoryDisplay(r);
      return [
        i + 1,
        r.log_date,
        formatMalaysiaTime(r.scanned_at),
        r.full_name,
        cat.tagLabel,
        r.barcode || "",
        cat.cleanInfo,
        r.purpose || ""
      ];
    });

    const csvContent = [headers, ...rows]
      .map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");

    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Laporan_ESurau_${filterStart.value || "semua"}_${filterEnd.value || "semua"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  });

  btnPrint.addEventListener("click", () => {
    syncPrintChartImages();
    setTimeout(() => window.print(), 80);
  });

  window.addEventListener("beforeprint", syncPrintChartImages);
  window.addEventListener("beforeunload", unsubscribeRealtime);

  // ==========================================
  // EVENT LISTENERS & INIT
  // ==========================================
  btnToday.addEventListener("click", () => {
    setTodayRange();
    loadLogs();
  });

  btnMonth.addEventListener("click", () => {
    setMonthRange();
    loadLogs();
  });

  btnRefresh.addEventListener("click", loadLogs);
  filterStart.addEventListener("change", loadLogs);
  filterEnd.addEventListener("change", loadLogs);
  filterType.addEventListener("change", () => applyLocalFilters(true));
  filterPurpose.addEventListener("change", () => applyLocalFilters(true));
  filterSearch.addEventListener("input", () => applyLocalFilters(false));

  populatePurposeFilter();
  setMonthRange();

  db.auth.getSession().then(({ data }) => {
    applySession(data.session);
  });
})();

// ==========================================
// 1. SUPABASE CREDENTIALS
// ==========================================
const supabaseUrl = 'https://cawrvnutflgvbrisuqtd.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNhd3J2bnV0ZmxndmJyaXN1cXRkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjYwNDcwODgsImV4cCI6MjA4MTYyMzA4OH0.ZLSVVcZUl2muc584TL_UIYxykjrf_F_dOtDJp53A3cU';

// Initialize Supabase Client (requires CDN script loaded in HTML)
window.db = window.supabase.createClient(supabaseUrl, supabaseKey);

// ==========================================
// 2. EXISTING TABLE & COLUMN MAPPING
// ==========================================
window.ESURAU_CONFIG = {
  schoolId: "16c21780-7831-4ed8-807d-af5c65f631bd",

  students: {
    table: "students",
    barcodeCol: "barcode",
    nameCol: "name",
    infoCol: "class_name_full",
    schoolCol: "school_id"
  },

  staff: {
    table: "teachers",
    barcodeCol: "barcode",
    nameCol: "name",
    infoCol: null, // Update if your teachers table has a role/position column
    schoolCol: "school_id"
  },

  // Prevent accidental double-scans (in minutes)
  cooldownMinutes: 3,

  // Quick-select activities shown on the kiosk screen
  purposes: [
    "Solat / Penggunaan Surau",
    "PdP / Kelas Agama",
    "Bacaan Al-Quran",
    "Program Surau"
  ],

  // Authorized Admin Emails (used by admin.html)
  adminEmails: [
    "rohailakamaruddin76@gmail.com",
    "nurulikhwanjamaluddin@gmail.com"
  ]
};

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
    infoCol: null,
    schoolCol: "school_id"
  },

  // Prevent accidental double-scans for murid & guru (in minutes)
  cooldownMinutes: 5,

  // Quick-select activities (used by student kiosk & teacher wizard)
  purposes: [
    "Solat / Penggunaan Surau",
    "PdP / Kelas Agama",
    "Bacaan Al-Quran",
    "Program Surau"
  ],

  // Teacher class representation options (TEA-*)
  teacherOptions: {
    standards: [1, 2, 3, 4, 5, 6],
    streams: ["Ibnu Sina", "Ibnu Majah"]
  },

  // Fixed laminated barcodes placed beside the scanner
  visitorBarcodes: {
    guest: "VIS-TETAMU",
    contractor: "VIS-KERJA",
    vip: "VIS-VIP"
  },

  // Tap-only MCQ options for Normal Guest / Parent (VIS-TETAMU)
  guestOptions: {
    genders: ["Muslimin", "Muslimat"],
    relations: ["Ibu Bapa Murid", "Saudara / Waris Murid", "Lain-lain"],
    reasons: ["Solat", "Menunggu", "Berehat", "Program / Aktiviti Surau", "Lain-lain"]
  },

  // Quick-fill formal visit purposes for VIP (VIS-VIP)
  vipPurposes: [
    "Lawatan Rasmi",
    "Pemantauan / Naziran",
    "Penceramah / Program Surau",
    "Solat / Ziarah"
  ],

  // Authorized Admin Emails (used by admin.html)
  adminEmails: [
    "rohailakamaruddin76@gmail.com",
    "nurulikhwanjamaluddin@gmail.com"
  ]
};

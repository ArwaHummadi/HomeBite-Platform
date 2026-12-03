// Deterministic demo data for the seed. Names, kitchens, meals, prices and comments follow the
// Deliverable 3 screens (interface/src/parts/*.html); coordinates are inside Jubail.

export const CITIES: [string, string][] = [
  ["الجبيل", "Jubail"],
  ["الدمام", "Dammam"],
  ["الخبر", "Khobar"],
  ["الظهران", "Dhahran"],
  ["القطيف", "Qatif"],
  ["الأحساء", "Al-Ahsa"],
  ["رأس تنورة", "Ras Tanura"],
  ["بقيق", "Buqayq"],
  ["الرياض", "Riyadh"],
  ["جدة", "Jeddah"],
  ["مكة المكرمة", "Makkah"],
  ["المدينة المنورة", "Madinah"],
  ["الطائف", "Taif"],
  ["بريدة", "Buraydah"],
  ["أبها", "Abha"],
  ["تبوك", "Tabuk"],
  ["حائل", "Hail"],
  ["نجران", "Najran"],
  ["جازان", "Jazan"],
  ["ينبع", "Yanbu"],
];

export const ADMIN = { firstName: "نواف", lastName: "السعيد", email: "nawaf.alsaeed@homebite.sa", phone: "+966552148830" };

export const PASSWORD = "HomeBite123";

// ---------------------------------------------------------------- kitchens

export interface MealSeed {
  name: string;
  description: string;
  category: string;
  price: number;
  /** file name in sample-images/meals without extension */
  photo: string;
  prep: number | null;
  allergens: string | null;
  /** restrict to weekdays (0 = Sunday); omitted = every day */
  weekdays?: number[];
  unavailableToday?: boolean;
}

export interface PackageSeed {
  name: string;
  description: string;
  mealsCount: number;
  price: number;
  validityDays: number;
  /** [meal name, fixed quantity or null] */
  meals: [string, number | null][];
}

export interface CookSeed {
  slug: string;
  kitchenName: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  district: string;
  lat: number;
  lng: number;
  bio: string;
  dailyCapacity: number;
  autoAccept: boolean;
  isOpenNow: boolean;
  packageChangeHours: number | null;
  /** weekdays without working hours */
  closedWeekdays: number[];
  open: string;
  close: string;
  meals: MealSeed[];
  packages: PackageSeed[];
}

export const COOKS: CookSeed[] = [
  {
    slug: "mazaq-khatoon",
    kitchenName: "مذاق خاتون",
    firstName: "خاتون", lastName: "العبدالله",
    email: "khatoon.kitchen@mail.com",
    phone: "+966501112233",
    district: "حي الدفي",
    lat: 27.021,
    lng: 49.629,
    bio: "أكلات بيتية: كبسة ومشويات وسلطات. نطبخ يومياً بمكونات طازجة ونراعي ملاحظات العملاء.",
    dailyCapacity: 20,
    autoAccept: true,
    isOpenNow: true,
    packageChangeHours: null,
    closedWeekdays: [5],
    open: "10:00",
    close: "22:00",
    meals: [
      { name: "كبسة دجاج", description: "رز، نصف دجاجة، لوز", category: "rice_dishes", price: 28, photo: "kabsa", prep: 45, allergens: "tree_nuts" },
      { name: "مندي لحم", description: "لحم غنم، رز مندي", category: "rice_dishes", price: 55, photo: "mandi", prep: 60, allergens: null, weekdays: [0, 4] },
      { name: "دجاج مشوي", description: "نصف دجاجة، ليمون، ثوم", category: "chicken", price: 32, photo: "grilled", prep: 40, allergens: null },
      { name: "فتوش", description: "خضار، خبز محمّص، دبس رمان", category: "salads", price: 18, photo: "fattoush", prep: null, allergens: "gluten" },
      { name: "سمبوسة (6 حبات)", description: "لحم مفروم وبصل وبهارات", category: "appetizers", price: 12, photo: "sambousa", prep: 25, allergens: "gluten" },
      { name: "جريش باللبن", description: "جريش قمح، دجاج، لبن", category: "traditional", price: 22, photo: "jareesh", prep: 50, allergens: "gluten,dairy" },
      { name: "لقيمات", description: "لقيمات مقرمشة بالدبس", category: "arabic_sweets", price: 15, photo: "luqaimat", prep: null, allergens: "gluten", unavailableToday: true },
    ],
    packages: [
      { name: "باقة الغداء", description: "وجبات غداء من المنيو، تُحجز أيامها من التقويم.", mealsCount: 10, price: 240, validityDays: 30, meals: [["كبسة دجاج", null], ["مندي لحم", null], ["دجاج مشوي", null], ["جريش باللبن", null]] },
      { name: "باقة العشاء", description: "وجبات عشاء خفيفة من المنيو.", mealsCount: 8, price: 220, validityDays: 30, meals: [["دجاج مشوي", null], ["فتوش", null], ["سمبوسة (6 حبات)", null]] },
    ],
  },
  {
    slug: "kabsat-albayt",
    kitchenName: "كبسة البيت",
    firstName: "هند", lastName: "الشمري",
    email: "kabsat.albayt@mail.com",
    phone: "+966502223344",
    district: "حي الفناتير",
    lat: 27.052,
    lng: 49.587,
    bio: "مندي وكبسة وسليق على الطريقة البيتية، مع سلطات وحلا.",
    dailyCapacity: 25,
    autoAccept: true,
    isOpenNow: true,
    packageChangeHours: 6,
    closedWeekdays: [],
    open: "11:00",
    close: "23:00",
    meals: [
      { name: "كبسة دجاج", description: "رز بسمتي، دجاج، بهارات الكبسة", category: "rice_dishes", price: 35, photo: "kabsa", prep: 45, allergens: null },
      { name: "كبسة لحم", description: "رز بسمتي ولحم غنم", category: "rice_dishes", price: 42, photo: "kabsa", prep: 60, allergens: null },
      { name: "مندي دجاج", description: "دجاج مندي بالرز", category: "rice_dishes", price: 35, photo: "mandi", prep: 50, allergens: null },
      { name: "سليق", description: "رز بالحليب، دجاج", category: "traditional", price: 35, photo: "saleeg", prep: 45, allergens: "dairy" },
      { name: "جريش", description: "جريش بالدجاج والطماطم", category: "traditional", price: 25, photo: "jareesh", prep: null, allergens: "gluten" },
      { name: "فتوش", description: "خضار، خبز محمّص، دبس رمان", category: "salads", price: 18, photo: "fattoush", prep: null, allergens: "gluten" },
      { name: "كنافة", description: "كنافة بالقشطة", category: "arabic_sweets", price: 18, photo: "kunafa", prep: null, allergens: "gluten,dairy" },
    ],
    packages: [
      { name: "باقة الأسبوع", description: "خمس وجبات تُختار على مدى الأسبوع.", mealsCount: 5, price: 180, validityDays: 30, meals: [["كبسة لحم", 2], ["جريش", 3]] },
    ],
  },
  {
    slug: "zawq-hanan",
    kitchenName: "ذوق حنان",
    firstName: "حنان", lastName: "المالكي",
    email: "zawq.hanan@mail.com",
    phone: "+966503334455",
    district: "حي جلمودة",
    lat: 27.004,
    lng: 49.665,
    bio: "سليق ومعصوب ومشاوي على الفحم. نفتح مساءً فقط.",
    dailyCapacity: 12,
    autoAccept: false,
    isOpenNow: false,
    packageChangeHours: null,
    closedWeekdays: [],
    open: "17:00",
    close: "23:00",
    meals: [
      { name: "سليق", description: "رز بالحليب، دجاج", category: "traditional", price: 35, photo: "saleeg", prep: 45, allergens: "dairy" },
      { name: "مشاوي", description: "مشاوي مشكلة على الفحم مع خبز", category: "meat", price: 65, photo: "grilled", prep: 40, allergens: "gluten" },
      { name: "معصوب", description: "معصوب بالموز والعسل", category: "arabic_sweets", price: 25, photo: "masoub", prep: null, allergens: "gluten,dairy" },
      { name: "كنافة", description: "كنافة ناعمة بالجبن", category: "arabic_sweets", price: 20, photo: "kunafa", prep: null, allergens: "gluten,dairy" },
      { name: "سمبوسة", description: "سمبوسة جبن (8 حبات)", category: "appetizers", price: 12, photo: "sambousa", prep: 20, allergens: "gluten,dairy" },
    ],
    packages: [],
  },
  {
    slug: "areekat-aldeera",
    kitchenName: "عريكة الديرة",
    firstName: "سارة", lastName: "العنزي",
    email: "areekat.aldeera@mail.com",
    phone: "+966504445566",
    district: "حي الحويلات",
    lat: 27.035,
    lng: 49.645,
    bio: "فطور شعبي: عريكة ومعصوب وجريش، وكبسة على الغداء.",
    dailyCapacity: 15,
    autoAccept: false,
    isOpenNow: true,
    packageChangeHours: null,
    closedWeekdays: [],
    open: "07:00",
    close: "21:00",
    meals: [
      { name: "معصوب", description: "معصوب بالقشطة والعسل", category: "breakfast", price: 22, photo: "masoub", prep: null, allergens: "gluten,dairy" },
      { name: "جريش", description: "جريش بالدجاج", category: "traditional", price: 25, photo: "jareesh", prep: 50, allergens: "gluten" },
      { name: "كبسة دجاج", description: "كبسة دجاج بالخلطة", category: "rice_dishes", price: 30, photo: "kabsa", prep: 45, allergens: null },
      { name: "لقيمات", description: "لقيمات بالقطر", category: "arabic_sweets", price: 14, photo: "luqaimat", prep: null, allergens: "gluten" },
      { name: "كنافة", description: "كنافة بالقشطة", category: "arabic_sweets", price: 18, photo: "kunafa", prep: null, allergens: "gluten,dairy" },
    ],
    packages: [],
  },
  {
    slug: "hijaziyat-alomda",
    kitchenName: "حجازيات العمدة",
    firstName: "منى", lastName: "الحربي",
    email: "hijaziyat.alomda@mail.com",
    phone: "+966505556677",
    district: "حي الدانة",
    lat: 27.011,
    lng: 49.605,
    bio: "سليق ومطبق ومعصوب حجازي أصيل، ومندي على الطلب.",
    dailyCapacity: 18,
    autoAccept: false,
    isOpenNow: true,
    packageChangeHours: null,
    closedWeekdays: [],
    open: "10:00",
    close: "22:00",
    meals: [
      { name: "سليق", description: "سليق طائفي بالدجاج", category: "traditional", price: 38, photo: "saleeg", prep: 45, allergens: "dairy" },
      { name: "معصوب", description: "معصوب حجازي بالموز", category: "arabic_sweets", price: 25, photo: "masoub", prep: null, allergens: "gluten,dairy" },
      { name: "مندي لحم", description: "مندي لحم غنم", category: "rice_dishes", price: 65, photo: "mandi", prep: 60, allergens: null },
      { name: "كبسة دجاج", description: "كبسة دجاج حجازية", category: "rice_dishes", price: 30, photo: "kabsa", prep: 45, allergens: null },
      { name: "سمبوسة", description: "سمبوسة لحم (6 حبات)", category: "appetizers", price: 15, photo: "sambousa", prep: 25, allergens: "gluten" },
    ],
    packages: [
      { name: "باقة الشهر", description: "اثنتا عشرة وجبة خلال شهرين.", mealsCount: 12, price: 400, validityDays: 60, meals: [["سليق", null], ["كبسة دجاج", null], ["مندي لحم", null]] },
    ],
  },
  {
    slug: "kabsa-hasawiya",
    kitchenName: "كبسة حساوية",
    firstName: "فاطمة", lastName: "الملا",
    email: "kabsa.hasawiya@mail.com",
    phone: "+966506667788",
    district: "حي اللؤلؤ",
    lat: 27.043,
    lng: 49.615,
    bio: "كبسة حساوية ومضغوط ومندي بنكهة الأحساء.",
    dailyCapacity: 16,
    autoAccept: false,
    isOpenNow: true,
    packageChangeHours: null,
    closedWeekdays: [],
    open: "11:00",
    close: "22:00",
    meals: [
      { name: "الكبسة الحساوية", description: "رز حساوي، لحم، مكسرات وزبيب", category: "rice_dishes", price: 42, photo: "kabsa", prep: 55, allergens: "tree_nuts" },
      { name: "مندي لحم", description: "مندي لحم على الطريقة الحساوية", category: "rice_dishes", price: 60, photo: "mandi", prep: 60, allergens: null },
      { name: "مشاوي مشكلة", description: "كباب وشيش طاووق وريش", category: "meat", price: 65, photo: "grilled", prep: 40, allergens: null },
      { name: "فتوش", description: "فتوش بالخبز المحمّص", category: "salads", price: 15, photo: "fattoush", prep: null, allergens: "gluten" },
      { name: "جريش", description: "جريش حساوي باللحم", category: "traditional", price: 22, photo: "jareesh", prep: 50, allergens: "gluten" },
    ],
    packages: [
      { name: "باقة الكبسة", description: "ست وجبات كبسة ومندي خلال الشهر.", mealsCount: 6, price: 230, validityDays: 30, meals: [["الكبسة الحساوية", null], ["مندي لحم", null]] },
    ],
  },
  {
    slug: "masoub-aseel",
    kitchenName: "معصوب أصيل",
    firstName: "أمل", lastName: "الزهراني",
    email: "masoub.aseel@mail.com",
    phone: "+966507778899",
    district: "حي الشاطئ",
    lat: 27.058,
    lng: 49.602,
    bio: "معصوب وحلويات شرقية طازجة كل صباح.",
    dailyCapacity: 10,
    autoAccept: true,
    isOpenNow: true,
    packageChangeHours: null,
    closedWeekdays: [],
    open: "06:00",
    close: "12:00",
    meals: [
      { name: "معصوب", description: "معصوب بالقشطة والعسل والموز", category: "breakfast", price: 25, photo: "masoub", prep: null, allergens: "gluten,dairy" },
      { name: "كنافة", description: "كنافة نابلسية بالجبن", category: "arabic_sweets", price: 22, photo: "kunafa", prep: null, allergens: "gluten,dairy" },
      { name: "لقيمات", description: "لقيمات بالعسل", category: "arabic_sweets", price: 15, photo: "luqaimat", prep: null, allergens: "gluten" },
      { name: "سمبوسة", description: "سمبوسة جبن وزعتر (8 حبات)", category: "pastries", price: 12, photo: "sambousa", prep: 20, allergens: "gluten,dairy" },
    ],
    packages: [
      { name: "باقة الفطور", description: "ثماني وجبات فطور خلال الشهر.", mealsCount: 8, price: 160, validityDays: 30, meals: [["معصوب", null], ["سمبوسة", null]] },
    ],
  },
  {
    slug: "qutoof-wa-hala",
    kitchenName: "قطوف وهلا",
    firstName: "هلا", lastName: "القحطاني",
    email: "qutoof.wahala@mail.com",
    phone: "+966508889900",
    district: "حي الهدى",
    lat: 27.027,
    lng: 49.655,
    bio: "لقيمات وحلا وسلطات ومقبلات للعزايم.",
    dailyCapacity: 14,
    autoAccept: false,
    isOpenNow: true,
    packageChangeHours: null,
    closedWeekdays: [],
    open: "12:00",
    close: "23:00",
    meals: [
      { name: "لقيمات", description: "لقيمات مقرمشة بالدبس والسمسم", category: "arabic_sweets", price: 15, photo: "luqaimat", prep: null, allergens: "gluten,sesame" },
      { name: "كنافة نابلسية", description: "كنافة نابلسية بالجبن والفستق", category: "arabic_sweets", price: 22, photo: "kunafa", prep: null, allergens: "gluten,dairy,tree_nuts" },
      { name: "معصوب", description: "معصوب بالقشطة", category: "arabic_sweets", price: 25, photo: "masoub", prep: null, allergens: "gluten,dairy" },
      { name: "فتوش", description: "فتوش بالرمان", category: "salads", price: 15, photo: "fattoush", prep: null, allergens: "gluten" },
      { name: "سمبوسة", description: "سمبوسة خضار (8 حبات)", category: "appetizers", price: 12, photo: "sambousa", prep: 20, allergens: "gluten" },
    ],
    packages: [],
  },
];

/** A cook who registered today and waits for approval (admin approvals screen). */
export const PENDING_COOK = {
  slug: "fatayer-munira",
  kitchenName: "فطائر منيرة",
  firstName: "منيرة", lastName: "القحطاني",
  email: "fatayer.munira@mail.com",
  phone: "+966509990011",
  district: "حي الفيحاء",
  lat: 27.015,
  lng: 49.64,
  bio: "فطائر ومعجنات طازجة للفطور والعشاء.",
};

// ---------------------------------------------------------------- customers

export interface AddressSeed {
  label: string;
  district: string;
  street: string;
  lat: number;
  lng: number;
  isDefault: boolean;
}

export interface CustomerSeed {
  key: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  language: "ar" | "en";
  allergies: string | null;
  dietaryNotes: string | null;
  addresses: AddressSeed[];
}

export const CUSTOMERS: CustomerSeed[] = [
  {
    key: "ahmed",
    firstName: "أحمد", lastName: "القحطاني",
    email: "ahmed.alqahtani@mail.com",
    phone: "+966552148830",
    language: "ar",
    allergies: "tree_nuts",
    dietaryNotes: "أفضّل الأكل قليل الحرارة.",
    addresses: [
      { label: "المنزل", district: "حي الدفي", street: "شارع الملك فيصل، فيلا 12", lat: 27.03, lng: 49.633, isDefault: true },
      { label: "العمل", district: "حي الفناتير", street: "طريق الجبيل الصناعية، مبنى 3", lat: 27.049, lng: 49.59, isDefault: false },
    ],
  },
  {
    key: "noura",
    firstName: "نورة", lastName: "السبيعي",
    email: "noura.alsubaie@mail.com",
    phone: "+966553001122",
    language: "ar",
    allergies: null,
    dietaryNotes: null,
    addresses: [{ label: "المنزل", district: "حي الفناتير", street: "شارع الأمير نايف، منزل 14", lat: 27.055, lng: 49.592, isDefault: true }],
  },
  {
    key: "abdullah",
    firstName: "عبدالله", lastName: "الغامدي",
    email: "abdullah.alghamdi@mail.com",
    phone: "+966554002233",
    language: "ar",
    allergies: "dairy",
    dietaryNotes: null,
    addresses: [{ label: "المنزل", district: "حي جلمودة", street: "شارع 12، منزل 7", lat: 27.0, lng: 49.66, isDefault: true }],
  },
  {
    key: "reem",
    firstName: "ريم", lastName: "العتيبي",
    email: "reem.alotaibi@mail.com",
    phone: "+966555003344",
    language: "ar",
    allergies: null,
    dietaryNotes: null,
    addresses: [{ label: "المنزل", district: "حي الحويلات", street: "طريق الجبيل الصناعية، فيلا 20", lat: 27.038, lng: 49.65, isDefault: true }],
  },
  {
    key: "sultan",
    firstName: "سلطان", lastName: "الدوسري",
    email: "sultan.aldosari@mail.com",
    phone: "+966556004455",
    language: "en",
    allergies: null,
    dietaryNotes: null,
    addresses: [{ label: "المنزل", district: "حي الدانة", street: "شارع الأمير سلطان، عمارة 5، شقة 3", lat: 27.014, lng: 49.608, isDefault: true }],
  },
];

// ---------------------------------------------------------------- drivers

export interface DriverSeed {
  key: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  /** kind · make and model · year · colour (src/domain/vehicle.ts) */
  vehicleType: string;
  /** canonical Saudi plate (src/domain/plate.ts): letters then digits */
  plate: string;
  approved: boolean;
  isAvailable: boolean;
  /** last known position and how many minutes ago it was sent */
  lat: number;
  lng: number;
  locationMinutesAgo: number;
  /** earlier positions, oldest first (minutes ago, lat, lng) */
  trail: [number, number, number][];
}

export const DRIVERS: DriverSeed[] = [
  { key: "khalid", firstName: "خالد", lastName: "الحربي", email: "khalid.alharbi@mail.com", phone: "+966557100001", vehicleType: "car · Toyota Camry · 2021 · white", plate: "ا ب ح 4521", approved: true, isAvailable: true, lat: 27.04, lng: 49.612, locationMinutesAgo: 1, trail: [[8, 27.052, 49.588], [6, 27.049, 49.595], [4, 27.045, 49.603], [2, 27.042, 49.608]] },
  { key: "fahad", firstName: "فهد", lastName: "الشمري", email: "fahad.alshammari@mail.com", phone: "+966557100002", vehicleType: "motorcycle · Honda CB500 · 2022 · black", plate: "د هـ و 7310", approved: true, isAvailable: true, lat: 27.02, lng: 49.62, locationMinutesAgo: 2, trail: [[12, 27.027, 49.61], [7, 27.024, 49.615], [4, 27.022, 49.618]] },
  { key: "majed", firstName: "ماجد", lastName: "الزهراني", email: "majed.alzahrani@mail.com", phone: "+966557100003", vehicleType: "car · Hyundai Elantra · 2020 · silver", plate: "س ع ن 2284", approved: true, isAvailable: true, lat: 27.05, lng: 49.6, locationMinutesAgo: 3, trail: [[11, 27.056, 49.598], [7, 27.053, 49.599], [5, 27.051, 49.6]] },
  { key: "saad", firstName: "سعد", lastName: "العتيبي", email: "saad.alotaibi@mail.com", phone: "+966557100004", vehicleType: "car · Nissan Sunny · 2019 · grey", plate: "ر ق م 9087", approved: true, isAvailable: true, lat: 27.034, lng: 49.63, locationMinutesAgo: 1, trail: [[9, 27.043, 49.615], [6, 27.04, 49.62], [3, 27.037, 49.626]] },
  { key: "abdullah_m", firstName: "عبدالله", lastName: "المطيري", email: "abdullah.almutairi@mail.com", phone: "+966557100005", vehicleType: "motorcycle · Yamaha NMAX · 2023 · blue", plate: "ل م ن 5512", approved: true, isAvailable: false, lat: 27.01, lng: 49.65, locationMinutesAgo: 130, trail: [[150, 27.012, 49.655], [140, 27.011, 49.652]] },
  { key: "reem_a", firstName: "ريم", lastName: "العنزي", email: "reem.alanazi@mail.com", phone: "+966557100006", vehicleType: "car · Kia Pegas · 2022 · red", plate: "ط ى ك 3365", approved: true, isAvailable: false, lat: 27.045, lng: 49.62, locationMinutesAgo: 1500, trail: [[1520, 27.047, 49.622], [1510, 27.046, 49.621]] },
  { key: "saeed", firstName: "سعيد", lastName: "الدوسري", email: "saeed.aldosari@mail.com", phone: "+966557100007", vehicleType: "car · Toyota Yaris · 2020 · white", plate: "هـ ن د 8201", approved: false, isAvailable: false, lat: 27.02, lng: 49.63, locationMinutesAgo: 0, trail: [] },
];

// ---------------------------------------------------------------- delivered orders of the month

export interface RatingSeed {
  cook: number;
  cookComment?: string;
  driver?: number;
  driverComment?: string;
}

export interface DeliveredSeed {
  /** days ago at Riyadh time HH:MM, or minutes ago for today's orders */
  d?: number;
  t?: string;
  ago?: number;
  customer: string;
  cook: string;
  items: [string, number][];
  pay: "card" | "cash";
  card?: [string, string];
  fulfillment: "delivery" | "pickup";
  driver?: string;
  scheduled?: { date?: string; weekday?: number; window: number };
  notes?: string;
  rating?: RatingSeed;
}

const VISA_AHMED: [string, string] = ["visa", "4417"];
const MADA_NOURA: [string, string] = ["mada", "7315"];
const VISA_ABDULLAH: [string, string] = ["visa", "9931"];
const VISA_REEM: [string, string] = ["visa", "6140"];
const MADA_SULTAN: [string, string] = ["mada", "5208"];

export const DRIVER_OK = "وصل في الوقت، وتعامله راقٍ.";

export const DELIVERED: DeliveredSeed[] = [
  { d: 30, t: "12:40", customer: "ahmed", cook: "mazaq-khatoon", items: [["كبسة دجاج", 2], ["فتوش", 1]], pay: "card", card: VISA_AHMED, fulfillment: "delivery", driver: "khalid", rating: { cook: 5, cookComment: "الكبسة لذيذة والكمية ممتازة.", driver: 5, driverComment: DRIVER_OK } },
  { d: 29, t: "19:20", customer: "noura", cook: "kabsat-albayt", items: [["مندي دجاج", 1], ["سليق", 1]], pay: "cash", fulfillment: "delivery", driver: "fahad", rating: { cook: 4, cookComment: "المندي ممتاز واللحم طري.", driver: 4 } },
  { d: 28, t: "13:10", customer: "abdullah", cook: "kabsa-hasawiya", items: [["الكبسة الحساوية", 2]], pay: "card", card: VISA_ABDULLAH, fulfillment: "pickup", rating: { cook: 5, cookComment: "كبسة حساوية أصلية." } },
  { d: 27, t: "12:30", customer: "reem", cook: "hijaziyat-alomda", items: [["سليق", 1], ["سمبوسة", 2]], pay: "card", card: VISA_REEM, fulfillment: "delivery", driver: "majed", rating: { cook: 4, driver: 5, driverComment: "سريع ومرتب." } },
  { d: 26, t: "09:00", customer: "sultan", cook: "masoub-aseel", items: [["معصوب", 2], ["كنافة", 1]], pay: "cash", fulfillment: "pickup", rating: { cook: 5, cookComment: "معصوب لذيذ جداً." } },
  // scheduled on a Thursday: مندي لحم is offered on Sundays and Thursdays only
  { customer: "ahmed", cook: "mazaq-khatoon", items: [["مندي لحم", 1], ["فتوش", 1]], pay: "card", card: VISA_AHMED, fulfillment: "delivery", driver: "khalid", scheduled: { weekday: 4, window: 1 }, notes: "الرز بدون زبيب لو سمحتم.", rating: { cook: 5, cookComment: "المندي ممتاز واللحم طري.", driver: 5, driverComment: DRIVER_OK } },
  { d: 24, t: "13:00", customer: "noura", cook: "qutoof-wa-hala", items: [["لقيمات", 2], ["كنافة نابلسية", 1]], pay: "card", card: MADA_NOURA, fulfillment: "delivery", driver: "saad", rating: { cook: 4, cookComment: "اللقيمات طازجة.", driver: 4 } },
  { d: 23, t: "19:30", customer: "abdullah", cook: "kabsat-albayt", items: [["كبسة لحم", 1], ["فتوش", 1]], pay: "cash", fulfillment: "delivery", driver: "khalid", rating: { cook: 3, cookComment: "الكمية أقل من المتوقع.", driver: 4 } },
  { d: 22, t: "08:20", customer: "reem", cook: "areekat-aldeera", items: [["جريش", 1], ["معصوب", 1]], pay: "card", card: VISA_REEM, fulfillment: "pickup", rating: { cook: 4 } },
  { d: 21, t: "20:10", customer: "sultan", cook: "kabsa-hasawiya", items: [["مندي لحم", 1], ["مشاوي مشكلة", 1]], pay: "card", card: MADA_SULTAN, fulfillment: "delivery", driver: "fahad", rating: { cook: 5, cookComment: "ممتاز.", driver: 5 } },
  { d: 20, t: "13:30", customer: "ahmed", cook: "kabsat-albayt", items: [["كبسة دجاج", 2], ["فتوش", 1]], pay: "card", card: VISA_AHMED, fulfillment: "delivery", driver: "khalid", rating: { cook: 4, cookComment: "أفضل فتوش جربته.", driver: 5 } },
  { d: 19, t: "12:00", customer: "noura", cook: "mazaq-khatoon", items: [["دجاج مشوي", 1], ["فتوش", 1]], pay: "cash", fulfillment: "delivery", driver: "majed", rating: { cook: 5, cookComment: "الدجاج المشوي طيب، والتغليف مرتب.", driver: 4 } },
  { d: 18, t: "19:45", customer: "abdullah", cook: "zawq-hanan", items: [["مشاوي", 1], ["سمبوسة", 1]], pay: "card", card: VISA_ABDULLAH, fulfillment: "pickup", rating: { cook: 4 } },
  { d: 17, t: "12:50", customer: "reem", cook: "hijaziyat-alomda", items: [["سليق", 2]], pay: "card", card: VISA_REEM, fulfillment: "delivery", driver: "saad", scheduled: { window: 1 }, rating: { cook: 5, cookComment: "سليق حجازي أصيل.", driver: 5, driverComment: "تعامل راقٍ." } },
  { d: 15, t: "09:30", customer: "ahmed", cook: "masoub-aseel", items: [["معصوب", 1], ["لقيمات", 1]], pay: "card", card: VISA_AHMED, fulfillment: "pickup", rating: { cook: 5, cookComment: "حلا البيت." } },
  { d: 14, t: "12:10", customer: "noura", cook: "kabsa-hasawiya", items: [["الكبسة الحساوية", 1], ["فتوش", 1]], pay: "card", card: MADA_NOURA, fulfillment: "delivery", driver: "khalid" },
  { d: 13, t: "19:10", customer: "abdullah", cook: "mazaq-khatoon", items: [["كبسة دجاج", 1], ["جريش باللبن", 1]], pay: "cash", fulfillment: "delivery", driver: "fahad", rating: { cook: 4, cookComment: "الجريش ممتاز.", driver: 4 } },
  { d: 12, t: "13:40", customer: "reem", cook: "kabsat-albayt", items: [["سليق", 1], ["كنافة", 1]], pay: "card", card: VISA_REEM, fulfillment: "delivery", driver: "reem_a", rating: { cook: 4, driver: 5 } },
  { d: 10, t: "20:20", customer: "ahmed", cook: "mazaq-khatoon", items: [["دجاج مشوي", 2]], pay: "card", card: VISA_AHMED, fulfillment: "delivery", driver: "khalid", rating: { cook: 5, cookComment: "الدجاج المشوي طيب، والتغليف مرتب.", driver: 5, driverComment: DRIVER_OK } },
  { d: 8, t: "13:05", customer: "abdullah", cook: "hijaziyat-alomda", items: [["كبسة دجاج", 1], ["سمبوسة", 1]], pay: "cash", fulfillment: "delivery", driver: "saad", rating: { cook: 5, cookComment: "ممتاز.", driver: 5 } },
  { d: 7, t: "19:25", customer: "reem", cook: "zawq-hanan", items: [["سليق", 1], ["معصوب", 1]], pay: "card", card: VISA_REEM, fulfillment: "pickup", rating: { cook: 4, cookComment: "سليق طيب." } },
  { d: 6, t: "12:45", customer: "sultan", cook: "kabsat-albayt", items: [["مندي دجاج", 2], ["فتوش", 1]], pay: "card", card: MADA_SULTAN, fulfillment: "delivery", driver: "khalid", rating: { cook: 5, cookComment: "المندي ممتاز واللحم طري.", driver: 5 } },
  { d: 4, t: "09:20", customer: "noura", cook: "masoub-aseel", items: [["كنافة", 2]], pay: "card", card: MADA_NOURA, fulfillment: "pickup", rating: { cook: 5, cookComment: "كنافة ممتازة." } },
  { d: 3, t: "12:15", customer: "abdullah", cook: "qutoof-wa-hala", items: [["لقيمات", 3]], pay: "card", card: VISA_ABDULLAH, fulfillment: "delivery", driver: "majed", rating: { cook: 4, driver: 4 } },
  // this order receives the failed partial refund (one item arrived cold)
  { d: 2, t: "19:40", customer: "reem", cook: "mazaq-khatoon", items: [["كبسة دجاج", 1], ["فتوش", 1]], pay: "card", card: VISA_REEM, fulfillment: "delivery", driver: "saad", rating: { cook: 3, cookComment: "الفتوش وصل بارداً.", driver: 5, driverComment: DRIVER_OK } },
  { d: 1, t: "12:30", customer: "sultan", cook: "hijaziyat-alomda", items: [["سليق", 1], ["معصوب", 1]], pay: "cash", fulfillment: "delivery", driver: "abdullah_m" },
  { ago: 240, customer: "ahmed", cook: "kabsat-albayt", items: [["كبسة دجاج", 1]], pay: "cash", fulfillment: "pickup", rating: { cook: 4 } },
  { ago: 150, customer: "noura", cook: "qutoof-wa-hala", items: [["فتوش", 1], ["لقيمات", 1]], pay: "card", card: MADA_NOURA, fulfillment: "delivery", driver: "khalid", rating: { cook: 5, cookComment: "سريع ولذيذ.", driver: 5 } },
];

// ---------------------------------------------------------------- chats

/** Customer <-> cook thread (D3 screen 1-16): minutes ago, sender, body, read by the cook. */
export const COOK_THREAD: [number, "customer" | "cook", string, boolean][] = [
  [2 * 24 * 60 + 100, "customer", "مرحباً، هل الكبسة اليوم حارة؟", true],
  [2 * 24 * 60 + 95, "cook", "أهلاً وسهلاً. الكبسة متوسطة الحرارة، ويمكن تخفيفها عند الطلب.", true],
  [2 * 24 * 60 + 90, "customer", "ممتاز. هل توجد باقة عشاء؟", true],
  [2 * 24 * 60 + 80, "cook", "نعم، توجد في صفحة الباقات.", true],
  [40, "customer", "تم حجز يوم الأحد من باقة الغداء، فهل يمكن تجهيز مندي لحم؟", false],
  [35, "customer", "ويُرجى أن يكون الرز بدون زبيب.", false],
];

/** Customer <-> driver thread inside the on-the-way order (D3 screen 4-6). */
export const DRIVER_THREAD: [number, "customer" | "driver", string, boolean][] = [
  [7, "driver", "مرحباً، تم استلام الطلب من كبسة البيت وهو في الطريق.", true],
  [6, "customer", "أهلاً، البيت فيلا 12، الباب الأبيض.", true],
  [5, "driver", "حاضر.", true],
  [2, "customer", "شكراً، في الانتظار.", false],
];

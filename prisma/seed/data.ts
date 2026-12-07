// Demo data for the seed. The twelve kitchens use the names, logos, descriptions and dishes of
// home kitchens that sell on TikTok and Instagram. Owners, e-mails, phone numbers, addresses,
// working hours, prices and the whole order history are made up. Every address was checked on
// the map: it is on land, inside the named district.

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

/** The three cities of the demo, with their row number in CITIES (city ids start at 1). */
export type CityKey = "jubail" | "dammam" | "khobar";
export const CITY_ID: Record<CityKey, number> = { jubail: 1, dammam: 2, khobar: 3 };

export const ADMIN = { firstName: "نواف", lastName: "السعيد", email: "nawaf.alsaeed@homebite.sa", phone: "+966552148830" };

export const PASSWORD = "HomeBite123";

/** Placeholder picture used for permits and driver documents. */
export const SAMPLE_DOCUMENT = "documents/sample-document.jpg";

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
  city: CityKey;
  district: string;
  lat: number;
  lng: number;
  bio: string;
  dailyCapacity: number;
  autoAccept: boolean;
  packageChangeHours: number | null;
  /** weekdays without working hours */
  closedWeekdays: number[];
  open: string;
  close: string;
  /** days since the administrator approved the kitchen */
  joined: number;
  /** how often the kitchen gets orders compared with the others */
  weight: number;
  /** average stars the kitchen tends to get */
  quality: number;
  /** share of orders placed ahead for a delivery window */
  scheduledShare: number;
  /** comments customers leave on this kitchen */
  reviews: string[];
  meals: MealSeed[];
  packages: PackageSeed[];
}

export const COOKS: CookSeed[] = [
  // ---- Jubail Industrial City
  {
    slug: "homey-loaf",
    kitchenName: "Homey Loaf",
    firstName: "هيا", lastName: "العمران",
    email: "homey.loaf@mail.com",
    phone: "+966501240011",
    city: "jubail", district: "حي الفناتير", lat: 27.14429, lng: 49.54891,
    bio: "خبز ساوردو ومخبوزات بالخميرة الطبيعية، تُخبز بالطلب المسبق، مع خميرة طبيعية نشطة للخبز في البيت.",
    dailyCapacity: 15, autoAccept: true, packageChangeHours: null, closedWeekdays: [5], open: "08:00", close: "20:00",
    joined: 118, weight: 5, quality: 4.7, scheduledShare: 0.65,
    reviews: ["الساوردو طري من الداخل وقشرته مقرمشة.", "خبز صحي وطعمه ممتاز.", "الفوكاشيا لذيذة جداً."],
    meals: [
      { name: "ساوردو بالبذور", description: "رغيف ساوردو بالخميرة الطبيعية مع بذور الكتان والسمسم ودوار الشمس", category: "bakery", price: 30, photo: "sourdough-seeded", prep: 40, allergens: "gluten,sesame" },
      { name: "فوكاشيا بالزيتون", description: "فوكاشيا بزيت الزيتون والزيتون وإكليل الجبل", category: "bakery", price: 25, photo: "focaccia", prep: 40, allergens: "gluten" },
      { name: "خميرة طبيعية نشطة", description: "خميرة ساوردو نشطة في برطمان، جاهزة للخبز في البيت", category: "bakery", price: 15, photo: "sourdough-starter", prep: null, allergens: "gluten" },
    ],
    packages: [
      { name: "اشتراك الخبز الأسبوعي", description: "أربعة أرغفة تُحجز أيامها من التقويم.", mealsCount: 4, price: 100, validityDays: 30, meals: [["ساوردو بالبذور", null], ["فوكاشيا بالزيتون", null]] },
    ],
  },
  {
    slug: "aziz-food",
    kitchenName: "Aziz Food",
    firstName: "عبدالعزيز", lastName: "السهلي",
    email: "aziz.food@mail.com",
    phone: "+966501240022",
    city: "jubail", district: "حي الدفي", lat: 27.12251, lng: 49.53688,
    bio: "كبسة حمراء وكبسة بيضاء ومضغوط على الطريقة البيتية، وصواني بأي مقاس عند الطلب. الطلبات مسبقة، ولا يوجد تسليم فوري.",
    dailyCapacity: 20, autoAccept: false, packageChangeHours: 12, closedWeekdays: [], open: "11:00", close: "22:00",
    joined: 115, weight: 7, quality: 4.6, scheduledShare: 0.95,
    reviews: ["الكبسة الحمراء من ألذ ما جربت.", "المضغوط ممتاز واللحم طري.", "الكبسة البيضاء طعمها رائع."],
    meals: [
      { name: "كبسة عزيز الحمراء", description: "كبسة دجاج بالطماطم والبهارات", category: "rice_dishes", price: 35, photo: "kabsa", prep: 60, allergens: null },
      { name: "الكبسة البيضاء", description: "كبسة دجاج بالمرق الأبيض والهيل", category: "rice_dishes", price: 35, photo: "kabsa-white", prep: 60, allergens: null },
      { name: "مضغوط لحم", description: "لحم غنم مع رز مضغوط بالبهارات", category: "rice_dishes", price: 60, photo: "mandi", prep: 90, allergens: null },
    ],
    packages: [
      { name: "باقة الغداء الأسبوعية", description: "خمس وجبات غداء تُحجز أيامها من التقويم.", mealsCount: 5, price: 160, validityDays: 30, meals: [["كبسة عزيز الحمراء", null], ["الكبسة البيضاء", null]] },
    ],
  },
  {
    slug: "um-abdulaziz",
    kitchenName: "مطبخ أم عبدالعزيز",
    firstName: "حصة", lastName: "القحطاني",
    email: "um.abdulaziz@mail.com",
    phone: "+966501240033",
    city: "jubail", district: "حي جلمودة", lat: 27.16516, lng: 49.53741,
    bio: "أكلات شعبية وتراثية وكبسات، وأطباق من المنطقة الجنوبية، مع بوفيهات للمناسبات والشركات.",
    dailyCapacity: 25, autoAccept: true, packageChangeHours: null, closedWeekdays: [], open: "10:00", close: "22:00",
    joined: 110, weight: 8, quality: 4.5, scheduledShare: 0.4,
    reviews: ["كبسة الحمام فاخرة.", "الحنيذ طري ومتبل بشكل ممتاز.", "طعم شعبي أصيل."],
    meals: [
      { name: "كبسة حمام فرنسي", description: "حمام محشي على رز الكبسة", category: "rice_dishes", price: 75, photo: "kabsa-pigeon", prep: 90, allergens: null },
      { name: "حنيذ لحم", description: "لحم غنم حنيذ على الطريقة الجنوبية مع الرز", category: "meat", price: 70, photo: "haneeth", prep: 120, allergens: null },
      { name: "عريكة", description: "عريكة جنوبية بالسمن والعسل والتمر", category: "traditional", price: 30, photo: "masoub", prep: 30, allergens: "gluten,dairy" },
    ],
    packages: [],
  },
  {
    slug: "chef-alostora",
    kitchenName: "مطبخ الأسطورة",
    firstName: "فاطمة", lastName: "الزهراني",
    email: "chef.alostora@mail.com",
    phone: "+966501240044",
    city: "jubail", district: "حي الحويلات", lat: 27.09827, lng: 49.5735,
    bio: "خبرة 28 عاماً في الطبخ: أكلات شعبية وورق عنب وأكلات نفاس وبوفيهات.",
    dailyCapacity: 18, autoAccept: false, packageChangeHours: null, closedWeekdays: [], open: "09:00", close: "22:00",
    joined: 108, weight: 5, quality: 4.4, scheduledShare: 0.3,
    reviews: ["ورق العنب ممتاز ومتوازن الحموضة.", "الجريش مثل جريش البيت.", "اللقيمات مقرمشة."],
    meals: [
      { name: "ورق عنب", description: "ورق عنب محشي بالرز ودبس الرمان", category: "appetizers", price: 35, photo: "grape-leaves", prep: 60, allergens: null },
      { name: "جريش", description: "جريش قمح بالدجاج واللبن", category: "traditional", price: 25, photo: "jareesh", prep: 50, allergens: "gluten,dairy" },
      { name: "شوربة عدس", description: "شوربة عدس بالكمون والليمون", category: "soups", price: 15, photo: "lentil-soup", prep: 30, allergens: null },
      { name: "لقيمات", description: "لقيمات مقرمشة بالدبس والسمسم", category: "arabic_sweets", price: 15, photo: "luqaimat", prep: 25, allergens: "gluten,sesame" },
    ],
    packages: [
      { name: "باقة النفاس", description: "وجبات يومية خفيفة ومغذية لفترة النفاس.", mealsCount: 10, price: 230, validityDays: 30, meals: [["جريش", null], ["شوربة عدس", null]] },
    ],
  },
  {
    slug: "salti-and-more",
    kitchenName: "Saltiandmore",
    firstName: "نجلاء", lastName: "الحربي",
    email: "saltiandmore@mail.com",
    phone: "+966501240077",
    city: "jubail", district: "حي الأندلس", lat: 27.14025, lng: 49.53317,
    bio: "أطباق كورية: كوب سوشي وروبيان ديناميت وكورن دوق. يُفضّل طلب السوشي قبل يوم أو يومين حسب الكمية.",
    dailyCapacity: 15, autoAccept: true, packageChangeHours: null, closedWeekdays: [0], open: "13:00", close: "23:00",
    joined: 105, weight: 4, quality: 4.6, scheduledShare: 0.6,
    reviews: ["الروبيان ديناميت لذيذ جداً.", "السوشي طازج ومرتب.", "الكورن دوق ممتاز."],
    meals: [
      { name: "روبيان ديناميت", description: "روبيان مقرمش بصلصة الديناميت", category: "seafood", price: 38, photo: "dynamite-shrimp", prep: 25, allergens: "shellfish,eggs" },
      { name: "سوشي روبيان", description: "قطع سوشي بالروبيان", category: "seafood", price: 35, photo: "sushi-shrimp", prep: 40, allergens: "shellfish,sesame,soy" },
      { name: "سوشي دجاج", description: "رولات سوشي بالدجاج المقرمش", category: "chicken", price: 30, photo: "sushi-chicken", prep: 40, allergens: "sesame,soy" },
      { name: "كورن دوق كوري", description: "نقانق وجبن بعجينة مقرمشة", category: "appetizers", price: 18, photo: "corn-dog", prep: 20, allergens: "gluten,dairy,eggs" },
    ],
    packages: [],
  },
  {
    slug: "pecan-bno",
    kitchenName: "Pecan bno",
    firstName: "بشاير", lastName: "العنزي",
    email: "pecan.bno@mail.com",
    phone: "+966501240088",
    city: "jubail", district: "حي جلمودة", lat: 27.16902, lng: 49.53294,
    bio: "حلويات وموالح بيتية: سينابون بالبيكان وترايفل وبراونيز ومعجنات.",
    dailyCapacity: 15, autoAccept: true, packageChangeHours: null, closedWeekdays: [5], open: "10:00", close: "22:00",
    joined: 96, weight: 6, quality: 4.8, scheduledShare: 0.35,
    reviews: ["السينابون طري والصوص غني.", "الترايفل لذيذ وغير ثقيل.", "المعجنات مقرمشة ولذيذة."],
    meals: [
      { name: "سينابون بيكان (6 حبات)", description: "لفائف القرفة بصلصة الكراميل والبيكان", category: "cakes", price: 45, photo: "cinnabon-pecan", prep: 50, allergens: "gluten,dairy,eggs,tree_nuts" },
      { name: "ترايفل", description: "طبقات كيك وكاسترد وفواكه", category: "cakes", price: 25, photo: "trifle", prep: null, allergens: "gluten,dairy,eggs" },
      { name: "براونيز بالبيكان", description: "براونيز بالشوكولاتة الداكنة والبيكان", category: "cakes", price: 30, photo: "brownies", prep: null, allergens: "gluten,dairy,eggs,tree_nuts" },
      { name: "معجنات دجاج بالكاري (10 حبات)", description: "عجينة مقرمشة محشوة بالدجاج والكاري", category: "pastries", price: 35, photo: "chicken-pastry", prep: 35, allergens: "gluten,dairy" },
    ],
    packages: [],
  },
  {
    slug: "callab",
    kitchenName: "Callab",
    firstName: "لينا", lastName: "الفهد",
    email: "callab@mail.com",
    phone: "+966501240099",
    city: "jubail", district: "حي الحويلات", lat: 27.0971, lng: 49.57049,
    bio: "وجبات صحية تُطبخ يومياً بسعرات وبروتين محسوبة، مع اشتراك أسبوعي واشتراك شهري.",
    dailyCapacity: 30, autoAccept: true, packageChangeHours: 12, closedWeekdays: [5], open: "09:00", close: "21:00",
    joined: 100, weight: 4, quality: 4.6, scheduledShare: 0.5,
    reviews: ["وجبة صحية وطعمها يستاهل.", "السالمون بالعسل ممتاز.", "الكميات موزونة والسعرات واضحة."],
    meals: [
      { name: "دجاج تكا مع رز", description: "صدر دجاج تكا مع رز بسمتي", category: "healthy", price: 25, photo: "chicken-tikka", prep: 30, allergens: "dairy" },
      { name: "روبيان بالليمون", description: "روبيان بالثوم والليمون مع خضار", category: "healthy", price: 32, photo: "lemon-shrimp", prep: 25, allergens: "shellfish" },
      { name: "سالمون بالعسل", description: "سالمون مشوي بصلصة العسل مع خضار", category: "healthy", price: 39, photo: "honey-salmon", prep: 30, allergens: "fish" },
      { name: "منغوليان بيف", description: "شرائح لحم بصلصة منغوليان مع رز", category: "healthy", price: 30, photo: "mongolian-beef", prep: 30, allergens: "soy,sesame" },
      { name: "فيتوتشيني دجاج", description: "فيتوتشيني بصدر الدجاج وصلصة خفيفة", category: "healthy", price: 28, photo: "fettuccine-chicken", prep: 25, allergens: "gluten,dairy" },
    ],
    packages: [
      { name: "الاشتراك الأسبوعي", description: "خمس وجبات صحية تُحجز أيامها من التقويم.", mealsCount: 5, price: 125, validityDays: 10, meals: [["دجاج تكا مع رز", null], ["روبيان بالليمون", null], ["سالمون بالعسل", null], ["منغوليان بيف", null], ["فيتوتشيني دجاج", null]] },
      { name: "الاشتراك الشهري", description: "عشرون وجبة صحية خلال الشهر.", mealsCount: 20, price: 420, validityDays: 35, meals: [["دجاج تكا مع رز", null], ["روبيان بالليمون", null], ["سالمون بالعسل", null], ["منغوليان بيف", null], ["فيتوتشيني دجاج", null]] },
    ],
  },
  {
    slug: "sara-kitchen",
    kitchenName: "مطبخ سارة",
    firstName: "سارة", lastName: "المطيري",
    email: "sara.kitchen@mail.com",
    phone: "+966501240100",
    city: "jubail", district: "حي جلمودة", lat: 27.15996, lng: 49.53275,
    bio: "تجهيز ألذ الأطباق البيتية والبوفيهات.",
    dailyCapacity: 20, autoAccept: true, packageChangeHours: null, closedWeekdays: [], open: "11:00", close: "22:00",
    joined: 92, weight: 5, quality: 4.5, scheduledShare: 0.3,
    reviews: ["الملفوف لذيذ ومتبل.", "الفتة ممتازة.", "أكل بيتي نظيف."],
    meals: [
      { name: "ملفوف محشي", description: "ورق ملفوف محشي بالرز واللحم", category: "traditional", price: 40, photo: "malfouf", prep: 60, allergens: null },
      { name: "فتة حمص", description: "حمص بالطحينة على خبز محمّص مع صنوبر", category: "appetizers", price: 25, photo: "fatteh", prep: 20, allergens: "gluten,sesame,tree_nuts,dairy" },
      { name: "فتوش", description: "خضار وخبز محمّص ودبس رمان", category: "salads", price: 18, photo: "fattoush", prep: null, allergens: "gluten" },
      { name: "سليق", description: "رز بالحليب مع دجاج", category: "rice_dishes", price: 38, photo: "saleeg", prep: 50, allergens: "dairy" },
    ],
    packages: [
      { name: "باقة الغداء", description: "ست وجبات غداء تُحجز أيامها من التقويم.", mealsCount: 6, price: 210, validityDays: 30, meals: [["ملفوف محشي", null], ["سليق", null]] },
    ],
  },
  {
    slug: "melt-pizza",
    kitchenName: "Melt",
    firstName: "نوف", lastName: "الخالدي",
    email: "melt.pizza@mail.com",
    phone: "+966501240111",
    city: "jubail", district: "حي الحويلات", lat: 27.09614, lng: 49.57528,
    bio: "بيتزا طازجة من الفرن بعجينة بيتية.",
    dailyCapacity: 20, autoAccept: true, packageChangeHours: null, closedWeekdays: [], open: "16:00", close: "23:30",
    joined: 75, weight: 3, quality: 4.5, scheduledShare: 0.15,
    reviews: ["العجينة خفيفة والجبن كثير.", "البيتزا وصلت ساخنة.", "بيتزا الخضار ممتازة."],
    meals: [
      { name: "بيتزا مارغريتا", description: "صلصة طماطم وموزاريلا وريحان", category: "pasta", price: 35, photo: "pizza-margherita", prep: 25, allergens: "gluten,dairy" },
      { name: "بيتزا خضار", description: "فلفل وطماطم وزيتون وموزاريلا", category: "pasta", price: 38, photo: "pizza-vegetable", prep: 25, allergens: "gluten,dairy" },
      { name: "بيتزا دجاج باربكيو", description: "دجاج بصلصة الباربكيو وبصل وموزاريلا", category: "pasta", price: 45, photo: "pizza-chicken", prep: 25, allergens: "gluten,dairy" },
    ],
    packages: [],
  },
  {
    slug: "pasta-koshary",
    kitchenName: "Pasta & Koshary",
    firstName: "منى", lastName: "عبدالحميد",
    email: "pasta.koshary@mail.com",
    phone: "+966501240122",
    city: "jubail", district: "حي الأندلس", lat: 27.1339, lng: 49.52985,
    bio: "كشري مصري ومعكرونة بالبشاميل وأطباق مصرية بيتية، مع حلويات مثل أم علي.",
    dailyCapacity: 15, autoAccept: true, packageChangeHours: null, closedWeekdays: [], open: "12:00", close: "23:00",
    joined: 88, weight: 3, quality: 4.4, scheduledShare: 0.25,
    reviews: ["الكشري طعمه مصري أصلي.", "البشاميل غني والكمية ممتازة.", "أم علي لذيذة."],
    meals: [
      { name: "كشري مصري", description: "رز وعدس ومعكرونة مع صلصة الطماطم والبصل المقرمش", category: "traditional", price: 25, photo: "koshari", prep: 30, allergens: "gluten" },
      { name: "مكرونة بالبشاميل", description: "معكرونة باللحم المفروم وصلصة البشاميل من الفرن", category: "pasta", price: 35, photo: "macaroni-bechamel", prep: 45, allergens: "gluten,dairy,eggs" },
      { name: "فتة ورق عنب", description: "ورق عنب محشي على رز وخبز محمّص", category: "traditional", price: 40, photo: "fatteh-grape-leaves", prep: 60, allergens: "gluten" },
      { name: "أم علي", description: "رقائق عجين بالحليب والمكسرات من الفرن", category: "arabic_sweets", price: 18, photo: "umm-ali", prep: 30, allergens: "gluten,dairy,tree_nuts" },
    ],
    packages: [],
  },
  // ---- Dammam (two kitchens next to each other in Al Manar)
  {
    slug: "wd-cooking",
    kitchenName: "WD Cooking",
    firstName: "وعد", lastName: "الدوسري",
    email: "wd.cooking@mail.com",
    phone: "+966501240055",
    city: "dammam", district: "حي المنار", lat: 26.38225, lng: 50.04525,
    bio: "طبخ منزلي وبوفيهات، ومفرزنات جاهزة للخبز والقلي في البيت.",
    dailyCapacity: 30, autoAccept: true, packageChangeHours: null, closedWeekdays: [], open: "10:00", close: "23:00",
    joined: 120, weight: 10, quality: 4.6, scheduledShare: 0.25,
    reviews: ["الفطائر خبزتها في البيت وطلعت ممتازة.", "الكبة مقرمشة وحشوتها كثيرة.", "تغليف مرتب ومناسب للفريزر."],
    meals: [
      { name: "فطائر لحم (12 حبة)", description: "فطائر باللحم المفروم والبصل، مفرزنة وجاهزة للخبز", category: "pastries", price: 40, photo: "fatayer", prep: null, allergens: "gluten" },
      { name: "كبة مقلية (12 حبة)", description: "كبة برغل محشوة باللحم والصنوبر", category: "appetizers", price: 45, photo: "kibbeh", prep: 40, allergens: "gluten,tree_nuts" },
      { name: "مسخن دجاج", description: "خبز طابون بالدجاج والبصل والسماق", category: "traditional", price: 55, photo: "musakhan", prep: 50, allergens: "gluten" },
      { name: "كنافة", description: "كنافة نابلسية بالجبن والقطر", category: "arabic_sweets", price: 30, photo: "kunafa", prep: 30, allergens: "gluten,dairy" },
    ],
    packages: [],
  },
  {
    slug: "almatbakh-alhasawi",
    kitchenName: "المطبخ الحساوي",
    firstName: "أمل", lastName: "البوعلي",
    email: "almatbakh.alhasawi@mail.com",
    phone: "+966501240066",
    city: "dammam", district: "حي المنار", lat: 26.38114, lng: 50.04827,
    bio: "أكلات حساوية بيتية تُطبخ كل يوم، للدمام والخبر والظهران.",
    dailyCapacity: 25, autoAccept: true, packageChangeHours: null, closedWeekdays: [], open: "07:00", close: "21:00",
    joined: 112, weight: 9, quality: 4.7, scheduledShare: 0.3,
    reviews: ["الرز الحساوي طعمه أصيل.", "الهريس ممتاز.", "السمبوسة مقرمشة."],
    meals: [
      { name: "رز حساوي باللحم", description: "رز أحمر حساوي مع لحم غنم", category: "rice_dishes", price: 45, photo: "hasawi-rice", prep: 75, allergens: null },
      { name: "هريس", description: "قمح مطبوخ باللحم والسمن", category: "traditional", price: 30, photo: "harees", prep: 90, allergens: "gluten,dairy", weekdays: [3, 4, 5] },
      { name: "سمبوسة (10 حبات)", description: "سمبوسة باللحم المفروم والبصل", category: "appetizers", price: 20, photo: "sambousa", prep: 25, allergens: "gluten" },
    ],
    packages: [
      { name: "باقة الغداء", description: "ثماني وجبات غداء تُحجز أيامها من التقويم.", mealsCount: 8, price: 330, validityDays: 30, meals: [["رز حساوي باللحم", null], ["هريس", null]] },
    ],
  },
];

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
  city: CityKey;
  /** days since the account was created */
  joined: number;
  /** how often the customer orders compared with the others */
  weight: number;
  addresses: AddressSeed[];
}

const home = (district: string, street: string, lat: number, lng: number): AddressSeed => ({ label: "المنزل", district, street, lat, lng, isDefault: true });

export const CUSTOMERS: CustomerSeed[] = [
  // ---- Jubail Industrial City
  { key: "ahmed", firstName: "أحمد", lastName: "القحطاني", email: "ahmed.alqahtani@mail.com", phone: "+966553001101", language: "ar", allergies: "tree_nuts", dietaryNotes: "أفضّل الأكل قليل الحرارة.", city: "jubail", joined: 117, weight: 9, addresses: [home("حي الفناتير", "شارع نجد، فيلا 12", 27.14599, 49.55063)] },
  { key: "noura", firstName: "نورة", lastName: "السبيعي", email: "noura.alsubaie@mail.com", phone: "+966553001102", language: "ar", allergies: null, dietaryNotes: null, city: "jubail", joined: 114, weight: 7,
    addresses: [home("حي الدفي", "شارع الفردوس، منزل 14", 27.11776, 49.54036), { label: "العمل", district: "حي الحويلات", street: "طريق 6، مبنى 4", lat: 27.09658, lng: 49.57242, isDefault: false }] },
  { key: "abdullah", firstName: "عبدالله", lastName: "الغامدي", email: "abdullah.alghamdi@mail.com", phone: "+966553001103", language: "ar", allergies: "dairy", dietaryNotes: null, city: "jubail", joined: 109, weight: 6, addresses: [home("حي جلمودة", "شارع 12، منزل 7", 27.16743, 49.53735)] },
  { key: "reem", firstName: "ريم", lastName: "العتيبي", email: "reem.alotaibi@mail.com", phone: "+966553001104", language: "ar", allergies: null, dietaryNotes: null, city: "jubail", joined: 104, weight: 6, addresses: [home("حي الحويلات", "شارع الورود، فيلا 20", 27.10146, 49.57354)] },
  { key: "sultan", firstName: "سلطان", lastName: "الدوسري", email: "sultan.aldosari@mail.com", phone: "+966553001105", language: "en", allergies: null, dietaryNotes: null, city: "jubail", joined: 98, weight: 5, addresses: [home("حي الأندلس", "شارع الأمير سلطان، عمارة 5، شقة 3", 27.136, 49.5337)] },
  { key: "faisal", firstName: "فيصل", lastName: "العمري", email: "faisal.alomari@mail.com", phone: "+966553001106", language: "ar", allergies: null, dietaryNotes: null, city: "jubail", joined: 107, weight: 6, addresses: [home("حي الأندلس", "شارع 15، منزل 44", 27.14197, 49.5357)] },
  { key: "sarah", firstName: "سارة", lastName: "الشهري", email: "sarah.alshehri@mail.com", phone: "+966553001107", language: "ar", allergies: null, dietaryNotes: "بدون بصل إذا أمكن.", city: "jubail", joined: 85, weight: 5, addresses: [home("حي جلمودة", "شارع النخيل، فيلا 8", 27.16309, 49.53767)] },
  { key: "badr", firstName: "بدر", lastName: "الجهني", email: "badr.aljuhani@mail.com", phone: "+966553001108", language: "ar", allergies: null, dietaryNotes: null, city: "jubail", joined: 61, weight: 4, addresses: [home("حي الفناتير", "شارع الأندلس، عمارة 7، شقة 2", 27.142, 49.55117)] },
  { key: "mishal", firstName: "مشعل", lastName: "العجمي", email: "mishal.alajmi@mail.com", phone: "+966553001117", language: "ar", allergies: null, dietaryNotes: null, city: "jubail", joined: 99, weight: 7, addresses: [home("حي جلمودة", "الشارع الخامس، منزل 17", 27.16059, 49.54067)] },
  { key: "rahaf", firstName: "رهف", lastName: "الشمراني", email: "rahaf.alshamrani@mail.com", phone: "+966553001118", language: "ar", allergies: null, dietaryNotes: null, city: "jubail", joined: 97, weight: 6, addresses: [home("حي الحويلات", "شارع 22، فيلا 10", 27.09477, 49.57314)] },
  { key: "ziyad", firstName: "زياد", lastName: "المري", email: "ziyad.almarri@mail.com", phone: "+966553001119", language: "ar", allergies: null, dietaryNotes: null, city: "jubail", joined: 93, weight: 5, addresses: [home("حي الأندلس", "شارع الأندلس 8، عمارة 3، شقة 8", 27.13792, 49.53158)] },
  { key: "jawaher", firstName: "جواهر", lastName: "المالكي", email: "jawaher.almalki@mail.com", phone: "+966553001120", language: "ar", allergies: null, dietaryNotes: "أكل صحي قليل الدهون.", city: "jubail", joined: 90, weight: 6, addresses: [home("حي الحويلات", "الشارع العاشر، منزل 31", 27.10007, 49.56957)] },
  { key: "omar", firstName: "عمر", lastName: "السلمي", email: "omar.alsulami@mail.com", phone: "+966553001121", language: "ar", allergies: null, dietaryNotes: null, city: "jubail", joined: 84, weight: 5, addresses: [home("حي جلمودة", "شارع الأمير تركي، فيلا 3", 27.16631, 49.54062)] },
  { key: "shahad", firstName: "شهد", lastName: "الزهراني", email: "shahad.alzahrani@mail.com", phone: "+966553001122", language: "ar", allergies: null, dietaryNotes: null, city: "jubail", joined: 72, weight: 4, addresses: [home("حي الحويلات", "شارع 4، منزل 19", 27.10149, 49.56876)] },
  { key: "nasser", firstName: "ناصر", lastName: "اليامي", email: "nasser.alyami@mail.com", phone: "+966553001123", language: "ar", allergies: null, dietaryNotes: null, city: "jubail", joined: 58, weight: 4, addresses: [home("حي الأندلس", "شارع السلام، منزل 36", 27.13762, 49.54036)] },
  { key: "ghadeer", firstName: "غدير", lastName: "الثبيتي", email: "ghadeer.althubaiti@mail.com", phone: "+966553001124", language: "en", allergies: null, dietaryNotes: null, city: "jubail", joined: 33, weight: 3, addresses: [home("حي الأندلس", "شارع الريحان، فيلا 22", 27.13866, 49.52786)] },
  // ---- Dammam
  { key: "nouf", firstName: "نوف", lastName: "الهاجري", email: "nouf.alhajri@mail.com", phone: "+966553001109", language: "ar", allergies: null, dietaryNotes: null, city: "dammam", joined: 119, weight: 8, addresses: [home("حي النزهة", "شارع 18، فيلا 6", 26.38565, 50.11101)] },
  { key: "abdulrahman", firstName: "عبدالرحمن", lastName: "المطلق", email: "abdulrahman.almutlaq@mail.com", phone: "+966553001110", language: "ar", allergies: null, dietaryNotes: null, city: "dammam", joined: 116, weight: 7, addresses: [home("حي الأثير", "شارع الخليج، عمارة 12، شقة 4", 26.42769, 50.05941)] },
  { key: "waad", firstName: "وعد", lastName: "الغامدي", email: "waad.alghamdi@mail.com", phone: "+966553001111", language: "ar", allergies: "shellfish", dietaryNotes: null, city: "dammam", joined: 111, weight: 6, addresses: [home("حي العدامة", "شارع الملك سعود، منزل 25", 26.4334, 50.10265)] },
  { key: "majed_b", firstName: "ماجد", lastName: "البقمي", email: "majed.albuqami@mail.com", phone: "+966553001112", language: "ar", allergies: null, dietaryNotes: null, city: "dammam", joined: 103, weight: 6, addresses: [home("حي الحمراء", "شارع الأمير محمد بن فهد، منزل 40", 26.46891, 50.09052)] },
  { key: "lama", firstName: "لمى", lastName: "الرشيدي", email: "lama.alrashidi@mail.com", phone: "+966553001113", language: "ar", allergies: null, dietaryNotes: null, city: "dammam", joined: 94, weight: 5, addresses: [home("حي الشعلة", "طريق القاعدة، فيلا 15", 26.35282, 50.08696)] },
  { key: "turki", firstName: "تركي", lastName: "العنزي", email: "turki.alanazi@mail.com", phone: "+966553001114", language: "ar", allergies: null, dietaryNotes: null, city: "dammam", joined: 82, weight: 5, addresses: [home("حي طيبة", "شارع 9، منزل 27", 26.36382, 50.05601)] },
  { key: "hind", firstName: "هند", lastName: "القرني", email: "hind.alqarni@mail.com", phone: "+966553001115", language: "ar", allergies: "gluten", dietaryNotes: null, city: "dammam", joined: 70, weight: 4, addresses: [home("حي المنار", "طريق الإمام محمد بن سعود، عمارة 2، شقة 6", 26.36784, 50.03396)] },
  { key: "yousef", firstName: "يوسف", lastName: "الخالدي", email: "yousef.alkhaldi@mail.com", phone: "+966553001116", language: "en", allergies: null, dietaryNotes: null, city: "dammam", joined: 46, weight: 4, addresses: [home("حي الفيصلية", "شارع 21، منزل 5", 26.38984, 50.07083)] },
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
  city: CityKey;
  isAvailable: boolean;
  /** last known position (where the driver usually waits) */
  lat: number;
  lng: number;
  /** days since the administrator approved the driver */
  joined: number;
  weight: number;
  quality: number;
}

export const DRIVERS: DriverSeed[] = [
  { key: "khalid", firstName: "خالد", lastName: "الحربي", email: "khalid.alharbi@mail.com", phone: "+966557100001", vehicleType: "car · Toyota Camry · 2021 · white", plate: "ا ب ح 4521", city: "jubail", isAvailable: true, lat: 27.11786, lng: 49.53703, joined: 116, weight: 10, quality: 4.8 },
  { key: "fahad", firstName: "فهد", lastName: "الشمري", email: "fahad.alshammari@mail.com", phone: "+966557100002", vehicleType: "motorcycle · Honda CB500 · 2022 · black", plate: "د هـ و 7310", city: "jubail", isAvailable: true, lat: 27.09414, lng: 49.57001, joined: 112, weight: 7, quality: 4.4 },
  { key: "majed", firstName: "ماجد", lastName: "الزهراني", email: "majed.alzahrani@mail.com", phone: "+966557100003", vehicleType: "car · Hyundai Elantra · 2020 · silver", plate: "س ع ن 2284", city: "jubail", isAvailable: true, lat: 27.09859, lng: 49.57078, joined: 109, weight: 6, quality: 4.6 },
  { key: "rayan", firstName: "ريان", lastName: "الدوسري", email: "rayan.aldosari@mail.com", phone: "+966557100007", vehicleType: "car · Kia Rio · 2020 · blue", plate: "ف ق ل 7719", city: "jubail", isAvailable: true, lat: 27.17036, lng: 49.53448, joined: 98, weight: 7, quality: 4.6 },
  { key: "yazeed", firstName: "يزيد", lastName: "الغامدي", email: "yazeed.alghamdi@mail.com", phone: "+966557100008", vehicleType: "motorcycle · Honda PCX · 2023 · red", plate: "ك ل م 6402", city: "jubail", isAvailable: true, lat: 27.13932, lng: 49.53062, joined: 74, weight: 5, quality: 4.5 },
  { key: "saad", firstName: "سعد", lastName: "العتيبي", email: "saad.alotaibi@mail.com", phone: "+966557100004", vehicleType: "car · Nissan Sunny · 2019 · grey", plate: "ر ق م 9087", city: "dammam", isAvailable: true, lat: 26.38919, lng: 50.06718, joined: 118, weight: 8, quality: 4.5 },
  { key: "hassan", firstName: "حسن", lastName: "البوعينين", email: "hassan.albuainain@mail.com", phone: "+966557100005", vehicleType: "car · Hyundai Accent · 2021 · silver", plate: "ص ط ع 5530", city: "dammam", isAvailable: true, lat: 26.43499, lng: 50.10041, joined: 101, weight: 6, quality: 4.7 },
  { key: "abdullah_m", firstName: "عبدالله", lastName: "المطيري", email: "abdullah.almutairi@mail.com", phone: "+966557100006", vehicleType: "motorcycle · Yamaha NMAX · 2023 · blue", plate: "ل م ن 5512", city: "dammam", isAvailable: false, lat: 26.37469, lng: 50.03182, joined: 80, weight: 4, quality: 4.3 },
];

// ---------------------------------------------------------------- comments and chats

/** Comments on a kitchen rated 4 or 5 stars (added to the kitchen's own reviews). */
export const GOOD_COMMENTS = ["الطعم ممتاز والكمية كافية.", "وصل الطلب ساخناً والتغليف مرتب.", "تجربة جميلة وسأكرر الطلب.", "لذيذ جداً، شكراً جزيلاً."];
/** Comments on a kitchen rated 3 stars or less. */
export const WEAK_COMMENTS = ["الطعم جيد لكن الكمية أقل من المتوقع.", "وصل الطلب متأخراً قليلاً.", "جيد بشكل عام.", "الملح زائد قليلاً."];
export const DRIVER_GOOD = ["وصل في الوقت، وتعامله راقٍ.", "توصيل سريع.", "تعامل محترم."];
export const DRIVER_WEAK = ["تأخر قليلاً عن الموعد."];

/** Short chats between a customer and a kitchen; every message is already read. */
export const CHATS: ["customer" | "cook", string][][] = [
  [["customer", "مرحباً، هل يمكن تجهيز الطلب بدون بصل؟"], ["cook", "أهلاً، نعم، يُرجى كتابة ذلك في ملاحظات الطلب."], ["customer", "تم، شكراً جزيلاً."]],
  [["customer", "مرحباً، هل الطلب متاح غداً للغداء؟"], ["cook", "أهلاً، نعم متاح، ويمكن جدولة الطلب على فترة الغداء."], ["customer", "ممتاز، شكراً."]],
  [["customer", "هل توجد كميات للمناسبات؟"], ["cook", "نعم، يُرجى الطلب قبلها بيوم على الأقل."], ["customer", "جميل، سأطلب قريباً."]],
  [["customer", "وصل الطلب، شكراً على الاهتمام."], ["cook", "بالعافية، وشكراً على الطلب."]],
];

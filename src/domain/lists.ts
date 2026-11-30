// Fixed lists of the platform. Keys are stored in the database; labels are
// shown in the interface language. Allergies: CUSTOMER.allergies and MEAL.allergens hold
// comma-separated keys.

export interface ListItem {
  key: string;
  ar: string;
  en: string;
}

export const ALLERGIES: ListItem[] = [
  { key: "tree_nuts", ar: "مكسرات", en: "Tree nuts" },
  { key: "peanuts", ar: "فول سوداني", en: "Peanuts" },
  { key: "dairy", ar: "ألبان", en: "Dairy" },
  { key: "eggs", ar: "بيض", en: "Eggs" },
  { key: "gluten", ar: "جلوتين / قمح", en: "Gluten / wheat" },
  { key: "sesame", ar: "سمسم", en: "Sesame" },
  { key: "fish", ar: "سمك", en: "Fish" },
  { key: "shellfish", ar: "قشريات / روبيان", en: "Shellfish" },
  { key: "soy", ar: "صويا", en: "Soy" },
];

// Meal categories. The user asked for a detailed list so the customer can filter well.
export const CATEGORIES: ListItem[] = [
  { key: "rice_dishes", ar: "أرز ومندي وكبسة", en: "Rice dishes (kabsa, mandi)" },
  { key: "traditional", ar: "أكلات شعبية", en: "Traditional dishes" },
  { key: "meat", ar: "لحوم ومشاوي", en: "Meat and grills" },
  { key: "chicken", ar: "دجاج", en: "Chicken" },
  { key: "seafood", ar: "أسماك ومأكولات بحرية", en: "Fish and seafood" },
  { key: "pasta", ar: "معكرونة وأطباق إيطالية", en: "Pasta" },
  { key: "sandwiches", ar: "سندويتشات وبرجر", en: "Sandwiches and burgers" },
  { key: "appetizers", ar: "مقبلات", en: "Appetizers" },
  { key: "soups", ar: "شوربات", en: "Soups" },
  { key: "salads", ar: "سلطات", en: "Salads" },
  { key: "pastries", ar: "معجنات وفطائر", en: "Pastries" },
  { key: "bakery", ar: "خبز ومخبوزات", en: "Bread and bakery" },
  { key: "breakfast", ar: "فطور", en: "Breakfast" },
  { key: "kids", ar: "وجبات أطفال", en: "Kids meals" },
  { key: "healthy", ar: "صحي ودايت", en: "Healthy and diet" },
  { key: "vegetarian", ar: "نباتي", en: "Vegetarian" },
  { key: "arabic_sweets", ar: "حلويات شرقية", en: "Arabic sweets" },
  { key: "cakes", ar: "كيك وحلويات غربية", en: "Cakes and desserts" },
  { key: "dates_snacks", ar: "تمور وموالح", en: "Dates and snacks" },
  { key: "pickles_sauces", ar: "مخللات وصلصات", en: "Pickles and sauces" },
  { key: "cold_drinks", ar: "مشروبات باردة وعصائر", en: "Cold drinks and juices" },
  { key: "hot_drinks", ar: "مشروبات ساخنة", en: "Hot drinks" },
];

export function labelOf(list: ListItem[], key: string, locale: "ar" | "en"): string {
  const it = list.find((x) => x.key === key);
  return it ? it[locale] : key;
}

export function parseKeys(value: string | null | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function joinKeys(keys: string[]): string | null {
  const clean = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
  return clean.length ? clean.join(",") : null;
}

/** Allergen keys of a meal that match the customer's allergies (business rule 9). */
export function allergyMatches(customerAllergies: string | null | undefined, mealAllergens: string | null | undefined): string[] {
  const mine = new Set(parseKeys(customerAllergies));
  return parseKeys(mealAllergens).filter((k) => mine.has(k));
}

export const VEHICLE_TYPES: ListItem[] = [
  { key: "car", ar: "سيارة", en: "Car" },
  { key: "motorcycle", ar: "دراجة نارية", en: "Motorcycle" },
  { key: "van", ar: "فان", en: "Van" },
];

export const ADDRESS_LABELS: ListItem[] = [
  { key: "home", ar: "المنزل", en: "Home" },
  { key: "dorm", ar: "السكن", en: "Dorm" },
  { key: "work", ar: "العمل", en: "Work" },
  { key: "other", ar: "آخر", en: "Other" },
];

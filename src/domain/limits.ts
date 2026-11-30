// One set of limits per cook form: the HTML attributes of the form and the server
// check read the same object, so the browser and the server never disagree about a value. These are
// input-size limits of the forms (how long a name may be, the smallest price a form accepts); the
// business numbers (fees, times, quantities per package) stay administrator settings.

export const MEAL_LIMITS = {
  nameMin: 1,
  nameMax: 100,
  /** the description stays optional */
  descriptionMax: 1000,
  priceMin: 0.5,
  priceMax: 99999,
  priceStep: 0.5,
  prepMin: 0,
  prepMax: 1440,
  prepStep: 5,
} as const;

export const PACKAGE_LIMITS = {
  nameMin: 1,
  nameMax: 100,
  descriptionMax: 1000,
  priceMin: 1,
  priceMax: 99999,
  priceStep: 0.5,
  mealsMin: 1,
  /** the upper limit of the meals and of the validity are administrator settings */
  validityMin: 1,
  fixedQuantityMin: 1,
} as const;

/** The cook's registration data (also used by the update-and-resend form). */
export const COOK_PROFILE_LIMITS = {
  nameMin: 2,
  nameMax: 100,
  kitchenNameMin: 2,
  kitchenNameMax: 100,
  districtMin: 2,
  districtMax: 100,
  /** a short bio is not enough for a customer to know the kitchen */
  bioMin: 20,
  bioMax: 1000,
  mapsLinkMax: 500,
} as const;

/** The operating form of the hours page. */
export const COOK_OPS_LIMITS = {
  capacityMin: 1,
  capacityMax: 10000,
  cutoffMin: 0,
  cutoffMax: 720,
} as const;

/** The capacity override of one calendar day (0 closes the day for new orders). */
export const DAY_CAPACITY_LIMITS = { min: 0, max: COOK_OPS_LIMITS.capacityMax } as const;

/** True for an http or https address (the pin link of a kitchen). */
export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

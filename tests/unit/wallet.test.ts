// Wallet transactions on delivery (D2 I.8).
import { describe, expect, it } from "vitest";
import { balance, packageCreditAmount, transactionsForDelivery, type DeliveredOrderFacts } from "@/domain/wallet";

const base: DeliveredOrderFacts = {
  orderType: "instant",
  fulfillmentType: "delivery",
  paymentMethod: "card",
  subtotal: 88,
  commissionAmount: 17.6,
  deliveryFee: 7,
  cashCollected: 0,
  driverShareRate: 0,
  hasDriver: true,
};

describe("transactionsForDelivery", () => {
  it("card delivery: cook gets the net meal value, driver gets the fee", () => {
    expect(transactionsForDelivery(base)).toEqual([
      { type: "order_credit", party: "cook", amount: 70.4, descriptionKey: "order_credit" },
      { type: "delivery_credit", party: "driver", amount: 7, descriptionKey: "delivery_credit" },
    ]);
  });

  it("cash delivery: the driver also owes the collected cash", () => {
    const tx = transactionsForDelivery({ ...base, paymentMethod: "cash", cashCollected: 95 });
    expect(tx).toHaveLength(3);
    expect(tx[2]).toEqual({ type: "cash_share", party: "driver", amount: -95, descriptionKey: "cash_share" });
  });

  it("cash pickup: no driver row, the cook holds the cash", () => {
    const tx = transactionsForDelivery({ ...base, fulfillmentType: "pickup", paymentMethod: "cash", deliveryFee: 0, cashCollected: 88, hasDriver: false });
    expect(tx.map((t) => t.type)).toEqual(["order_credit", "cash_share"]);
    expect(tx[1].party).toBe("cook");
    expect(tx[1].amount).toBe(-88);
  });

  it("package order: no order credit (credited at the package level), driver still paid", () => {
    const tx = transactionsForDelivery({ ...base, orderType: "package", commissionAmount: 0 });
    expect(tx).toEqual([{ type: "delivery_credit", party: "driver", amount: 7, descriptionKey: "delivery_credit" }]);
    expect(transactionsForDelivery({ ...base, orderType: "package", fulfillmentType: "pickup", deliveryFee: 0, hasDriver: false })).toEqual([]);
  });

  it("applies the driver platform share rate to the delivery fee", () => {
    const tx = transactionsForDelivery({ ...base, deliveryFee: 10, driverShareRate: 10 });
    expect(tx[1]).toMatchObject({ type: "delivery_credit", amount: 9 });
  });

  it("gives no delivery credit when no driver delivered", () => {
    const tx = transactionsForDelivery({ ...base, hasDriver: false });
    expect(tx.map((t) => t.type)).toEqual(["order_credit"]);
  });

  it("ignores a zero cash amount", () => {
    expect(transactionsForDelivery({ ...base, paymentMethod: "cash", cashCollected: 0 }).some((t) => t.type === "cash_share")).toBe(false);
  });
});

describe("packageCreditAmount / balance", () => {
  it("credits the package price minus the platform share", () => {
    expect(packageCreditAmount(240, 48)).toBe(192);
    expect(packageCreditAmount(180, 36)).toBe(144);
  });

  it("sums signed rows of any numeric type", () => {
    expect(balance([{ amount: "10.50" }, { amount: -3 }, { amount: 2.25 }])).toBe(9.75);
    expect(balance([])).toBe(0);
  });
});

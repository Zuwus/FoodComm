import type { PriceInformation } from "../types";

export interface RestaurantBudget {
  minimum?: number;
  maximum?: number;
  currency: string;
}

export type RestaurantBudgetStatus =
  | "not-filtered"
  | "within-budget"
  | "range-overlaps-budget"
  | "over-budget"
  | "below-budget"
  | "unknown"
  | "currency-mismatch";

export function getRestaurantBudgetStatus(
  price: PriceInformation,
  budget?: RestaurantBudget,
): RestaurantBudgetStatus {
  if (!budget) return "not-filtered";
  if (price.status === "unknown") return "unknown";

  if (price.currency.trim().toUpperCase() !== budget.currency.trim().toUpperCase()) {
    return "currency-mismatch";
  }

  if (
    budget.minimum !== undefined &&
    price.maxAmount < budget.minimum
  ) {
    return "below-budget";
  }

  if (
    budget.maximum !== undefined &&
    price.minAmount > budget.maximum
  ) {
    return "over-budget";
  }

  const fullyWithinBudget =
    (budget.minimum === undefined || price.minAmount >= budget.minimum) &&
    (budget.maximum === undefined || price.maxAmount <= budget.maximum);

  return fullyWithinBudget ? "within-budget" : "range-overlaps-budget";
}

export function matchesRestaurantBudget(
  price: PriceInformation,
  budget?: RestaurantBudget,
): boolean {
  const status = getRestaurantBudgetStatus(price, budget);
  return status !== "over-budget" && status !== "below-budget";
}

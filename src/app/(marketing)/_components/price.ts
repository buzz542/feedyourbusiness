import { ADVERTISED_PRICE } from "@/server/billing/constants";
import { formatMoney } from "@/server/billing/terms";

/**
 * The advertised price as the public pages write it ("$69", not "$69.00"), from the same constant
 * checkout and /api/health compare with Stripe, so a page can never show a price we do not charge.
 */
export const PRICE = formatMoney(ADVERTISED_PRICE.unitAmount, ADVERTISED_PRICE.currency).replace(
  /\.00$/,
  "",
);

import { beforeEach, describe, expect, it } from "vitest";
import { BillingError, createCheckoutSession } from "./checkout";
import { FakeStripe, TEST_CONFIG } from "./fakes";

let stripe: FakeStripe;
const user = { id: "user-1", email: "maker@example.test" };

const create = (overrides: Partial<Parameters<typeof createCheckoutSession>[0]> = {}) =>
  createCheckoutSession({
    stripe,
    config: TEST_CONFIG,
    user,
    customerId: null,
    consentAt: new Date("2026-11-02T12:00:00Z"),
    ...overrides,
  });

beforeEach(() => {
  stripe = new FakeStripe();
});

describe("createCheckoutSession", () => {
  it("returns the Stripe URL", async () => {
    expect(await create()).toEqual({ url: "https://checkout.stripe.test/session_1" });
  });

  it("builds a card-required subscription with a free 3 day trial that cancels if no card is left", async () => {
    // The founder, 2 Dec 2026: the trial is free (no fee line item), and a card is still required.
    await create();
    const params = stripe.checkoutCalls[0]!;

    expect(params.mode).toBe("subscription");
    expect(params.line_items).toEqual([{ price: "price_abc123", quantity: 1 }]);
    expect(params.payment_method_collection).toBe("always");
    expect(params.subscription_data?.trial_period_days).toBe(3);
    expect(params.subscription_data?.trial_settings?.end_behavior?.missing_payment_method).toBe(
      "cancel",
    );
  });

  it("never sends custom_text with Managed Payments, which Stripe refuses (the 23 Nov 2026 live failure)", async () => {
    await create();
    const params = stripe.checkoutCalls[0]!;
    expect(params.managed_payments).toEqual({ enabled: true });
    expect(params).not.toHaveProperty("custom_text");
  });

  it("shows the price, renewal and cancellation terms on the payment page, where Stripe allows custom text", async () => {
    await create({ config: { ...TEST_CONFIG, managedPayments: false } });
    const submit = stripe.checkoutCalls[0]!.custom_text?.submit;
    const message = submit && typeof submit === "object" ? (submit.message ?? "") : "";

    expect(message).toContain("$69.00");
    expect(message).toContain("Your 3-day trial is free");
    expect(message).not.toContain("£1.00");
    expect(message).toContain("every month until you cancel");
    expect(message).toContain("cancel online from Settings in two clicks");
  });

  it("ties the session and the subscription to our user, so the webhook can find them", async () => {
    await create();
    const params = stripe.checkoutCalls[0]!;

    expect(params.client_reference_id).toBe("user-1");
    expect(params.subscription_data?.metadata).toEqual({
      user_id: "user-1",
      service_consent_at: "2026-11-02T12:00:00.000Z",
      tier: "founder",
    });
  });

  it("turns Managed Payments on, and leaves it off only when configured so", async () => {
    await create();
    expect(stripe.checkoutCalls[0]!.managed_payments).toEqual({ enabled: true });

    await create({ config: { ...TEST_CONFIG, managedPayments: false } });
    expect(stripe.checkoutCalls[1]).not.toHaveProperty("managed_payments");
  });

  it("reuses an existing Stripe customer instead of creating a duplicate", async () => {
    await create({ customerId: "cus_existing" });
    const params = stripe.checkoutCalls[0]!;

    expect(params.customer).toBe("cus_existing");
    expect(params).not.toHaveProperty("customer_email");
  });

  it("starts the plan straight away, with no trial, when the customer chooses to (2 Dec 2026)", async () => {
    await create({ start: "now" });
    const params = stripe.checkoutCalls[0]!;
    expect(params.line_items).toEqual([{ price: "price_abc123", quantity: 1 }]);
    expect(params.subscription_data?.trial_period_days).toBeUndefined();
    expect(params.subscription_data?.trial_settings).toBeUndefined();
    expect(params.payment_method_collection).toBe("always");
  });

  it("says in the payment page text which way it starts: a free trial first, or charged today", async () => {
    await create({ config: { ...TEST_CONFIG, managedPayments: false } });
    await create({ config: { ...TEST_CONFIG, managedPayments: false }, start: "now" });
    const text = (i: number) => {
      const submit = stripe.checkoutCalls[i]!.custom_text?.submit;
      return submit && typeof submit === "object" ? (submit.message ?? "") : "";
    };
    expect(text(0)).toContain("Your 3-day trial is free");
    expect(text(1)).toContain("$69.00 is charged today");
    expect(text(1)).not.toContain("trial");
  });

  it("gives a returning customer no trial and no fee: the monthly price from the start", async () => {
    await create({ customerId: "cus_existing" });
    const params = stripe.checkoutCalls[0]!;

    expect(params.line_items).toEqual([{ price: "price_abc123", quantity: 1 }]);
    expect(params.subscription_data?.trial_period_days).toBeUndefined();
    expect(params.subscription_data?.trial_settings).toBeUndefined();
  });

  it("prefills the email for a new customer", async () => {
    await create();
    expect(stripe.checkoutCalls[0]!.customer_email).toBe("maker@example.test");
  });

  it("returns to our own site and disallows promotion codes", async () => {
    await create();
    const params = stripe.checkoutCalls[0]!;

    expect(params.success_url).toBe(
      "https://app.example.test/app/reply?welcome=1&session_id={CHECKOUT_SESSION_ID}",
    );
    expect(params.cancel_url).toBe("https://app.example.test/app/billing?checkout=canceled");
    expect(params.allow_promotion_codes).toBe(false);
  });

  it.each([
    ["inactive", { active: false }],
    ["one-off", { interval: null }],
    ["without an amount", { unitAmount: null }],
  ])("refuses a price that is %s", async (_label, patch) => {
    stripe.price = { ...stripe.price, ...patch };
    await expect(create()).rejects.toBeInstanceOf(BillingError);
    expect(stripe.checkoutCalls).toHaveLength(0);
  });

  it("fails loudly if Stripe returns no URL", async () => {
    stripe.checkoutUrl = null;
    await expect(create()).rejects.toMatchObject({ code: "no_checkout_url" });
  });
});

describe("createCheckoutSession for a tier (the founder, 10 Dec 2026)", () => {
  const TIERED = {
    ...TEST_CONFIG,
    priceIds: { founder: "price_abc123", starter: "price_starter1", growth: "price_growth1" },
  };

  it("charges the Starter price and labels the subscription with its tier", async () => {
    stripe.prices.set("price_starter1", { ...stripe.price, unitAmount: 2900 });
    await create({ config: TIERED, tier: "starter" });
    const params = stripe.checkoutCalls[0]!;
    expect(params.line_items).toEqual([{ price: "price_starter1", quantity: 1 }]);
    expect(params.subscription_data?.metadata?.tier).toBe("starter");
    // No free trial on Starter (the founder, 12 Dec 2026): it starts and is charged today.
    expect(params.subscription_data?.trial_period_days).toBeUndefined();
    expect(params.subscription_data?.trial_settings).toBeUndefined();
  });

  it("gives Starter no trial even when the request asks for one", async () => {
    stripe.prices.set("price_starter1", { ...stripe.price, unitAmount: 2900 });
    await create({ config: TIERED, tier: "starter", start: "trial", customerId: null });
    expect(stripe.checkoutCalls[0]!.subscription_data?.trial_period_days).toBeUndefined();
  });

  it("defaults to the Founder price, as before tiers", async () => {
    await create({ config: TIERED });
    expect(stripe.checkoutCalls[0]!.line_items).toEqual([{ price: "price_abc123", quantity: 1 }]);
    expect(stripe.checkoutCalls[0]!.subscription_data?.metadata?.tier).toBe("founder");
  });

  it("refuses a tier whose price is not set, before calling Stripe", async () => {
    await expect(create({ tier: "starter" })).rejects.toMatchObject({ code: "tier_unavailable" });
    expect(stripe.checkoutCalls).toHaveLength(0);
  });

  it("sells Growth at $149 once priced (built 11 Dec 2026), and never Agency", async () => {
    stripe.prices.set("price_growth1", { ...stripe.price, unitAmount: 14900 });
    await create({ config: TIERED, tier: "growth" });
    expect(stripe.checkoutCalls[0]!.line_items).toEqual([{ price: "price_growth1", quantity: 1 }]);
    await expect(
      create({
        config: { ...TIERED, priceIds: { ...TIERED.priceIds, agency: "price_a1" } },
        tier: "agency",
      }),
    ).rejects.toMatchObject({ code: "tier_unavailable" });
    expect(stripe.checkoutCalls).toHaveLength(1);
  });

  it("refuses a Starter price that is not the advertised $29", async () => {
    stripe.prices.set("price_starter1", { ...stripe.price, unitAmount: 6900 });
    await expect(create({ config: TIERED, tier: "starter" })).rejects.toMatchObject({
      code: "price_not_advertised",
    });
  });
});

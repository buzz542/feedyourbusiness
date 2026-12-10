import type Stripe from "stripe";
import type { BillingConfig } from "./config";
import type {
  BillingPatch,
  BillingProfile,
  BillingStripe,
  CancelState,
  CheckoutSessionInfo,
  EventClaim,
  PriceInfo,
  ProfileStore,
  TrialingProfile,
  WebhookEndpointInfo,
} from "./ports";
import type { SubscriptionLike } from "./subscription";

/**
 * In-memory test doubles. FakeProfileStore mirrors the semantics of the SQL functions
 * apply_billing_patch and claim_billing_event, which tests/db/billing-functions.test.ts verifies
 * against real Postgres. Test code only.
 */

interface Row {
  id: string;
  patch: BillingPatch;
  billingEventAt: Date | null;
  trialReminderSentAt: Date | null;
}

export class FakeProfileStore implements ProfileStore {
  rows = new Map<string, Row>();
  events = new Map<string, { processed: boolean }>();
  /** Set to make the next applyBillingPatch throw, to test retries. */
  failNextApply = false;

  addUser(id: string, patch: BillingPatch = {}): void {
    this.rows.set(id, {
      id,
      patch: { plan: "none", cancel_at_period_end: false, ...patch },
      billingEventAt: null,
      trialReminderSentAt: null,
    });
  }

  row(id: string): Row & BillingPatch {
    const r = this.rows.get(id);
    if (!r) throw new Error(`no such user ${id}`);
    return { ...r, ...r.patch };
  }

  async getBillingProfile(userId: string): Promise<BillingProfile | null> {
    const r = this.rows.get(userId);
    if (!r) return null;
    return {
      id: r.id,
      stripeCustomerId: r.patch.stripe_customer_id ?? null,
      stripeSubscriptionId: r.patch.stripe_subscription_id ?? null,
      subscriptionStatus: r.patch.subscription_status ?? null,
    };
  }

  consent = new Map<string, Date>();

  async recordServiceConsent(userId: string, at: Date): Promise<void> {
    const current = this.consent.get(userId);
    if (this.rows.has(userId) && (!current || current.getTime() < at.getTime()))
      this.consent.set(userId, at);
  }

  async findUserIdByCustomerId(customerId: string): Promise<string | null> {
    for (const r of this.rows.values()) if (r.patch.stripe_customer_id === customerId) return r.id;
    return null;
  }

  async applyBillingPatch(userId: string, patch: BillingPatch, eventAt: Date): Promise<boolean> {
    if (this.failNextApply) {
      this.failNextApply = false;
      throw new Error("simulated database failure");
    }
    const r = this.rows.get(userId);
    if (!r) return false;
    if (r.billingEventAt && r.billingEventAt.getTime() > eventAt.getTime()) return false;
    if ("trial_end" in patch && patch.trial_end !== r.patch.trial_end) r.trialReminderSentAt = null;
    r.patch = { ...r.patch, ...patch };
    r.billingEventAt = eventAt;
    return true;
  }

  async claimEvent(eventId: string): Promise<EventClaim> {
    const existing = this.events.get(eventId);
    if (!existing) {
      this.events.set(eventId, { processed: false });
      return "new";
    }
    return existing.processed ? "duplicate" : "retry";
  }

  async markEventProcessed(eventId: string): Promise<void> {
    const e = this.events.get(eventId);
    if (e) e.processed = true;
  }

  async listTrialingProfilesWithoutReminder(): Promise<TrialingProfile[]> {
    return [...this.rows.values()].flatMap((r) =>
      r.patch.subscription_status === "trialing" && r.patch.trial_end && !r.trialReminderSentAt
        ? [
            {
              id: r.id,
              trialEnd: new Date(r.patch.trial_end),
              cancelAtPeriodEnd: r.patch.cancel_at_period_end ?? false,
              subscriptionId: r.patch.stripe_subscription_id ?? null,
              plan: r.patch.plan ?? null,
            },
          ]
        : [],
    );
  }

  async claimTrialReminder(userId: string, now: Date): Promise<boolean> {
    const r = this.rows.get(userId);
    if (!r || r.trialReminderSentAt) return false;
    r.trialReminderSentAt = now;
    return true;
  }

  async releaseTrialReminder(userId: string): Promise<void> {
    const r = this.rows.get(userId);
    if (r) r.trialReminderSentAt = null;
  }
}

export const TEST_PRICE: PriceInfo = {
  active: true,
  unitAmount: 6900,
  currency: "usd",
  interval: "month",
  intervalCount: 1,
  taxBehavior: "inclusive",
};

export class FakeStripe implements BillingStripe {
  price: PriceInfo = { ...TEST_PRICE };
  checkoutCalls: Stripe.Checkout.SessionCreateParams[] = [];
  portalCalls: Array<{ customerId: string; returnUrl: string }> = [];
  cancelCalls: Array<{ subscriptionId: string; cancel: boolean }> = [];
  checkoutUrl: string | null = "https://checkout.stripe.test/session_1";
  webhookSecret = "valid-signature";

  /** Other prices by id (the tiers); any id not here answers `price`. */
  prices = new Map<string, PriceInfo>();
  getPriceCalls: string[] = [];

  async getPrice(priceId: string): Promise<PriceInfo> {
    this.getPriceCalls.push(priceId);
    return this.prices.get(priceId) ?? this.price;
  }

  webhookEndpoints: WebhookEndpointInfo[] = [];

  async listWebhookEndpoints(): Promise<WebhookEndpointInfo[]> {
    return this.webhookEndpoints;
  }

  undeliveredEvents = 0;

  async countUndeliveredEvents(): Promise<number> {
    return this.undeliveredEvents;
  }

  /** Current Stripe state by subscription id. Missing means Stripe no longer has it. */
  subscriptions = new Map<string, SubscriptionLike>();
  failNextRetrieve = false;

  async getSubscription(subscriptionId: string): Promise<SubscriptionLike | null> {
    if (this.failNextRetrieve) {
      this.failNextRetrieve = false;
      throw new Error("simulated Stripe outage");
    }
    return this.subscriptions.get(subscriptionId) ?? null;
  }

  async createCheckoutSession(params: Stripe.Checkout.SessionCreateParams) {
    this.checkoutCalls.push(params);
    return { url: this.checkoutUrl };
  }

  sessions = new Map<string, CheckoutSessionInfo>();

  async getCheckoutSession(sessionId: string) {
    return this.sessions.get(sessionId) ?? null;
  }

  async createPortalSession(args: { customerId: string; returnUrl: string }) {
    this.portalCalls.push(args);
    return { url: "https://billing.stripe.test/portal_1" };
  }

  async setCancelAtPeriodEnd(subscriptionId: string, cancel: boolean): Promise<CancelState> {
    this.cancelCalls.push({ subscriptionId, cancel });
    return {
      cancelAtPeriodEnd: cancel,
      status: "trialing",
      accessUntil: "2026-10-20T10:00:00.000Z",
    };
  }

  canceledNow: string[] = [];
  customerSubscriptions = new Map<string, string[]>();

  async liveSubscriptionIds(customerId: string): Promise<string[]> {
    return this.customerSubscriptions.get(customerId) ?? [];
  }

  userSubscriptions = new Map<string, string[]>();

  async liveSubscriptionIdsForUser(userId: string): Promise<string[]> {
    return this.userSubscriptions.get(userId) ?? [];
  }

  async cancelNow(subscriptionId: string): Promise<void> {
    this.canceledNow.push(subscriptionId);
  }

  /** Next-invoice totals by subscription id, tax included (10.5). Missing means no preview. */
  previews = new Map<string, { total: number; currency: string }>();
  previewCalls: string[] = [];

  async previewNextInvoiceTotal(subscriptionId: string) {
    this.previewCalls.push(subscriptionId);
    return this.previews.get(subscriptionId) ?? null;
  }

  verifyWebhook(rawBody: string, signature: string): Stripe.Event {
    if (signature !== this.webhookSecret) throw new Error("bad signature");
    return JSON.parse(rawBody) as Stripe.Event;
  }
}

export const TEST_CONFIG: BillingConfig = {
  secretKey: "sk_test_abc123",
  webhookSecret: "whsec_abc123",
  priceId: "price_abc123",
  priceIds: { founder: "price_abc123" },
  siteUrl: "https://app.example.test",
  managedPayments: true,
  mode: "test",
};

let counter = 0;

export function subscriptionFixture(overrides: Partial<SubscriptionLike> = {}): SubscriptionLike {
  return {
    id: "sub_1",
    customer: "cus_1",
    status: "trialing",
    trial_end: Math.floor(Date.parse("2026-10-20T10:00:00Z") / 1000),
    cancel_at_period_end: false,
    metadata: { user_id: "user-1" },
    items: {
      data: [
        {
          current_period_end: Math.floor(Date.parse("2026-10-20T10:00:00Z") / 1000),
          // The Founder price (TEST_CONFIG.priceId), as every subscription before tiers.
          price: { id: "price_abc123", unit_amount: 6900 },
        },
      ],
    },
    ...overrides,
  };
}

export function subscriptionEvent(
  type: "created" | "updated" | "deleted",
  sub: SubscriptionLike,
  createdAt = "2026-10-13T10:00:00Z",
): Stripe.Event {
  return {
    id: `evt_${++counter}`,
    type: `customer.subscription.${type}`,
    created: Math.floor(Date.parse(createdAt) / 1000),
    data: { object: sub },
  } as unknown as Stripe.Event;
}

export function checkoutCompletedEvent(
  overrides: Record<string, unknown> = {},
  createdAt = "2026-10-13T10:00:00Z",
): Stripe.Event {
  return {
    id: `evt_${++counter}`,
    type: "checkout.session.completed",
    created: Math.floor(Date.parse(createdAt) / 1000),
    data: {
      object: {
        mode: "subscription",
        client_reference_id: "user-1",
        customer: "cus_1",
        subscription: "sub_1",
        ...overrides,
      },
    },
  } as unknown as Stripe.Event;
}

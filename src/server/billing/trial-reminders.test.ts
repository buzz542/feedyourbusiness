import { beforeEach, describe, expect, it } from "vitest";
import { FakeProfileStore, FakeStripe, TEST_CONFIG, subscriptionFixture } from "./fakes";
import { handleStripeEvent } from "./events";
import { subscriptionEvent } from "./fakes";
import { REMINDER_CRON_PERIOD_HOURS, REMINDER_HOURS_BEFORE_CHARGE, TRIAL_DAYS } from "./constants";
import {
  reminderWindowHours,
  runTrialReminders,
  selectDueReminders,
  type Mailer,
} from "./trial-reminders";

const HOUR = 3_600_000;
const MINUTE = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

class FakeMailer implements Mailer {
  sent: Array<{ to: string; subject: string; text: string; html: string; at: Date }> = [];
  failNext = 0;
  hang = false;
  constructor(private clock: () => Date) {}
  async send(message: { to: string; subject: string; text: string; html: string }) {
    if (this.hang) return new Promise<void>(() => {});
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error("smtp down");
    }
    this.sent.push({ ...message, at: this.clock() });
  }
}

describe("reminderWindowHours", () => {
  it("covers two cron periods plus slack beyond the 48 hours, so one missed run still leaves 48", () => {
    expect(reminderWindowHours(24)).toBe(98);
    expect(reminderWindowHours(1)).toBe(52);
  });

  it("defaults to the cron period vercel.json deploys", () => {
    expect(reminderWindowHours()).toBe(reminderWindowHours(REMINDER_CRON_PERIOD_HOURS));
  });

  it("fits inside the trial on the hourly schedule, so the first run after sign-up is never already inside the window", () => {
    expect(TRIAL_DAYS * 24).toBeGreaterThanOrEqual(reminderWindowHours(1) + 1 + 1);
  });

  it("does not fit a 3-day trial on the daily schedule: that is why live billing needs the hourly one", () => {
    // 98 hours of window against a 72 hour trial: the reminder is due at the first run, which can
    // be a day after sign-up, with less than 48 hours left. loadBillingConfig refuses live mode on
    // the daily schedule for this reason (src/server/billing/config.test.ts).
    expect(TRIAL_DAYS * 24).toBeLessThan(reminderWindowHours(24));
  });
});

describe("selectDueReminders", () => {
  const now = new Date("2026-10-18T10:00:00Z");
  const trialing = (hoursLeft: number, cancelAtPeriodEnd = false) => ({
    id: `u-${hoursLeft}`,
    trialEnd: new Date(now.getTime() + hoursLeft * HOUR),
    cancelAtPeriodEnd,
    subscriptionId: null,
  });

  it("is due once the charge is within the window", () => {
    const due = selectDueReminders(
      [trialing(72), trialing(48.5), trialing(48), trialing(47), trialing(1)],
      now,
      48,
    );
    expect(due.map((p) => p.id)).toEqual(["u-48", "u-47", "u-1"]);
  });

  it("is never due after the trial has ended, or at the exact moment it ends", () => {
    expect(selectDueReminders([trialing(0), trialing(-1)], now)).toEqual([]);
  });

  it("skips someone who has already canceled, because they will not be charged", () => {
    expect(selectDueReminders([trialing(24, true)], now)).toEqual([]);
  });
});

/** One trial, start to finish, under a given cron cadence. Returns when the reminder went out. */
async function simulate(args: {
  start: number;
  ticks: (from: number, to: number) => number[];
  windowHours?: number;
  failFirstSends?: number;
}) {
  const store = new FakeProfileStore();
  store.addUser("user-1");
  const stripe = new FakeStripe();
  let clock = new Date(args.start);
  const mailer = new FakeMailer(() => clock);
  mailer.failNext = args.failFirstSends ?? 0;
  const chargeAt = Math.floor((args.start + TRIAL_DAYS * 24 * HOUR) / 1000) * 1000;
  await handleStripeEvent(
    subscriptionEvent(
      "created",
      subscriptionFixture({ trial_end: chargeAt / 1000 }),
      iso(args.start),
    ),
    { store, stripe },
  );
  for (const at of args.ticks(args.start, chargeAt + 2 * 24 * HOUR)) {
    clock = new Date(at);
    await runTrialReminders({
      store,
      stripe,
      config: TEST_CONFIG,
      mailer,
      getEmail: async () => "maker@example.test",
      now: clock,
      ...(args.windowHours === undefined ? {} : { windowHours: args.windowHours }),
    });
  }
  return { notices: mailer.sent.map((m) => (chargeAt - m.at.getTime()) / HOUR) };
}

const firstDay = Date.parse("2026-10-13T00:00:00Z");
/** Trial starts spread across a whole day, every 20 minutes. */
const STARTS = Array.from({ length: 72 }, (_, i) => firstDay + i * 20 * MINUTE);

const dailyTicks =
  (jitter: number[]) =>
  (from: number, to: number): number[] => {
    const out: number[] = [];
    for (let day = 0; firstDay + day * 24 * HOUR <= to; day++) {
      const at =
        firstDay + day * 24 * HOUR + 7 * HOUR + (jitter[day % jitter.length] ?? 0) * MINUTE;
      if (at >= from && at <= to) out.push(at);
    }
    return out;
  };

/** Vercel Pro runs on the hour, which does not line up with the minute a trial started. */
const hourlyTicks = (from: number, to: number): number[] => {
  const out: number[] = [];
  for (let at = Math.ceil(from / HOUR) * HOUR; at <= to; at += HOUR) out.push(at);
  return out;
};

describe("trial reminder on the daily Hobby schedule (test mode only)", () => {
  const window = reminderWindowHours(24);

  it("still sends exactly one reminder before the first charge", async () => {
    for (const start of STARTS) {
      const { notices } = await simulate({
        start,
        ticks: dailyTicks([0, 59]),
        windowHours: window,
      });
      expect(notices, `trial starting ${iso(start)}`).toHaveLength(1);
      expect(notices[0]).toBeGreaterThan(0);
    }
  });

  it("cannot promise 48 hours with a 3-day trial, so real customers need the hourly schedule", async () => {
    let shortest = Infinity;
    for (const start of STARTS) {
      const { notices } = await simulate({
        start,
        ticks: dailyTicks([0, 59]),
        windowHours: window,
      });
      for (const n of notices) shortest = Math.min(shortest, n);
    }
    expect(shortest).toBeLessThan(REMINDER_HOURS_BEFORE_CHARGE);
  });
});

describe("trial reminder on the hourly Pro schedule", () => {
  const window = reminderWindowHours(1);

  it("sends exactly one reminder, at least 48 hours ahead, for trials starting at any minute", async () => {
    for (const start of STARTS) {
      const { notices } = await simulate({ start, ticks: hourlyTicks, windowHours: window });
      expect(notices).toHaveLength(1);
      expect(notices[0]).toBeGreaterThanOrEqual(48);
      expect(notices[0]).toBeLessThanOrEqual(window);
    }
  });

  it("still gives 48 hours when the first due run fails", async () => {
    for (const start of STARTS) {
      const { notices } = await simulate({
        start,
        ticks: hourlyTicks,
        windowHours: window,
        failFirstSends: 1,
      });
      expect(notices).toHaveLength(1);
      expect(notices[0]).toBeGreaterThanOrEqual(48);
    }
  });
});

describe("trial reminder on the schedule vercel.json deploys (default window)", () => {
  it.runIf((REMINDER_CRON_PERIOD_HOURS as number) === 1)(
    "gives at least 48 hours, including when the first due run fails",
    async () => {
      for (const start of STARTS) {
        for (const failFirstSends of [0, 1]) {
          const { notices } = await simulate({ start, ticks: hourlyTicks, failFirstSends });
          expect(notices).toHaveLength(1);
          expect(notices[0]).toBeGreaterThanOrEqual(REMINDER_HOURS_BEFORE_CHARGE);
        }
      }
    },
  );

  it.runIf((REMINDER_CRON_PERIOD_HOURS as number) === 24)(
    "is the daily schedule, so live billing is refused until it is hourly",
    () => {
      expect(REMINDER_CRON_PERIOD_HOURS).toBe(24);
    },
  );
});

describe("trial reminder, time travel on the hourly Pro schedule", () => {
  const start = Date.parse("2026-10-13T10:25:00Z");
  const chargeAt = start + 7 * 24 * HOUR;
  const HOURLY_WINDOW = reminderWindowHours(1);
  let store: FakeProfileStore;
  let stripe: FakeStripe;
  let clock: Date;
  let mailer: FakeMailer;

  const tick = (now: Date, extra: Partial<Parameters<typeof runTrialReminders>[0]> = {}) => {
    clock = now;
    return runTrialReminders({
      store,
      stripe,
      config: TEST_CONFIG,
      mailer,
      getEmail: async (id) => (id === "user-1" ? "maker@example.test" : null),
      now,
      windowHours: HOURLY_WINDOW,
      ...extra,
    });
  };

  /** Run the hourly cron, on the hour, from `fromHours` to `hours` after the trial started. */
  const runHourly = async (hours: number, fromHours = 0) => {
    for (const at of hourlyTicks(start + fromHours * HOUR, start + hours * HOUR)) {
      await tick(new Date(at));
    }
  };

  beforeEach(async () => {
    store = new FakeProfileStore();
    store.addUser("user-1");
    stripe = new FakeStripe();
    mailer = new FakeMailer(() => clock);

    // Checkout completes and Stripe starts the trial.
    await handleStripeEvent(
      subscriptionEvent(
        "created",
        subscriptionFixture({ trial_end: Math.floor(chargeAt / 1000) }),
        iso(start),
      ),
      { store, stripe },
    );
  });

  it("sends exactly one reminder, 51 to 52 hours before the first charge", async () => {
    await runHourly(9 * 24);

    expect(mailer.sent).toHaveLength(1);
    const hoursBeforeCharge = (chargeAt - mailer.sent[0]!.at.getTime()) / HOUR;
    expect(hoursBeforeCharge).toBeGreaterThan(51);
    expect(hoursBeforeCharge).toBeLessThanOrEqual(52);
  });

  it("sends nothing while the charge is further away than the window", async () => {
    await runHourly(7 * 24 - HOURLY_WINDOW - 1);
    expect(mailer.sent).toEqual([]);
  });

  it("the email states the exact charge, the date, the renewal period and how to cancel", async () => {
    await runHourly(9 * 24);
    const { to, subject, text, html } = mailer.sent[0]!;

    expect(to).toBe("maker@example.test");
    expect(subject).toBe("Your FeedYourBusiness trial ends soon");
    expect(text).toContain("$69.00");
    expect(text).toContain("October 20, 2026");
    expect(text).toContain("every month until you cancel");
    expect(text).toContain("two clicks in Settings");
    expect(text).toContain("https://app.example.test/app/settings");
    expect(html).toContain('href="https://app.example.test/app/settings"');
  });

  it("does not remind someone who canceled before the window", async () => {
    await runHourly(3 * 24);
    await handleStripeEvent(
      subscriptionEvent(
        "updated",
        subscriptionFixture({
          cancel_at_period_end: true,
          trial_end: Math.floor(chargeAt / 1000),
        }),
        iso(start + 3 * 24 * HOUR),
      ),
      { store, stripe },
    );
    await runHourly(9 * 24, 3 * 24 + 1);

    expect(mailer.sent).toEqual([]);
  });

  it("retries on the next run when the email provider is down, and still sends only one, 48 hours ahead", async () => {
    mailer.failNext = 2;
    await runHourly(9 * 24);

    expect(mailer.sent).toHaveLength(1);
    expect((chargeAt - mailer.sent[0]!.at.getTime()) / HOUR).toBeGreaterThanOrEqual(48);
  });

  it("reports failures so the cron route can answer non-2xx", async () => {
    mailer.failNext = 1;
    const first = await tick(new Date(start + 5 * 24 * HOUR));
    expect(first).toEqual({ due: 1, sent: 0, failed: 1, skipped: 0, deferred: 0 });

    const second = await tick(new Date(start + 5 * 24 * HOUR + HOUR));
    expect(second).toEqual({ due: 1, sent: 1, failed: 0, skipped: 0, deferred: 0 });
  });

  it("gives up on a send that hangs and releases the claim for the next run", async () => {
    mailer.hang = true;
    const result = await tick(new Date(start + 5 * 24 * HOUR), { sendTimeoutMs: 20 });

    expect(result.failed).toBe(1);
    expect(store.row("user-1").trialReminderSentAt).toBeNull();
  });

  it("stops claiming once the time budget is spent, leaving the rest for the next run", async () => {
    const result = await tick(new Date(start + 5 * 24 * HOUR), {
      budgetMs: 1000,
      elapsedMs: () => 5000,
    });

    expect(result).toEqual({ due: 1, sent: 0, failed: 0, skipped: 0, deferred: 1 });
    expect(store.row("user-1").trialReminderSentAt).toBeNull();
    expect(mailer.sent).toEqual([]);
  });

  it("sends a fresh reminder if support extends the trial", async () => {
    await runHourly(5 * 24 + 2);
    expect(mailer.sent).toHaveLength(1);

    const newEnd = Math.floor((start + 14 * 24 * HOUR) / 1000);
    await handleStripeEvent(
      subscriptionEvent(
        "updated",
        subscriptionFixture({ trial_end: newEnd }),
        iso(start + 5 * 24 * HOUR + 3 * HOUR),
      ),
      { store, stripe },
    );
    await runHourly(16 * 24, 5 * 24 + 3);

    expect(mailer.sent).toHaveLength(2);
  });

  it("two overlapping runs cannot both send", async () => {
    const now = new Date(start + 5 * 24 * HOUR);
    const [a, b] = await Promise.all([tick(now), tick(now)]);

    expect(mailer.sent).toHaveLength(1);
    expect(a.sent + b.sent).toBe(1);
    expect(a.skipped + b.skipped).toBe(1);
  });

  it("does not send a reminder without the real price", async () => {
    stripe.price = { ...stripe.price, unitAmount: null };
    const result = await tick(new Date(start + 5 * 24 * HOUR));

    expect(result.failed).toBe(1);
    expect(mailer.sent).toEqual([]);
  });

  it("with a tax-exclusive price, the email states Stripe's invoice preview total (10.5)", async () => {
    stripe.price = { ...stripe.price, taxBehavior: "exclusive" };
    const subscriptionId = store.row("user-1").stripe_subscription_id!;
    stripe.previews.set(subscriptionId, { total: 3480, currency: "usd" });
    await runHourly(9 * 24);

    expect(stripe.previewCalls).toContain(subscriptionId);
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]!.text).toContain("$34.80");
    expect(mailer.sent[0]!.text).not.toContain("$69.00");
    expect(mailer.sent[0]!.text).toContain("tax included");
  });

  it("with a tax-inclusive price, the price is the full amount and no preview is needed", async () => {
    await runHourly(9 * 24);
    expect(stripe.previewCalls).toEqual([]);
    expect(mailer.sent[0]!.text).toContain("$69.00");
  });

  it("never sends a reminder without the full amount: no preview, no email, retried next run", async () => {
    stripe.price = { ...stripe.price, taxBehavior: "exclusive" };
    const result = await tick(new Date(chargeAt - 51.5 * HOUR));

    expect(result.failed).toBe(1);
    expect(mailer.sent).toEqual([]);
    expect(store.row("user-1").trialReminderSentAt).toBeNull();
  });

  it("releases the claim when the user has no email address, so it can be retried", async () => {
    store.addUser("user-2", {
      subscription_status: "trialing",
      trial_end: iso(start + 6 * 24 * HOUR),
    });
    const result = await tick(new Date(start + 5 * 24 * HOUR));

    expect(result.failed).toBe(1);
    expect(store.row("user-2").trialReminderSentAt).toBeNull();
  });

  it("does nothing, and calls nobody, when nobody is due", async () => {
    const result = await tick(new Date(start + 24 * HOUR));
    expect(result).toEqual({ due: 0, sent: 0, failed: 0, skipped: 0, deferred: 0 });
  });
});

describe("the reminder states the subscriber's own tier price (10 Dec 2026)", () => {
  it("tells a Starter trial $29 and a Founder trial $69", async () => {
    const store = new FakeProfileStore();
    store.addUser("starter-1");
    store.addUser("founder-1");
    const stripe = new FakeStripe();
    stripe.prices.set("price_s1", { ...stripe.price, unitAmount: 2900 });
    const config = { ...TEST_CONFIG, priceIds: { founder: "price_abc123", starter: "price_s1" } };
    const now = new Date("2026-10-18T10:00:00Z");
    const trialEnd = new Date(now.getTime() + 47 * HOUR).toISOString();
    await store.applyBillingPatch(
      "starter-1",
      { plan: "starter", subscription_status: "trialing", trial_end: trialEnd },
      now,
    );
    await store.applyBillingPatch(
      "founder-1",
      { plan: "pro", subscription_status: "trialing", trial_end: trialEnd },
      now,
    );
    const mailer = new FakeMailer(() => now);
    const emails: Record<string, string> = {
      "starter-1": "s@example.test",
      "founder-1": "f@example.test",
    };
    await runTrialReminders({
      store,
      stripe,
      config,
      mailer,
      getEmail: async (id) => emails[id] ?? null,
      now,
    });
    const text = (to: string) => mailer.sent.find((m) => m.to === to)!.text;
    expect(text("s@example.test")).toContain("$29.00");
    expect(text("s@example.test")).not.toContain("$69.00");
    expect(text("f@example.test")).toContain("$69.00");
  });
});

describe("a tier whose price is not configured (10 Dec 2026)", () => {
  it("sends no reminder rather than another tier's amount, and keeps it for the next run", async () => {
    const store = new FakeProfileStore();
    store.addUser("starter-1");
    const stripe = new FakeStripe();
    const now = new Date("2026-10-18T10:00:00Z");
    await store.applyBillingPatch(
      "starter-1",
      {
        plan: "starter",
        subscription_status: "trialing",
        trial_end: new Date(now.getTime() + 47 * HOUR).toISOString(),
      },
      now,
    );
    const mailer = new FakeMailer(() => now);
    const result = await runTrialReminders({
      store,
      stripe,
      config: TEST_CONFIG,
      mailer,
      getEmail: async () => "s@example.test",
      now,
    });
    expect(mailer.sent).toEqual([]);
    expect(result.failed).toBe(1);
    expect(store.rows.get("starter-1")!.trialReminderSentAt).toBeNull();
  });
});

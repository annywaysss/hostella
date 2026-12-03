import crypto from "node:crypto";
import { describe, it, expect, vi, afterEach } from "vitest";
import { api, makeUser, makeFee } from "./helpers.js";
import Fee from "../src/models/Fee.js";

const SECRET = "whsec_test"; // matches vitest.config.js
const sign = (raw) => crypto.createHmac("sha256", SECRET).update(raw).digest("hex");

function webhook(payload, { signature, eventId } = {}) {
  const raw = JSON.stringify(payload);
  const req = api()
    .post("/api/payments/webhook")
    .set("Content-Type", "application/json")
    .set("X-Razorpay-Signature", signature ?? sign(raw));
  if (eventId) req.set("X-Razorpay-Event-Id", eventId);
  return req.send(raw);
}

const captured = (orderId, amountPaise, paymentId = "pay_1") => ({
  event: "payment.captured",
  payload: { payment: { entity: { id: paymentId, order_id: orderId, amount: amountPaise } } },
});

afterEach(() => vi.unstubAllGlobals());

describe("Razorpay order creation", () => {
  it("creates an order from the DB amount and stores the order id", async () => {
    const s = await makeUser("student");
    const fee = await makeFee(s.user, { amount: 6500 });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "order_ABC", amount: 650000, currency: "INR" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await api().post("/api/payments/orders").set(s.auth).send({ feeId: fee.id });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ orderId: "order_ABC", amount: 650000, keyId: "rzp_test_abc" });

    // amount sent to Razorpay is in paise and came from our DB
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent.amount).toBe(650000);
    expect((await Fee.findById(fee.id)).razorpayOrderId).toBe("order_ABC");
  });

  it("won't create orders for someone else's or an already paid fee", async () => {
    const a = await makeUser("student");
    const b = await makeUser("student");
    const feeA = await makeFee(a.user);
    expect((await api().post("/api/payments/orders").set(b.auth).send({ feeId: feeA.id })).status).toBe(404);

    const paid = await makeFee(a.user, { month: "2026-11", status: "paid" });
    expect((await api().post("/api/payments/orders").set(a.auth).send({ feeId: paid.id })).status).toBe(409);
  });

  it("surfaces Razorpay failures as a server error, not a crash", async () => {
    const s = await makeUser("student");
    const fee = await makeFee(s.user);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: { description: "bad" } }) }));
    const res = await api().post("/api/payments/orders").set(s.auth).send({ feeId: fee.id });
    expect(res.status).toBe(500);
  });
});

describe("Razorpay webhook", () => {
  async function setup() {
    const s = await makeUser("student");
    const fee = await makeFee(s.user, { amount: 6500, razorpayOrderId: "order_ABC" });
    return { s, fee };
  }

  it("marks the fee paid for a correctly signed payment.captured event", async () => {
    const { s, fee } = await setup();
    const res = await webhook(captured("order_ABC", 650000, "pay_XYZ"), { eventId: "evt_1" });
    expect(res.status).toBe(200);

    const updated = await Fee.findById(fee.id);
    expect(updated).toMatchObject({ status: "paid", paymentMethod: "razorpay", razorpayPaymentId: "pay_XYZ" });

    const notes = await api().get("/api/notifications").set(s.auth);
    expect(notes.body.notifications.some((n) => n.type === "fee_paid")).toBe(true);
  });

  it("rejects a bad or missing signature and changes nothing", async () => {
    const { fee } = await setup();
    const bad = await webhook(captured("order_ABC", 650000), { signature: "deadbeef" });
    expect(bad.status).toBe(400);

    const none = await api().post("/api/payments/webhook").set("Content-Type", "application/json").send(JSON.stringify(captured("order_ABC", 650000)));
    expect(none.status).toBe(400);
    expect((await Fee.findById(fee.id)).status).toBe("pending");
  });

  it("rejects a payload that was tampered with after signing", async () => {
    const { fee } = await setup();
    const original = JSON.stringify(captured("order_ABC", 650000));
    const tampered = JSON.stringify(captured("order_ABC", 1)); // different bytes, old signature
    const res = await api()
      .post("/api/payments/webhook")
      .set("Content-Type", "application/json")
      .set("X-Razorpay-Signature", sign(original))
      .send(tampered);
    expect(res.status).toBe(400);
    expect((await Fee.findById(fee.id)).status).toBe("pending");
  });

  it("ignores replays of the same event id", async () => {
    await setup();
    const first = await webhook(captured("order_ABC", 650000), { eventId: "evt_dup" });
    const second = await webhook(captured("order_ABC", 650000), { eventId: "evt_dup" });
    expect(first.body.duplicate).toBeUndefined();
    expect(second.body.duplicate).toBe(true);
  });

  it("is safe if two different events arrive for the same order (pays once)", async () => {
    const { s } = await setup();
    await webhook(captured("order_ABC", 650000), { eventId: "evt_a" });
    await webhook({ event: "order.paid", payload: { payment: { entity: { id: "pay_2", order_id: "order_ABC", amount: 650000 } } } }, { eventId: "evt_b" });

    const notes = await api().get("/api/notifications").set(s.auth);
    expect(notes.body.notifications.filter((n) => n.type === "fee_paid")).toHaveLength(1);
  });

  it("does not pay when the amount doesn't match what we billed", async () => {
    const { fee } = await setup();
    const res = await webhook(captured("order_ABC", 100), { eventId: "evt_amt" });
    expect(res.status).toBe(200);
    expect(res.body.ignored).toBe(true);
    expect((await Fee.findById(fee.id)).status).toBe("pending");
  });

  it("acknowledges unknown orders without paying anything", async () => {
    const { fee } = await setup();
    const res = await webhook(captured("order_UNKNOWN", 650000));
    expect(res.status).toBe(200);
    expect(res.body.ignored).toBe(true);
    expect((await Fee.findById(fee.id)).status).toBe("pending");
  });
});

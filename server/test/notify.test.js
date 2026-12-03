import { describe, it, expect, vi, beforeEach } from "vitest";

// Pretend both channels are configured, and capture what would be sent
vi.mock("../src/services/channels.js", async (orig) => ({
  ...(await orig()),
  emailEnabled: vi.fn(() => true),
  smsEnabled: vi.fn(() => true),
  sendEmail: vi.fn().mockResolvedValue(undefined),
  sendSms: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../src/jobs/queue.js", async (orig) => ({
  ...(await orig()),
  enqueueDelivery: vi.fn().mockResolvedValue(undefined),
}));

const channels = await import("../src/services/channels.js");
const queue = await import("../src/jobs/queue.js");
const { notifyUser, listNotifications, sendSmsTo } = await import("../src/services/notify.js");
const { deliverNotification, sendRawSms } = await import("../src/jobs/handlers.js");
const { makeUser } = await import("./helpers.js");

beforeEach(() => {
  vi.clearAllMocks();
  channels.emailEnabled.mockReturnValue(true);
  channels.smsEnabled.mockReturnValue(true);
  queue.enqueueDelivery.mockResolvedValue(undefined);
});

const calls = () => queue.enqueueDelivery.mock.calls.map(([name, data]) => ({ name, channel: data.channel }));

describe("notifyUser channel routing", () => {
  it("always stores the in-app notification", async () => {
    const { user } = await makeUser("student");
    await notifyUser(user._id, { type: "mess_menu", title: "Menu", message: "Dal" });
    expect(await listNotifications(user.id)).toHaveLength(1);
  });

  it("sends urgent types by email AND sms", async () => {
    const { user } = await makeUser("student");
    await notifyUser(user._id, { type: "fee_reminder", title: "Fee due", message: "Pay" });
    expect(calls()).toEqual([
      { name: "deliver-notification", channel: "email" },
      { name: "deliver-notification", channel: "sms" },
    ]);
  });

  it("keeps low-value types in-app only", async () => {
    const { user } = await makeUser("student");
    await notifyUser(user._id, { type: "mess_menu", title: "Menu", message: "Dal" });
    await notifyUser(user._id, { type: "outpass_request", title: "x", message: "y" });
    expect(queue.enqueueDelivery).not.toHaveBeenCalled();
  });

  it("skips channels that are not configured", async () => {
    channels.smsEnabled.mockReturnValue(false);
    const { user } = await makeUser("student");
    await notifyUser(user._id, { type: "fee_reminder", title: "Fee due", message: "Pay" });
    expect(calls()).toEqual([{ name: "deliver-notification", channel: "email" }]);
  });

  it("never fails the caller if the queue is down", async () => {
    queue.enqueueDelivery.mockRejectedValue(new Error("redis down"));
    const { user } = await makeUser("student");
    await expect(notifyUser(user._id, { type: "fee_reminder", title: "t", message: "m" })).resolves.toBeTruthy();
    expect(await listNotifications(user.id)).toHaveLength(1);
  });

  it("queues raw SMS (visitor codes) only when SMS is configured", async () => {
    expect(await sendSmsTo("9811111111", "code 123456")).toBe(true);
    expect(queue.enqueueDelivery).toHaveBeenCalledWith("send-sms", { to: "9811111111", text: "code 123456" });

    channels.smsEnabled.mockReturnValue(false);
    expect(await sendSmsTo("9811111111", "code")).toBe(false);
  });
});

describe("deliverNotification (the worker side)", () => {
  const job = (user, channel) => ({ channel, userId: user.id, title: "Fee due", message: "Pay by the 10th" });

  it("emails users who allow email", async () => {
    const { user } = await makeUser("student");
    expect(await deliverNotification(job(user, "email"))).toEqual({ sent: "email" });
    expect(channels.sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: user.email, subject: "Fee due", text: expect.stringContaining("Pay by the 10th") })
    );
  });

  it("respects opt-outs: SMS is off by default, email can be turned off", async () => {
    const { user } = await makeUser("student");
    expect(await deliverNotification(job(user, "sms"))).toEqual({ skipped: "sms off" });
    expect(channels.sendSms).not.toHaveBeenCalled();

    const { user: quiet } = await makeUser("student", { prefs: { email: false, sms: false } });
    expect(await deliverNotification(job(quiet, "email"))).toEqual({ skipped: "email off" });
  });

  it("texts users who opted in to SMS", async () => {
    const { user } = await makeUser("student", { prefs: { email: true, sms: true } });
    expect(await deliverNotification(job(user, "sms"))).toEqual({ sent: "sms" });
    expect(channels.sendSms).toHaveBeenCalledWith({ to: "9876543210", text: "Fee due: Pay by the 10th" });
  });

  it("throws on provider errors so BullMQ retries", async () => {
    const { user } = await makeUser("student");
    channels.sendEmail.mockRejectedValueOnce(new Error("SMTP down"));
    await expect(deliverNotification(job(user, "email"))).rejects.toThrow("SMTP down");
  });

  it("sendRawSms delegates to the provider", async () => {
    await sendRawSms({ to: "9811111111", text: "hi" });
    expect(channels.sendSms).toHaveBeenCalledWith({ to: "9811111111", text: "hi" });
  });
});

describe("phone normalisation", () => {
  it("adds the default country code and cleans formatting", async () => {
    const { normalizePhone } = await vi.importActual("../src/services/channels.js");
    expect(normalizePhone("98765 43210")).toBe("+919876543210");
    expect(normalizePhone("09876543210")).toBe("+919876543210");
    expect(normalizePhone("+1 (415) 555-0100")).toBe("+14155550100");
    expect(normalizePhone("")).toBeNull();
  });
});

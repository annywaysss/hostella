import { describe, it, expect } from "vitest";
import { api, makeUser, makeFee } from "./helpers.js";
import Fee from "../src/models/Fee.js";
import { generateMonthlyFees, sendFeeReminders } from "../src/jobs/handlers.js";

describe("fees", () => {
  it("generates one fee per student and is idempotent", async () => {
    await makeUser("student");
    await makeUser("student");
    await makeUser("warden");

    expect(await generateMonthlyFees({ month: "2027-01" })).toEqual({ month: "2027-01", created: 2 });
    expect(await generateMonthlyFees({ month: "2027-01" })).toEqual({ month: "2027-01", created: 0 });
    expect(await Fee.countDocuments()).toBe(2);
  });

  it("students see only their own fees", async () => {
    const a = await makeUser("student");
    const b = await makeUser("student");
    await makeFee(a.user);
    await makeFee(b.user);
    const res = await api().get("/api/fees").set(a.auth);
    expect(res.body.fees).toHaveLength(1);
  });

  it("warden marks a fee paid (cash) once; student is notified", async () => {
    const warden = await makeUser("warden");
    const s = await makeUser("student");
    const fee = await makeFee(s.user);

    expect((await api().patch(`/api/fees/${fee.id}/pay`).set(s.auth)).status).toBe(403);
    const res = await api().patch(`/api/fees/${fee.id}/pay`).set(warden.auth);
    expect(res.body.fee).toMatchObject({ status: "paid", paymentMethod: "cash" });
    expect((await api().patch(`/api/fees/${fee.id}/pay`).set(warden.auth)).status).toBe(409);

    const notes = await api().get("/api/notifications").set(s.auth);
    expect(notes.body.notifications.some((n) => n.type === "fee_paid")).toBe(true);
  });

  it("reminder job marks past-due fees overdue and nudges at most once a day", async () => {
    const s = await makeUser("student");
    const fee = await makeFee(s.user, { dueDate: new Date(Date.now() - 2 * 86400e3) });

    expect(await sendFeeReminders()).toEqual({ reminded: 1 });
    expect((await Fee.findById(fee.id)).status).toBe("overdue");
    expect(await sendFeeReminders()).toEqual({ reminded: 0 });
  });

  it("does not remind about paid fees", async () => {
    const s = await makeUser("student");
    await makeFee(s.user, { dueDate: new Date(Date.now() - 86400e3), status: "paid" });
    expect(await sendFeeReminders()).toEqual({ reminded: 0 });
  });
});

import bcrypt from "bcryptjs";
import request from "supertest";
import { app } from "../src/app.js";
import User from "../src/models/User.js";
import Room from "../src/models/Room.js";
import Fee from "../src/models/Fee.js";
import { signToken } from "../src/middleware/auth.js";

export const api = () => request(app);

let counter = 0;

/** Create a user straight in the DB and return it with a ready-to-use auth header. */
export async function makeUser(role = "student", overrides = {}) {
  counter += 1;
  const user = await User.create({
    name: `${role} ${counter}`,
    email: `${role}${counter}-${Date.now()}@test.dev`,
    passwordHash: await bcrypt.hash("password123", 4),
    role,
    rollNo: `R${counter}`,
    phone: "9876543210",
    ...overrides,
  });
  return { user, auth: { Authorization: `Bearer ${signToken(user)}` } };
}

export const makeRoom = (overrides = {}) =>
  Room.create({ number: `T${++counter}`, floor: 1, capacity: 2, ...overrides });

export function makeFee(student, overrides = {}) {
  return Fee.create({
    student: student._id,
    month: "2026-12",
    amount: 6500,
    dueDate: new Date(Date.now() + 5 * 86400e3),
    ...overrides,
  });
}

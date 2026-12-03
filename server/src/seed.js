// Creates demo data: 1 warden, 1 admin, 8 students, 10 rooms and a few complaints/fees.
// Run with: npm run seed   (wipes the hostel database first!)
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { env } from "./config/env.js";
import { connectDB } from "./config/db.js";
import { redis } from "./config/redis.js";
import User from "./models/User.js";
import Room from "./models/Room.js";
import Complaint from "./models/Complaint.js";
import { generateMonthlyFees } from "./jobs/handlers.js";
import { classifyComplaint } from "./services/ai.js";
import { invalidate } from "./services/cache.js";
import MessMenu from "./models/MessMenu.js";
import Event from "./models/Event.js";
import { istDate, addDays } from "./utils/time.js";

const PASSWORD = "password123";

async function main() {
  await connectDB();
  console.log(`Seeding ${env.mongoUri} ...`);
  await mongoose.connection.dropDatabase();
  // Only clear this app's keys, never the whole Redis database
  for (const prefix of ["rooms:", "dashboard:", "ai:", "notif:", "revoked:", "rl:", "digest:", "mess:", "visitor:", "rzp:"]) {
    await invalidate(prefix);
  }

  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  await User.create([
    { name: "Warden Sharma", email: "warden@hostel.test", role: "warden", passwordHash },
    { name: "Admin Verma", email: "admin@hostel.test", role: "admin", passwordHash },
  ]);

  const students = await User.create(
    Array.from({ length: 8 }, (_, i) => ({
      name: ["Aarav", "Diya", "Rohan", "Sneha", "Kabir", "Isha", "Vihaan", "Meera"][i] + " Kumar",
      email: `student${i + 1}@hostel.test`,
      rollNo: `24CS${String(i + 1).padStart(2, "0")}`,
      phone: `98000000${String(i).padStart(2, "0")}`,
      role: "student",
      passwordHash,
    }))
  );

  const rooms = await Room.create(
    Array.from({ length: 10 }, (_, i) => ({
      number: `${Math.floor(i / 5) + 1}${String((i % 5) + 1).padStart(2, "0")}`,
      floor: Math.floor(i / 5) + 1,
      capacity: 2,
      type: "double",
    }))
  );

  // Put the first 4 students into the first 2 rooms
  for (let i = 0; i < 4; i++) {
    const room = rooms[Math.floor(i / 2)];
    room.occupants.push(students[i]._id);
    students[i].room = room._id;
    await Promise.all([room.save(), students[i].save()]);
  }

  const samples = [
    ["Water leaking from bathroom ceiling", "Water is dripping all over the floor"],
    ["WiFi not working on 2nd floor", "No internet since last night"],
    ["Fan making sparks", "Sparks coming out of the ceiling fan switch"],
    ["Mess food quality", "Dal was cold at dinner"],
  ];
  for (let i = 0; i < samples.length; i++) {
    const [title, description] = samples[i];
    const t = await classifyComplaint(title, description);
    await Complaint.create({
      student: students[i]._id,
      title,
      description,
      category: t.category,
      priority: t.priority,
      aiSummary: t.summary,
      classifiedBy: t.classifiedBy,
    });
  }

  // A week of mess menus starting today
  const dishes = [
    { breakfast: ["Poha", "Tea"], lunch: ["Dal", "Rice", "Roti", "Aloo gobi"], snacks: ["Samosa", "Chai"], dinner: ["Rajma", "Jeera rice", "Roti"] },
    { breakfast: ["Idli", "Sambar"], lunch: ["Chole", "Rice", "Roti"], snacks: ["Biscuits", "Tea"], dinner: ["Paneer curry", "Roti", "Kheer"] },
    { breakfast: ["Aloo paratha", "Curd"], lunch: ["Kadhi", "Rice", "Roti"], snacks: ["Pakora", "Chai"], dinner: ["Mixed veg", "Dal tadka", "Roti"] },
  ];
  for (let i = 0; i < 7; i++) {
    await MessMenu.create({ date: addDays(istDate(), i), ...dishes[i % dishes.length] });
  }

  // Events: two coming up and a few from the past (upload photos to the past ones from the Events screen)
  const warden = await User.findOne({ role: "warden" });
  const at = (days, hour) => new Date(new Date(`${addDays(istDate(), days)}T${String(hour).padStart(2, "0")}:00:00+05:30`));
  await Event.create([
    { title: "Freshers' Welcome Party", kind: "party", location: "Terrace", description: "Music, games and snacks to welcome the new batch.", startsAt: at(5, 19), createdBy: warden._id, capacity: 60 },
    { title: "Movie Night", kind: "movie", location: "Common room", description: "Bring a blanket. Popcorn on us.", startsAt: at(9, 20), createdBy: warden._id },
    { title: "Diwali Celebration", kind: "festival", location: "Courtyard", description: "Rangoli, diyas and dinner together.", startsAt: at(-20, 18), createdBy: warden._id },
    { title: "Inter-floor Cricket Match", kind: "sports", location: "Ground", description: "2nd floor vs 3rd floor.", startsAt: at(-45, 16), createdBy: warden._id },
    { title: "Karaoke Night", kind: "party", location: "Common room", startsAt: at(-70, 20), createdBy: warden._id },
  ]);

  const fees = await generateMonthlyFees();
  console.log(`Created ${fees.created} fee records for ${fees.month}`);

  console.log("\nDone. Demo logins (password for all: " + PASSWORD + "):");
  console.log("  warden@hostel.test   (warden)");
  console.log("  admin@hostel.test    (admin)");
  console.log("  student1@hostel.test ... student8@hostel.test (students)");

  await mongoose.disconnect();
  redis.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

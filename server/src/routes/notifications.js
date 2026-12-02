import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/validate.js";
import { listNotifications, clearNotifications } from "../services/notify.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/",
  asyncHandler(async (req, res) => {
    res.json({ notifications: await listNotifications(req.user.id) });
  })
);

router.delete(
  "/",
  asyncHandler(async (req, res) => {
    await clearNotifications(req.user.id);
    res.json({ ok: true });
  })
);

export default router;

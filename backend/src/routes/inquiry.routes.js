import { Router } from "express";
import rateLimit from "express-rate-limit";
import { createInquiry, exportInquiriesCsv } from "../controllers/inquiry.controller.js";

const router = Router();

const createInquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: "Too many inquiries submitted from this address. Please wait a few minutes and try again.",
  },
});

const exportLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    ok: false,
    error: "Too many export requests. Please try again shortly.",
  },
});

router.post("/", createInquiryLimiter, createInquiry);
router.get("/export.csv", exportLimiter, exportInquiriesCsv);

export default router;

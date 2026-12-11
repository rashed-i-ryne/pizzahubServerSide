import "dotenv/config";
import express from "express";
import cors from "cors";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./src/config/auth.js";
import { connectDB } from "./src/config/db.js";
import { verifyToken, verifyRole } from "./src/middlewares/authMiddleware.js";
import {
  createVendorCheckoutSession,
  handleStripeWebhook,
} from "./src/controllers/stripeController.js";
import apiRoutes from "./src/routes/apiRoutes.js";

const app = express();
const PORT = process.env.PORT || 8000;

// Required behind Render's HTTPS reverse proxy for secure cookies
app.set("trust proxy", 1);

const allowedOrigins = [
  "http://localhost:3000",
  "https://pizzahub-lake.vercel.app",
  process.env.CLIENT_URL?.replace(/\/$/, ""),
].filter(Boolean);

// 1. CORS (must allow credentials for Better Auth cookies)
app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  })
);

// 2. Stripe Webhook MUST receive raw Buffer BEFORE express.json()
app.post(
  "/api/stripe/webhook",
  express.raw({ type: "application/json" }),
  handleStripeWebhook
);

// 3. Better Auth Handler MUST run BEFORE express.json() (works in Express 4 & 5)
const betterAuthHandler = toNodeHandler(auth);
app.use("/api/auth", (req, res) => {
  req.url = req.originalUrl;
  return betterAuthHandler(req, res);
});

// 4. Standard JSON parser for all remaining REST APIs
app.use(express.json());

// 5. Protected Stripe Checkout Session route (Vendor only)
app.post(
  "/api/stripe/create-checkout-session",
  verifyToken,
  verifyRole("vendor"),
  createVendorCheckoutSession
);

// 6. Application REST API routes
app.use("/api", apiRoutes);

// Health check
app.get("/", (req, res) => {
  res.json({ status: "ok", service: "PizzaHub API" });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    message: err.message || "Internal Server Error",
  });
});

await connectDB();
app.listen(PORT, () => {
  console.log(`PizzaHub server running on port ${PORT}`);
});
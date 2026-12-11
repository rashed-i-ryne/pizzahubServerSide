import express from "express";
import { verifyToken, verifyRole } from "../middlewares/authMiddleware.js";
import {
  getPublicMenuItems,
  getMenuItemById,
  createMenuItem,
  getVendorMenuItems,
  updateVendorMenuItem,
  deleteMenuItem,
  getAllMenuItemsAdmin,
  updateMenuItemStatusAdmin,
} from "../controllers/menuController.js";
import {
  createOrder,
  getCustomerOrders,
  cancelCustomerOrder,
  getVendorOrders,
  respondToOrder,
} from "../controllers/orderController.js";
import {
  getMyProfile,
  updateMyProfile,
  getAllUsersAdmin,
  toggleBlockUserAdmin,
  getTransactionsAdmin,
  getDashboardStats,
} from "../controllers/adminUserController.js";

const router = express.Router();

// Public Menu
router.get("/menu", getPublicMenuItems);

// Protected Item Details
router.get("/menu/:id", verifyToken, getMenuItemById);

// Vendor Menu Routes
router.get("/vendor/menu", verifyToken, verifyRole("vendor"), getVendorMenuItems);
router.post("/vendor/menu", verifyToken, verifyRole("vendor"), createMenuItem);
router.patch("/vendor/menu/:id", verifyToken, verifyRole("vendor"), updateVendorMenuItem);
router.delete("/menu/:id", verifyToken, verifyRole("vendor", "admin"), deleteMenuItem);

// Customer Order Routes
router.post("/orders", verifyToken, verifyRole("customer"), createOrder);
router.get("/orders/my", verifyToken, verifyRole("customer"), getCustomerOrders);
router.patch("/orders/:id/cancel", verifyToken, verifyRole("customer"), cancelCustomerOrder);

// Vendor Order Routes
router.get("/vendor/orders", verifyToken, verifyRole("vendor"), getVendorOrders);
router.patch("/vendor/orders/:id/status", verifyToken, verifyRole("vendor"), respondToOrder);

// Profile & Dashboard Stats
router.get("/users/me", verifyToken, getMyProfile);
router.patch("/users/me", verifyToken, updateMyProfile);
router.get("/dashboard/stats", verifyToken, getDashboardStats);

// Admin Routes
router.get("/admin/users", verifyToken, verifyRole("admin"), getAllUsersAdmin);
router.patch("/admin/users/:id/block", verifyToken, verifyRole("admin"), toggleBlockUserAdmin);
router.get("/admin/menu", verifyToken, verifyRole("admin"), getAllMenuItemsAdmin);
router.patch("/admin/menu/:id/status", verifyToken, verifyRole("admin"), updateMenuItemStatusAdmin);
router.get("/admin/transactions", verifyToken, verifyRole("admin"), getTransactionsAdmin);

export default router;
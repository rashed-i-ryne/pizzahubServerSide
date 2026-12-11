import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";

// Authenticated user: Get own full DB profile
export const getMyProfile = async (req, res) => {
  res.json(req.user);
};

// Authenticated user: Update editable profile fields (cannot escalate role/subscription)
export const updateMyProfile = async (req, res) => {
  try {
    const { name, image, businessName } = req.body;
    const updateDoc = {};

    if (name?.trim()) updateDoc.name = name.trim();
    if (image !== undefined) updateDoc.image = image;
    if (req.user.role === "vendor" && businessName !== undefined) {
      updateDoc.businessName = businessName.trim();
    }

    const db = getDB();
    await db
      .collection("user")
      .updateOne({ _id: req.user._id }, { $set: updateDoc });

    const updatedUser = await db.collection("user").findOne({ _id: req.user._id });
    res.json(updatedUser);
  } catch (error) {
    res.status(500).json({ message: "Failed to update profile" });
  }
};

// Admin: Get all registered users with search & role filter
export const getAllUsersAdmin = async (req, res) => {
  try {
    const { search = "", role = "" } = req.query;
    const query = {};

    if (search.trim()) {
      query.$or = [
        { name: { $regex: search.trim(), $options: "i" } },
        { email: { $regex: search.trim(), $options: "i" } },
      ];
    }
    if (role && role !== "all") {
      query.role = role;
    }

    const db = getDB();
    const users = await db
      .collection("user")
      .find(query)
      .sort({ createdAt: -1 })
      .toArray();

    res.json(users);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch users" });
  }
};

// Admin: Block or unblock user
export const toggleBlockUserAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { isBlocked } = req.body;

    if (id === req.user._id.toString()) {
      return res.status(400).json({ message: "Admin cannot block themselves" });
    }

    const db = getDB();
    await db
      .collection("user")
      .updateOne({ _id: new ObjectId(id) }, { $set: { isBlocked: Boolean(isBlocked) } });

    res.json({ message: isBlocked ? "User blocked" : "User unblocked" });
  } catch (error) {
    res.status(500).json({ message: "Failed to update user block status" });
  }
};

// Admin: Read-only transactions list
export const getTransactionsAdmin = async (req, res) => {
  try {
    const db = getDB();
    const transactions = await db
      .collection("transactions")
      .aggregate([
        {
          $lookup: {
            from: "user",
            localField: "vendorId",
            foreignField: "_id",
            as: "vendor",
          },
        },
        { $unwind: { path: "$vendor", preserveNullAndEmptyArrays: true } },
        { $sort: { createdAt: -1 } },
      ])
      .toArray();

    res.json(transactions);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch transactions" });
  }
};

// Role-based Dashboard Overview Stats
export const getDashboardStats = async (req, res) => {
  try {
    const db = getDB();
    const { role, _id, subscriptionPlan } = req.user;

    if (role === "admin") {
      const [
        totalUsers,
        totalVendors,
        totalCustomers,
        totalMenuItems,
        pendingMenuItems,
        totalTransactions,
      ] = await Promise.all([
        db.collection("user").countDocuments(),
        db.collection("user").countDocuments({ role: "vendor" }),
        db.collection("user").countDocuments({ role: "customer" }),
        db.collection("menuItems").countDocuments(),
        db.collection("menuItems").countDocuments({ status: "pending" }),
        db.collection("transactions").countDocuments(),
      ]);

      return res.json({
        totalUsers,
        totalVendors,
        totalCustomers,
        totalMenuItems,
        pendingMenuItems,
        totalTransactions,
      });
    }

    if (role === "vendor") {
      const [totalMenuItems, activeMenuItems, pendingOrders, acceptedOrders, rejectedOrders] =
        await Promise.all([
          db.collection("menuItems").countDocuments({ vendorId: _id }),
          db.collection("menuItems").countDocuments({ vendorId: _id, status: "approved" }),
          db.collection("orders").countDocuments({ vendorId: _id, status: "pending" }),
          db.collection("orders").countDocuments({ vendorId: _id, status: "accepted" }),
          db.collection("orders").countDocuments({ vendorId: _id, status: "rejected" }),
        ]);

      return res.json({
        totalMenuItems,
        activeMenuItems,
        pendingOrders,
        acceptedOrders,
        rejectedOrders,
        subscriptionPlan: subscriptionPlan || "free",
      });
    }

    const [totalOrders, pendingOrders, acceptedOrders, rejectedOrders, cancelledOrders] =
      await Promise.all([
        db.collection("orders").countDocuments({ customerId: _id }),
        db.collection("orders").countDocuments({ customerId: _id, status: "pending" }),
        db.collection("orders").countDocuments({ customerId: _id, status: "accepted" }),
        db.collection("orders").countDocuments({ customerId: _id, status: "rejected" }),
        db.collection("orders").countDocuments({ customerId: _id, status: "cancelled" }),
      ]);

    return res.json({
      totalOrders,
      pendingOrders,
      acceptedOrders,
      rejectedOrders,
      cancelledOrders,
    });
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch dashboard stats" });
  }
};
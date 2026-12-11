import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";

// Public: Search, filter by category/location, sort by price, and prioritize Premium vendors
export const getPublicMenuItems = async (req, res) => {
  try {
    const { search = "", category = "", location = "", sort = "" } = req.query;
    const db = getDB();

    const matchStage = { status: "approved" };
    if (search.trim()) {
      matchStage.itemName = { $regex: search.trim(), $options: "i" };
    }
    if (category && category !== "all") {
      matchStage.category = category;
    }
    if (location.trim()) {
      matchStage.location = { $regex: location.trim(), $options: "i" };
    }

    const sortStage =
      sort === "price_asc"
        ? { price: 1 }
        : sort === "price_desc"
        ? { price: -1 }
        : { "vendor.subscriptionPlan": -1, createdAt: -1 };

    const items = await db
      .collection("menuItems")
      .aggregate([
        { $match: matchStage },
        {
          $lookup: {
            from: "user",
            localField: "vendorId",
            foreignField: "_id",
            as: "vendor",
          },
        },
        { $unwind: "$vendor" },
        {
          $project: {
            itemName: 1,
            category: 1,
            description: 1,
            price: 1,
            location: 1,
            images: 1,
            status: 1,
            createdAt: 1,
            "vendor._id": 1,
            "vendor.name": 1,
            "vendor.businessName": 1,
            "vendor.subscriptionPlan": 1,
          },
        },
        { $sort: sortStage },
      ])
      .toArray();

    res.json(items);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch menu items" });
  }
};

// Protected: Single item details
export const getMenuItemById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid menu item ID" });
    }

    const db = getDB();
    const items = await db
      .collection("menuItems")
      .aggregate([
        { $match: { _id: new ObjectId(id) } },
        {
          $lookup: {
            from: "user",
            localField: "vendorId",
            foreignField: "_id",
            as: "vendor",
          },
        },
        { $unwind: "$vendor" },
        {
          $project: {
            itemName: 1,
            category: 1,
            description: 1,
            price: 1,
            location: 1,
            images: 1,
            status: 1,
            createdAt: 1,
            "vendor._id": 1,
            "vendor.name": 1,
            "vendor.businessName": 1,
            "vendor.subscriptionPlan": 1,
          },
        },
      ])
      .toArray();

    if (!items.length) {
      return res.status(404).json({ message: "Menu item not found" });
    }

    res.json(items[0]);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch menu item details" });
  }
};

// Vendor: Create menu item (Enforces Free plan max 3 active items)
export const createMenuItem = async (req, res) => {
  try {
    const { itemName, category, description, price, location, images } = req.body;
    const vendor = req.user;

    if (!itemName || !category || !description || !price || !location || !images?.length) {
      return res.status(400).json({ message: "All fields including image are required" });
    }

    const db = getDB();
    const activeCount = await db.collection("menuItems").countDocuments({
      vendorId: vendor._id,
      status: { $in: ["pending", "approved"] },
    });

    if (vendor.subscriptionPlan !== "premium" && activeCount >= 3) {
      return res.status(403).json({
        message: "Free plan limit reached (3 items). Upgrade to Premium for unlimited items.",
      });
    }

    const newItem = {
      vendorId: vendor._id,
      itemName: itemName.trim(),
      category,
      description: description.trim(),
      price: Number(price),
      location: location.trim(),
      images: Array.isArray(images) ? images : [images],
      status: "pending",
      createdAt: new Date(),
    };

    const result = await db.collection("menuItems").insertOne(newItem);
    res.status(201).json({ _id: result.insertedId, ...newItem });
  } catch (error) {
    res.status(500).json({ message: "Failed to create menu item" });
  }
};

// Vendor: Get own items
export const getVendorMenuItems = async (req, res) => {
  try {
    const db = getDB();
    const items = await db
      .collection("menuItems")
      .find({ vendorId: req.user._id })
      .sort({ createdAt: -1 })
      .toArray();

    res.json(items);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch vendor items" });
  }
};

// Vendor: Update own menu item or toggle availability
export const updateVendorMenuItem = async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid item ID" });
    }

    const db = getDB();
    const item = await db.collection("menuItems").findOne({ _id: new ObjectId(id) });

    if (!item) return res.status(404).json({ message: "Item not found" });
    if (item.vendorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Forbidden: Not your menu item" });
    }

    const { itemName, category, description, price, location, images, status } = req.body;
    const updateDoc = {};

    if (itemName) updateDoc.itemName = itemName.trim();
    if (category) updateDoc.category = category;
    if (description) updateDoc.description = description.trim();
    if (price !== undefined) updateDoc.price = Number(price);
    if (location) updateDoc.location = location.trim();
    if (images?.length) updateDoc.images = images;

    // Allow vendor to toggle between approved and inactive (never self-approve pending/rejected)
    if (status && ["approved", "inactive"].includes(status) && ["approved", "inactive"].includes(item.status)) {
      updateDoc.status = status;
    }

    await db
      .collection("menuItems")
      .updateOne({ _id: new ObjectId(id) }, { $set: updateDoc });

    res.json({ message: "Menu item updated successfully" });
  } catch (error) {
    res.status(500).json({ message: "Failed to update menu item" });
  }
};

// Vendor or Admin: Delete menu item
export const deleteMenuItem = async (req, res) => {
  try {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid item ID" });
    }

    const db = getDB();
    const item = await db.collection("menuItems").findOne({ _id: new ObjectId(id) });
    if (!item) return res.status(404).json({ message: "Item not found" });

    const isOwner = item.vendorId.toString() === req.user._id.toString();
    const isAdmin = req.user.role === "admin";

    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: "Forbidden: Cannot delete this item" });
    }

    await db.collection("menuItems").deleteOne({ _id: new ObjectId(id) });
    res.json({ message: "Menu item deleted" });
  } catch (error) {
    res.status(500).json({ message: "Failed to delete menu item" });
  }
};

// Admin: Get all items (any status)
export const getAllMenuItemsAdmin = async (req, res) => {
  try {
    const db = getDB();
    const items = await db
      .collection("menuItems")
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

    res.json(items);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch items" });
  }
};

// Admin: Approve, reject, or deactivate menu item
export const updateMenuItemStatusAdmin = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!["pending", "approved", "rejected", "inactive"].includes(status)) {
      return res.status(400).json({ message: "Invalid status value" });
    }

    const db = getDB();
    await db
      .collection("menuItems")
      .updateOne({ _id: new ObjectId(id) }, { $set: { status } });

    res.json({ message: `Item status updated to ${status}` });
  } catch (error) {
    res.status(500).json({ message: "Failed to update item status" });
  }
};
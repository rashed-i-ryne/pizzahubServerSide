import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";

// Customer: Place order
export const createOrder = async (req, res) => {
  try {
    const { itemId, deliveryDate, deliveryAddress, message = "" } = req.body;
    const customer = req.user;

    if (!itemId || !ObjectId.isValid(itemId) || !deliveryDate || !deliveryAddress) {
      return res.status(400).json({ message: "Item, delivery date, and address are required" });
    }

    const db = getDB();
    const item = await db.collection("menuItems").findOne({ _id: new ObjectId(itemId) });

    if (!item || item.status !== "approved") {
      return res.status(400).json({ message: "Item is unavailable for ordering" });
    }

    if (item.vendorId.toString() === customer._id.toString()) {
      return res.status(403).json({ message: "Vendors cannot order their own items" });
    }

    const duplicate = await db.collection("orders").findOne({
      customerId: customer._id,
      itemId: item._id,
      deliveryDate,
      status: { $in: ["pending", "accepted"] },
    });

    if (duplicate) {
      return res.status(409).json({
        message: "You already have an active order for this item on this delivery date",
      });
    }

    const orderDoc = {
      itemId: item._id,
      vendorId: item.vendorId,
      customerId: customer._id,
      deliveryDate,
      deliveryAddress: deliveryAddress.trim(),
      message: message.trim(),
      status: "pending",
      createdAt: new Date(),
    };

    const result = await db.collection("orders").insertOne(orderDoc);
    res.status(201).json({ _id: result.insertedId, ...orderDoc });
  } catch (error) {
    res.status(500).json({ message: "Failed to place order" });
  }
};

// Customer: View own orders
export const getCustomerOrders = async (req, res) => {
  try {
    const db = getDB();
    const orders = await db
      .collection("orders")
      .aggregate([
        { $match: { customerId: req.user._id } },
        {
          $lookup: {
            from: "menuItems",
            localField: "itemId",
            foreignField: "_id",
            as: "item",
          },
        },
        { $unwind: { path: "$item", preserveNullAndEmptyArrays: true } },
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

    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch customer orders" });
  }
};

// Customer: Cancel pending order
export const cancelCustomerOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const db = getDB();
    const order = await db.collection("orders").findOne({ _id: new ObjectId(id) });

    if (!order) return res.status(404).json({ message: "Order not found" });
    if (order.customerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Forbidden: Not your order" });
    }
    if (order.status !== "pending") {
      return res.status(400).json({ message: "Only pending orders can be cancelled" });
    }

    await db
      .collection("orders")
      .updateOne({ _id: new ObjectId(id) }, { $set: { status: "cancelled" } });

    res.json({ message: "Order cancelled" });
  } catch (error) {
    res.status(500).json({ message: "Failed to cancel order" });
  }
};

// Vendor: View incoming customer orders
export const getVendorOrders = async (req, res) => {
  try {
    const db = getDB();
    const orders = await db
      .collection("orders")
      .aggregate([
        { $match: { vendorId: req.user._id } },
        {
          $lookup: {
            from: "menuItems",
            localField: "itemId",
            foreignField: "_id",
            as: "item",
          },
        },
        { $unwind: { path: "$item", preserveNullAndEmptyArrays: true } },
        {
          $lookup: {
            from: "user",
            localField: "customerId",
            foreignField: "_id",
            as: "customer",
          },
        },
        { $unwind: { path: "$customer", preserveNullAndEmptyArrays: true } },
        { $sort: { createdAt: -1 } },
      ])
      .toArray();

    res.json(orders);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch vendor orders" });
  }
};

// Vendor: Accept or reject pending order (once only)
export const respondToOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!["accepted", "rejected"].includes(status)) {
      return res.status(400).json({ message: "Status must be accepted or rejected" });
    }

    const db = getDB();
    const order = await db.collection("orders").findOne({ _id: new ObjectId(id) });

    if (!order) return res.status(404).json({ message: "Order not found" });
    if (order.vendorId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: "Forbidden: Not your order" });
    }
    if (order.status !== "pending") {
      return res.status(400).json({ message: "Only pending orders can be updated" });
    }

    await db
      .collection("orders")
      .updateOne({ _id: new ObjectId(id) }, { $set: { status } });

    res.json({ message: `Order ${status}` });
  } catch (error) {
    res.status(500).json({ message: "Failed to update order status" });
  }
};
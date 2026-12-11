import Stripe from "stripe";
import { ObjectId } from "mongodb";
import { getDB } from "../config/db.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export const createVendorCheckoutSession = async (req, res) => {
  try {
    const vendor = req.user;

    if (vendor.subscriptionPlan === "premium") {
      return res
        .status(400)
        .json({ message: "You are already on the Premium plan" });
    }

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      mode: "subscription",
      customer_email: vendor.email,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: {
              name: "PizzaHub Vendor Premium Plan",
              description:
                "Unlimited menu items, Premium vendor badge, and homepage featured placement",
            },
            unit_amount: 1999,
            recurring: { interval: "month" },
          },
          quantity: 1,
        },
      ],
      metadata: {
        vendorId: vendor._id.toString(),
        plan: "premium",
      },
      success_url: `${process.env.CLIENT_URL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${process.env.CLIENT_URL}/payment/cancel`,
    });

    res.json({ url: session.url });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const handleStripeWebhook = async (req, res) => {
  const sig = req.headers["stripe-signature"];
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    return res.status(400).send(`Webhook Signature Error: ${err.message}`);
  }

  const db = getDB();

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const vendorId = session.metadata?.vendorId;

      if (vendorId) {
        const existingTx = await db
          .collection("transactions")
          .findOne({ stripeSessionId: session.id });

        if (!existingTx) {
          const expiresAt = new Date();
          expiresAt.setMonth(expiresAt.getMonth() + 1);

          await db.collection("user").updateOne(
            { _id: new ObjectId(vendorId) },
            {
              $set: {
                subscriptionPlan: "premium",
                subscriptionExpiresAt: expiresAt,
              },
            }
          );

          await db.collection("transactions").insertOne({
            vendorId: new ObjectId(vendorId),
            plan: "premium",
            amount: (session.amount_total || 1999) / 100,
            currency: session.currency || "usd",
            stripeSessionId: session.id,
            stripeSubscriptionId: session.subscription || null,
            status: "paid",
            createdAt: new Date(),
          });
        }
      }
    }

    if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object;
      const tx = await db
        .collection("transactions")
        .findOne({ stripeSubscriptionId: subscription.id });

      if (tx) {
        await db.collection("user").updateOne(
          { _id: tx.vendorId },
          {
            $set: {
              subscriptionPlan: "free",
              subscriptionExpiresAt: null,
            },
          }
        );
      }
    }

    res.json({ received: true });
  } catch (error) {
    res.status(500).json({ message: "Webhook handler failed" });
  }
};
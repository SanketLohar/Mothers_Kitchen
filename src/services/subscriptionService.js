import {
  collection,
  doc,
  getDoc,
  setDoc,
  addDoc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { getCurrentAdminOwner } from "@/lib/adminSession";

const SETTINGS_COLLECTION = "app_settings";
const CONFIG_DOC_ID = "restaurant_subscription_config";
const SUBSCRIPTIONS_COLLECTION = "restaurant_subscriptions";

export const DEFAULT_SUBSCRIPTION_CONFIG = {
  planName: "Standard Restaurant Plan",
  subscriptionPrice: 499,
  orderQuota: 30,
  commissionPercent: 10,
};

export function subscribeToSubscriptionConfig(callback) {
  if (!isFirebaseConfigured || !db) {
    callback(DEFAULT_SUBSCRIPTION_CONFIG);
    return () => {};
  }

  const docRef = doc(db, SETTINGS_COLLECTION, CONFIG_DOC_ID);
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        callback(DEFAULT_SUBSCRIPTION_CONFIG);
        return;
      }
      const d = snap.data() || {};
      callback({
        planName: d.planName || DEFAULT_SUBSCRIPTION_CONFIG.planName,
        subscriptionPrice: Number(d.subscriptionPrice ?? DEFAULT_SUBSCRIPTION_CONFIG.subscriptionPrice),
        orderQuota: Number(d.orderQuota ?? DEFAULT_SUBSCRIPTION_CONFIG.orderQuota),
        commissionPercent: Number(d.commissionPercent ?? DEFAULT_SUBSCRIPTION_CONFIG.commissionPercent),
        updatedAt: d.updatedAt || null,
        updatedBy: d.updatedBy || "",
      });
    },
    (err) => {
      console.warn("Subscription config error:", err);
      callback(DEFAULT_SUBSCRIPTION_CONFIG);
    }
  );
}

export async function updateSubscriptionConfig({
  planName,
  subscriptionPrice,
  orderQuota,
  commissionPercent,
}) {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase is not configured.");
  }

  const owner = getCurrentAdminOwner();
  const docRef = doc(db, SETTINGS_COLLECTION, CONFIG_DOC_ID);
  await setDoc(
    docRef,
    {
      planName: String(planName || DEFAULT_SUBSCRIPTION_CONFIG.planName).trim(),
      subscriptionPrice: Number(subscriptionPrice || 0),
      orderQuota: Math.max(0, parseInt(orderQuota, 10) || 0),
      commissionPercent: Math.max(0, Number(commissionPercent || 0)),
      updatedBy: owner.email || "",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function subscribeToRestaurantSubscriptions(callback) {
  if (!isFirebaseConfigured || !db) {
    callback([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, SUBSCRIPTIONS_COLLECTION),
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      callback(list);
    },
    (err) => {
      console.warn("Restaurant subscriptions error:", err);
      callback([]);
    }
  );
}

export async function upsertRestaurantSubscription(
  restaurantId,
  {
    restaurantName,
    subscriptionPrice,
    orderQuota,
    commissionPercent,
    cycleStartDate,
    cycleEndDate,
  }
) {
  if (!isFirebaseConfigured || !db || !restaurantId) return;

  const owner = getCurrentAdminOwner();
  const configSnap = await getDoc(doc(db, SETTINGS_COLLECTION, CONFIG_DOC_ID));
  const globalCfg = configSnap.exists() ? configSnap.data() : DEFAULT_SUBSCRIPTION_CONFIG;

  const startTs = cycleStartDate
    ? Timestamp.fromDate(new Date(`${cycleStartDate}T00:00:00`))
    : serverTimestamp();
  const endTs = cycleEndDate
    ? Timestamp.fromDate(new Date(`${cycleEndDate}T23:59:59`))
    : null;

  await setDoc(
    doc(db, SUBSCRIPTIONS_COLLECTION, restaurantId),
    {
      restaurantId,
      restaurantName: restaurantName || "",
      subscriptionPrice: Number(subscriptionPrice ?? globalCfg.subscriptionPrice ?? 499),
      orderQuota: Number(orderQuota ?? globalCfg.orderQuota ?? 30),
      commissionPercent: Number(commissionPercent ?? globalCfg.commissionPercent ?? 10),
      cycleStartDate: cycleStartDate || "",
      cycleEndDate: cycleEndDate || "",
      cycleStartAt: startTs,
      cycleEndAt: endTs,
      status: "active",
      updatedBy: owner.email || "",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function renewRestaurantCycle(
  restaurantId,
  {
    restaurantName,
    previousSummary,
    subscriptionPrice,
    orderQuota,
    commissionPercent,
    cycleStartDate,
    cycleEndDate,
  }
) {
  if (!isFirebaseConfigured || !db || !restaurantId) {
    throw new Error("Missing restaurant ID.");
  }

  const owner = getCurrentAdminOwner();

  if (previousSummary) {
    await addDoc(collection(db, SUBSCRIPTIONS_COLLECTION, restaurantId, "history"), {
      ...previousSummary,
      archivedBy: owner.email || "",
      archivedAt: serverTimestamp(),
    });
  }

  await upsertRestaurantSubscription(restaurantId, {
    restaurantName,
    subscriptionPrice,
    orderQuota,
    commissionPercent,
    cycleStartDate,
    cycleEndDate,
  });
}

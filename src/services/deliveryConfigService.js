import { doc, getDoc, onSnapshot, setDoc, serverTimestamp, collectionGroup } from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { getCurrentAdminOwner } from "@/lib/adminSession";

const COLLECTION_NAME = "app_settings";
const DOC_ID = "delivery_config";

export const DEFAULT_DELIVERY_CONFIG = {
  singleDeliveryCharge: 0,
  passes: [],
};

export function subscribeToDeliveryConfig(callback) {
  if (!isFirebaseConfigured || !db) {
    callback(DEFAULT_DELIVERY_CONFIG);
    return () => {};
  }

  const docRef = doc(db, COLLECTION_NAME, DOC_ID);
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        callback(DEFAULT_DELIVERY_CONFIG);
        return;
      }
      const data = snap.data() || {};
      callback({
        singleDeliveryCharge: Number(data.singleDeliveryCharge || 0),
        passes: Array.isArray(data.passes) ? data.passes : [],
        updatedAt: data.updatedAt || null,
        updatedBy: data.updatedBy || "",
      });
    },
    (err) => {
      console.warn("Delivery config subscription error:", err);
      callback(DEFAULT_DELIVERY_CONFIG);
    }
  );
}

export async function updateSingleDeliveryCharge(charge) {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase is not configured.");
  }

  const numericCharge = Number(charge);
  if (Number.isNaN(numericCharge) || numericCharge < 0) {
    throw new Error("Delivery charge must be 0 or greater.");
  }

  const owner = getCurrentAdminOwner();
  const docRef = doc(db, COLLECTION_NAME, DOC_ID);
  const existing = await getDoc(docRef);
  const currentPasses = existing.exists() && Array.isArray(existing.data()?.passes)
    ? existing.data().passes
    : [];

  await setDoc(
    docRef,
    {
      singleDeliveryCharge: numericCharge,
      passes: currentPasses,
      updatedBy: owner.email || "",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function saveDeliveryPasses(passes) {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase is not configured.");
  }

  const owner = getCurrentAdminOwner();
  const docRef = doc(db, COLLECTION_NAME, DOC_ID);
  const existing = await getDoc(docRef);
  const currentCharge = existing.exists()
    ? Number(existing.data()?.singleDeliveryCharge || 0)
    : 0;

  await setDoc(
    docRef,
    {
      singleDeliveryCharge: currentCharge,
      passes: Array.isArray(passes) ? passes : [],
      updatedBy: owner.email || "",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function subscribeToSocietyDeliveryConfig(societyId, callback) {
  if (!isFirebaseConfigured || !db || !societyId) {
    callback(DEFAULT_DELIVERY_CONFIG);
    return () => {};
  }

  const docRef = doc(db, "societies", societyId, "settings", DOC_ID);
  return onSnapshot(
    docRef,
    (snap) => {
      if (!snap.exists()) {
        callback(DEFAULT_DELIVERY_CONFIG);
        return;
      }
      const data = snap.data() || {};
      callback({
        singleDeliveryCharge: Number(data.singleDeliveryCharge || 0),
        passes: Array.isArray(data.passes) ? data.passes : [],
        updatedAt: data.updatedAt || null,
        updatedBy: data.updatedBy || "",
      });
    },
    (err) => {
      console.warn("Society delivery config subscription error:", err);
      callback(DEFAULT_DELIVERY_CONFIG);
    }
  );
}

export async function updateSocietySingleDeliveryCharge(societyId, charge) {
  if (!isFirebaseConfigured || !db || !societyId) {
    throw new Error("Society ID or Firebase is not configured.");
  }

  const numericCharge = Number(charge);
  if (Number.isNaN(numericCharge) || numericCharge < 0) {
    throw new Error("Delivery charge must be 0 or greater.");
  }

  const owner = getCurrentAdminOwner();
  const docRef = doc(db, "societies", societyId, "settings", DOC_ID);
  const existing = await getDoc(docRef);
  const currentPasses =
    existing.exists() && Array.isArray(existing.data()?.passes)
      ? existing.data().passes
      : [];

  await setDoc(
    docRef,
    {
      singleDeliveryCharge: numericCharge,
      passes: currentPasses,
      updatedBy: owner.email || "",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function saveSocietyDeliveryPasses(societyId, passes) {
  if (!isFirebaseConfigured || !db || !societyId) {
    throw new Error("Society ID or Firebase is not configured.");
  }

  const owner = getCurrentAdminOwner();
  const docRef = doc(db, "societies", societyId, "settings", DOC_ID);
  const existing = await getDoc(docRef);
  const currentCharge = existing.exists()
    ? Number(existing.data()?.singleDeliveryCharge || 0)
    : 0;

  await setDoc(
    docRef,
    {
      singleDeliveryCharge: currentCharge,
      passes: Array.isArray(passes) ? passes : [],
      updatedBy: owner.email || "",
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function subscribeToAllSocietyDeliveryConfigs(callback) {
  if (!isFirebaseConfigured || !db) {
    callback({});
    return () => {};
  }

  return onSnapshot(
    collectionGroup(db, "settings"),
    (snap) => {
      const map = {};
      snap.docs.forEach((d) => {
        if (d.id !== DOC_ID) return;
        const parentSocietyRef = d.ref.parent?.parent;
        const societyId = parentSocietyRef?.id;
        if (!societyId) return;
        const data = d.data() || {};
        map[societyId] = {
          singleDeliveryCharge: Number(data.singleDeliveryCharge || 0),
          passes: Array.isArray(data.passes) ? data.passes : [],
        };
      });
      callback(map);
    },
    (err) => {
      console.warn("All society delivery configs error:", err);
      callback({});
    }
  );
}

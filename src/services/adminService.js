import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
} from "firebase/auth";
import { db, firebaseConfig, isFirebaseConfigured } from "@/lib/firebase";
import { SUPER_ADMIN_EMAIL } from "@/lib/adminSession";
import { toTitleCase } from "@/lib/utils";

const ADMINS_COLLECTION = "admins";

/**
 * Ensures the primary Super Admin (`admin@motherskitchen.com`) has an entry in `admins/{uid}`.
 */
export async function ensureSuperAdminRecord(firebaseUser) {
  if (!isFirebaseConfigured || !db || !firebaseUser?.uid) return null;
  const email = String(firebaseUser.email || "").trim().toLowerCase();
  if (email !== SUPER_ADMIN_EMAIL) return null;

  try {
    const ref = doc(db, ADMINS_COLLECTION, firebaseUser.uid);
    await setDoc(
      ref,
      {
        uid: firebaseUser.uid,
        id: firebaseUser.uid,
        name: firebaseUser.displayName || "Super Admin",
        email,
        role: "super-admin",
        status: "enabled",
        isEnabled: true,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    return {
      uid: firebaseUser.uid,
      email,
      name: firebaseUser.displayName || "Super Admin",
      role: "super-admin",
      status: "enabled",
    };
  } catch (err) {
    console.warn("Could not ensure Super Admin record:", err);
    return null;
  }
}

/**
 * Fetches an Admin record by Firebase Auth UID.
 */
export async function getAdminRecord(uid) {
  if (!isFirebaseConfigured || !db || !uid) return null;
  try {
    const snap = await getDoc(doc(db, ADMINS_COLLECTION, uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: snap.id,
      uid: snap.id,
      ...data,
      status: data.status || (data.isEnabled === false ? "disabled" : "enabled"),
    };
  } catch (err) {
    console.warn("Failed to fetch admin record:", err);
    return null;
  }
}

/**
 * Subscribes to live portal admin accounts in the `admins` collection.
 */
export function subscribeToAdmins(callback, onError) {
  if (!isFirebaseConfigured || !db) {
    callback([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, ADMINS_COLLECTION),
    (snapshot) => {
      const list = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        const isEnabled = data.status !== "disabled" && data.isEnabled !== false;
        return {
          id: docSnap.id,
          uid: data.uid || docSnap.id,
          ...data,
          role: data.role || "admin",
          status: isEnabled ? "enabled" : "disabled",
          isEnabled,
        };
      });

      list.sort((a, b) => {
        // Super Admin first, then newest createdAt first
        if (a.role === "super-admin" && b.role !== "super-admin") return -1;
        if (b.role === "super-admin" && a.role !== "super-admin") return 1;
        const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : new Date(a.createdAt || 0).getTime() || 0;
        const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : new Date(b.createdAt || 0).getTime() || 0;
        return tB - tA;
      });

      callback(list);
    },
    (err) => {
      console.warn("Admins subscription error:", err);
      if (onError) onError(err);
      callback([]);
    }
  );
}

/**
 * Creates a new portal Admin in Firebase Authentication using a secondary Firebase App instance
 * (so the logged-in Super Admin is never signed out) and saves basic details into `admins/{uid}`.
 */
export async function createSubAdmin({
  name,
  email,
  mobileNumber,
  password,
  city = "",
  area = "",
  createdByUid = "",
  createdByEmail = "",
}) {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase is not configured.");
  }

  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanName = toTitleCase(String(name || "").trim());
  const cleanMobile = String(mobileNumber || "").replace(/\D/g, "").slice(-10);
  const cleanCity = toTitleCase(String(city || "").trim());
  const cleanArea = toTitleCase(String(area || "").trim());

  if (!cleanEmail || !cleanName || !password || !cleanCity || !cleanArea) {
    throw new Error("Name, Email, Mobile, City, Area, and Password are required to create an Admin.");
  }

  const secondaryAppName = "MotherKitchenAdminProvisioner";
  const existingApps = getApps();
  const secondaryApp =
    existingApps.find((a) => a.name === secondaryAppName) ||
    initializeApp(firebaseConfig, secondaryAppName);

  const secondaryAuth = getAuth(secondaryApp);
  let createdUid = "";

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, password);
    createdUid = cred.user.uid;
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {});
    }
  } catch (err) {
    if (err.code === "auth/email-already-in-use") {
      throw new Error(`An account with email ${cleanEmail} already exists in Firebase Authentication.`);
    }
    throw new Error(err.message || "Failed to provision admin login account.");
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }

  const adminDocData = {
    uid: createdUid,
    id: createdUid,
    name: cleanName,
    email: cleanEmail,
    mobileNumber: cleanMobile,
    city: cleanCity,
    area: cleanArea,
    role: "admin",
    status: "enabled",
    isEnabled: true,
    createdBy: createdByUid,
    createdByEmail: String(createdByEmail || "").trim().toLowerCase(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, ADMINS_COLLECTION, createdUid), adminDocData);
  return adminDocData;
}

/**
 * Updates basic details & assigned City/Area for an Admin in `admins/{uid}`.
 */
export async function updateSubAdmin(uid, { name, mobileNumber, city = "", area = "" }) {
  if (!isFirebaseConfigured || !db || !uid) {
    throw new Error("Firebase is not configured.");
  }

  const cleanName = toTitleCase(String(name || "").trim());
  const cleanMobile = String(mobileNumber || "").replace(/\D/g, "").slice(-10);
  const cleanCity = toTitleCase(String(city || "").trim());
  const cleanArea = toTitleCase(String(area || "").trim());

  await updateDoc(doc(db, ADMINS_COLLECTION, uid), {
    name: cleanName,
    mobileNumber: cleanMobile,
    city: cleanCity,
    area: cleanArea,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Enables or disables an Admin account (`status`: "enabled" | "disabled").
 * Disabled admins are blocked at login and signed out if currently active.
 */
export async function toggleSubAdminStatus(uid, newStatus) {
  if (!isFirebaseConfigured || !db || !uid) {
    throw new Error("Firebase is not configured.");
  }

  const isEnabled = newStatus === "enabled";
  await updateDoc(doc(db, ADMINS_COLLECTION, uid), {
    status: newStatus,
    isEnabled,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Removes an Admin record from Firestore `admins` (revokes portal access).
 */
export async function deleteSubAdmin(uid) {
  if (!isFirebaseConfigured || !db || !uid) {
    throw new Error("Firebase is not configured.");
  }
  await deleteDoc(doc(db, ADMINS_COLLECTION, uid));
}

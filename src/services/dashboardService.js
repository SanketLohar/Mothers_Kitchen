import { collection, onSnapshot } from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  getCurrentAdminOwner,
  isRecordOwnedByCurrentAdmin,
  doesCustomerMatchSocieties,
  doesOrderMatchAdminScope,
} from "@/lib/adminSession";
import { getAcceptedOrderRevenue } from "@/lib/orderMetrics";

const EMPTY_STATS = {
  totalSocieties: 0,
  totalChefs: 0,
  totalSellers: 0,
  totalCustomers: 0,
  totalOrders: 0,
  totalRevenue: 0,
};

/**
 * Subscribes to operational KPI counts across live Firestore collections,
 * scoped strictly to the logged-in Admin / Super Admin's own societies, chefs, sellers,
 * and derived customers/orders.
 */
export function subscribeToDashboardKpis(callback) {
  if (!isFirebaseConfigured || !db) {
    callback(EMPTY_STATS);
    return () => {};
  }

  let rawSocieties = [];
  let rawUsers = [];
  let allCustomers = [];
  let allOrders = [];

  const recomputeAndEmit = () => {
    const owner = getCurrentAdminOwner();
    const isSuper = owner.isSuperAdmin;

    const scopedSocieties = isSuper
      ? rawSocieties
      : rawSocieties.filter((s) => isRecordOwnedByCurrentAdmin(s, owner));
    const scopedUsers = isSuper
      ? rawUsers
      : rawUsers.filter((u) => isRecordOwnedByCurrentAdmin(u, owner));
    const totalSocieties = scopedSocieties.length;

    let chefsCount = 0;
    let sellersCount = 0;
    scopedUsers.forEach((d) => {
      if (d.role === "seller" || d.role === "marketplace" || String(d.id).startsWith("SELLER_")) {
        sellersCount++;
      } else {
        chefsCount++;
      }
    });

    const scopedCustomers = isSuper
      ? allCustomers
      : allCustomers.filter((c) => doesCustomerMatchSocieties(c, scopedSocieties));
    const scopedOrders = isSuper
      ? allOrders
      : allOrders.filter((o) => doesOrderMatchAdminScope(o, scopedSocieties, scopedUsers));

    let totalRevenue = 0;
    scopedOrders.forEach((o) => {
      totalRevenue += getAcceptedOrderRevenue(o);
    });

    callback({
      totalSocieties,
      totalChefs: chefsCount,
      totalSellers: sellersCount,
      totalCustomers: scopedCustomers.length,
      totalOrders: scopedOrders.length,
      totalRevenue,
    });
  };

  const unsubs = [];

  try {
    unsubs.push(
      onSnapshot(
        collection(db, "societies"),
        (snap) => {
          rawSocieties = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          recomputeAndEmit();
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, "users"),
        (snap) => {
          rawUsers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          recomputeAndEmit();
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, "customers"),
        (snap) => {
          allCustomers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          recomputeAndEmit();
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        collection(db, "orders"),
        (snap) => {
          allOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          recomputeAndEmit();
        },
        () => {}
      )
    );
  } catch (err) {
    console.warn("KPI snapshot error:", err);
    callback(EMPTY_STATS);
  }

  const handleSessionChange = () => recomputeAndEmit();
  if (typeof window !== "undefined") {
    window.addEventListener("mk-admin-session-changed", handleSessionChange);
  }

  return () => {
    unsubs.forEach((u) => typeof u === "function" && u());
    if (typeof window !== "undefined") {
      window.removeEventListener("mk-admin-session-changed", handleSessionChange);
    }
  };
}

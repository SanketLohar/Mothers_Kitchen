import { auth } from "@/lib/firebase";

export const ADMIN_SESSION_KEY = "mk_admin_session";
export const SUPER_ADMIN_EMAIL = "admin@motherskitchen.com";

export function getCurrentAdminSession() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function saveAdminSession(session) {
  if (typeof window === "undefined") return;
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
  window.dispatchEvent(new Event("mk-admin-session-changed"));
}

export function clearAdminSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(ADMIN_SESSION_KEY);
  window.dispatchEvent(new Event("mk-admin-session-changed"));
}

export function isSuperAdminSession(session = getCurrentAdminSession()) {
  if (!session) return false;
  const email = String(session.email || "").trim().toLowerCase();
  return session.role === "super-admin" || email === SUPER_ADMIN_EMAIL;
}

export function isValidPortalSession(session = getCurrentAdminSession()) {
  if (!session) return false;
  return session.role === "super-admin" || session.role === "admin";
}

/**
 * Returns the active portal admin's UID, email, assigned territory, and super-admin flag.
 */
export function getCurrentAdminOwner() {
  const session = getCurrentAdminSession();
  const uid = auth?.currentUser?.uid || session?.uid || "";
  const email = (auth?.currentUser?.email || session?.email || "").trim().toLowerCase();
  const isSuperAdmin = isSuperAdminSession({ ...session, email });
  return {
    uid,
    email,
    isSuperAdmin,
    assignedCity: String(session?.assignedCity || "").trim(),
    assignedArea: String(session?.assignedArea || "").trim(),
  };
}

/**
 * Returns territory restriction details for the currently logged-in portal user.
 * Super Admin is unrestricted; regular Admins are restricted to their assigned City & Area.
 */
export function getAdminAssignedTerritory(session = getCurrentAdminSession()) {
  const isSuperAdmin = isSuperAdminSession(session);
  return {
    isRestricted: !isSuperAdmin,
    assignedCity: String(session?.assignedCity || "").trim(),
    assignedArea: String(session?.assignedArea || "").trim(),
  };
}

/**
 * Checks whether a given city + area belongs to the admin's assigned territory.
 */
export function isLocationInAdminTerritory(city, area, owner = getCurrentAdminOwner()) {
  if (owner?.isSuperAdmin) return true;
  const reqCity = String(owner?.assignedCity || "").trim().toLowerCase();
  const reqArea = String(owner?.assignedArea || "").trim().toLowerCase();
  const recCity = String(city || "").trim().toLowerCase();
  const recArea = String(area || "").trim().toLowerCase();

  if (reqCity && recCity !== reqCity) return false;
  if (reqArea && recArea !== reqArea) return false;
  return true;
}

/**
 * Ownership + Territory check for Firestore records (`societies`, `users`).
 * - Sub-admins strictly see records where `createdByAdminId === currentUid`
 *   AND (if location fields are present) within their currently assigned City & Area.
 * - Super Admin (`admin@motherskitchen.com`) sees records they created OR legacy records
 *   without `createdByAdminId` (never records created by sub-admins).
 */
export function isRecordOwnedByCurrentAdmin(record, owner = getCurrentAdminOwner()) {
  if (!record) return false;
  const { uid, email, isSuperAdmin } = owner;

  if (!isSuperAdmin) {
    const ownedById = Boolean(uid && record.createdByAdminId === uid);
    const ownedByEmail = Boolean(
      email && String(record.createdByAdminEmail || "").trim().toLowerCase() === email
    );
    if (!ownedById && !ownedByEmail) return false;

    // Enforce assigned City & Area territory when location fields exist on the record
    if ((owner.assignedCity && record.city) || (owner.assignedArea && record.area)) {
      if (!isLocationInAdminTerritory(record.city, record.area, owner)) {
        return false;
      }
    }
    return true;
  }

  if (record.createdByAdminId) {
    if (uid && record.createdByAdminId === uid) return true;
    if (email && String(record.createdByAdminEmail || "").trim().toLowerCase() === email) {
      return true;
    }
    return false;
  }

  // Legacy records created before multi-admin tracking belong to Super Admin only
  return Boolean(isSuperAdmin);
}

/**
 * Super Admin filter helper supporting:
 * - "mine" (default): only records owned by current admin/super-admin
 * - "all": all records across all admins (Super Admin only)
 * - "<adminUid>": only records created by that specific admin (Super Admin only)
 */
export function matchesAdminScopeFilter(
  record,
  scopeFilter = "mine",
  owner = getCurrentAdminOwner(),
  adminsList = []
) {
  if (!record) return false;
  if (!owner.isSuperAdmin || !scopeFilter || scopeFilter === "mine") {
    return isRecordOwnedByCurrentAdmin(record, owner);
  }
  if (scopeFilter === "all") {
    return true;
  }

  const targetUid = String(scopeFilter).trim();
  if (record.createdByAdminId && record.createdByAdminId === targetUid) {
    return true;
  }

  const targetAdmin = adminsList.find((a) => (a.uid || a.id) === targetUid);
  if (targetAdmin?.email) {
    const targetEmail = String(targetAdmin.email).trim().toLowerCase();
    const recordEmail = String(record.createdByAdminEmail || "").trim().toLowerCase();
    if (recordEmail && recordEmail === targetEmail) {
      return true;
    }
    // If legacy record has no createdByAdminId and target is Super Admin, include it
    if (!record.createdByAdminId && (targetAdmin.role === "super-admin" || targetEmail === SUPER_ADMIN_EMAIL)) {
      return true;
    }
  }

  return false;
}

/**
 * Resolves a human-friendly owner label ("Super Admin" or sub-admin name) for a record.
 */
export function getRecordOwnerName(record, adminsList = []) {
  if (!record?.createdByAdminId && !record?.createdByAdminEmail) {
    return "Super Admin";
  }
  const matched = adminsList.find(
    (a) =>
      (record.createdByAdminId && (a.uid || a.id) === record.createdByAdminId) ||
      (record.createdByAdminEmail &&
        String(a.email || "").trim().toLowerCase() === String(record.createdByAdminEmail).trim().toLowerCase())
  );
  if (matched) {
    return matched.role === "super-admin" ? "Super Admin" : matched.name || matched.email;
  }
  if (String(record.createdByAdminEmail || "").trim().toLowerCase() === SUPER_ADMIN_EMAIL) {
    return "Super Admin";
  }
  return record.createdByAdminEmail || "Admin";
}

/**
 * Matches a customer document to the currently owned societies list.
 */
export function doesCustomerMatchSocieties(customer, ownedSocieties = []) {
  if (!customer || !Array.isArray(ownedSocieties) || ownedSocieties.length === 0) {
    return false;
  }

  const custSocId = String(customer.societyId || "").trim().toLowerCase();
  const custSocName = String(customer.society || customer.societyName || "").trim().toLowerCase();

  return ownedSocieties.some((soc) => {
    const sId = String(soc.id || soc.societyId || "").trim().toLowerCase();
    const sName = String(soc.name || "").trim().toLowerCase();
    if (custSocId && sId && custSocId === sId) return true;
    if (custSocName && sName && custSocName === sName) return true;
    return false;
  });
}

/**
 * Matches an order document to either the current admin's owned chefs/sellers OR owned societies.
 */
export function doesOrderMatchAdminScope(order, ownedSocieties = [], ownedChefs = []) {
  if (!order) return false;

  const chefIds = new Set(
    ownedChefs.flatMap((c) => [c.id, c.chefId, c.userId].filter(Boolean).map((v) => String(v).toLowerCase()))
  );
  const orderChefId = String(order.chefId || order.sellerId || order.vendorId || "").trim().toLowerCase();
  if (orderChefId && chefIds.has(orderChefId)) {
    return true;
  }

  if (!ownedSocieties.length) return false;
  const addr = order.deliveryAddress;
  const oSocId = String(addr?.societyId || order.societyId || "").trim().toLowerCase();
  const oSocName = String(addr?.societyName || order.societyName || order.society || "").trim().toLowerCase();
  const oAddrText = typeof order.deliveryAddress === "string" ? order.deliveryAddress.toLowerCase() : "";

  return ownedSocieties.some((soc) => {
    const sId = String(soc.id || soc.societyId || "").trim().toLowerCase();
    const sName = String(soc.name || "").trim().toLowerCase();
    if (oSocId && sId && (oSocId === sId || oSocId === `soc_${sId}`)) return true;
    if (oSocName && sName && (oSocName === sName || oSocName.includes(sName) || sName.includes(oSocName))) {
      return true;
    }
    if (oAddrText && sName && oAddrText.includes(sName)) return true;
    return false;
  });
}

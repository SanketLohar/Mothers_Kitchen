const EXPLICIT_REJECT_KEYWORDS = [
  "reject",
  "cancel",
  "declin",
  "fail",
  "timeout",
  "timed_out",
  "timed out",
  "expir",
  "refund",
  "void",
];

const NON_REVENUE_KEYWORDS = [
  ...EXPLICIT_REJECT_KEYWORDS,
  "pending",
  "placed",
  "waiting",
  "awaiting",
  "unpaid",
];

export function isRejectedOrCancelledStatus(status) {
  const s = normalizeOrderStatus(status);
  return Boolean(s && EXPLICIT_REJECT_KEYWORDS.some((kw) => s.includes(kw)));
}

const ACCEPTED_KEYWORDS = [
  "accept",
  "confirm",
  "approv",
  "prepar",
  "cook",
  "pack",
  "ready",
  "dispatch",
  "out_for_delivery",
  "out for delivery",
  "picked",
  "transit",
  "deliver",
  "complet",
  "fulfill",
];

export function normalizeOrderStatus(status) {
  return String(status || "").trim().toLowerCase();
}

export function classifyOrderStatus(status) {
  const s = normalizeOrderStatus(status);
  if (!s) return "unknown";
  if (s.includes("partial")) return "partial";
  if (NON_REVENUE_KEYWORDS.some((kw) => s.includes(kw))) return "non_revenue";
  if (ACCEPTED_KEYWORDS.some((kw) => s.includes(kw))) return "accepted";
  return "unknown";
}

export function isNonRevenueStatus(status) {
  return classifyOrderStatus(status) === "non_revenue";
}

export function isAcceptedRevenueStatus(status) {
  return classifyOrderStatus(status) === "accepted";
}

function getOrderTotalAmount(record) {
  return Number(record?.amount || record?.totalAmount || record?.finalPrice || record?.itemTotal || 0);
}

function getLineItemAmount(it) {
  const qty = Number(it?.quantity || 1);
  const explicit = Number(it?.totalPrice || it?.subtotal || it?.amount || 0);
  if (explicit > 0) return explicit;
  const unit = Number(it?.unitPrice || it?.pricePerPlate || it?.price || 0);
  return unit * qty;
}

/**
 * Computes strictly accepted/fulfilled revenue for an order document.
 * Excludes rejected, cancelled, pending/placed, timed out, expired, declined,
 * failed, and refunded orders (as well as rejected items in partial orders).
 */
export function getAcceptedOrderRevenue(order) {
  if (!order) return 0;

  const topRawStatus = order.status || order.orderStatus;
  const topClass = classifyOrderStatus(topRawStatus);

  // Hard stop if the entire order is explicitly rejected / cancelled / timed out / failed / refunded
  const topLower = normalizeOrderStatus(topRawStatus);
  const hardStopped = ["reject", "cancel", "declin", "fail", "timeout", "timed_out", "timed out", "expir", "refund", "void"].some(
    (kw) => topLower.includes(kw)
  );
  if (hardStopped && !topLower.includes("partial")) {
    return 0;
  }

  // 1. Check multi-chef subOrders / chefSubOrders when present
  const subOrders = order.subOrders || order.chefSubOrders;
  if (subOrders && typeof subOrders === "object" && Object.keys(subOrders).length > 0) {
    let subTotal = 0;
    let allSubAccepted = true;
    let anySubAccepted = false;

    Object.entries(subOrders).forEach(([chefKey, sub]) => {
      if (!sub || typeof sub !== "object") return;
      const chefSt =
        sub.status ||
        sub.orderStatus ||
        order.chefStatuses?.[chefKey] ||
        topRawStatus;
      const subClass = classifyOrderStatus(chefSt);

      if (subClass === "non_revenue") {
        allSubAccepted = false;
        return;
      }

      if (Array.isArray(sub.items) && sub.items.length > 0) {
        let acceptedItemsSum = 0;
        let hasRejectedItem = false;
        let hasAcceptedItem = false;

        sub.items.forEach((it) => {
          const itemSt = it.itemStatus || it.status || it.orderStatus || chefSt;
          const itemClass = classifyOrderStatus(itemSt);
          if (itemClass === "accepted") {
            acceptedItemsSum += getLineItemAmount(it);
            hasAcceptedItem = true;
          } else {
            hasRejectedItem = true;
          }
        });

        if (hasRejectedItem) {
          allSubAccepted = false;
        }
        if (hasAcceptedItem) {
          anySubAccepted = true;
          const subAmount = getOrderTotalAmount(sub);
          subTotal += !hasRejectedItem && subAmount > 0 ? subAmount : acceptedItemsSum;
        }
      } else if (subClass === "accepted") {
        anySubAccepted = true;
        subTotal += getOrderTotalAmount(sub);
      } else {
        allSubAccepted = false;
      }
    });

    if (subTotal > 0) return subTotal;
    if (anySubAccepted && allSubAccepted) return getOrderTotalAmount(order);
    return 0;
  }

  // 2. Check top-level items array with itemStatus / chefStatuses
  const items = Array.isArray(order.items) ? order.items : [];
  if (items.length > 0) {
    let acceptedItemsSum = 0;
    let hasRejectedOrPendingItem = false;
    let hasAcceptedItem = false;

    items.forEach((it) => {
      const chefKey = it.chefId || it.sellerId || "";
      const chefStatusFromMap =
        chefKey && order.chefStatuses
          ? order.chefStatuses[chefKey] ||
            order.chefStatuses[String(chefKey).toUpperCase()] ||
            order.chefStatuses[String(chefKey).toLowerCase()]
          : "";
      const itemSt = it.itemStatus || it.status || it.orderStatus || chefStatusFromMap || topRawStatus;
      const itemClass = classifyOrderStatus(itemSt);

      if (itemClass === "accepted") {
        acceptedItemsSum += getLineItemAmount(it);
        hasAcceptedItem = true;
      } else {
        hasRejectedOrPendingItem = true;
      }
    });

    if (!hasAcceptedItem) return 0;
    if (!hasRejectedOrPendingItem && topClass === "accepted") {
      return getOrderTotalAmount(order) || acceptedItemsSum;
    }
    return acceptedItemsSum;
  }

  // 3. Single-status or chefStatuses-only order fallback
  if (topClass === "accepted") {
    return getOrderTotalAmount(order);
  }

  if (order.chefStatuses && typeof order.chefStatuses === "object") {
    const statuses = Object.values(order.chefStatuses).filter(Boolean);
    if (statuses.length > 0 && statuses.every((st) => classifyOrderStatus(st) === "accepted")) {
      return getOrderTotalAmount(order);
    }
  }

  return 0;
}

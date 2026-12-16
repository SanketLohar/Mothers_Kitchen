import {
  collection,
  addDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { getCurrentAdminOwner } from "@/lib/adminSession";

const CAMPAIGNS_COLLECTION = "whatsapp_campaigns";

async function itplRequest(path, { method = "GET", params, body } = {}) {
  const qs = new URLSearchParams();
  if (params && typeof params === "object") {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "" && v !== "all") {
        qs.append(k, String(v));
      }
    });
  }
  const cleanPath = String(path || "").replace(/^\/+/, "");
  const url = `/api/itpl/${cleanPath}${qs.toString() ? `?${qs.toString()}` : ""}`;

  const res = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    throw new Error(data?.message || `ITPL API error (${res.status})`);
  }
  return data;
}

export function normalizeWhatsAppPhone(rawPhone) {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  return digits;
}

export function extractTemplateVariables(template) {
  const body = String(template?.body || "");
  const matches = body.match(/\{\{\s*(\d+)\s*\}\}/g) || [];
  const nums = matches
    .map((m) => parseInt(m.replace(/\D/g, ""), 10))
    .filter((n) => !Number.isNaN(n) && n > 0);
  const maxIndex = nums.length > 0 ? Math.max(...nums) : 0;
  return Array.from({ length: maxIndex }, (_, i) => i + 1);
}

export async function fetchItplWorkspace() {
  return itplRequest("me");
}

export async function listItplTemplates(params = {}) {
  const res = await itplRequest("templates", { params });
  const list = Array.isArray(res?.data) ? res.data : Array.isArray(res?.data?.templates) ? res.data.templates : [];
  return list;
}

export async function getItplTemplate(id) {
  const res = await itplRequest(`templates/${encodeURIComponent(id)}`);
  return res?.data || null;
}

export async function createItplTemplate(payload) {
  const res = await itplRequest("templates", { method: "POST", body: payload });
  return res?.data || res;
}

export async function updateItplTemplate(id, payload) {
  const res = await itplRequest(`templates/${encodeURIComponent(id)}`, { method: "PUT", body: payload });
  return res?.data || res;
}

export async function submitItplTemplate(id, payload = {}) {
  const res = await itplRequest(`templates/${encodeURIComponent(id)}/submit`, { method: "POST", body: payload });
  return res?.data || res;
}

export async function syncItplTemplates() {
  const res = await itplRequest("templates/sync", { method: "POST", body: {} });
  return res?.data || res;
}

export async function deleteItplTemplate(id) {
  const res = await itplRequest(`templates/${encodeURIComponent(id)}`, { method: "DELETE" });
  return res?.data || res;
}

export async function sendItplTemplateMessage(payload) {
  const res = await itplRequest("messages/template", { method: "POST", body: payload });
  return res?.data || res;
}

export function subscribeToWhatsAppCampaigns(callback) {
  if (!isFirebaseConfigured || !db) {
    callback([]);
    return () => {};
  }

  const q = query(collection(db, CAMPAIGNS_COLLECTION), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      callback(list);
    },
    (err) => {
      console.warn("WhatsApp campaigns subscription error:", err);
      callback([]);
    }
  );
}

export async function saveWhatsAppCampaign(campaignData) {
  if (!isFirebaseConfigured || !db) return null;
  const owner = getCurrentAdminOwner();
  const docRef = await addDoc(collection(db, CAMPAIGNS_COLLECTION), {
    ...campaignData,
    createdByAdminId: owner.uid || "",
    createdByAdminEmail: owner.email || "",
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

import { collection, collectionGroup, doc, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";

export const HIGHLIGHT_SECTIONS = {
  MOTHERS_KITCHEN: "mothers_kitchen",
  MARKETPLACE: "marketplace",
};

const SECTION_COLLECTIONS = {
  [HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN]: {
    global: "app_highlights",
    societySubcollection: "highlights",
  },
  [HIGHLIGHT_SECTIONS.MARKETPLACE]: {
    global: "marketplace_highlights",
    societySubcollection: "marketplace_highlights",
  },
};

function getSectionCollections(section) {
  return SECTION_COLLECTIONS[section] || SECTION_COLLECTIONS[HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN];
}

function createEmptySlots(extraFields = {}) {
  return [1, 2, 3, 4].map((slot) => ({
    slotNumber: slot,
    ...extraFields,
    title: "",
    subtitle: "",
    imageUrl: "",
    isActive: false,
  }));
}

function normalizeSlotsSnapshot(snapshot, extraFields = {}) {
  if (snapshot.empty) {
    return createEmptySlots(extraFields);
  }

  const map = {};
  snapshot.docs.forEach((d) => {
    const data = d.data();
    map[data.slotNumber] = { id: d.id, ...extraFields, ...data };
  });

  return [1, 2, 3, 4].map(
    (slot) =>
      map[slot] || {
        slotNumber: slot,
        ...extraFields,
        title: "",
        subtitle: "",
        imageUrl: "",
        isActive: false,
      }
  );
}

/**
 * Subscribes to the 4 global highlight slots for the given section:
 * - Mother's Kitchen: `app_highlights`
 * - Marketplace: `marketplace_highlights`
 */
export function subscribeToHighlights(callback, section = HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN) {
  if (!isFirebaseConfigured || !db) {
    callback(createEmptySlots());
    return () => {};
  }

  const { global: collectionName } = getSectionCollections(section);
  const colRef = collection(db, collectionName);

  return onSnapshot(
    colRef,
    (snapshot) => {
      callback(normalizeSlotsSnapshot(snapshot));
    },
    (err) => {
      console.warn(`Highlights (${section}) subscription error:`, err);
      callback(createEmptySlots());
    }
  );
}

/**
 * Saves a global highlight slot into Firestore for the given section.
 */
export async function saveHighlightSlot(slotNumber, data, section = HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN) {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase is not configured.");
  }

  if (data.imageUrl && data.imageUrl.startsWith("data:")) {
    throw new Error("Base64 images cannot be saved directly to Firestore. Please upload to Cloud Storage.");
  }

  const { global: collectionName } = getSectionCollections(section);
  const docRef = doc(db, collectionName, `slot-${slotNumber}`);
  return await setDoc(
    docRef,
    {
      slotNumber,
      title: data.title || "",
      subtitle: data.subtitle || "",
      imageUrl: data.imageUrl || "",
      isActive: Boolean(data.isActive),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/**
 * Subscribes to the 4 society-specific highlight slots from Firestore:
 * - Mother's Kitchen: `societies/{societyId}/highlights`
 * - Marketplace: `societies/{societyId}/marketplace_highlights`
 */
export function subscribeToSocietyHighlights(societyId, callback, section = HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN) {
  if (!isFirebaseConfigured || !db || !societyId) {
    callback(createEmptySlots());
    return () => {};
  }

  const { societySubcollection } = getSectionCollections(section);
  const colRef = collection(db, "societies", societyId, societySubcollection);

  return onSnapshot(
    colRef,
    (snapshot) => {
      callback(normalizeSlotsSnapshot(snapshot));
    },
    (err) => {
      console.warn(`Society highlights (${section}) subscription error:`, err);
      callback(createEmptySlots());
    }
  );
}

/**
 * Saves a society-specific highlight slot into Firestore for the given section.
 */
export async function saveSocietyHighlightSlot(
  societyId,
  slotNumber,
  data,
  section = HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN
) {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase is not configured.");
  }
  if (!societyId) {
    throw new Error("Society ID is required.");
  }

  if (data.imageUrl && data.imageUrl.startsWith("data:")) {
    throw new Error("Base64 images cannot be saved directly to Firestore. Please upload to Cloud Storage.");
  }

  const { societySubcollection } = getSectionCollections(section);
  const docRef = doc(db, "societies", societyId, societySubcollection, `slot-${slotNumber}`);
  return await setDoc(
    docRef,
    {
      slotNumber,
      societyId,
      title: data.title || "",
      subtitle: data.subtitle || "",
      imageUrl: data.imageUrl || "",
      isActive: Boolean(data.isActive),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

/**
 * Subscribes to all society highlights across all societies for the given section via collectionGroup.
 * Returns a map of societyId -> array of 4 slot objects.
 */
export function subscribeToAllSocietyHighlights(callback, section = HIGHLIGHT_SECTIONS.MOTHERS_KITCHEN) {
  if (!isFirebaseConfigured || !db) {
    callback({});
    return () => {};
  }

  const { societySubcollection } = getSectionCollections(section);
  const groupRef = collectionGroup(db, societySubcollection);

  return onSnapshot(
    groupRef,
    (snapshot) => {
      if (snapshot.empty) {
        callback({});
        return;
      }

      const map = {};
      snapshot.docs.forEach((d) => {
        const data = d.data();
        const societyId = data.societyId || d.ref.parent.parent?.id;
        if (!societyId) return;

        if (!map[societyId]) {
          map[societyId] = {};
        }
        map[societyId][data.slotNumber] = { id: d.id, societyId, ...data };
      });

      const resultMap = {};
      Object.keys(map).forEach((socId) => {
        resultMap[socId] = [1, 2, 3, 4].map(
          (slot) =>
            map[socId][slot] || {
              slotNumber: slot,
              societyId: socId,
              title: "",
              subtitle: "",
              imageUrl: "",
              isActive: false,
            }
        );
      });

      callback(resultMap);
    },
    (err) => {
      console.warn(`All society highlights (${section}) subscription error:`, err);
      callback({});
    }
  );
}

import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage, isFirebaseConfigured } from "@/lib/firebase";

const FOOD_ITEMS_COLLECTION = "food_items";
const CATEGORIES_COLLECTION = "categories";

export const CANONICAL_CATEGORIES = [
  { id: "cat_breakfast", name: "Breakfast" },
  { id: "cat_meals", name: "Meals & Thalis" },
  { id: "cat_snacks", name: "Snacks" },
  { id: "cat_beverages", name: "Beverages" },
  { id: "cat_desserts", name: "Desserts" },
  { id: "cat_main_course_veg", name: "Main Course (Veg)" },
  { id: "cat_main_course_nonveg", name: "Main Course (Non-Veg)" },
  { id: "cat_dry_travel_snacks", name: "Dry & Travel Snacks" },
  { id: "cat_corporate_bulk", name: "Corporate & Bulk" },
  { id: "cat_rice_biryani", name: "Rice & Biryani" },
  { id: "cat_cafe", name: "Cafe" },
  { id: "cat_fasting", name: "Fasting (Upvas)" },
  { id: "cat_chinese", name: "Chinese" },
  { id: "cat_bakery", name: "Bakery" },
  { id: "cat_festival_delight", name: "Festival Delight" },
  { id: "cat_kids_special", name: "Kids Special" },
];

export function generateFoodItemId(name) {
  const slug = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `item_${slug || "dish"}_${Date.now().toString().slice(-4)}`;
}

export function subscribeToCategories(callback) {
  if (!isFirebaseConfigured || !db) {
    callback(CANONICAL_CATEGORIES);
    return () => {};
  }

  return onSnapshot(
    collection(db, CATEGORIES_COLLECTION),
    (snap) => {
      const fromDb = snap.docs.map((d) => ({
        id: d.id,
        name: d.data()?.name || d.data()?.title || d.id,
      }));
      const mergedMap = new Map();
      CANONICAL_CATEGORIES.forEach((c) => mergedMap.set(c.id, c));
      fromDb.forEach((c) => mergedMap.set(c.id, c));
      callback(Array.from(mergedMap.values()));
    },
    () => callback(CANONICAL_CATEGORIES)
  );
}

const migratedFoodItemIds = new Set();

async function migrateStaticImageToStorage(docRef, itemId, staticUrl) {
  if (!isFirebaseConfigured || !storage || migratedFoodItemIds.has(itemId)) return;
  migratedFoodItemIds.add(itemId);
  try {
    const res = await fetch(staticUrl);
    if (!res.ok) return;
    const blob = await res.blob();
    const storageRef = ref(storage, `food_items/${itemId}_${Date.now()}.jpg`);
    await uploadBytes(storageRef, blob);
    const downloadUrl = await getDownloadURL(storageRef);
    await updateDoc(docRef, {
      imageUrl: downloadUrl,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn(`Auto-migrate image to storage skipped for ${itemId}:`, err);
  }
}

export function subscribeToPreloadedFoodItems(callback) {
  if (!isFirebaseConfigured || !db) {
    callback([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, FOOD_ITEMS_COLLECTION),
    (snap) => {
      const list = snap.docs
        .map((d) => {
          const raw = d.data() || {};
          let img = raw.imageUrl || raw.image || raw.photoUrl || raw.thumbnailUrl || "";
          if (typeof img === "string" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/food-items\//i.test(img)) {
            const rel = img.replace(/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, "");
            img = rel;
            if (typeof window !== "undefined" && window.location.protocol === "https:") {
              img = `${window.location.origin}${rel}`;
            }
          }
          if (
            typeof img === "string" &&
            (img.startsWith("/food-items/") || img.includes("/food-items/")) &&
            !img.includes("firebasestorage.googleapis.com")
          ) {
            const fetchUrl =
              img.startsWith("http") || typeof window === "undefined"
                ? img
                : `${window.location.origin}${img}`;
            migrateStaticImageToStorage(d.ref, d.id, fetchUrl);
          } else if (!img) {
            const dishKey = String(raw.name || raw.itemName || raw.title || "").trim().toLowerCase();
            const mappedRel = STUDIO_IMAGE_BY_DISH_NAME[dishKey];
            if (mappedRel && typeof window !== "undefined") {
              migrateStaticImageToStorage(d.ref, d.id, `${window.location.origin}${mappedRel}`);
            }
          }
          return {
            ...raw,
            id: d.id,
            rawName: raw.name || "",
            name: raw.name || raw.itemName || raw.title || raw.dishName || raw.label || d.id,
            description: raw.description || raw.desc || "",
            imageUrl: img,
            defaultPrice: Number(raw.defaultPrice ?? raw.price ?? raw.rate ?? 0),
          };
        })
        .filter(
          (item) =>
            item.addedByAdmin === true ||
            (item.isPreloaded === true &&
              Boolean(item.rawName || item.itemName || item.title || item.dishName))
        );
      callback(list);
    },
    (err) => {
      console.warn("Food items subscription error:", err);
      callback([]);
    }
  );
}

export async function uploadFoodItemImage(file, itemId) {
  if (!isFirebaseConfigured || !storage) {
    throw new Error("Firebase Storage is not configured.");
  }
  const ext = (file.name?.split(".").pop() || "jpg").toLowerCase();
  const storageRef = ref(storage, `food_items/${itemId}_${Date.now()}.${ext}`);
  await uploadBytes(storageRef, file);
  return await getDownloadURL(storageRef);
}

export async function createPreloadedFoodItem(data) {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase is not configured.");
  }
  const itemId = data.id || generateFoodItemId(data.name);
  const priceNum = Number(data.defaultPrice || data.price || 0);

  const payload = {
    id: itemId,
    categoryId: data.categoryId,
    name: String(data.name || "").trim(),
    description: String(data.description || "").trim(),
    imageUrl: String(data.imageUrl || "").trim(),
    isVeg: Boolean(data.isVeg),
    isPreloaded: true,
    addedByAdmin: true,
    isPreOrder: false,
    defaultPrice: priceNum,
    price: priceNum,
    createdByChefId: null,
    chefId: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, FOOD_ITEMS_COLLECTION, itemId), payload);
  return payload;
}

export async function updatePreloadedFoodItem(itemId, data) {
  if (!isFirebaseConfigured || !db || !itemId) {
    throw new Error("Missing item ID.");
  }
  const priceNum = Number(data.defaultPrice || data.price || 0);
  await updateDoc(doc(db, FOOD_ITEMS_COLLECTION, itemId), {
    id: itemId,
    categoryId: data.categoryId,
    name: String(data.name || "").trim(),
    description: String(data.description || "").trim(),
    imageUrl: String(data.imageUrl || "").trim(),
    isVeg: Boolean(data.isVeg),
    isPreloaded: true,
    addedByAdmin: true,
    isPreOrder: false,
    defaultPrice: priceNum,
    price: priceNum,
    createdByChefId: null,
    chefId: null,
    updatedAt: serverTimestamp(),
  });
}

export async function deletePreloadedFoodItem(itemId) {
  if (!isFirebaseConfigured || !db || !itemId) return;
  await deleteDoc(doc(db, FOOD_ITEMS_COLLECTION, itemId));
}

export const TRADITIONAL_GO_TO_ITEMS = [
  { categoryId: "cat_breakfast", name: "Kanda Poha", description: "Light flattened rice cooked with onions, mustard seeds, curry leaves, and peanuts.", defaultPrice: 40, isVeg: true },
  { categoryId: "cat_breakfast", name: "Upma", description: "Warm semolina porridge tempered with mustard seeds, curry leaves, and veggies.", defaultPrice: 40, isVeg: true },
  { categoryId: "cat_breakfast", name: "Idli Sambar", description: "Steamed fluffy rice cakes served with hot lentil sambar and coconut chutney.", defaultPrice: 50, isVeg: true },
  { categoryId: "cat_breakfast", name: "Masala Dosa", description: "Crispy rice crepe stuffed with spiced potato masala and served with chutney.", defaultPrice: 80, isVeg: true },
  { categoryId: "cat_breakfast", name: "Aloo Paratha", description: "Whole wheat flatbread stuffed with spiced mashed potatoes, served with curd.", defaultPrice: 60, isVeg: true },
  { categoryId: "cat_breakfast", name: "Sabudana Khichdi", description: "Traditional fasting-friendly sago pearls tossed with roasted peanuts and cumin.", defaultPrice: 55, isVeg: true },

  { categoryId: "cat_meals", name: "Homestyle Veg Thali", description: "Complete meal with 3 rotis, 2 sabzis, dal, steamed rice, salad, and pickle.", defaultPrice: 120, isVeg: true },
  { categoryId: "cat_meals", name: "Dal Tadka & Jeera Rice", description: "Yellow lentils tempered with cumin and garlic, paired with fragrant jeera rice.", defaultPrice: 100, isVeg: true },
  { categoryId: "cat_meals", name: "Rajma Chawal", description: "Slow-cooked spiced kidney beans curry served over steamed basmati rice.", defaultPrice: 110, isVeg: true },
  { categoryId: "cat_meals", name: "Roti Sabzi Combo", description: "4 soft chapatis with fresh seasonal homestyle vegetable curry.", defaultPrice: 90, isVeg: true },

  { categoryId: "cat_snacks", name: "Punjabi Samosa", description: "Crispy golden pastry filled with spiced potatoes and green peas.", defaultPrice: 30, isVeg: true },
  { categoryId: "cat_snacks", name: "Vada Pav", description: "Mumbai-style spiced potato fritter in a soft pav with garlic chutney.", defaultPrice: 25, isVeg: true },
  { categoryId: "cat_snacks", name: "Kanda Bhaji", description: "Crispy onion fritters made with gram flour and aromatic spices.", defaultPrice: 40, isVeg: true },
  { categoryId: "cat_snacks", name: "Khaman Dhokla", description: "Soft steamed gram flour squares tempered with mustard seeds and curry leaves.", defaultPrice: 50, isVeg: true },

  { categoryId: "cat_beverages", name: "Masala Chai", description: "Freshly brewed Indian spiced tea with ginger and cardamom.", defaultPrice: 20, isVeg: true },
  { categoryId: "cat_beverages", name: "Sweet Lassi", description: "Chilled creamy yogurt drink lightly sweetened with cardamom.", defaultPrice: 45, isVeg: true },
  { categoryId: "cat_beverages", name: "Masala Chaas", description: "Refreshing spiced buttermilk with roasted cumin and fresh coriander.", defaultPrice: 25, isVeg: true },

  { categoryId: "cat_desserts", name: "Gulab Jamun", description: "Soft khoya dumplings soaked in warm cardamom-rose sugar syrup.", defaultPrice: 50, isVeg: true },
  { categoryId: "cat_desserts", name: "Gajar Halwa", description: "Slow-cooked grated carrot pudding with ghee, milk, and dry fruits.", defaultPrice: 70, isVeg: true },

  { categoryId: "cat_rice_biryani", name: "Veg Pulao", description: "Fragrant basmati rice cooked with mixed vegetables and whole spices.", defaultPrice: 110, isVeg: true },
];

export async function seedTraditionalFoodItems(existingItems = []) {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase is not configured.");
  }

  const existingNames = new Set(
    existingItems.map((it) => String(it.name || "").trim().toLowerCase())
  );

  let addedCount = 0;
  for (const item of TRADITIONAL_GO_TO_ITEMS) {
    if (existingNames.has(item.name.toLowerCase())) continue;
    await createPreloadedFoodItem({
      ...item,
      imageUrl: "",
    });
    addedCount++;
  }
  return addedCount;
}

TRADITIONAL_GO_TO_ITEMS.push(
  // Main Course (Veg)
  { categoryId: "cat_main_course_veg", name: "Paneer Butter Masala", description: "Rich creamy tomato gravy cooked with soft cottage cheese cubes.", defaultPrice: 160, isVeg: true },
  { categoryId: "cat_main_course_veg", name: "Palak Paneer", description: "Fresh spinach puree simmered with Indian spices and paneer cubes.", defaultPrice: 150, isVeg: true },
  { categoryId: "cat_main_course_veg", name: "Mix Veg Curry", description: "Seasonal vegetables cooked in a mildly spiced homestyle masala.", defaultPrice: 120, isVeg: true },

  // Main Course (Non-Veg)
  { categoryId: "cat_main_course_nonveg", name: "Homestyle Chicken Curry", description: "Tender chicken pieces slow-cooked in traditional onion-tomato gravy.", defaultPrice: 180, isVeg: false },
  { categoryId: "cat_main_course_nonveg", name: "Butter Chicken", description: "Creamy tomato-butter gravy with tandoori-spiced boneless chicken.", defaultPrice: 200, isVeg: false },
  { categoryId: "cat_main_course_nonveg", name: "Egg Masala", description: "Boiled eggs simmered in a flavorful spiced onion-tomato curry.", defaultPrice: 130, isVeg: false },

  // Dry / Travel Snacks
  { categoryId: "cat_dry_travel_snacks", name: "Chakli", description: "Crispy spiral savory snack made from rice and lentil flour.", defaultPrice: 60, isVeg: true },
  { categoryId: "cat_dry_travel_snacks", name: "Methi Khakhra", description: "Thin, crispy roasted whole wheat crackers flavored with fenugreek.", defaultPrice: 50, isVeg: true },
  { categoryId: "cat_dry_travel_snacks", name: "Poha Chivda", description: "Light roasted flattened rice trail mix with peanuts and curry leaves.", defaultPrice: 55, isVeg: true },

  // Corporate / Bulk Order
  { categoryId: "cat_corporate_bulk", name: "Executive Veg Meal Box", description: "Individually packed corporate meal box with rotis, 2 sabzis, dal, rice, and sweet.", defaultPrice: 150, isVeg: true },
  { categoryId: "cat_corporate_bulk", name: "Office Snacks Combo Box", description: "Assorted samosa, sandwich, and sweet box for team meetings.", defaultPrice: 120, isVeg: true },

  // Rice / Biryani
  { categoryId: "cat_rice_biryani", name: "Veg Dum Biryani", description: "Aromatic basmati rice layered with spiced vegetables, saffron, and mint.", defaultPrice: 150, isVeg: true },
  { categoryId: "cat_rice_biryani", name: "Chicken Dum Biryani", description: "Slow-cooked Hyderabadi-style spiced chicken layered with basmati rice.", defaultPrice: 210, isVeg: false },

  // Cafe
  { categoryId: "cat_cafe", name: "Cold Coffee", description: "Chilled blended coffee with milk and a touch of chocolate.", defaultPrice: 70, isVeg: true },
  { categoryId: "cat_cafe", name: "Veg Cheese Grilled Sandwich", description: "Toasted sandwich stuffed with fresh veggies, green chutney, and melted cheese.", defaultPrice: 80, isVeg: true },

  // Fasting
  { categoryId: "cat_fasting", name: "Sabudana Vada", description: "Crispy golden sago and peanut patties served with sweet curd.", defaultPrice: 60, isVeg: true },
  { categoryId: "cat_fasting", name: "Upvas Thalipeeth", description: "Savory fasting-friendly flatbread served with peanut curd chutney.", defaultPrice: 65, isVeg: true },

  // Chinese
  { categoryId: "cat_chinese", name: "Veg Hakka Noodles", description: "Stir-fried noodles tossed with crunchy vegetables and soy-garlic sauce.", defaultPrice: 110, isVeg: true },
  { categoryId: "cat_chinese", name: "Veg Manchurian", description: "Crispy vegetable balls tossed in a tangy Indo-Chinese garlic sauce.", defaultPrice: 120, isVeg: true },

  // Cake / Bakery
  { categoryId: "cat_bakery", name: "Eggless Chocolate Truffle Cake", description: "Moist rich chocolate sponge layered with smooth chocolate ganache.", defaultPrice: 350, isVeg: true },
  { categoryId: "cat_bakery", name: "Homemade Banana Walnut Loaf", description: "Freshly baked soft banana bread studded with crunchy walnuts.", defaultPrice: 180, isVeg: true },

  // Festival Delight
  { categoryId: "cat_festival_delight", name: "Puran Poli", description: "Traditional Maharashtrian sweet flatbread stuffed with chana dal and jaggery.", defaultPrice: 70, isVeg: true },
  { categoryId: "cat_festival_delight", name: "Ukadiche Modak", description: "Steamed rice flour dumplings filled with fresh coconut and jaggery.", defaultPrice: 80, isVeg: true },

  // Kids Special
  { categoryId: "cat_kids_special", name: "Mini Cheese Paratha", description: "Soft whole wheat paratha stuffed with mild melted cheese.", defaultPrice: 70, isVeg: true },
  { categoryId: "cat_kids_special", name: "Sweet Corn & Cheese Bowl", description: "Buttery steamed sweet corn kernels tossed with mild cheese.", defaultPrice: 65, isVeg: true }
);

export const STUDIO_IMAGE_BY_DISH_NAME = {
  "kanda poha": "/food-items/kanda_poha.jpg",
  "upma": "/food-items/upma.jpg",
  "idli sambar": "/food-items/idli_sambar.jpg",
  "masala dosa": "/food-items/masala_dosa.jpg",
  "aloo paratha": "/food-items/aloo_paratha.jpg",
  "sabudana khichdi": "/food-items/sabudana_khichdi.jpg",
  "homestyle veg thali": "/food-items/homestyle_veg_thali.jpg",
  "dal tadka & jeera rice": "/food-items/dal_tadka_jeera_rice.jpg",
  "rajma chawal": "/food-items/rajma_chawal.jpg",
  "roti sabzi combo": "/food-items/roti_sabzi_combo.jpg",
  "masala chai": "/food-items/masala_chai.jpg",
  "vada pav": "/food-items/vada_pav.jpg",
  "punjabi samosa": "/food-items/punjabi_samosa.jpg",
  "kanda bhaji": "/food-items/kanda_bhaji.jpg",
  "khaman dhokla": "/food-items/khaman_dhokla.jpg",
  "sweet lassi": "/food-items/sweet_lassi.jpg",
  "masala chaas": "/food-items/masala_chaas.jpg",
  "gulab jamun": "/food-items/gulab_jamun.jpg",
  "gajar halwa": "/food-items/gajar_halwa.jpg",
  "veg pulao": "/food-items/veg_pulao.jpg",
  "paneer butter masala": "/food-items/paneer_butter_masala.jpg",
  "palak paneer": "/food-items/palak_paneer.jpg",
  "mix veg curry": "/food-items/mix_veg_curry.jpg",
  "homestyle chicken curry": "/food-items/homestyle_chicken_curry.jpg",
  "butter chicken": "/food-items/butter_chicken.jpg",
  "egg masala": "/food-items/egg_masala.jpg",
  "chakli": "/food-items/chakli.jpg",
  "methi khakhra": "/food-items/methi_khakhra.jpg",
  "poha chivda": "/food-items/poha_chivda.jpg",
  "executive veg meal box": "/food-items/executive_veg_meal_box.jpg",
  "office snacks combo box": "/food-items/office_snacks_combo_box.jpg",
  "veg dum biryani": "/food-items/veg_dum_biryani.jpg",
  "chicken dum biryani": "/food-items/chicken_dum_biryani.jpg",
  "cold coffee": "/food-items/cold_coffee.jpg",
  "veg cheese grilled sandwich": "/food-items/veg_cheese_grilled_sandwich.jpg",
  "sabudana vada": "/food-items/sabudana_vada.jpg",
  "upvas thalipeeth": "/food-items/upvas_thalipeeth.jpg",
  "veg hakka noodles": "/food-items/veg_hakka_noodles.jpg",
  "veg manchurian": "/food-items/veg_manchurian.jpg",
  "eggless chocolate truffle cake": "/food-items/eggless_chocolate_truffle_cake.jpg",
  "homemade banana walnut loaf": "/food-items/homemade_banana_walnut_loaf.jpg",
  "puran poli": "/food-items/puran_poli.jpg",
  "ukadiche modak": "/food-items/ukadiche_modak.jpg",
  "mini cheese paratha": "/food-items/mini_cheese_paratha.jpg",
  "sweet corn & cheese bowl": "/food-items/sweet_corn_cheese_bowl.jpg",
};

export async function autoFillStudioImages(existingItems = []) {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase is not configured.");
  }
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  let updatedCount = 0;
  for (const item of existingItems) {
    if (item.imageUrl && String(item.imageUrl).trim()) continue;
    const key = String(item.name || "").trim().toLowerCase();
    const relPath = STUDIO_IMAGE_BY_DISH_NAME[key];
    if (!relPath) continue;
    const fullUrl = origin ? `${origin}${relPath}` : relPath;
    await updateDoc(doc(db, FOOD_ITEMS_COLLECTION, item.id), {
      imageUrl: fullUrl,
      updatedAt: serverTimestamp(),
    });
    updatedCount++;
  }
  return updatedCount;
}

import { toTitleCase } from "@/lib/utils";

const NAME_REGEX = /^[A-Za-z\s.'-]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;
const AADHAR_REGEX = /^\d{12}$/;
const FSSAI_REGEX = /^\d{14}$/;
const FLAT_NUMBER_REGEX = /^[A-Za-z0-9][A-Za-z0-9/-]{0,9}$/;
const SOCIETY_CITY_REGEX = /^[A-Za-z\s.'-]+$/;
const SOCIETY_AREA_REGEX = /^[A-Za-z0-9\s.,'&-]+$/;
const SOCIETY_NAME_REGEX = /^[A-Za-z0-9\s.,'&()-]+$/;
const WING_NAME_REGEX = /^[A-Za-z0-9\s-]+$/;

/**
 * Strips non-digits and optional +91/0 prefix, returning at most 10 digits.
 */
export function sanitizeMobileInput(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length > 10 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length > 10 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

/**
 * Normalizes Aadhar input to max 12 digits and formats as `XXXX XXXX XXXX`.
 */
export function formatAadharInput(value) {
  const digits = String(value || "").replace(/\D/g, "").slice(0, 12);
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

/**
 * Returns raw 12-digit (or partial) Aadhar string with spaces/dashes stripped.
 */
export function sanitizeAadharDigits(value) {
  return String(value || "").replace(/\D/g, "");
}

/**
 * Normalizes FSSAI license input to max 14 numeric digits.
 */
export function formatFssaiInput(value) {
  return String(value || "").replace(/\D/g, "").slice(0, 14);
}

/**
 * Validates Add / Edit Chef or Marketplace Seller form fields.
 * Returns `{ isValid, errors, normalized }`.
 */
export function validateChefForm(formData, { editingChef = null, existingUsers = [] } = {}) {
  const errors = {};
  const isSeller = formData.role === "seller" || formData.role === "marketplace";
  const isDelivery = formData.role === "delivery";
  const isRestaurant = formData.role === "chef_restaurant";
  const roleLabel = isSeller
    ? "Seller"
    : isDelivery
      ? "Delivery Agent"
      : isRestaurant
        ? "Restaurant"
        : "Chef";
  const currentId = editingChef?.id;

  // 1. Role & Chef Type
  const normalizedRole = isSeller ? "seller" : isDelivery ? "delivery" : "chef";
  const chefType = isSeller || isDelivery ? "" : isRestaurant ? "restaurant" : "home";

  // 2. Full Name / Restaurant Name
  const fullName = String(formData.fullName || "").trim();
  if (!fullName) {
    errors.fullName = `${isRestaurant ? "Restaurant" : `${roleLabel} full`} name is required.`;
  } else if (fullName.length < 2 || fullName.length > 60) {
    errors.fullName = "Name must be between 2 and 60 characters.";
  } else if (!NAME_REGEX.test(fullName)) {
    errors.fullName = "Name can only contain letters, spaces, dots, hyphens, or apostrophes.";
  }

  // 3. Email ID (Optional, validated + same-role uniqueness checked if entered)
  const email = String(formData.email || "").trim().toLowerCase();
  if (email) {
    if (!EMAIL_REGEX.test(email)) {
      errors.email = "Enter a valid email address (e.g. name@example.com).";
    } else {
      const dupEmail = existingUsers.find((u) => {
        if (u.id === currentId) return false;
        const uRole = u.role === "seller" || u.role === "marketplace" ? "seller" : "chef";
        return uRole === normalizedRole && String(u.email || "").trim().toLowerCase() === email;
      });
      if (dupEmail) {
        errors.email = `This email is already registered with ${dupEmail.fullName || dupEmail.id}.`;
      }
    }
  }

  // 4. Mobile Number (Mandatory, exact 10 digits starting with 6-9; unique across role === "delivery")
  const cleanMobile = sanitizeMobileInput(formData.mobileNumber);
  if (!String(formData.mobileNumber || "").trim()) {
    errors.mobileNumber = "Mobile number is required.";
  } else if (!INDIAN_MOBILE_REGEX.test(cleanMobile)) {
    errors.mobileNumber = "Enter a valid 10-digit Indian mobile number starting with 6–9.";
  } else if (normalizedRole === "delivery") {
    const dupDeliveryMobile = existingUsers.find((u) => {
      if (u.id === currentId || u.role !== "delivery") return false;
      const existingMob = sanitizeMobileInput(u.loginMobile || u.mobileNumber);
      return existingMob && existingMob === cleanMobile;
    });
    if (dupDeliveryMobile) {
      errors.mobileNumber = `This mobile number is already registered with delivery agent ${dupDeliveryMobile.fullName || dupDeliveryMobile.id}.`;
    }
  }

  // 5. FSSAI Number (Mandatory 14 digits for Chefs - Home & Restaurant) vs Aadhar (Optional 12 digits for Sellers)
  const rawIdCard = String(formData.idCardNumber || "").trim();
  const cleanAadhar = sanitizeAadharDigits(rawIdCard);
  const cleanFssai = formatFssaiInput(formData.fssaiNumber);

  if (normalizedRole === "chef") {
    if (!cleanFssai) {
      errors.fssaiNumber = "FSSAI license number is mandatory (14 digits).";
    } else if (!FSSAI_REGEX.test(cleanFssai)) {
      errors.fssaiNumber = "FSSAI license number must be exactly 14 numeric digits.";
    } else {
      const dupFssai = existingUsers.find((u) => {
        if (u.id === currentId) return false;
        const uRole = u.role === "seller" || u.role === "marketplace" ? "seller" : "chef";
        const existingFssai = formatFssaiInput(u.fssaiNumber);
        return uRole === "chef" && existingFssai && existingFssai === cleanFssai;
      });
      if (dupFssai) {
        errors.fssaiNumber = `This FSSAI number is already linked to ${dupFssai.fullName || dupFssai.id}.`;
      }
    }
  } else if (rawIdCard) {
    if (!AADHAR_REGEX.test(cleanAadhar)) {
      errors.idCardNumber = "Aadhar Card number must be exactly 12 numeric digits.";
    } else {
      const dupAadhar = existingUsers.find((u) => {
        if (u.id === currentId) return false;
        const uRole = u.role === "seller" || u.role === "marketplace" ? "seller" : "chef";
        const existingAadhar = sanitizeAadharDigits(u.idCardNumber || u.aadharNumber);
        return uRole === normalizedRole && existingAadhar && existingAadhar === cleanAadhar;
      });
      if (dupAadhar) {
        errors.idCardNumber = `This Aadhar number is already linked to ${dupAadhar.fullName || dupAadhar.id}.`;
      }
    }
  }

  // 6. Photograph (Mandatory on new registration)
  if (!editingChef && (!formData.photoUrl || !String(formData.photoUrl).trim())) {
    errors.photoUrl = `${roleLabel} photograph is mandatory for registration.`;
  }

  // 7. Location Hierarchy (City & Area required; Base Society optional)
  const city = toTitleCase(String(formData.city || "").trim());
  const area = toTitleCase(String(formData.area || "").trim());
  const baseSociety = toTitleCase(String(formData.baseSociety || "").trim());

  if (!city) errors.city = "Please select a city.";
  if (!area) errors.area = "Please select an area.";

  // 8. Wing, Floor, Flat Number (Optional; omitted for Restaurants)
  const wing = isRestaurant ? "" : String(formData.wing || "").trim();

  const rawFloor = isRestaurant ? "" : String(formData.floor || "").trim();
  const floorNum = rawFloor ? Number(rawFloor) : 0;
  if (rawFloor && (!Number.isInteger(floorNum) || floorNum < 1)) {
    errors.floor = "Please select a valid floor.";
  }

  const flatNumber = isRestaurant ? "" : String(formData.flatNumber || "").trim();
  if (flatNumber && (flatNumber === "0" || Number(flatNumber) <= 0 || !FLAT_NUMBER_REGEX.test(flatNumber))) {
    errors.flatNumber = "Enter a valid flat number (e.g. 101, 402, A-12).";
  }

  // 9. Complete Address (Required for Restaurants; optional fallback for Home Cook / Seller)
  const fallbackAddress = [
    flatNumber ? `Flat ${flatNumber}` : "",
    floorNum >= 1 ? `Floor ${floorNum}` : "",
    wing ? (wing.toLowerCase().startsWith("wing") ? wing : `Wing ${wing}`) : "",
    baseSociety,
    area,
    city,
  ]
    .filter(Boolean)
    .join(", ");
  const rawAddress = String(formData.address || "").trim();
  if (isRestaurant && rawAddress.length < 5) {
    errors.address = "Please enter the full restaurant address.";
  }
  const address = rawAddress || fallbackAddress;

  // 10. Delivery Societies Allocation
  const assignedSocieties =
    Array.isArray(formData.assignedSocieties) && formData.assignedSocieties.length > 0
      ? formData.assignedSocieties
      : baseSociety
      ? [baseSociety]
      : [];
  if (assignedSocieties.length === 0) {
    errors.assignedSocieties = "Select at least one delivery society.";
  }

  // 11. Subscription Dates (Mandatory for Restaurants)
  const subscriptionStartDate = String(formData.subscriptionStartDate || "").trim();
  const subscriptionEndDate = String(formData.subscriptionEndDate || "").trim();
  if (isRestaurant) {
    if (!subscriptionStartDate) {
      errors.subscriptionStartDate = "Subscription start date is required.";
    }
    if (!subscriptionEndDate) {
      errors.subscriptionEndDate = "Subscription end date is required.";
    }
    if (subscriptionStartDate && subscriptionEndDate && subscriptionEndDate < subscriptionStartDate) {
      errors.subscriptionEndDate = "End date must be on or after start date.";
    }
  }

  // 12. Password
  const rawPassword = String(formData.defaultPassword || "");
  const isMaskedEdit = Boolean(editingChef) && (!rawPassword.trim() || rawPassword === "••••••••");
  if (!isMaskedEdit) {
    if (!rawPassword) {
      errors.defaultPassword = "Password is required.";
    } else if (rawPassword !== rawPassword.trim()) {
      errors.defaultPassword = "Password cannot start or end with spaces.";
    } else if (rawPassword.length < 6 || rawPassword.length > 32) {
      errors.defaultPassword = "Password must be between 6 and 32 characters.";
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      role: normalizedRole,
      chefType,
      fullName: toTitleCase(fullName),
      email,
      mobileNumber: cleanMobile,
      aadharDigits: normalizedRole === "seller" || normalizedRole === "delivery" ? cleanAadhar : "",
      fssaiNumber: normalizedRole === "chef" ? cleanFssai : "",
      subscriptionStartDate: isRestaurant ? subscriptionStartDate : "",
      subscriptionEndDate: isRestaurant ? subscriptionEndDate : "",
      city,
      area,
      baseSociety,
      wing,
      floor: rawFloor ? String(floorNum) : "",
      flatNumber,
      address,
      assignedSocieties,
    },
  };
}

/**
 * Validates Add / Edit Society form fields.
 * Returns `{ isValid, errors, normalized }`.
 */
export function validateSocietyForm(formData, { editingSociety = null, existingSocieties = [] } = {}) {
  const errors = {};
  const currentId = editingSociety?.id;

  // 1. City
  const rawCity = String(formData.city || "").trim();
  const city = toTitleCase(rawCity);
  if (!rawCity) {
    errors.city = "City name is required.";
  } else if (rawCity.length < 2 || rawCity.length > 50) {
    errors.city = "City name must be between 2 and 50 characters.";
  } else if (!SOCIETY_CITY_REGEX.test(rawCity)) {
    errors.city = "City name can only contain letters, spaces, dots, hyphens, or apostrophes.";
  }

  // 2. Area
  const rawArea = String(formData.area || "").trim();
  const area = toTitleCase(rawArea);
  if (!rawArea) {
    errors.area = "Area name is required.";
  } else if (rawArea.length < 2 || rawArea.length > 60) {
    errors.area = "Area name must be between 2 and 60 characters.";
  } else if (!SOCIETY_AREA_REGEX.test(rawArea) || !/[A-Za-z]/.test(rawArea)) {
    errors.area = "Enter a valid area name containing letters (not just numbers or symbols).";
  }

  // 3. Society Name + duplicate (name + area + city) check
  const rawName = String(formData.name || "").trim();
  const name = toTitleCase(rawName);
  if (!rawName) {
    errors.name = "Society name is required.";
  } else if (rawName.length < 2 || rawName.length > 80) {
    errors.name = "Society name must be between 2 and 80 characters.";
  } else if (!SOCIETY_NAME_REGEX.test(rawName) || !/[A-Za-z]/.test(rawName)) {
    errors.name = "Enter a valid society name containing letters.";
  } else if (city && area) {
    const duplicate = existingSocieties.find(
      (s) =>
        s.id !== currentId &&
        String(s.name || "").trim().toLowerCase() === name.toLowerCase() &&
        String(s.area || "").trim().toLowerCase() === area.toLowerCase() &&
        String(s.city || "").trim().toLowerCase() === city.toLowerCase()
    );
    if (duplicate) {
      errors.name = `A society named "${name}" already exists in ${area}, ${city}.`;
    }
  }

  // 4. Wings & Floors
  const wingsInput = Array.isArray(formData.wings) ? formData.wings : [];
  if (wingsInput.length < 1 || wingsInput.length > 26) {
    errors.numberOfWings = "A society must have between 1 and 26 wings.";
  }

  const wingErrors = {};
  const seenWingNames = new Map();
  const cleanedWings = wingsInput.map((w, idx) => {
    const rawWingName = String(w?.name || "").trim();
    const cleanedWingName = toTitleCase(rawWingName);
    const floorsNum = Number(w?.floors);
    const rowErr = {};

    if (!rawWingName) {
      rowErr.name = "Wing name is required.";
    } else if (rawWingName.length > 30 || !WING_NAME_REGEX.test(rawWingName)) {
      rowErr.name = "Use letters, numbers, spaces, or hyphens (max 30 chars).";
    } else {
      const key = rawWingName.toLowerCase();
      if (seenWingNames.has(key)) {
        rowErr.name = `Duplicate wing name "${cleanedWingName}".`;
        const firstIdx = seenWingNames.get(key);
        wingErrors[firstIdx] = {
          ...(wingErrors[firstIdx] || {}),
          name: `Duplicate wing name "${cleanedWingName}".`,
        };
      } else {
        seenWingNames.set(key, idx);
      }
    }

    if (!Number.isInteger(floorsNum) || floorsNum < 1 || floorsNum > 60) {
      rowErr.floors = "Floors must be a whole number from 1 to 60.";
    }

    if (Object.keys(rowErr).length > 0) {
      wingErrors[idx] = rowErr;
    }

    return {
      ...w,
      name: cleanedWingName,
      floors: Number.isInteger(floorsNum) ? floorsNum : 1,
    };
  });

  if (Object.keys(wingErrors).length > 0) {
    errors.wingErrors = wingErrors;
    const firstWingMsg = Object.values(wingErrors)[0]?.name || Object.values(wingErrors)[0]?.floors;
    errors.wingsSummary = firstWingMsg || "Please fix invalid wing details.";
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      city,
      area,
      name,
      numberOfWings: cleanedWings.length,
      wings: cleanedWings,
    },
  };
}

/**
 * Validates Add / Edit Portal Admin form fields.
 * Returns `{ isValid, errors, normalized }`.
 */
export function validateAdminForm(formData, { editingAdmin = null, existingAdmins = [] } = {}) {
  const errors = {};
  const currentId = editingAdmin?.uid || editingAdmin?.id;

  const name = String(formData.name || "").trim();
  if (!name) {
    errors.name = "Admin full name is required.";
  } else if (name.length < 2 || name.length > 60) {
    errors.name = "Name must be between 2 and 60 characters.";
  } else if (!NAME_REGEX.test(name)) {
    errors.name = "Name can only contain letters, spaces, dots, hyphens, or apostrophes.";
  }

  const email = String(formData.email || "").trim().toLowerCase();
  if (!editingAdmin) {
    if (!email) {
      errors.email = "Email ID is required for admin login.";
    } else if (!EMAIL_REGEX.test(email)) {
      errors.email = "Enter a valid email address (e.g. admin.name@motherskitchen.com).";
    } else if (email === "admin@motherskitchen.com") {
      errors.email = "admin@motherskitchen.com is reserved for Super Admin.";
    } else {
      const dupEmail = existingAdmins.find(
        (a) => (a.uid || a.id) !== currentId && String(a.email || "").trim().toLowerCase() === email
      );
      if (dupEmail) {
        errors.email = `An admin with email ${email} already exists.`;
      }
    }
  }

  const cleanMobile = sanitizeMobileInput(formData.mobileNumber);
  if (!String(formData.mobileNumber || "").trim()) {
    errors.mobileNumber = "Mobile number is required.";
  } else if (!INDIAN_MOBILE_REGEX.test(cleanMobile)) {
    errors.mobileNumber = "Enter a valid 10-digit Indian mobile number starting with 6–9.";
  }

  const rawCity = String(formData.city || "").trim();
  const city = toTitleCase(rawCity);
  if (!rawCity) {
    errors.city = "Assigned city is required.";
  } else if (rawCity.length < 2 || rawCity.length > 50 || !SOCIETY_CITY_REGEX.test(rawCity)) {
    errors.city = "Enter a valid city name (letters only).";
  }

  const rawArea = String(formData.area || "").trim();
  const area = toTitleCase(rawArea);
  if (!rawArea) {
    errors.area = "Assigned area is required.";
  } else if (rawArea.length < 2 || rawArea.length > 60) {
    errors.area = "Area name must be between 2 and 60 characters.";
  } else if (!SOCIETY_AREA_REGEX.test(rawArea) || !/[A-Za-z]/.test(rawArea)) {
    errors.area = "Enter a valid area name containing letters.";
  }

  if (!editingAdmin) {
    const rawPassword = String(formData.password || "");
    if (!rawPassword) {
      errors.password = "Password is required.";
    } else if (rawPassword !== rawPassword.trim()) {
      errors.password = "Password cannot start or end with spaces.";
    } else if (rawPassword.length < 6 || rawPassword.length > 32) {
      errors.password = "Password must be between 6 and 32 characters.";
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      name: toTitleCase(name),
      email,
      mobileNumber: cleanMobile,
      city,
      area,
    },
  };
}

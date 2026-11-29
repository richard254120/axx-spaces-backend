import mongoose from "mongoose";
import Counter from "../models/Counter.js";

export const USER_ROLE_DIGITS = Object.freeze({
  landlord: "1",
  caretaker: "2",
  host: "3",
  agent: "4",
  agency_admin: "4",
  member: "5",
  user: "5",
  guest: "5",
  provider: "6",
  pending_provider: "6",
  seller: "7",
  business: "7",
  mover: "8",
  admin: "9",
  team: "9",
});

export const LISTING_PREFIXES = Object.freeze({
  rentals: "9EM",
  accommodation: "7RO",
  biashara: "5BM",
  agents: "8AG",
  quickSales: "6QS",
  tourism: "3TR",
});

export const AXXGO_CATEGORY_PREFIXES = Object.freeze({
  Rentals: "9EM",
  Accommodation: "7RO",
  AxxBiashara: "5BM",
  "Quick Sales": "6QS",
});

export const USER_ID_PATTERN = /^AS[1-9][0-9]{6}$/;
export const LISTING_ID_PATTERN = /^(?:9EM|7RO|5BM|8AG|6QS|3TR)[0-9]{5}$/;

export const PUBLIC_ID_INDEXES = Object.freeze([
  { collection: "users", field: "axxUserId" },
  { collection: "users", field: "agentListingId" },
  { collection: "rentals", field: "listingId" },
  { collection: "accommodations", field: "listingId" },
  { collection: "businesses", field: "listingId" },
  { collection: "merchants", field: "listingId" },
  { collection: "axxgolistings", field: "listingId" },
  { collection: "tourismlistings", field: "listingId" },
  { collection: "agencies", field: "listingId" },
]);

function idCapacityError(prefix, width) {
  const error = new Error(`Public ID series ${prefix} is exhausted`);
  error.code = "PUBLIC_ID_EXHAUSTED";
  error.statusCode = 503;
  error.prefix = prefix;
  error.width = width;
  return error;
}

export function formatPublicId(prefix, sequence, width) {
  const maximum = 10 ** width - 1;
  if (!Number.isSafeInteger(sequence) || sequence < 1 || sequence > maximum) {
    throw idCapacityError(prefix, width);
  }
  return `${prefix}${String(sequence).padStart(width, "0")}`;
}

async function updateCounter(series, update) {
  let lastError;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      return await Counter.findOneAndUpdate(
        { _id: series },
        update,
        {
          new: true,
          upsert: true,
          setDefaultsOnInsert: true,
          runValidators: true,
        }
      );
    } catch (error) {
      lastError = error;
      if (error?.code !== 11000) throw error;
    }
  }
  throw lastError;
}

export async function allocatePublicId(series, prefix, width) {
  const counter = await updateCounter(series, { $inc: { sequence: 1 } });
  return {
    sequence: counter.sequence,
    id: formatPublicId(prefix, counter.sequence, width),
  };
}

export async function advanceCounterTo(series, minimum, width) {
  const maximum = 10 ** width - 1;
  if (!Number.isSafeInteger(minimum) || minimum < 0 || minimum > maximum) {
    throw new Error(`Invalid counter floor for ${series}: ${minimum}`);
  }
  const counter = await updateCounter(series, { $max: { sequence: minimum } });
  return counter.sequence;
}

export function getUserRoleDigit(role) {
  const digit = USER_ROLE_DIGITS[role];
  if (!digit) throw new Error(`Cannot issue a public user ID for role: ${role}`);
  return digit;
}

export function getUserSeries(role) {
  return `user:${getUserRoleDigit(role)}`;
}

export function getListingSeries(prefix) {
  if (!Object.values(LISTING_PREFIXES).includes(prefix)) {
    throw new Error(`Unknown public listing prefix: ${prefix}`);
  }
  return `listing:${prefix}`;
}

export function generateUserId(role) {
  const digit = getUserRoleDigit(role);
  return allocatePublicId(getUserSeries(role), `AS${digit}`, 6);
}

export function generateListingId(prefix) {
  return allocatePublicId(getListingSeries(prefix), prefix, 5);
}

export function generateAxxGoListingId(category) {
  const prefix = AXXGO_CATEGORY_PREFIXES[category];
  if (!prefix) throw new Error(`Cannot issue a public listing ID for category: ${category}`);
  return generateListingId(prefix);
}

export function addPublicListingId(schema, prefix) {
  const allowedPrefixes =
    typeof prefix === "function" ? Object.values(AXXGO_CATEGORY_PREFIXES) : [prefix];
  const pattern = new RegExp(`^(?:${allowedPrefixes.join("|")})[0-9]{5}$`);

  schema.add({
    listingId: {
      type: String,
      trim: true,
      uppercase: true,
      immutable: true,
      match: [pattern, "Invalid public listing ID format"],
    },
  });
  schema.index({ listingId: 1 }, { unique: true, sparse: true });
  schema.pre("save", async function () {
    if (!this.isNew && this.listingId) return;
    const resolvedPrefix = typeof prefix === "function" ? prefix(this) : prefix;
    const allocation = await generateListingId(resolvedPrefix);
    this.listingId = allocation.id;
  });
}

export async function ensurePublicIdIndexes() {
  if (mongoose.connection.readyState !== 1) {
    throw new Error("MongoDB must be connected before creating public ID indexes");
  }
  await Promise.all(
    PUBLIC_ID_INDEXES.map(({ collection, field }) =>
      mongoose.connection.collection(collection).createIndex(
        { [field]: 1 },
        { unique: true, sparse: true }
      )
    )
  );
}

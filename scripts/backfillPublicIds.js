import mongoose from "mongoose";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Counter from "../models/Counter.js";
import User from "../models/User.js";
import Property from "../models/Property.js";
import Accommodation from "../models/Accommodation.js";
import Business from "../models/Business.js";
import Material from "../models/Material.js";
import AxxGoListing from "../models/AxxGoListing.js";
import TourismListing from "../models/TourismListing.js";
import Agency from "../models/Agency.js";
import {
  AXXGO_CATEGORY_PREFIXES,
  advanceCounterTo,
  ensurePublicIdIndexes,
  formatPublicId,
  generateListingId,
  generateUserId,
  getListingSeries,
  getUserRoleDigit,
  LISTING_ID_PATTERN,
  LISTING_PREFIXES,
  USER_ID_PATTERN,
} from "../utils/publicIds.js";

dotenv.config();

const missingFilter = (field) => ({
  $or: [{ [field]: { $exists: false } }, { [field]: null }, { [field]: "" }],
});

const targets = [
  {
    name: "users.axxUserId",
    model: User,
    field: "axxUserId",
    kind: "user",
    prefix: (doc) => `AS${getUserRoleDigit(doc.role)}`,
    series: (doc) => `user:${getUserRoleDigit(doc.role)}`,
    existingSeries: (id) => `user:${id[2]}`,
    pattern: USER_ID_PATTERN,
    width: 6,
  },
  {
    name: "users.agentListingId",
    model: User,
    field: "agentListingId",
    kind: "listing",
    assignable: (doc) => ["agent", "agency_admin"].includes(doc.role),
    prefix: () => LISTING_PREFIXES.agents,
    series: () => getListingSeries(LISTING_PREFIXES.agents),
    existingSeries: (id) => getListingSeries(id.slice(0, 3)),
    pattern: /^8AG[0-9]{5}$/,
    width: 5,
  },
  {
    name: "rentals.listingId",
    model: Property,
    field: "listingId",
    kind: "listing",
    prefix: () => LISTING_PREFIXES.rentals,
    series: () => getListingSeries(LISTING_PREFIXES.rentals),
    existingSeries: (id) => getListingSeries(id.slice(0, 3)),
    pattern: /^9EM[0-9]{5}$/,
    width: 5,
  },
  {
    name: "accommodations.listingId",
    model: Accommodation,
    field: "listingId",
    kind: "listing",
    prefix: () => LISTING_PREFIXES.accommodation,
    series: () => getListingSeries(LISTING_PREFIXES.accommodation),
    existingSeries: (id) => getListingSeries(id.slice(0, 3)),
    pattern: /^7RO[0-9]{5}$/,
    width: 5,
  },
  {
    name: "businesses.listingId",
    model: Business,
    field: "listingId",
    kind: "listing",
    prefix: () => LISTING_PREFIXES.biashara,
    series: () => getListingSeries(LISTING_PREFIXES.biashara),
    existingSeries: (id) => getListingSeries(id.slice(0, 3)),
    pattern: /^5BM[0-9]{5}$/,
    width: 5,
  },
  {
    name: "merchants.listingId",
    model: Material,
    field: "listingId",
    kind: "listing",
    prefix: () => LISTING_PREFIXES.quickSales,
    series: () => getListingSeries(LISTING_PREFIXES.quickSales),
    existingSeries: (id) => getListingSeries(id.slice(0, 3)),
    pattern: /^6QS[0-9]{5}$/,
    width: 5,
  },
  {
    name: "axxgolistings.listingId",
    model: AxxGoListing,
    field: "listingId",
    kind: "listing",
    prefix: (doc) => AXXGO_CATEGORY_PREFIXES[doc.category],
    series: (doc) => getListingSeries(AXXGO_CATEGORY_PREFIXES[doc.category]),
    existingSeries: (id) => getListingSeries(id.slice(0, 3)),
    pattern: LISTING_ID_PATTERN,
    width: 5,
  },
  {
    name: "tourismlistings.listingId",
    model: TourismListing,
    field: "listingId",
    kind: "listing",
    prefix: () => LISTING_PREFIXES.tourism,
    series: () => getListingSeries(LISTING_PREFIXES.tourism),
    existingSeries: (id) => getListingSeries(id.slice(0, 3)),
    pattern: /^3TR[0-9]{5}$/,
    width: 5,
  },
  {
    name: "agencies.listingId",
    model: Agency,
    field: "listingId",
    kind: "listing",
    prefix: () => LISTING_PREFIXES.agents,
    series: () => getListingSeries(LISTING_PREFIXES.agents),
    existingSeries: (id) => getListingSeries(id.slice(0, 3)),
    pattern: /^8AG[0-9]{5}$/,
    width: 5,
  },
];

function isMissing(value) {
  return value === undefined || value === null || value === "";
}

function widthForSeries(series) {
  return series.startsWith("user:") ? 6 : 5;
}

export async function planPublicIdBackfill() {
  const counters = await Counter.find({}).lean();
  const counterSequences = new Map(counters.map((counter) => [counter._id, counter.sequence]));
  const maximums = new Map();
  const seenIds = new Map();
  const duplicates = [];
  const invalid = [];
  const results = [];

  for (const target of targets) {
    const projection = { _id: 1, role: 1, category: 1, [target.field]: 1 };
    const docs = await target.model.find({}, projection).lean();
    let existing = 0;
    let eligible = 0;
    const missing = [];

    for (const doc of docs) {
      const value = doc[target.field];
      if (!isMissing(value)) {
        existing += 1;
        if (typeof value !== "string" || !target.pattern.test(value)) {
          invalid.push({ target: target.name, documentId: doc._id, reason: "Invalid ID format" });
          continue;
        }
        const expectedPrefix = target.kind === "user" ? null : target.prefix(doc);
        if (expectedPrefix && value.slice(0, 3) !== expectedPrefix) {
          invalid.push({ target: target.name, documentId: doc._id, reason: "ID prefix does not match portal" });
        }
        const previous = seenIds.get(value);
        if (previous) {
          duplicates.push({ id: value, first: previous, second: `${target.name}:${doc._id}` });
        } else {
          seenIds.set(value, `${target.name}:${doc._id}`);
        }
        const series = target.existingSeries(value);
        const sequence = Number(value.slice(target.kind === "user" ? 3 : 4));
        maximums.set(series, Math.max(maximums.get(series) || 0, sequence));
        continue;
      }

      if (target.assignable && !target.assignable(doc)) continue;
      eligible += 1;
      try {
        const prefix = target.prefix(doc);
        const series = target.series(doc);
        missing.push({
          documentId: doc._id,
          role: doc.role,
          prefix,
          series,
          width: target.width,
        });
      } catch (error) {
        invalid.push({ target: target.name, documentId: doc._id, reason: error.message });
      }
    }

    results.push({ target: target.name, scanned: docs.length, existing, eligible, missing });
  }

  const projected = new Map();
  const exhausted = [];
  for (const result of results) {
    let nextBySeries = new Map();
    for (const item of result.missing) {
      const floor = Math.max(
        counterSequences.get(item.series) || 0,
        maximums.get(item.series) || 0,
        projected.get(item.series) || 0
      );
      const sequence = floor + 1;
      projected.set(item.series, sequence);
      if (!nextBySeries.has(item.series)) nextBySeries.set(item.series, floor);
      if (sequence > 10 ** item.width - 1) {
        exhausted.push({ series: item.series, requiredSequence: sequence });
      }
    }
    result.samples = result.missing.slice(0, 3).map((item) => {
      const sequence = (nextBySeries.get(item.series) || 0) + 1;
      nextBySeries.set(item.series, sequence);
      return {
        documentId: item.documentId,
        id: sequence <= 10 ** item.width - 1
          ? formatPublicId(item.prefix, sequence, item.width)
          : null,
      };
    });
  }

  const counterFloors = [...maximums.entries()].map(([series, maximum]) => ({
    series,
    maximum,
    current: counterSequences.get(series) || 0,
    needsAdvance: (counterSequences.get(series) || 0) < maximum,
  }));

  return {
    results,
    invalid,
    duplicates,
    exhausted,
    counterFloors,
    missingCount: results.reduce((sum, result) => sum + result.missing.length, 0),
  };
}

export async function applyPublicIdBackfill() {
  const plan = await planPublicIdBackfill();
  if (plan.invalid.length || plan.duplicates.length || plan.exhausted.length) {
    throw new Error("Backfill preflight failed; no IDs were changed");
  }

  await ensurePublicIdIndexes();
  for (const floor of plan.counterFloors) {
    await advanceCounterTo(floor.series, floor.maximum, widthForSeries(floor.series));
  }

  const assigned = [];
  for (const result of plan.results) {
    const target = targets.find((item) => item.name === result.target);
    for (const item of result.missing) {
      const allocation =
        target.kind === "user"
          ? await generateUserId(item.role)
          : await generateListingId(item.prefix);
      const update = await target.model.collection.updateOne(
        { _id: item.documentId, ...missingFilter(target.field) },
        { $set: { [target.field]: allocation.id } }
      );
      if (update.matchedCount === 1) {
        assigned.push({ target: target.name, documentId: item.documentId, id: allocation.id });
      }
    }
  }

  const remaining = await planPublicIdBackfill();
  return { assigned, remainingMissing: remaining.missingCount };
}

async function main() {
  const args = process.argv.slice(2);
  if (!process.env.MONGO_URI) throw new Error("MONGO_URI is required");
  if (args.some((arg) => !["--apply", "--dry-run"].includes(arg))) {
    throw new Error("Usage: node scripts/backfillPublicIds.js [--dry-run | --apply]");
  }

  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
  console.log("Connected to MongoDB");

  if (args.includes("--apply")) {
    const result = await applyPublicIdBackfill();
    console.log(JSON.stringify({
      mode: "apply",
      assignedCount: result.assigned.length,
      remainingMissing: result.remainingMissing,
      sample: result.assigned.slice(0, 10),
    }, null, 2));
  } else {
    const plan = await planPublicIdBackfill();
    console.log(JSON.stringify({
      mode: "dry-run",
      missingCount: plan.missingCount,
      results: plan.results.map(({ target, scanned, existing, eligible, samples }) => ({
        target,
        scanned,
        existing,
        missing: eligible,
        samples,
      })),
      invalid: plan.invalid,
      duplicates: plan.duplicates,
      exhausted: plan.exhausted,
      counterFloors: plan.counterFloors,
    }, null, 2));
    if (plan.invalid.length || plan.duplicates.length || plan.exhausted.length) {
      process.exitCode = 1;
    }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main()
    .catch((error) => {
      console.error("Public ID backfill failed:", error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await mongoose.disconnect().catch(() => {});
    });
}

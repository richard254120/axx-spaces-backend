import Accommodation from "../models/Accommodation.js";
import AccommodationImage from "../models/AccommodationImage.js";
import AxxGoListing from "../models/AxxGoListing.js";
import Business from "../models/Business.js";
import Material from "../models/Material.js";
import Property from "../models/Property.js";
import TourismListing from "../models/TourismListing.js";
import User from "../models/User.js";

const MAX_QUERY_LENGTH = 100;
const DEFAULT_LIMIT = 6;
const MAX_LIMIT = 12;

export function escapeSearchRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildSearchFilter(status, regex, idField, textFields) {
  const filter = {
    $or: [
      { [idField]: regex },
      ...textFields.map((field) => ({ [field]: regex })),
    ],
  };
  if (status) filter.status = status;
  return filter;
}

function uniqueValues(values) {
  const seen = new Set();
  return values
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter(Boolean)
    .filter((value) => {
      const key = value.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function locationLabel(...values) {
  return uniqueValues(values).join(", ") || "Kenya";
}

function imageUrls(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((image) => {
      if (typeof image === "string") return image;
      return image?.imageUrl || image?.url || "";
    })
    .filter(Boolean)
    .slice(0, 8);
}

function categoryLabel(value) {
  const text = String(value || "Verified").replace(/[-_]+/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function priceLabel(value, suffix = "") {
  if (value == null || !Number.isFinite(Number(value))) return "Contact for pricing";
  return `KES ${Number(value).toLocaleString("en-KE")}${suffix ? ` ${suffix}` : ""}`;
}

function safeExternalUrl(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value.trim());
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : "";
  } catch {
    return "";
  }
}

function makeResult(type, item, details) {
  const images = imageUrls(details.images);
  return {
    type,
    id: String(item._id),
    listingId: item.listingId || item.agentListingId || "",
    title: details.title,
    description: String(details.description || "").trim().slice(0, 180),
    location: details.location,
    category: details.category,
    price: details.price,
    image: images[0] || details.image || "",
    images,
    href: details.href || "",
    bookingUrl: details.bookingUrl || "",
    phone: details.phone || "",
  };
}

export function toPropertySearchResult(item) {
  return makeResult("properties", item, {
    title: item.title,
    description: item.description,
    location: locationLabel(item.location, item.county),
    category: item.listingType === "sale" ? "For sale" : categoryLabel(item.propertyType),
    price: priceLabel(item.price, item.listingType === "sale" ? "" : "/ month"),
    images: item.images,
    href: `/listings/${item._id}`,
  });
}

export function toAccommodationSearchResult(item, images = []) {
  return makeResult("accommodation", item, {
    title: item.name,
    description: item.description,
    location: locationLabel(item.commonLocation || item.town, item.address, item.county),
    category: categoryLabel(item.type),
    price: priceLabel(item.basePrice, "/ night"),
    images,
    href: `/accommodation/${item._id}`,
  });
}

export function toBusinessSearchResult(item) {
  return makeResult("businesses", item, {
    title: item.name,
    description: item.description,
    location: locationLabel(item.location?.town, item.location?.county),
    category: categoryLabel(item.categories?.[0]),
    price: item.priceRange || "Contact for pricing",
    images: item.images?.length ? item.images : [item.logo],
    href: `/business/${item._id}`,
  });
}

export function toMaterialSearchResult(item) {
  return makeResult("materials", item, {
    title: item.title,
    description: item.description,
    location: locationLabel(item.location, item.county),
    category: categoryLabel(item.category),
    price: priceLabel(item.price),
    images: item.images,
    href: `/quicksales/${item._id}`,
  });
}

export function toTourismSearchResult(item) {
  return makeResult("tourism", item, {
    title: item.name,
    description: item.description,
    location: locationLabel(item.town || item.location, item.address, item.county),
    category: categoryLabel(item.category),
    price: priceLabel(item.price, "/ night"),
    images: item.images,
    bookingUrl: safeExternalUrl(item.bookingUrl),
    phone: item.manager?.whatsapp || item.manager?.phone || "",
  });
}

export function toAgentSearchResult(item) {
  return makeResult("agents", item, {
    title: item.name,
    description: item.agentProfile?.bio,
    location: locationLabel(item.agentProfile?.county || item.county),
    category: "Agent",
    price: "View agent profile",
    image: item.profileImage || item.agentProfile?.photo,
    href: `/agent/profile/${item._id}`,
  });
}

export function toAxxGoSearchResult(item) {
  const period = item.pricePeriod === "per-month"
    ? "/ month"
    : item.pricePeriod === "per-night"
      ? "/ night"
      : "";
  const category = item.categoryFields?.propertyType
    || item.categoryFields?.accommodationType
    || item.categoryFields?.businessName
    || item.categoryFields?.brand
    || item.category;

  return makeResult("axxgo", item, {
    title: item.title,
    description: item.description,
    location: locationLabel(item.location?.area, item.location?.county),
    category: categoryLabel(category),
    price: item.priceType === "contact_for_price" ? "Contact for pricing" : priceLabel(item.price, period),
    images: item.photos,
    href: `/axxjunks/listing/${item._id}`,
  });
}

export async function search(req, res) {
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";

  if (!query) {
    return res.status(400).json({ error: "Enter a name, location or listing ID to search." });
  }
  if (query.length > MAX_QUERY_LENGTH) {
    return res.status(400).json({ error: `Search text must be ${MAX_QUERY_LENGTH} characters or fewer.` });
  }

  const requestedLimit = Number.parseInt(req.query.limit, 10);
  const limit = Math.min(MAX_LIMIT, Math.max(1, requestedLimit || DEFAULT_LIMIT));
  const regex = new RegExp(escapeSearchRegex(query), "i");

  try {
    const agentsPromise = (async () => {
      const agentsWithProperties = await Property.distinct("assignedAgent", {
        status: "approved",
        assignedAgent: { $ne: null },
      });
      const match = buildSearchFilter(
        undefined,
        regex,
        "agentListingId",
        ["name", "county", "agentProfile.county", "agentProfile.bio", "company", "description"]
      );

      return User.find({
        role: "agent",
        $and: [
          {
            $or: [
              { "agentProfile.verificationStatus": "verified" },
              { _id: { $in: agentsWithProperties } },
            ],
          },
          match,
        ],
      })
        .select("name profileImage county agentListingId agentProfile.bio agentProfile.county agentProfile.photo createdAt")
        .sort({ name: 1 })
        .limit(limit)
        .lean();
    })();

    const [properties, accommodations, businesses, materials, tourism, agents, axxgo] = await Promise.all([
      Property.find(buildSearchFilter("approved", regex, "listingId", [
        "title", "description", "location", "county", "propertyType",
      ]))
        .select("title description location county price listingType propertyType images listingId")
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      Accommodation.find(buildSearchFilter("active", regex, "listingId", [
        "name", "description", "address", "county", "town", "commonLocation", "type",
      ]))
        .select("name description address county town commonLocation basePrice type videos listingId")
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()
        .then(async (items) => {
          if (!items.length) return [];
          const images = await AccommodationImage.find({
            accommodation: { $in: items.map((item) => item._id) },
          })
            .select("accommodation imageUrl")
            .sort({ order: 1 })
            .lean();
          const imagesByAccommodation = new Map();
          images.forEach((image) => {
            const key = String(image.accommodation);
            const list = imagesByAccommodation.get(key) || [];
            list.push(image.imageUrl);
            imagesByAccommodation.set(key, list);
          });
          return items.map((item) => [
            item,
            imagesByAccommodation.get(String(item._id)) || [],
          ]);
        }),
      Business.find(buildSearchFilter("approved", regex, "listingId", [
        "name", "description", "categories", "location.town", "location.county",
      ]))
        .select("name description categories location priceRange images logo listingId")
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      Material.find(buildSearchFilter("active", regex, "listingId", [
        "title", "description", "category", "location", "county",
      ]))
        .select("title description category price location county images listingId")
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      TourismListing.find(buildSearchFilter("approved", regex, "listingId", [
        "name", "description", "category", "location", "county", "town", "address",
      ]))
        .select("name category description location county town address price images bookingUrl manager.phone manager.whatsapp listingId")
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      agentsPromise,
      AxxGoListing.find({
        ...buildSearchFilter("active", regex, "listingId", [
          "title", "description", "category", "location.county", "location.area",
          "categoryFields.propertyType", "categoryFields.accommodationType",
          "categoryFields.businessName", "categoryFields.brand",
        ]),
        reportCount: { $lt: 3 },
        expiresAt: { $gt: new Date() },
      })
        .select("category title description price priceType pricePeriod location photos categoryFields.propertyType categoryFields.accommodationType categoryFields.businessName categoryFields.brand listingId")
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
    ]);

    const groups = [
      { id: "properties", label: "Rentals", items: properties.map(toPropertySearchResult) },
      {
        id: "accommodation",
        label: "Accommodation",
        items: accommodations.map(([item, images]) => toAccommodationSearchResult(item, images)),
      },
      { id: "businesses", label: "AxxBiashara", items: businesses.map(toBusinessSearchResult) },
      { id: "materials", label: "QuickSales", items: materials.map(toMaterialSearchResult) },
      { id: "tourism", label: "Tourism", items: tourism.map(toTourismSearchResult) },
      { id: "agents", label: "Agents", items: agents.map(toAgentSearchResult) },
      { id: "axxgo", label: "AxxJunks", items: axxgo.map(toAxxGoSearchResult) },
    ].filter((group) => group.items.length);

    return res.json({
      success: true,
      query,
      total: groups.reduce((sum, group) => sum + group.items.length, 0),
      groups,
    });
  } catch (error) {
    console.error("Global search error:", error);
    return res.status(500).json({ error: "Search is unavailable right now. Please try again." });
  }
}

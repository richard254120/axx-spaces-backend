import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildSearchFilter,
  escapeSearchRegex,
  search,
  toAgentSearchResult,
  toAxxGoSearchResult,
  toTourismSearchResult,
} from "../controllers/searchController.js";

test("search text is escaped before it becomes a regular expression", () => {
  const regex = new RegExp(escapeSearchRegex("9EM.*"), "i");
  assert.equal(regex.test("9EM.*"), true);
  assert.equal(regex.test("9EM00001"), false);
});

test("public search filters include listing IDs and text but no private user IDs", () => {
  const filter = buildSearchFilter("approved", /nairobi/i, "listingId", ["title", "county"]);
  assert.equal(filter.status, "approved");
  assert.deepEqual(filter.$or, [
    { listingId: /nairobi/i },
    { title: /nairobi/i },
    { county: /nairobi/i },
  ]);
  assert.equal(JSON.stringify(filter).includes("axxUserId"), false);
});

test("agent search results only expose public profile fields", () => {
  const result = toAgentSearchResult({
    _id: "507f1f77bcf86cd799439011",
    name: "Public Agent",
    profileImage: "https://example.com/agent.jpg",
    county: "Nairobi",
    agentListingId: "8AG00001",
    axxUserId: "AS4000001",
    email: "private@example.com",
    phone: "0700000000",
    agentProfile: {
      bio: "Verified property agent",
      county: "Nairobi",
      photo: "https://example.com/photo.jpg",
      idNumber: "private-id",
    },
  });

  assert.equal(result.href, "/agent/profile/507f1f77bcf86cd799439011");
  assert.equal(result.listingId, "8AG00001");
  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes("AS4000001"), false);
  assert.equal(serialized.includes("private@example.com"), false);
  assert.equal(serialized.includes("0700000000"), false);
  assert.equal(serialized.includes("private-id"), false);
});

test("AxxJunks search results omit management and network data", () => {
  const result = toAxxGoSearchResult({
    _id: "507f1f77bcf86cd799439012",
    listingId: "6QS00001",
    title: "Used sofa",
    description: "Comfortable three-seater",
    price: 15000,
    priceType: "fixed",
    pricePeriod: "one-off",
    category: "Quick Sales",
    location: { area: "Kilimani", county: "Nairobi" },
    photos: ["https://example.com/sofa.jpg"],
    manageToken: "secret-management-token",
    ip: "127.0.0.1",
    poster: { phone: "0700000000", axxUserId: "AS5000001" },
  });

  const serialized = JSON.stringify(result);
  assert.equal(serialized.includes("secret-management-token"), false);
  assert.equal(serialized.includes("127.0.0.1"), false);
  assert.equal(serialized.includes("0700000000"), false);
  assert.equal(serialized.includes("AS5000001"), false);
});

test("tourism search results only allow web booking URLs", () => {
  const base = {
    _id: "507f1f77bcf86cd799439013",
    listingId: "3TR00001",
    name: "Safari Lodge",
    category: "Safari Camp",
    price: 12000,
    images: [],
    manager: { phone: "0700000000", whatsapp: "0700000000" },
  };

  assert.equal(toTourismSearchResult({ ...base, bookingUrl: "javascript:alert(1)" }).bookingUrl, "");
  assert.equal(
    toTourismSearchResult({ ...base, bookingUrl: "https://example.com/book" }).bookingUrl,
    "https://example.com/book"
  );
});

test("blank searches are rejected before any database query", async () => {
  let statusCode;
  let body;
  await search(
    { query: { q: "   " } },
    {
      status(code) {
        statusCode = code;
        return this;
      },
      json(value) {
        body = value;
        return this;
      },
    }
  );

  assert.equal(statusCode, 400);
  assert.match(body.error, /Enter a name/);
});

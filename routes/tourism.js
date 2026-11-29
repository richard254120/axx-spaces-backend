import express from "express";
import { auth, requireRole } from "../middleware/auth.js";
import upload from "../config/multer.js";
import security from "../middleware/security.js";
import { trackTourismView } from "../middleware/viewTracking.js";
import tourismUpload from "../config/multerTourism.js";
import profileUpload from "../config/multerProfile.js";
import {
  getListings,
  getFeatured,
  getStats,
  getCategories,
  getListingById,
  getMyListings,
  getOwnerProfile,
  updateOwnerProfile,
  getOwnerListing,
  updateOwnerListing,
  createListing,
  registerProviderListing,
  addReview,
  incrementView,
  updateListingStatus,
} from "../controllers/tourismController.js";

const router = express.Router();

router.get("/stats", getStats);
router.get("/featured", getFeatured);
router.get("/categories", getCategories);

// Owner portal (must be before /:id)
router.get("/owner/profile", auth, requireRole("host", "admin", "provider"), getOwnerProfile);
router.patch("/owner/profile", auth, requireRole("host", "admin", "provider"), profileUpload.single("avatar"), updateOwnerProfile);
router.get("/owner/listings/:id", auth, requireRole("host", "admin", "provider"), getOwnerListing);
router.patch(
  "/owner/listings/:id",
  auth,
  requireRole("host", "admin", "provider"),
  security.uploadLimiter,
  tourismUpload.fields([
    { name: "images", maxCount: 20 },
    { name: "videos", maxCount: 10 },
  ]),
  updateOwnerListing
);

router.get("/my", auth, requireRole("host", "admin", "provider"), getMyListings);
router.get("/", getListings);

router.post("/register", tourismUpload.fields([
  { name: "images", maxCount: 20 },
  { name: "videos", maxCount: 10 },
]), registerProviderListing);
router.post("/", auth, requireRole("host", "admin", "provider"), upload.array("images", 50), createListing);

router.get("/:id", trackTourismView, getListingById);
router.patch("/:id/view", incrementView);
router.post("/:id/reviews", addReview);
router.patch("/:id/status", auth, updateListingStatus);

// ====================== UPDATE TOURISM LISTING (ADMIN EDIT) ======================
router.patch("/:id", auth, async (req, res) => {
  try {
    if (req.user.role !== "admin") {
      return res.status(403).json({ error: " Access denied. Admin only." });
    }
    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      Object.keys(req.body).some((key) => key.startsWith("$"))
    ) {
      return res.status(400).json({ error: "Invalid tourism update payload" });
    }

    const editableFields = [
      "name", "category", "description", "location", "county", "town", "address",
      "mapLink", "coordinates", "price", "weekendPrice", "peakPrice", "amenities",
      "roomTypes", "policies", "bookingUrl", "manager", "advertisingPackage", "color",
      "tag", "shortDesc", "images", "videos", "status", "isFeatured", "verificationBadges",
    ];
    const update = {};
    editableFields.forEach((field) => {
      if (Object.hasOwn(req.body, field)) update[field] = req.body[field];
    });
    if (Object.keys(update).length === 0) {
      return res.status(400).json({ error: "No editable tourism fields supplied" });
    }

    const TourismListing = (await import("../models/TourismListing.js")).default;
    const tourism = await TourismListing.findByIdAndUpdate(
      req.params.id,
      update,
      { new: true, runValidators: true }
    );
    if (!tourism) return res.status(404).json({ error: " Tourism listing not found" });
    res.json({ success: true, tourism });
  } catch (error) {
    console.error(" Update tourism error:", error);
    res.status(500).json({ error: error.message });
  }
});

export default router;

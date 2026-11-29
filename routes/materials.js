import express from "express";
// QuickSales listings (legacy path/module name: materials)
import { auth } from "../middleware/auth.js";
import upload from "../config/multer.js";
import security from "../middleware/security.js";
import { trackMaterialView } from "../middleware/viewTracking.js";
import {
  createMaterial,
  getApprovedMaterials,
  getMyMaterials,
  getMaterialById,
  approveMaterial,
  rejectMaterial,
  markAsSold,
  updateMaterial,
  deleteMaterial
} from "../controllers/materialController.js";

const router = express.Router();

router.post("/create", auth, security.uploadLimiter, upload.array("images", 8), createMaterial);
router.get("/", getApprovedMaterials);
router.get("/:id", trackMaterialView, getMaterialById);
router.get("/seller/my-materials", auth, getMyMaterials);
router.patch("/:id/approve", auth, approveMaterial);
router.patch("/:id/reject", auth, rejectMaterial);
router.patch("/:id/sold", auth, markAsSold);
// Seller edit — must come before the generic admin PATCH /:id route
router.patch("/:id/update", auth, upload.array("images", 8), updateMaterial);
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
      return res.status(400).json({ error: "Invalid material update payload" });
    }

    const editableFields = [
      "title", "description", "category", "subcategory", "price", "quantity",
      "condition", "images", "location", "county", "lat", "lng", "sellerName",
      "sellerPhone", "status", "isVerified", "isFeatured", "promotionTier",
      "promotionStartDate", "promotionEndDate", "verificationBadges",
    ];
    const update = {};
    editableFields.forEach((field) => {
      if (Object.hasOwn(req.body, field)) update[field] = req.body[field];
    });
    if (Object.keys(update).length === 0) {
      return res.status(400).json({ error: "No editable material fields supplied" });
    }

    const Material = (await import("../models/Material.js")).default;
    const material = await Material.findByIdAndUpdate(
      req.params.id,
      update,
      { new: true, runValidators: true }
    );
    if (!material) return res.status(404).json({ error: " Material not found" });
    res.json({ success: true, material });
  } catch (error) {
    console.error(" Update material error:", error);
    res.status(500).json({ error: error.message });
  }
});
router.delete("/:id", auth, deleteMaterial);

export default router;
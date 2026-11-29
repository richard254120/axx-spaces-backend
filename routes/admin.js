import express from "express";
import Property from "../models/Property.js";
import Material from "../models/Material.js";
import User from "../models/User.js";
import TourismListing from "../models/TourismListing.js";
import SellerVerification from "../models/SellerVerification.js";
import Business from "../models/Business.js";
import Notification from "../models/Notification.js";
import AuditLog from "../models/AuditLog.js";
import Accommodation from "../models/Accommodation.js";
import AccommodationImage from "../models/AccommodationImage.js";
import { protect, adminOnly } from "../middleware/auth.js";
import { sendPropertyApprovalEmail, sendMaterialApprovalEmail, sendTourismApprovalEmail, sendMoverApprovalEmail } from "../utils/email.js";

const router = express.Router();

// ====================== GET ALL PENDING ITEMS ======================
router.get("/pending", protect, adminOnly, async (req, res) => {
  try {
    const [pendingProperties, pendingMaterials, pendingTourism, pendingMovers, pendingSellers, pendingBusinesses, pendingAccommodationsRaw] = await Promise.all([
      Property.find({ status: "pending" }).populate("owner", "name email phone axxUserId").populate("assignedAgent", "name agentProfile axxUserId agentListingId").sort({ createdAt: -1 }),
      Material.find({ status: "pending" }).populate("seller", "name email phone axxUserId").sort({ createdAt: -1 }),
      TourismListing.find({ status: "pending" }).populate("owner", "name email phone axxUserId").sort({ createdAt: -1 }),
      User.find({ role: "mover", status: "pending" }).select("+axxUserId").sort({ createdAt: -1 }),
      SellerVerification.find({ status: "pending" }).populate("seller", "name email phone axxUserId").sort({ createdAt: -1 }),
      Business.find({ status: "pending" }).populate("owner", "name email phone axxUserId").sort({ createdAt: -1 }),
      Accommodation.find({ status: { $in: ["pending_review", "pending"] } }).populate("owner", "name email phone axxUserId").populate("assignedAgent", "name agentProfile axxUserId agentListingId").sort({ createdAt: -1 }),
    ]);

    // Populate images for pending accommodations
    const accIds = pendingAccommodationsRaw.map(a => a._id);
    const accImages = await AccommodationImage.find({ accommodation: { $in: accIds } }).sort({ order: 1 });
    const accImagesMap = {};
    accImages.forEach(img => {
      const accIdStr = img.accommodation.toString();
      if (!accImagesMap[accIdStr]) accImagesMap[accIdStr] = [];
      accImagesMap[accIdStr].push(img);
    });

    const pendingAccommodations = pendingAccommodationsRaw.map(acc => ({
      ...acc.toObject(),
      images: accImagesMap[acc._id.toString()] || [],
    }));

    res.json({
      properties: pendingProperties,
      materials: pendingMaterials,
      tourism: pendingTourism,
      movers: pendingMovers,
      sellers: pendingSellers,
      businesses: pendingBusinesses,
      accommodations: pendingAccommodations,
    });
  } catch (error) {
    console.error(" Get pending items error:", error);
    res.status(500).json({ error: error.message || "Failed to fetch pending items" });
  }
});

// ====================== GET ALL ITEMS (for admin overview) ======================
router.get("/all", protect, adminOnly, async (req, res) => {
  try {
    const { type, status } = req.query;

    let data;
    switch (type) {
      case "properties":
        data = await Property.find(status ? { status } : {})
          .populate("owner", "name email phone axxUserId")
          .populate("assignedAgent", "name agentProfile axxUserId agentListingId")
          .sort({ createdAt: -1 });
        break;
      case "materials":
        //  FIXED: Map "approved" status to "active" for materials
        const materialStatus = status === "approved" ? "active" : status;
        data = await Material.find(materialStatus ? { status: materialStatus } : {})
          .populate("seller", "name email phone axxUserId")
          .sort({ createdAt: -1 });
        break;
      case "tourism":
        data = await TourismListing.find(status ? { status } : {})
          .populate("owner", "name email phone axxUserId")
          .sort({ createdAt: -1 });
        break;
      case "movers":
        data = await User.find({ role: "mover", ...(status ? { status } : {}) })
          .select("+axxUserId")
          .sort({ createdAt: -1 });
        break;
      case "sellers":
        data = await SellerVerification.find(status ? { status } : {})
          .populate("seller", "name email phone axxUserId")
          .sort({ createdAt: -1 });
        break;
      case "accommodations":
        let accStatusFilter = {};
        if (status) {
          if (status === "pending" || status === "pending_review") {
            accStatusFilter = { status: { $in: ["pending_review", "pending"] } };
          } else if (status === "approved" || status === "active") {
            accStatusFilter = { status: "active" };
          } else if (status === "rejected" || status === "inactive") {
            accStatusFilter = { status: "inactive" };
          } else {
            accStatusFilter = { status };
          }
        }
        const accList = await Accommodation.find(accStatusFilter)
          .populate("owner", "name email phone axxUserId")
          .populate("assignedAgent", "name agentProfile axxUserId agentListingId")
          .sort({ createdAt: -1 });

        const accItemIds = accList.map(a => a._id);
        const allAccImgs = await AccommodationImage.find({ accommodation: { $in: accItemIds } }).sort({ order: 1 });
        const allAccImgsMap = {};
        allAccImgs.forEach(img => {
          const accIdStr = img.accommodation.toString();
          if (!allAccImgsMap[accIdStr]) allAccImgsMap[accIdStr] = [];
          allAccImgsMap[accIdStr].push(img);
        });

        data = accList.map(acc => ({
          ...acc.toObject(),
          images: allAccImgsMap[acc._id.toString()] || [],
        }));
        break;
      case "sold":
        // Get all sold items across different types
        const [soldProperties, soldMaterials, soldTourism] = await Promise.all([
          Property.find({ status: "sold" }).populate("owner", "name email phone axxUserId").populate("assignedAgent", "name agentProfile axxUserId agentListingId").sort({ createdAt: -1 }),
          Material.find({ status: "sold" }).populate("seller", "name email phone axxUserId").sort({ createdAt: -1 }),
          TourismListing.find({ status: "sold" }).populate("owner", "name email phone axxUserId").sort({ createdAt: -1 }),
        ]);
        data = [
          ...soldProperties.map(item => ({ ...item.toObject(), itemType: "property" })),
          ...soldMaterials.map(item => ({ ...item.toObject(), itemType: "material" })),
          ...soldTourism.map(item => ({ ...item.toObject(), itemType: "tourism" })),
        ];
        break;
      default:
        return res.status(400).json({ error: " Invalid type parameter" });
    }

    res.json(data);
  } catch (error) {
    console.error(" Get all items error:", error);
    res.status(500).json({ error: error.message || "Failed to fetch items" });
  }
});

// ====================== APPROVE PROPERTY ======================
router.patch("/properties/:id/approve", protect, adminOnly, async (req, res) => {
  try {
    const property = await Property.findByIdAndUpdate(
      req.params.id,
      { status: "approved" },
      { new: true }
    ).populate("owner", "email axxUserId");

    if (!property) return res.status(404).json({ error: " Property not found" });

    await sendPropertyApprovalEmail(property.owner.email, property.title);
    res.json({ success: true, message: " Property approved", property });
  } catch (error) {
    console.error(" Approve property error:", error);
    res.status(500).json({ error: error.message || "Failed to approve property" });
  }
});

// ====================== REJECT PROPERTY ======================
router.patch("/properties/:id/reject", protect, adminOnly, async (req, res) => {
  try {
    const property = await Property.findByIdAndUpdate(
      req.params.id,
      { status: "rejected" },
      { new: true }
    );

    if (!property) return res.status(404).json({ error: " Property not found" });

    res.json({ success: true, message: " Property rejected", property });
  } catch (error) {
    console.error(" Reject property error:", error);
    res.status(500).json({ error: error.message || "Failed to reject property" });
  }
});

// ====================== APPROVE MATERIAL ======================
router.patch("/materials/:id/approve", protect, adminOnly, async (req, res) => {
  try {
    const material = await Material.findByIdAndUpdate(
      req.params.id,
      { status: "active", isVerified: true },
      { new: true }
    ).populate("seller", "email axxUserId");

    if (!material) return res.status(404).json({ error: " Material not found" });

    await sendMaterialApprovalEmail(material.seller.email, material.title);
    res.json({ success: true, message: " Material approved", material });
  } catch (error) {
    console.error(" Approve material error:", error);
    res.status(500).json({ error: error.message || "Failed to approve material" });
  }
});

// ====================== REJECT MATERIAL ======================
router.patch("/materials/:id/reject", protect, adminOnly, async (req, res) => {
  try {
    const material = await Material.findByIdAndUpdate(
      req.params.id,
      { status: "rejected" },
      { new: true }
    );

    if (!material) return res.status(404).json({ error: " Material not found" });

    res.json({ success: true, message: " Material rejected", material });
  } catch (error) {
    console.error(" Reject material error:", error);
    res.status(500).json({ error: error.message || "Failed to reject material" });
  }
});

// ====================== APPROVE TOURISM ======================
router.patch("/tourism/:id/approve", protect, adminOnly, async (req, res) => {
  try {
    const tourism = await TourismListing.findByIdAndUpdate(
      req.params.id,
      { status: "approved" },
      { new: true }
    ).populate("owner", "email axxUserId");

    if (!tourism) return res.status(404).json({ error: " Tourism listing not found" });

    await sendTourismApprovalEmail(tourism.owner.email, tourism.name);
    res.json({ success: true, message: " Tourism listing approved", tourism });
  } catch (error) {
    console.error(" Approve tourism error:", error);
    res.status(500).json({ error: error.message || "Failed to approve tourism listing" });
  }
});

// ====================== REJECT TOURISM ======================
router.patch("/tourism/:id/reject", protect, adminOnly, async (req, res) => {
  try {
    const tourism = await TourismListing.findByIdAndUpdate(
      req.params.id,
      { status: "rejected" },
      { new: true }
    );

    if (!tourism) return res.status(404).json({ error: " Tourism listing not found" });

    res.json({ success: true, message: " Tourism listing rejected", tourism });
  } catch (error) {
    console.error(" Reject tourism error:", error);
    res.status(500).json({ error: error.message || "Failed to reject tourism listing" });
  }
});

// ====================== APPROVE ACCOMMODATION ======================
router.patch("/accommodations/:id/approve", protect, adminOnly, async (req, res) => {
  try {
    const accommodation = await Accommodation.findByIdAndUpdate(
      req.params.id,
      { status: "active" },
      { new: true }
    ).populate("owner", "name email phone axxUserId");

    if (!accommodation) return res.status(404).json({ error: " Accommodation not found" });

    res.json({ success: true, message: " Accommodation approved", accommodation });
  } catch (error) {
    console.error(" Approve accommodation error:", error);
    res.status(500).json({ error: error.message || "Failed to approve accommodation" });
  }
});

// ====================== REJECT ACCOMMODATION ======================
router.patch("/accommodations/:id/reject", protect, adminOnly, async (req, res) => {
  try {
    const accommodation = await Accommodation.findByIdAndUpdate(
      req.params.id,
      { status: "inactive" },
      { new: true }
    );

    if (!accommodation) return res.status(404).json({ error: " Accommodation not found" });

    res.json({ success: true, message: " Accommodation rejected", accommodation });
  } catch (error) {
    console.error(" Reject accommodation error:", error);
    res.status(500).json({ error: error.message || "Failed to reject accommodation" });
  }
});

// ====================== APPROVE MOVER ======================
router.patch("/movers/:id/approve", protect, adminOnly, async (req, res) => {
  try {
    const mover = await User.findByIdAndUpdate(
      req.params.id,
      { isApproved: true, status: "approved" },
      { new: true, select: "+axxUserId" }
    );

    if (!mover) return res.status(404).json({ error: " Mover not found" });

    await sendMoverApprovalEmail(mover.email, mover.name);
    res.json({ success: true, message: " Mover approved", mover });
  } catch (error) {
    console.error(" Approve mover error:", error);
    res.status(500).json({ error: error.message || "Failed to approve mover" });
  }
});

// ====================== REJECT MOVER ======================
router.patch("/movers/:id/reject", protect, adminOnly, async (req, res) => {
  try {
    const mover = await User.findByIdAndUpdate(
      req.params.id,
      { isApproved: false, status: "rejected" },
      { new: true, select: "+axxUserId" }
    );

    if (!mover) return res.status(404).json({ error: " Mover not found" });

    res.json({ success: true, message: " Mover rejected", mover });
  } catch (error) {
    console.error(" Reject mover error:", error);
    res.status(500).json({ error: error.message || "Failed to reject mover" });
  }
});

// ====================== APPROVE SELLER ======================
router.patch("/sellers/:id/approve", protect, adminOnly, async (req, res) => {
  try {
    const seller = await SellerVerification.findByIdAndUpdate(
      req.params.id,
      { status: "verified", verifiedAt: new Date() },
      { new: true }
    ).populate("seller", "email axxUserId");

    if (!seller) return res.status(404).json({ error: " Seller verification not found" });

    // Also update the user's isApproved status
    await User.findByIdAndUpdate(seller.seller._id, { isApproved: true });

    res.json({ success: true, message: " Seller verified", seller });
  } catch (error) {
    console.error(" Approve seller error:", error);
    res.status(500).json({ error: error.message || "Failed to approve seller" });
  }
});

// ====================== REJECT SELLER ======================
router.patch("/sellers/:id/reject", protect, adminOnly, async (req, res) => {
  try {
    const seller = await SellerVerification.findByIdAndUpdate(
      req.params.id,
      { status: "rejected", rejectionReason: req.body.reason || "" },
      { new: true }
    );

    if (!seller) return res.status(404).json({ error: " Seller verification not found" });

    res.json({ success: true, message: " Seller rejected", seller });
  } catch (error) {
    console.error(" Reject seller error:", error);
    res.status(500).json({ error: error.message || "Failed to reject seller" });
  }
});

// ====================== GET DASHBOARD STATS ======================
router.get("/stats", protect, adminOnly, async (req, res) => {
  try {
    const [
      totalProperties,
      pendingProperties,
      totalMaterials,
      pendingMaterials,
      totalTourism,
      pendingTourism,
      totalMovers,
      pendingMovers,
      totalSellers,
      pendingSellers,
      totalBusinesses,
      pendingBusinesses,
      totalAccommodations,
      pendingAccommodations,
    ] = await Promise.all([
      Property.countDocuments(),
      Property.countDocuments({ status: "pending" }),
      Material.countDocuments(),
      Material.countDocuments({ status: "pending" }),
      TourismListing.countDocuments(),
      TourismListing.countDocuments({ status: "pending" }),
      User.countDocuments({ role: "mover" }),
      User.countDocuments({ role: "mover", status: "pending" }),
      SellerVerification.countDocuments(),
      SellerVerification.countDocuments({ status: "pending" }),
      Business.countDocuments(),
      Business.countDocuments({ status: "pending" }),
      Accommodation.countDocuments(),
      Accommodation.countDocuments({ status: { $in: ["pending_review", "pending"] } }),
    ]);

    res.json({
      properties: { total: totalProperties, pending: pendingProperties },
      materials: { total: totalMaterials, pending: pendingMaterials },
      tourism: { total: totalTourism, pending: pendingTourism },
      movers: { total: totalMovers, pending: pendingMovers },
      sellers: { total: totalSellers, pending: pendingSellers },
      businesses: { total: totalBusinesses, pending: pendingBusinesses },
      accommodations: { total: totalAccommodations, pending: pendingAccommodations },
    });
  } catch (error) {
    console.error(" Get stats error:", error);
    res.status(500).json({ error: error.message || "Failed to fetch stats" });
  }
});

// ====================== GET ACTIVITY / ENGAGEMENT STATS ======================
// Returns daily series + headline numbers for registrations, logins, edits and
// listing submissions (Properties, QuickSales/Materials, Businesses, Accommodations).
router.get("/activity", protect, adminOnly, async (req, res) => {
  try {
    const DAYS = Math.min(Math.max(parseInt(req.query.days, 10) || 14, 2), 90);

    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - (DAYS - 1));

    // Build empty day buckets, then fill from aggregations.
    const buckets = [];
    for (let i = 0; i < DAYS; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      buckets.push({
        key: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      });
    }
    const idx = {};
    buckets.forEach((b, i) => { idx[b.key] = i; });

    // Daily counts of a model's date field (createdAt / lastLogin).
    const dailyOf = async (Model, field) => {
      const arr = new Array(DAYS).fill(0);
      const rows = await Model.aggregate([
        { $match: { [field]: { $gte: start } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$" + field } }, n: { $sum: 1 } } },
      ]);
      rows.forEach((r) => { if (idx[r._id] != null) arr[idx[r._id]] = r.n; });
      return arr;
    };

    // Daily counts of items edited after creation (updatedAt > createdAt).
    const dailyEdits = async (Model) => {
      const arr = new Array(DAYS).fill(0);
      const rows = await Model.aggregate([
        { $match: { updatedAt: { $gte: start }, $expr: { $gt: ["$updatedAt", "$createdAt"] } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$updatedAt" } }, n: { $sum: 1 } } },
      ]);
      rows.forEach((r) => { if (idx[r._id] != null) arr[idx[r._id]] = r.n; });
      return arr;
    };

    const add = (a, b) => a.map((v, i) => v + (b[i] || 0));
    const sum = (a) => a.reduce((x, y) => x + y, 0);

    const [
      regSeries,
      loginSeries,
      propSeries,
      matSeries,
      bizSeries,
      accSeries,
      editProp,
      editMat,
      editBiz,
      editAcc,
      totalUsers,
      loggedOnce,
      auditSeries,
    ] = await Promise.all([
      dailyOf(User, "createdAt"),
      dailyOf(User, "lastLogin"),
      dailyOf(Property, "createdAt"),
      dailyOf(Material, "createdAt"),
      dailyOf(Business, "createdAt"),
      dailyOf(Accommodation, "createdAt"),
      dailyEdits(Property),
      dailyEdits(Material),
      dailyEdits(Business),
      dailyEdits(Accommodation),
      User.countDocuments(),
      User.countDocuments({ loginCount: { $gt: 0 } }),
      dailyOf(AuditLog, "createdAt"),
    ]);

    const submitSeries = add(add(propSeries, matSeries), add(bizSeries, accSeries));
    const editSeries = add(add(editProp, editMat), add(editBiz, editAcc));

    res.json({
      success: true,
      data: {
        days: DAYS,
        labels: buckets.map((b) => b.label),
        series: {
          registrations: regSeries,
          logins: loginSeries,
          submissions: submitSeries,
          edits: editSeries,
          audits: auditSeries,
        },
        growth: {
          properties: propSeries,
          materials: matSeries,
          businesses: bizSeries,
          accommodations: accSeries,
        },
        totals: {
          registered: totalUsers,
          registeredPeriod: sum(regSeries),
          loggedPeriod: sum(loginSeries),
          loggedEver: loggedOnce,
          submissionsPeriod: sum(submitSeries),
          editsPeriod: sum(editSeries),
          auditActionsPeriod: sum(auditSeries),
        },
      },
    });
  } catch (error) {
    console.error(" Get activity error:", error);
    res.status(500).json({ error: error.message || "Failed to fetch activity" });
  }
});

// ====================== GET ALL USERS ======================
router.get("/users", protect, adminOnly, async (req, res) => {
  try {
    const { role, status } = req.query;

    let filter = {};
    if (role) filter.role = role;
    if (status) filter.status = status;

    const users = await User.find(filter)
      .select("+axxUserId -password")
      .sort({ createdAt: -1 });

    res.json({ success: true, users });
  } catch (error) {
    console.error(" Get users error:", error);
    res.status(500).json({ error: error.message || "Failed to fetch users" });
  }
});

// ====================== GET PUBLIC USERS (for main website) ======================
router.get("/public/users", async (req, res) => {
  try {
    const { role, search } = req.query;

    let filter = { role: { $ne: "admin" } }; // Exclude admins
    if (role && role !== "all") filter.role = role;
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: "i" } }
      ];
    }

    const users = await User.find(filter)
      .select("name profileImage role county createdAt phone agentListingId")
      .sort({ createdAt: -1 });

    res.json({ success: true, users });
  } catch (error) {
    console.error(" Get public users error:", error);
    res.status(500).json({ error: error.message || "Failed to fetch users" });
  }
});

// ====================== DELETE USER ======================
router.delete("/users/:id", protect, adminOnly, async (req, res) => {
  try {
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ error: " User not found" });

    // Also delete user's properties, materials, and tourism listings
    await Property.deleteMany({ owner: req.params.id });
    await Material.deleteMany({ seller: req.params.id });
    await TourismListing.deleteMany({ owner: req.params.id });

    res.json({ success: true, message: " User deleted successfully" });
  } catch (error) {
    console.error(" Delete user error:", error);
    res.status(500).json({ error: error.message || "Failed to delete user" });
  }
});

// ====================== DELETE PROPERTY ======================
router.delete("/properties/:id", protect, adminOnly, async (req, res) => {
  try {
    const property = await Property.findByIdAndDelete(req.params.id);
    if (!property) return res.status(404).json({ error: " Property not found" });

    res.json({ success: true, message: " Property deleted successfully" });
  } catch (error) {
    console.error(" Delete property error:", error);
    res.status(500).json({ error: error.message || "Failed to delete property" });
  }
});

// ====================== DELETE MATERIAL ======================
router.delete("/materials/:id", protect, adminOnly, async (req, res) => {
  try {
    console.log("Attempting to delete material with ID:", req.params.id);
    const material = await Material.findByIdAndDelete(req.params.id);
    if (!material) {
      console.log("Material not found with ID:", req.params.id);
      return res.status(404).json({ error: " Material not found" });
    }
    console.log("Material deleted successfully:", material._id);
    res.json({ success: true, message: " Material deleted successfully" });
  } catch (error) {
    console.error(" Delete material error:", error);
    res.status(500).json({ error: error.message || "Failed to delete material" });
  }
});

// ====================== DELETE TOURISM ======================
router.delete("/tourism/:id", protect, adminOnly, async (req, res) => {
  try {
    const tourism = await TourismListing.findByIdAndDelete(req.params.id);
    if (!tourism) return res.status(404).json({ error: " Tourism listing not found" });

    res.json({ success: true, message: " Tourism listing deleted successfully" });
  } catch (error) {
    console.error(" Delete tourism error:", error);
    res.status(500).json({ error: error.message || "Failed to delete tourism listing" });
  }
});

// ====================== DELETE ACCOMMODATION ======================
router.delete("/accommodations/:id", protect, adminOnly, async (req, res) => {
  try {
    const accommodation = await Accommodation.findByIdAndDelete(req.params.id);
    if (!accommodation) return res.status(404).json({ error: " Accommodation not found" });

    res.json({ success: true, message: " Accommodation deleted successfully" });
  } catch (error) {
    console.error(" Delete accommodation error:", error);
    res.status(500).json({ error: error.message || "Failed to delete accommodation" });
  }
});

// ====================== DELETE MOVER ======================
router.delete("/movers/:id", protect, adminOnly, async (req, res) => {
  try {
    const mover = await User.findByIdAndDelete(req.params.id);
    if (!mover) return res.status(404).json({ error: " Mover not found" });

    res.json({ success: true, message: " Mover deleted successfully" });
  } catch (error) {
    console.error(" Delete mover error:", error);
    res.status(500).json({ error: error.message || "Failed to delete mover" });
  }
});

// ====================== VIEW STATISTICS ======================
router.get("/view-stats", protect, adminOnly, async (req, res) => {
  try {
    const { type, category, startDate, endDate } = req.query;

    let data = {};
    const dateFilter = {};
    if (startDate || endDate) {
      dateFilter.createdAt = {};
      if (startDate) dateFilter.createdAt.$gte = new Date(startDate);
      if (endDate) dateFilter.createdAt.$lte = new Date(endDate);
    }

    switch (type) {
      case "properties":
        const propertyFilter = { ...dateFilter };
        if (category) propertyFilter.propertyType = category;
        data = await Property.aggregate([
          { $match: propertyFilter },
          {
            $group: {
              _id: "$propertyType",
              totalViews: { $sum: "$views" },
              totalItems: { $sum: 1 },
              avgViews: { $avg: "$views" }
            }
          },
          { $sort: { totalViews: -1 } }
        ]);
        break;

      case "materials":
        const materialFilter = { ...dateFilter };
        if (category) materialFilter.category = category;
        data = await Material.aggregate([
          { $match: materialFilter },
          {
            $group: {
              _id: "$category",
              totalViews: { $sum: "$views" },
              totalItems: { $sum: 1 },
              avgViews: { $avg: "$views" }
            }
          },
          { $sort: { totalViews: -1 } }
        ]);
        break;

      case "tourism":
        const tourismFilter = { ...dateFilter };
        if (category) tourismFilter.category = category;
        data = await TourismListing.aggregate([
          { $match: tourismFilter },
          {
            $group: {
              _id: "$category",
              totalViews: { $sum: "$views" },
              totalItems: { $sum: 1 },
              avgViews: { $avg: "$views" }
            }
          },
          { $sort: { totalViews: -1 } }
        ]);
        break;

      default:
        // Get all stats
        const propertyStats = await Property.aggregate([
          { $match: dateFilter },
          {
            $group: {
              _id: "$propertyType",
              totalViews: { $sum: "$views" },
              totalItems: { $sum: 1 }
            }
          }
        ]);

        const materialStats = await Material.aggregate([
          { $match: dateFilter },
          {
            $group: {
              _id: "$category",
              totalViews: { $sum: "$views" },
              totalItems: { $sum: 1 }
            }
          }
        ]);

        const tourismStats = await TourismListing.aggregate([
          { $match: dateFilter },
          {
            $group: {
              _id: "$category",
              totalViews: { $sum: "$views" },
              totalItems: { $sum: 1 }
            }
          }
        ]);

        data = {
          properties: propertyStats,
          materials: materialStats,
          tourism: tourismStats
        };
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error(" Get view stats error:", error);
    res.status(500).json({ error: error.message || "Failed to fetch view statistics" });
  }
});

// ====================== TOP VIEWED ITEMS ======================
router.get("/top-viewed", protect, adminOnly, async (req, res) => {
  try {
    const { type, limit = 10 } = req.query;
    const limitNum = parseInt(limit);

    let data = {};

    switch (type) {
      case "properties":
        data = await Property.find()
          .sort({ views: -1 })
          .limit(limitNum)
          .populate("owner", "name email axxUserId")
          .select("title location propertyType views owner createdAt");
        break;

      case "materials":
        data = await Material.find()
          .sort({ views: -1 })
          .limit(limitNum)
          .populate("seller", "name email axxUserId")
          .select("title category condition views seller createdAt");
        break;

      case "tourism":
        data = await TourismListing.find()
          .sort({ views: -1 })
          .limit(limitNum)
          .populate("owner", "name email axxUserId")
          .select("title category location views owner createdAt");
        break;

      default:
        data = {
          properties: await Property.find()
            .sort({ views: -1 })
            .limit(limitNum)
            .select("title location propertyType views createdAt"),
          materials: await Material.find()
            .sort({ views: -1 })
            .limit(limitNum)
            .select("title category condition views createdAt"),
          tourism: await TourismListing.find()
            .sort({ views: -1 })
            .limit(limitNum)
            .select("title category location views createdAt")
        };
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error(" Get top viewed error:", error);
    res.status(500).json({ error: error.message || "Failed to fetch top viewed items" });
  }
});

// ====================== GET ALL NOTIFICATIONS (Unified) ======================
router.get("/notifications", protect, adminOnly, async (req, res) => {
  try {
    // Fetch payment notifications (excluding item_request notifications)
    const paymentNotifications = await Notification.find({ type: { $ne: "item_request" }, read: false })
      .sort({ createdAt: -1 })
      .limit(50);

    // Fetch item request notifications for this admin user only
    const itemRequestNotifications = await Notification.find({ type: "item_request", userId: req.user._id, read: false })
      .sort({ createdAt: -1 })
      .limit(50);

    // Fetch pending approval items
    const [
      pendingProperties,
      pendingMaterials,
      pendingTourism,
      pendingMovers,
      pendingSellers,
      pendingBusinesses,
      pendingAccommodations,
    ] = await Promise.all([
      Property.find({ status: "pending" })
        .populate("owner", "name email phone axxUserId")
        .sort({ createdAt: -1 })
        .limit(20),
      Material.find({ status: "pending" })
        .populate("seller", "name email phone axxUserId")
        .sort({ createdAt: -1 })
        .limit(20),
      TourismListing.find({ status: "pending" })
        .populate("owner", "name email phone axxUserId")
        .sort({ createdAt: -1 })
        .limit(20),
      User.find({ role: "mover", status: "pending" })
        .select("+axxUserId")
        .sort({ createdAt: -1 })
        .limit(20),
      SellerVerification.find({ status: "pending" })
        .populate("seller", "name email phone axxUserId")
        .sort({ createdAt: -1 })
        .limit(20),
      Business.find({ status: "pending" })
        .populate("owner", "name email phone axxUserId")
        .sort({ createdAt: -1 })
        .limit(20),
      Accommodation.find({ status: { $in: ["pending_review", "pending"] } })
        .populate("owner", "name email phone axxUserId")
        .sort({ createdAt: -1 })
        .limit(20),
    ]);

    // Fetch pending announcements from businesses
    const businessesWithPendingAnnouncements = await Business.find({
      "announcements.status": "pending"
    }).populate("owner", "name email phone axxUserId");

    const pendingAnnouncements = [];
    businessesWithPendingAnnouncements.forEach(business => {
      business.announcements.forEach(announcement => {
        if (announcement.status === "pending") {
          pendingAnnouncements.push({
            ...announcement.toObject(),
            businessId: business._id,
            businessName: business.name,
            owner: business.owner,
          });
        }
      });
    });

    // Transform pending items into notification format
    const transformToNotification = (item, type) => ({
      _id: item._id,
      type,
      title: item.title || item.name || item.businessName || "—",
      category: item.category || item.county || item.vehicleType || item.type || "—",
      owner: item.owner || item.seller,
      ownerName: item.owner?.name || item.seller?.name || item.name || "—",
      ownerPhone: item.owner?.phone || item.seller?.phone || item.phone || "—",
      ownerEmail: item.owner?.email || item.seller?.email || item.email || "—",
      status: "pending",
      createdAt: item.createdAt,
      isPayment: false,
    });

    const allNotifications = [
      ...paymentNotifications.filter(n => n.type !== "item_request").map(n => ({ ...n.toObject(), isPayment: true })),
      ...itemRequestNotifications.map(n => ({
        ...n.toObject(),
        type: "item_request",
        title: `Custom Request: ${n.userName || "User"}`,
        ownerName: n.userName,
        ownerPhone: n.userPhone,
        ownerEmail: n.userEmail,
        status: n.status,
        isPayment: false,
      })),
      ...pendingProperties.map(p => transformToNotification(p, "property")),
      ...pendingMaterials.map(m => transformToNotification(m, "material")),
      ...pendingTourism.map(t => transformToNotification(t, "tourism")),
      ...pendingMovers.map(m => transformToNotification(m, "mover")),
      ...pendingSellers.map(s => transformToNotification(s, "seller")),
      ...pendingBusinesses.map(b => transformToNotification(b, "business")),
      ...pendingAccommodations.map(a => transformToNotification(a, "accommodation")),
      ...pendingAnnouncements.map(a => ({
        ...a,
        type: "announcement",
        title: a.title,
        businessName: a.businessName,
        owner: a.owner,
        ownerName: a.owner?.name || a.submitterName || "—",
        ownerPhone: a.owner?.phone || "—",
        ownerEmail: a.owner?.email || "—",
        status: "pending",
        isPayment: false,
      })),
    ];

    // Sort by createdAt descending
    allNotifications.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    res.json({
      notifications: allNotifications,
      summary: {
        total: allNotifications.length,
        payments: paymentNotifications.filter(n => n.type !== "item_request").length,
        itemRequests: itemRequestNotifications.length,
        properties: pendingProperties.length,
        materials: pendingMaterials.length,
        tourism: pendingTourism.length,
        movers: pendingMovers.length,
        sellers: pendingSellers.length,
        businesses: pendingBusinesses.length,
        announcements: pendingAnnouncements.length,
      },
    });
  } catch (error) {
    console.error(" Get notifications error:", error);
    res.status(500).json({ error: error.message || "Failed to fetch notifications" });
  }
});

// ====================== FEATURE/UNFEATURE ITEM ======================
router.post("/feature-item", protect, adminOnly, async (req, res) => {
  try {
    const { itemType, itemId, featured, featuredUntil } = req.body;

    let item;
    const updateData = { isFeatured: featured };
    if (featuredUntil) {
      updateData.featuredUntil = new Date(featuredUntil);
    } else if (!featured) {
      updateData.featuredUntil = null;
    }

    switch (itemType) {
      case "property":
        item = await Property.findByIdAndUpdate(
          itemId,
          updateData,
          { new: true }
        );
        break;
      case "material":
        item = await Material.findByIdAndUpdate(
          itemId,
          updateData,
          { new: true }
        );
        break;
      case "tourism":
        item = await TourismListing.findByIdAndUpdate(
          itemId,
          updateData,
          { new: true }
        );
        break;
      case "business":
        item = await Business.findByIdAndUpdate(
          itemId,
          { featured, featuredUntil: featuredUntil ? new Date(featuredUntil) : null },
          { new: true }
        );
        break;
      case "mover":
        item = await User.findByIdAndUpdate(
          itemId,
          updateData,
          { new: true, select: "+axxUserId" }
        );
        break;
      case "accommodation": {
        const accommodationUpdate = {
          isFeatured: featured,
          promotionTier: featured ? "boost-7days" : "none",
          promotionEndDate: featured
            ? (featuredUntil ? new Date(featuredUntil) : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
            : null,
        };
        item = await Accommodation.findByIdAndUpdate(
          itemId,
          accommodationUpdate,
          { new: true }
        );
        break;
      }
      default:
        return res.status(400).json({ error: "Invalid item type" });
    }

    if (!item) {
      return res.status(404).json({ error: "Item not found" });
    }

    res.json({
      success: true,
      message: featured ? "Item featured successfully" : "Item unfeatured successfully",
      item,
    });
  } catch (error) {
    console.error(" Feature item error:", error);
    res.status(500).json({ error: error.message || "Failed to feature item" });
  }
});

// ====================== GET FEATURED ITEMS ======================
router.get("/featured-items", protect, adminOnly, async (req, res) => {
  try {
    const { itemType } = req.query;

    let featuredItems = [];

    if (!itemType || itemType === "properties") {
      const featuredProperties = await Property.find({ isFeatured: true, status: "approved" })
        .populate("owner", "name email phone axxUserId")
        .sort({ createdAt: -1 });
      featuredItems.push(...featuredProperties.map(p => ({ ...p.toObject(), itemType: "property" })));
    }

    if (!itemType || itemType === "materials") {
      const featuredMaterials = await Material.find({ isFeatured: true, status: "approved" })
        .populate("seller", "name email phone axxUserId")
        .sort({ createdAt: -1 });
      featuredItems.push(...featuredMaterials.map(m => ({ ...m.toObject(), itemType: "material" })));
    }

    if (!itemType || itemType === "tourism") {
      const featuredTourism = await TourismListing.find({ isFeatured: true, status: "approved" })
        .populate("owner", "name email phone axxUserId")
        .sort({ createdAt: -1 });
      featuredItems.push(...featuredTourism.map(t => ({ ...t.toObject(), itemType: "tourism" })));
    }

    if (!itemType || itemType === "businesses") {
      const featuredBusinesses = await Business.find({ featured: true, status: "approved" })
        .populate("owner", "name email phone axxUserId")
        .sort({ createdAt: -1 });
      featuredItems.push(...featuredBusinesses.map(b => ({ ...b.toObject(), itemType: "business" })));
    }

    if (!itemType || itemType === "movers") {
      const featuredMovers = await User.find({ isFeatured: true, role: "mover", status: "approved" })
        .select("+axxUserId")
        .sort({ createdAt: -1 });
      featuredItems.push(...featuredMovers.map(m => ({ ...m.toObject(), itemType: "mover" })));
    }

    if (!itemType || itemType === "accommodations") {
      const featuredAccommodations = await Accommodation.find({ isFeatured: true, status: "active" })
        .populate("owner", "name email phone axxUserId")
        .sort({ createdAt: -1 });
      featuredItems.push(...featuredAccommodations.map(a => ({ ...a.toObject(), itemType: "accommodation" })));
    }

    res.json({
      success: true,
      featuredItems,
    });
  } catch (error) {
    console.error(" Get featured items error:", error);
    res.status(500).json({ error: error.message || "Failed to get featured items" });
  }
});

export default router;

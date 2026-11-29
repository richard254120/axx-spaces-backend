import mongoose from "mongoose";
import { addPublicListingId, LISTING_PREFIXES } from "../utils/publicIds.js";

const propertySchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Please provide title"],
    },
    description: {
      type: String,
      required: [true, "Please provide description"],
    },
    location: {
      type: String,
      required: [true, "Please provide location"],
    },
    price: {
      type: Number,
      required: [true, "Please provide price"],
    },

    //  TRANSACTION TYPE — rentals (default) and houses/plots for sale
    listingType: {
      type: String,
      enum: ["rent", "sale"],
      default: "rent",
      index: true,
    },

    deposit: { type: Number, default: 0 },
    furnished: { type: Boolean, default: true },
    leaseType: {
      type: String,
      enum: ["monthly", "6months", "yearly"],
      default: "monthly",
    },
    availableFrom: { type: Date },
    rules: { type: String, default: "" },

    //  SALE-LISTING FIELDS (only meaningful when listingType === "sale")
    priceNegotiable: { type: Boolean, default: false },
    saleTerms: {
      type: String,
      enum: ["", "cash", "mortgage", "negotiable"],
      default: "",
    },
    ownershipType: {
      type: String,
      enum: ["", "title_deed", "sectional_title", "share_certificate", "agreement", "no_title"],
      default: "",
    },
    titleNumber: { type: String, default: "" },
    plotSize: { type: String, default: "" },
    yearBuilt: { type: Number },

    propertyType: {
      type: String,
      required: true,
    },
    county: {
      type: String,
      required: true,
    },
    university: {
      type: String,
      default: "",
    },
    universityId: {
      type: String,
      default: "",
      index: true,
    },
    lat: {
      type: Number,
    },
    lng: {
      type: Number,
    },

    bedrooms: { type: Number, default: 0 },
    bathrooms: { type: Number, default: 1 },
    amenities: [String],
    images: [String],
    videos: [String],

    // BOOKING SYSTEM
    totalUnits: { type: Number, required: true, default: 1, min: 1 },
    bookedUnits: { type: Number, default: 0, min: 0 },
    availableUnits: { type: Number, default: 0 },

    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    assignedAgent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    listingAuthorization: {
      method: {
        type: String,
        enum: ["owner_listed", "landlord_otp_confirmed", "authorization_letter"],
        default: "owner_listed",
      },
      proofUrl: {
        type: String,
        default: "",
      },
      confirmedAt: {
        type: Date,
        default: null,
      },
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "sold"],
      default: "pending",
    },

    //  NEW FIELDS FOR MONETIZATION 
    isFeatured: {
      type: Boolean,
      default: false,
      index: true,
    },
    promotionEndDate: {
      type: Date,
      default: null,
    },
    promotionTier: {
      type: String,
      enum: ["none", "boost-3days", "boost-7days", "boost-30days", "premium-30days", "home-7days", "home-30days"],
      default: "none",
    },
    isHomeFeature: {
      type: Boolean,
      default: false,
    },
    promotionStartDate: {
      type: Date,
      default: null,
    },
    views: {
      type: Number,
      default: 0,
    },
    inquiries: {
      type: Number,
      default: 0,
    },
    qrScans: {
      type: Number,
      default: 0,
    },
    qrInquiries: {
      type: Number,
      default: 0,
    },

    //  REVIEWS - Added (No other changes made)
    reviews: [{
      name: { type: String, required: true },
      rating: { type: Number, required: true, min: 1, max: 5 },
      comment: { type: String, required: true },
      createdAt: { type: Date, default: Date.now }
    }],

    //  VERIFICATION BADGES
    verificationBadges: [{
      type: {
        type: String,
        enum: ["premium_verified", "student_verified", "business_verified", "identity_verified", "location_verified", "online_verified"],
      },
      verifiedAt: {
        type: Date,
        default: Date.now,
      },
      verifiedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    }]
  },
  { timestamps: true }
);

//  Public listings are queried by status + transaction type, newest first
propertySchema.index({ status: 1, listingType: 1, createdAt: -1 });

addPublicListingId(propertySchema, LISTING_PREFIXES.rentals);

//  Keep availableUnits accurate & auto-unfeature expired promotions
propertySchema.pre("save", function (next) {
  this.availableUnits = Math.max(0, this.totalUnits - this.bookedUnits);

  // Auto-unfeature if promotion expired
  if (this.isFeatured && this.promotionEndDate && new Date() > this.promotionEndDate) {
    this.isFeatured = false;
    this.isHomeFeature = false;
    this.promotionTier = "none";
  }

  next();
});

const Property =
  mongoose.models.Property || mongoose.model("Property", propertySchema, "rentals");

export default Property;
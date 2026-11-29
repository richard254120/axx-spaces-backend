import mongoose from "mongoose";
import {
  generateListingId,
  generateUserId,
  LISTING_PREFIXES,
  USER_ID_PATTERN,
} from "../utils/publicIds.js";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Please provide name"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Please provide email"],
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, "Please provide password"],
      minlength: 6,
      select: false,
    },
    phone: {
      type: String,
      required: [true, "Please provide phone"],
      trim: true,
    },
    isWhatsAppNumber: {
      type: Boolean,
      default: true,
    },
    profileImage: {
      type: String,
      default: "",
    },
    //  ROLE IDENTIFICATION — added "seller", "team", "host", and "agent"
    role: {
      type: String,
      enum: ["member", "provider", "pending_provider", "user", "mover", "admin", "landlord", "seller", "team", "caretaker", "host", "agent", "agency_admin", "guest", "business"],
      default: "member",
    },
    axxUserId: {
      type: String,
      trim: true,
      uppercase: true,
      immutable: true,
      select: false,
      match: [USER_ID_PATTERN, "Invalid AxxSpace user ID format"],
    },
    agentListingId: {
      type: String,
      trim: true,
      uppercase: true,
      immutable: true,
      match: [/^8AG[0-9]{5}$/, "Invalid agent listing ID format"],
    },
    landlordType: {
      type: String,
      enum: ["general", "university"],
      default: "general",
    },
    //  CARETAKER SPECIFIC FIELDS
    managedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assignedProperties: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Property",
      },
    ],
    caretakerInviteStatus: {
      type: String,
      enum: ["pending", "accepted", "none"],
      default: "none",
    },

    //  MOVER SPECIFIC FIELDS
    isApproved: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    county: {
      type: String,
      trim: true,
    },
    experienceYears: {
      type: Number,
      default: 0,
    },
    vehicleType: {
      type: String,
    },
    services: {
      type: [String],
      default: [],
    },
    description: {
      type: String,
      trim: true,
    },
    company: {
      type: String,
      trim: true,
    },
    languages: {
      type: [String],
      default: [],
    },
    workPhotos: {
      type: [String],
      default: [],
    },
    // Enhanced mover fields
    portfolioImages: {
      type: [String],
      default: [],
    },
    pricing: {
      baseRate: {
        type: Number,
        default: 0,
      },
      rateType: {
        type: String,
        enum: ["hourly", "per_job", "per_km", "fixed"],
        default: "per_job",
      },
      minCharge: {
        type: Number,
        default: 0,
      },
      additionalServices: [
        {
          service: String,
          price: Number,
        },
      ],
    },
    certifications: [
      {
        name: String,
      },
    ],
    insurance: {
      hasInsurance: {
        type: Boolean,
        default: false,
      },
      provider: String,
      coverageAmount: Number,
      expiryDate: Date,
    },
    teamInfo: {
      teamSize: {
        type: Number,
        default: 1,
      },
      teamMembers: [
        {
          name: String,
          role: String,
        },
      ],
    },
    availability: {
      type: String,
      trim: true,
      default: "",
    },
    serviceAreas: {
      type: [String],
      default: [],
    },
    fleetDetails: [
      {
        vehicleType: String,
        capacity: String,
        count: Number,
      },
    ],
    responseTime: {
      type: String,
      default: "Within 2 hours",
    },
    specialties: {
      type: [String],
      default: [],
    },

    //  FEATURED MOVER FIELD
    isFeatured: {
      type: Boolean,
      default: false,
    },
    featuredUntil: {
      type: Date,
      default: null,
    },
    isFeaturedMover: {
      type: Boolean,
      default: false,
    },
    featuredStartDate: {
      type: Date,
      default: null,
    },
    featuredEndDate: {
      type: Date,
      default: null,
    },

    //  EXISTING MONETIZATION FIELDS
    providerSubscription: {
      tier: { type: String, enum: ["free", "starter", "pro"], default: "free" },
      role: { type: String, enum: ["landlord", "host", null], default: null },
      startedAt: Date,
      expiresAt: Date,
      lastAmount: Number,
      lastTransactionId: String,
    },
    walletBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    paymentHistory: [
      {
        transactionId: String,
        amount: Number,
        plan: String,
        propertyId: mongoose.Schema.Types.ObjectId,
        materialId: mongoose.Schema.Types.ObjectId,
        businessId: mongoose.Schema.Types.ObjectId,
        moverId: mongoose.Schema.Types.ObjectId,
        accommodationId: mongoose.Schema.Types.ObjectId,
        listingId: mongoose.Schema.Types.ObjectId,
        tourismId: mongoose.Schema.Types.ObjectId,
        checkIn: Date,
        checkOut: Date,
        durationDays: Number,
        type: String,
        tier: String,
        providerRole: String,
        listingModel: String,
        homeFeature: Boolean,
        feeAmount: Number,
        baseAmount: Number,
        mpesaReceipt: String,
        subscriptionType: String,
        paymentMethod: String,
        transactionRef: String,
        bankMessage: String,
        status: {
          type: String,
          enum: ["pending", "success", "failed", "cancelled"],
          default: "pending",
        },
        date: {
          type: Date,
          default: Date.now,
        },
      },
    ],
    promotedListings: [
      {
        propertyId: mongoose.Schema.Types.ObjectId,
        tier: String,
        startDate: Date,
        endDate: Date,
      },
    ],

    //  PASSWORD RESET FIELDS
    resetPasswordToken: {
      type: String,
    },
    resetPasswordExpiry: {
      type: Date,
    },

    //  EMAIL VERIFICATION FIELDS
    isEmailVerified: {
      type: Boolean,
      default: false,
    },
    emailVerificationToken: {
      type: String,
    },
    emailVerificationExpiry: {
      type: Date,
    },
    // When the verification email was last sent, used to rate-limit resends
    emailVerificationLastSentAt: {
      type: Date,
    },

    //  GOOGLE OAUTH FIELDS
    googleId: {
      type: String,
    },
    isGoogleUser: {
      type: Boolean,
      default: false,
    },

    //  KYC VERIFICATION FIELDS
    verificationLevel: {
      type: Number,
      enum: [1, 2, 3, 4],
      default: 1,
    },
    verificationStatus: {
      type: String,
      enum: ["pending", "under_review", "approved", "rejected"],
      default: "pending",
    },
    studentVerificationStatus: {
      type: String,
      enum: ["none", "pending", "approved", "rejected"],
      default: "none",
    },
    standardVerificationStatus: {
      type: String,
      enum: ["none", "pending", "approved", "rejected"],
      default: "none",
    },
    premiumVerificationStatus: {
      type: String,
      enum: ["none", "pending", "approved", "rejected"],
      default: "none",
    },

    //  VERIFICATION BADGES (issued by admin for paid badges)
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
      paymentReference: {
        type: String,
      },
      amount: {
        type: Number,
      },
    }],

    //  AGENT SPECIFIC FIELDS
    agentProfile: {
      phone: {
        type: String,
        trim: true,
      },
      county: {
        type: String,
        trim: true,
      },
      bio: {
        type: String,
        trim: true,
      },
      photo: {
        type: String,
        default: "",
      },
      idNumber: {
        type: String,
        trim: true,
      },
      idPhotoFront: {
        type: String,
        default: "",
      },
      selfiePhoto: {
        type: String,
        default: "",
      },
      verificationStatus: {
        type: String,
        enum: ["pending", "verified", "rejected"],
        default: "pending",
      },
      houseHuntingFee: {
        type: Number,
        default: 0,
      },
      houseHuntingFeeTerms: {
        type: String,
        trim: true,
        default: "Per viewing trip",
      },
      offersHouseHunting: {
        type: Boolean,
        default: true,
      },
      agencyId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Agency",
        default: null,
      },
      subscriptionTier: {
        type: String,
        enum: ["none", "basic", "pro", "pro_plus", "verified"],
        default: "none",
      },
      subscriptionExpiresAt: {
        type: Date,
        default: null,
      },
      packagePurchasedAt: {
        type: Date,
        default: null,
      },
      packageAmount: {
        type: Number,
        default: 0,
      },
      packagePaymentReference: {
        type: String,
        default: "",
      },
      packageHistory: [{
        tier: String,
        amount: Number,
        purchasedAt: Date,
        expiresAt: Date,
        paymentReference: String,
      }],
      pendingPackagePurchase: {
        tier: String,
        amount: Number,
        paymentMessage: String,
        submittedAt: Date,
        status: {
          type: String,
          enum: ["pending", "approved", "rejected", "cancelled"],
          default: "pending",
        },
        reviewedAt: Date,
        reviewedBy: String,
        rejectionReason: String,
        cancelledAt: Date,
      },
      agentQrScans: {
        type: Number,
        default: 0,
      },
    },
    // Login telemetry for admin dashboard activity stats
    lastLogin: {
      type: Date,
    },
    loginCount: {
      type: Number,
      default: 0,
    },
    // Expo push tokens for the mobile apps (one per signed-in device)
    expoPushTokens: {
      type: [String],
      default: [],
    },

    // ── SECURITY: Account lockout (brute-force protection) ──
    failedLoginAttempts: {
      type: Number,
      default: 0,
      select: false,  // never leak in API responses
    },
    loginAttemptWindowStart: {
      type: Date,
      select: false,
    },
    lockoutUntil: {
      type: Date,
      select: false,
    },

    // ── SECURITY: Soft ban (admin-initiated) ──
    isBanned: {
      type: Boolean,
      default: false,
    },
    banReason: {
      type: String,
      default: "",
    },
    bannedAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

userSchema.index({ axxUserId: 1 }, { unique: true, sparse: true });
userSchema.index({ agentListingId: 1 }, { unique: true, sparse: true });

userSchema.pre("save", async function () {
  if (this.isNew || (this.isSelected("axxUserId") && !this.axxUserId)) {
    const allocation = await generateUserId(this.role);
    this.axxUserId = allocation.id;
  }
  if (
    ["agent", "agency_admin"].includes(this.role) &&
    (this.isNew || !this.agentListingId)
  ) {
    const allocation = await generateListingId(LISTING_PREFIXES.agents);
    this.agentListingId = allocation.id;
  }
});

const User = mongoose.models.User || mongoose.model("User", userSchema, "users");
export default User;
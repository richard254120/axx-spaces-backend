/** Safe user object for API responses (no password) */
export function formatUserResponse(user, { includeAxxUserId = false } = {}) {
  if (!user) return null;
  const obj = user.toObject ? user.toObject() : user;
  return {
    _id: obj._id,
    id: obj._id,
    name: obj.name,
    email: obj.email,
    phone: obj.phone,
    isWhatsAppNumber: obj.isWhatsAppNumber ?? true,
    role: obj.role,
    ...(includeAxxUserId && obj.axxUserId !== undefined
      ? { axxUserId: obj.axxUserId }
      : {}),
    agentListingId: obj.agentListingId,
    agentProfile: obj.agentProfile?.agencyId
      ? { agencyId: obj.agentProfile.agencyId }
      : undefined,
    landlordType: obj.landlordType || "general",
    profileImage: obj.profileImage || "",
    isApproved: obj.isApproved,
    walletBalance: obj.walletBalance,
    county: obj.county || "",
    vehicleType: obj.vehicleType || "",
    experienceYears: obj.experienceYears ?? 0,
    services: obj.services || [],
    description: obj.description || "",
    memberSince: obj.createdAt,
    createdAt: obj.createdAt,
  };
}

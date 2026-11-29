import jwt from "jsonwebtoken";
import User from "../models/User.js";
import { sessionMaxAgeForRole } from "../utils/sessionToken.js";

// 1. Define and export protect
export const protect = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];

    if (!token) {
      return res.status(401).json({ error: " Access denied. No token provided." });
    }

    // Verify the signature first, then apply the session lifetime for the
    // account type carried in the (still unverified) payload. Community
    // accounts stay signed in until logout; everything else keeps the 7-day cap.
    const decodedPreview = jwt.decode(token) || {};
    const decoded = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ['HS256'],
      maxAge: sessionMaxAgeForRole(decodedPreview.role)
    });

    // Use decoded.userId because JWT is created with userId
    const user = await User.findById(decoded.userId).select("+axxUserId -password");

    if (!user) {
      return res.status(404).json({ error: " User no longer exists." });
    }

    // Check if user is active/banned
    if (user.isBanned) {
      return res.status(403).json({ error: " Account has been banned." });
    }

    // Attach the full user object to the request
    req.user = user;
    req.userId = decoded.userId;  // Attach userId for compatibility
    req.token = token;  // Attach token for potential refresh

    next();
  } catch (error) {
    console.error(" Auth error:", error.message);

    if (error.name === "TokenExpiredError") {
      return res.status(401).json({ error: " Session expired. Please login again." });
    }

    if (error.name === "JsonWebTokenError") {
      return res.status(401).json({ error: " Invalid token." });
    }

    return res.status(401).json({ error: " Authentication failed." });
  }
};

// 2. Export a clone of it named 'auth' so old files don't break!
export const auth = protect;

// 3. Admin-only middleware
export const adminOnly = async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== "admin") {
      return res.status(403).json({ error: " Access denied. Admin only." });
    }
    next();
  } catch (error) {
    console.error(" Admin auth error:", error.message);
    return res.status(500).json({ error: " Server error" });
  }
};

// 4. Role-based access control middleware
export const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        error: ` Access denied. Required roles: ${roles.join(', ')}`
      });
    }
    next();
  };
};

// 5. Host/Agent-only middleware for accommodation routes
export const hostOnly = async (req, res, next) => {
  try {
    if (!req.user || (req.user.role !== "host" && req.user.role !== "agent" && req.user.role !== "admin")) {
      return res.status(403).json({ error: " Access denied. Hosts and agents only." });
    }
    next();
  } catch (error) {
    console.error(" Host auth error:", error.message);
    return res.status(500).json({ error: " Server error" });
  }
};

// 6. Agent-only middleware for agent routes
export const agentOnly = async (req, res, next) => {
  try {
    if (!req.user || (req.user.role !== "agent" && req.user.role !== "admin")) {
      return res.status(403).json({ error: " Access denied. Agent only." });
    }
    next();
  } catch (error) {
    console.error(" Agent auth error:", error.message);
    return res.status(500).json({ error: " Server error" });
  }
};

// 7. Require specific roles (blocks members from provider-only routes)
export const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({
        error: "Access denied. Action restricted to providers."
      });
    }
    next();
  };
};

// 8. Optional auth — attaches req.user when a valid token is present, otherwise continues as guest
export const optionalAuth = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    if (!token) return next();

    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    const user = await User.findById(decoded.userId)
      .select("_id name email phone role isBanned");
    if (user && !user.isBanned) {
      req.user = user;
      req.userId = decoded.userId;
    }
  } catch {
    // Invalid/expired token — treat as guest rather than failing the request
  }
  next();
};
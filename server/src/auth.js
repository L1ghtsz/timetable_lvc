export function requireAccessCode(config) {
  return (req, res, next) => {
    if (req.path === "/health") return next();
    if (config.accessCode && req.get("X-Access-Code") !== config.accessCode) {
      return res.status(401).json({ detail: "กรุณาใส่รหัสเข้าใช้งาน" });
    }
    return next();
  };
}

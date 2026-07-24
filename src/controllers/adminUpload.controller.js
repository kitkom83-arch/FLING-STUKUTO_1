const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { z } = require("zod");
const { success, fail } = require("../utils/response");
const { logAdminAction } = require("../services/adminLog.service");

// Where uploaded images land. Served statically at /uploads (see app.js).
const uploadsDir = path.join(__dirname, "..", "..", "uploads");

// Accepted image types -> file extension. Keep this allow-list tight (no SVG:
// SVG can carry inline script = stored XSS).
const MIME_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

const MAX_BYTES = 5 * 1024 * 1024; // 5MB

const uploadSchema = z.object({
  // data URL: "data:image/png;base64,AAAA...."
  dataUrl: z.string().min(16),
  // optional logical group (logo | banner | background) just for the filename.
  kind: z.string().max(24).optional(),
});

function ensureDir() {
  try { fs.mkdirSync(uploadsDir, { recursive: true }); } catch (_e) { /* exists */ }
}

async function uploadImage(req, res) {
  const parsed = uploadSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, "Invalid upload payload", 422, { issues: parsed.error.issues });

  const m = /^data:([a-zA-Z0-9/+.-]+);base64,([\s\S]+)$/.exec(String(parsed.data.dataUrl).trim());
  if (!m) return fail(res, "รูปแบบไฟล์ไม่ถูกต้อง (ต้องเป็น data URL base64)", 422);
  const mime = m[1].toLowerCase();
  const ext = MIME_EXT[mime];
  if (!ext) return fail(res, "รองรับเฉพาะไฟล์รูป PNG/JPG/WEBP/GIF", 415);

  let buf;
  try {
    buf = Buffer.from(m[2], "base64");
  } catch (_e) {
    return fail(res, "ถอดรหัสไฟล์ไม่สำเร็จ", 422);
  }
  if (!buf.length) return fail(res, "ไฟล์ว่างเปล่า", 422);
  if (buf.length > MAX_BYTES) return fail(res, "ไฟล์ใหญ่เกิน 5MB", 413);

  ensureDir();
  const kind = String(parsed.data.kind || "img").replace(/[^a-z0-9_-]/gi, "").slice(0, 24) || "img";
  const name = kind + "-" + Date.now() + "-" + crypto.randomBytes(4).toString("hex") + "." + ext;
  const filePath = path.join(uploadsDir, name);
  try {
    fs.writeFileSync(filePath, buf);
  } catch (e) {
    return fail(res, "บันทึกไฟล์ไม่สำเร็จ: " + String(e && e.message || e), 500);
  }

  const url = "/uploads/" + name;
  await logAdminAction({
    admin: req.admin,
    action: "upload.image",
    targetType: "upload",
    targetId: name,
    after: { url, sizeBytes: buf.length, mime },
    req,
    siteId: req.siteId,
  });
  return success(res, { url, filename: name, sizeBytes: buf.length, mime });
}

module.exports = { uploadImage };

"use strict";

const { z } = require("zod");
const { success, fail } = require("../utils/response");
const bankSms = require("../services/bankSms/bankSms.service");

const enrollSchema = z.object({ deviceName: z.string().min(1), appVersion: z.string().optional() });
const eventSchema = z.object({
  deviceId: z.string().min(1),
  bankAccountId: z.string().min(1),
  bankCode: z.enum(["KBANK", "SCB"]),
  sender: z.string().min(1),
  receivedAtDevice: z.string().optional(),
  currency: z.string().optional(),
  body: z.string().min(1),
});

function validationError(result) {
  const e = new Error("Validation failed");
  e.statusCode = 422;
  e.errors = result.error.flatten().fieldErrors;
  return e;
}

// Enroll is unsigned (device has no secret yet). Returns the signing secret ONCE.
async function enroll(req, res) {
  const result = enrollSchema.safeParse(req.body);
  if (!result.success) throw validationError(result);
  const data = await bankSms.enrollDevice({ siteId: req.siteId, name: result.data.deviceName, appVersion: result.data.appVersion });
  return success(res, data, 201);
}

// Verify the HMAC signature over the raw body, then run the handler.
async function verifyAndGetDevice(req) {
  return bankSms.verifySignedRequest({
    siteId: req.siteId,
    deviceId: req.body && req.body.deviceId,
    timestamp: req.get("X-Timestamp"),
    nonce: req.get("X-Nonce"),
    signature: req.get("X-Signature"),
    rawBody: req.rawBody || JSON.stringify(req.body || {}),
  });
}

async function heartbeat(req, res) {
  await verifyAndGetDevice(req);
  const data = await bankSms.heartbeat({ siteId: req.siteId, deviceId: req.body.deviceId });
  return success(res, data);
}

async function postEvent(req, res) {
  const device = await verifyAndGetDevice(req);
  const result = eventSchema.safeParse(req.body);
  if (!result.success) throw validationError(result);
  const data = await bankSms.ingestEvent({ siteId: req.siteId, device, payload: result.data });
  return success(res, data, 201);
}

async function postEventsBatch(req, res) {
  const device = await verifyAndGetDevice(req);
  const events = Array.isArray(req.body && req.body.events) ? req.body.events : [];
  const results = [];
  for (const ev of events) {
    const result = eventSchema.safeParse(ev);
    if (!result.success) { results.push({ status: "INVALID" }); continue; }
    try {
      results.push(await bankSms.ingestEvent({ siteId: req.siteId, device, payload: result.data }));
    } catch (e) {
      results.push({ status: "ERROR", message: e.message });
    }
  }
  return success(res, { results }, 201);
}

module.exports = { enroll, heartbeat, postEvent, postEventsBatch };

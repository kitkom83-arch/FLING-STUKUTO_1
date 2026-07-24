"use strict";

const { success } = require("../utils/response");
const bankSms = require("../services/bankSms/bankSms.service");
const { logAdminAction } = require("../services/adminLog.service");

async function listDevices(req, res) {
  return success(res, await bankSms.listDevices(req.siteId));
}
async function setDeviceStatus(req, res) {
  const d = await bankSms.setDeviceStatus({ siteId: req.siteId, id: req.params.id, status: req.body && req.body.status });
  await logAdminAction({ admin: req.admin, action: "bank_sms.device.status", targetType: "bank_sms_device", targetId: d.id, after: d, req, siteId: req.siteId });
  return success(res, d);
}
async function listAccounts(req, res) {
  return success(res, await bankSms.listAccounts(req.siteId));
}
async function createAccount(req, res) {
  const a = await bankSms.createAccount({ siteId: req.siteId, body: req.body });
  await logAdminAction({ admin: req.admin, action: "bank_sms.account.create", targetType: "bank_sms_account", targetId: a.id, after: a, req, siteId: req.siteId });
  return success(res, a, 201);
}
async function updateAccount(req, res) {
  const a = await bankSms.updateAccount({ siteId: req.siteId, id: req.params.id, body: req.body });
  await logAdminAction({ admin: req.admin, action: "bank_sms.account.update", targetType: "bank_sms_account", targetId: a.id, after: a, req, siteId: req.siteId });
  return success(res, a);
}
async function removeAccount(req, res) {
  const r = await bankSms.removeAccount({ siteId: req.siteId, id: req.params.id });
  await logAdminAction({ admin: req.admin, action: "bank_sms.account.delete", targetType: "bank_sms_account", targetId: req.params.id, req, siteId: req.siteId });
  return success(res, r);
}
async function listEvents(req, res) {
  return success(res, await bankSms.listEvents({ siteId: req.siteId, query: req.query }));
}
async function reviewEvent(req, res) {
  const r = await bankSms.reviewEvent({ siteId: req.siteId, eventId: req.params.id, action: req.body && req.body.action, depositId: req.body && req.body.depositId });
  await logAdminAction({ admin: req.admin, action: "bank_sms.event.review", targetType: "bank_sms_event", targetId: req.params.id, after: r, req, siteId: req.siteId });
  return success(res, r);
}

module.exports = { listDevices, setDeviceStatus, listAccounts, createAccount, updateAccount, removeAccount, listEvents, reviewEvent };

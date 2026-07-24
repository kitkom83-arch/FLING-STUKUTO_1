"use strict";

const { success } = require("../utils/response");
const articleService = require("../services/article.service");
const { logAdminAction } = require("../services/adminLog.service");

async function list(req, res) {
  return success(res, await articleService.listAdmin({ siteId: req.siteId, query: req.query }));
}

async function create(req, res) {
  const article = await articleService.create({ siteId: req.siteId, body: req.body });
  await logAdminAction({
    admin: req.admin, action: "article.create", targetType: "article", targetId: article.id,
    after: article, req, siteId: req.siteId,
  });
  return success(res, article, 201);
}

async function update(req, res) {
  const article = await articleService.update({ siteId: req.siteId, id: req.params.id, body: req.body });
  await logAdminAction({
    admin: req.admin, action: "article.update", targetType: "article", targetId: article.id,
    after: article, req, siteId: req.siteId,
  });
  return success(res, article);
}

async function remove(req, res) {
  const result = await articleService.remove({ siteId: req.siteId, id: req.params.id });
  await logAdminAction({
    admin: req.admin, action: "article.delete", targetType: "article", targetId: req.params.id,
    req, siteId: req.siteId,
  });
  return success(res, result);
}

module.exports = { list, create, update, remove };

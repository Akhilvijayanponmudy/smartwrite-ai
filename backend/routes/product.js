const express = require('express');
const router  = express.Router();
const db      = require('../database');

// GET /api/product  — return current product config (no credentials in response)
router.get('/', (req, res) => {
  const cfg = db.getProductConfig();
  const { wp_app_password, ...safe } = cfg; // don't expose password
  res.json({ ...safe, wp_app_password_set: !!wp_app_password });
});

// PUT /api/product  — save product config
router.put('/', (req, res) => {
  const { name, description, features, target_audience, wp_url, wp_username, wp_app_password } = req.body;
  const patch = {};
  if (name             !== undefined) patch.name             = name;
  if (description      !== undefined) patch.description      = description;
  if (features         !== undefined) patch.features         = features;
  if (target_audience  !== undefined) patch.target_audience  = target_audience;
  if (wp_url           !== undefined) patch.wp_url           = wp_url;
  if (wp_username      !== undefined) patch.wp_username      = wp_username;
  if (wp_app_password  !== undefined) patch.wp_app_password  = wp_app_password;

  const cfg = db.setProductConfig(patch);
  const { wp_app_password: _, ...safe } = cfg;
  res.json({ ...safe, wp_app_password_set: !!cfg.wp_app_password });
});

module.exports = router;

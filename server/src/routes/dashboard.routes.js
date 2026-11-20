const express = require('express');
const controller = require('../controllers/dashboard.controller');
const { protect, resolveWorkspace } = require('../middleware/auth');

const router = express.Router();
router.use(protect, resolveWorkspace);
router.get('/summary', controller.summary);

module.exports = router;

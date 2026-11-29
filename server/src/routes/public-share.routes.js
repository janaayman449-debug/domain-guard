const express = require('express');
const controller = require('../controllers/share.controller');

const router = express.Router();
router.get('/:token', controller.publicView);

module.exports = router;

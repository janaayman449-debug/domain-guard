const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const asyncHandler = require('../utils/asyncHandler');
const { success } = require('../utils/apiResponse');
const AppError = require('../utils/AppError');
const { pagination, paginationMeta } = require('../utils/pagination');
const { serialize } = require('../utils/serialize');
const notificationService = require('../services/notification.service');
const audit = require('../services/audit.service');

exports.list = asyncHandler(async (req, res) => {
  const { page, limit, skip } = pagination(req, { defaultLimit: 25, maxLimit: 100 });
  const filter = { workspaceId: req.workspaceId };
  if (req.query.unread === 'true') filter.readAt = null;
  if (req.query.type) filter.type = req.query.type;

  const [total, unread, notifications] = await Promise.all([
    Notification.countDocuments(filter),
    Notification.countDocuments({ workspaceId: req.workspaceId, readAt: null }),
    Notification.find(filter)
      .populate('domainId', 'name expirationDate')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
  ]);

  return success(
    res,
    {
      notifications: notifications.map((notification) => {
        const raw = notification.toObject();
        const domain = raw.domainId && typeof raw.domainId === 'object' ? raw.domainId : null;
        return {
          ...serialize(raw),
          domainId: domain ? String(domain._id) : raw.domainId ? String(raw.domainId) : null,
          domainName: domain?.name || null,
          read: Boolean(raw.readAt),
        };
      }),
      unread,
    },
    200,
    paginationMeta(total, page, limit),
  );
});

exports.testDelivery = asyncHandler(async (req, res) => {
  const result = await notificationService.sendTestNotification(req.workspaceId, req.user);
  const notification = result.notification;
  if (!notification) {
    throw new AppError(500, 'The test alert could not be created', {
      code: 'TEST_ALERT_NOT_CREATED',
    });
  }

  await audit.record(req, {
    action: 'notification.test_sent',
    entityType: 'notification',
    entityId: notification._id,
    entityLabel: notification.title,
    description: 'Test alert created; email and WhatsApp delivery were attempted with the current workspace settings.',
    metadata: {
      emailStatus: notification.emailStatus,
      whatsappStatus: notification.whatsappStatus,
    },
  });

  return success(res, {
    notification: { ...serialize(notification.toObject()), read: Boolean(notification.readAt) },
    emailStatus: notification.emailStatus,
    whatsappStatus: notification.whatsappStatus,
    emailError: notification.emailError || '',
    whatsappError: notification.whatsappError || '',
  });
});

exports.markRead = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(404, 'Notification not found', { code: 'NOTIFICATION_NOT_FOUND' });
  }
  const notification = await notificationService.markRead(req.workspaceId, req.params.id);
  if (!notification) throw new AppError(404, 'Notification not found', { code: 'NOTIFICATION_NOT_FOUND' });
  return success(res, { notification: { ...serialize(notification.toObject()), read: true } });
});

exports.markAllRead = asyncHandler(async (req, res) => {
  const modified = await notificationService.markAllRead(req.workspaceId);
  return success(res, { modified, message: 'All notifications marked as read' });
});

exports.remove = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    throw new AppError(404, 'Notification not found', { code: 'NOTIFICATION_NOT_FOUND' });
  }
  const result = await Notification.deleteOne({ _id: req.params.id, workspaceId: req.workspaceId });
  if (result.deletedCount === 0) {
    throw new AppError(404, 'Notification not found', { code: 'NOTIFICATION_NOT_FOUND' });
  }
  return success(res, { message: 'Notification deleted' });
});

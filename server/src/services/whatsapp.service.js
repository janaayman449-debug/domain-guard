const config = require('../config/env');
const logger = require('../utils/logger');

function isConfigured() {
  return Boolean(
    config.whatsapp.enabled &&
      config.whatsapp.provider === 'meta' &&
      config.whatsapp.accessToken &&
      config.whatsapp.phoneNumberId &&
      config.whatsapp.templateName,
  );
}

function configurationNote() {
  if (!config.whatsapp.enabled) {
    return 'WhatsApp delivery is disabled by WHATSAPP_ENABLED=false. In-app alerts still persist.';
  }
  if (config.whatsapp.provider !== 'meta') {
    return `WhatsApp provider "${config.whatsapp.provider}" is not supported. Only the Meta Cloud API is implemented. No message is simulated.`;
  }
  if (!isConfigured()) {
    return 'WhatsApp Cloud API is not configured. Set WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_TEMPLATE_NAME to enable delivery. No message is simulated.';
  }
  return `WhatsApp Cloud API is configured with template "${config.whatsapp.templateName}" (${config.whatsapp.templateLanguage}).`;
}

function normalizeWhatsAppNumber(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const digits = raw.replace(/[^\d]/g, '');
  // Meta expects the recipient in international format without a leading "+".
  // Keep the validation strict enough to reject local-only numbers.
  if (!/^[1-9]\d{7,14}$/.test(digits)) return '';
  return digits;
}

function templateParameters({ workspaceName, title, domainName, message }) {
  return [
    String(workspaceName || 'DomainGuard workspace').slice(0, 900),
    String(title || 'DomainGuard alert').slice(0, 900),
    String(domainName || 'Unknown domain').slice(0, 900),
    String(message || 'Open DomainGuard for details.').slice(0, 900),
  ].map((text) => ({ type: 'text', text }));
}

async function sendWhatsAppAlert({ to, workspaceName, title, domainName, message }) {
  if (!config.whatsapp.enabled || !isConfigured()) {
    return {
      status: 'not_configured',
      error: configurationNote(),
      recipients: to ? [String(to)] : [],
      messageId: '',
    };
  }

  const recipient = normalizeWhatsAppNumber(to);
  if (!recipient) {
    return {
      status: 'not_configured',
      error: 'No valid WhatsApp recipient number is configured for this workspace. Use international format, for example +201234567890.',
      recipients: [],
      messageId: '',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.whatsapp.timeoutMs);
  if (typeof timeout.unref === 'function') timeout.unref();

  try {
    const response = await fetch(
      `https://graph.facebook.com/${config.whatsapp.apiVersion}/${config.whatsapp.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${config.whatsapp.accessToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'template',
          template: {
            name: config.whatsapp.templateName,
            language: { code: config.whatsapp.templateLanguage },
            components: [
              {
                type: 'body',
                parameters: templateParameters({ workspaceName, title, domainName, message }),
              },
            ],
          },
        }),
        signal: controller.signal,
      },
    );

    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch (_error) {
      body = null;
    }

    if (!response.ok) {
      const graphMessage =
        body?.error?.message || text || `WhatsApp Cloud API returned HTTP ${response.status}.`;
      logger.error('WhatsApp notification failed', {
        status: response.status,
        error: graphMessage,
      });
      return {
        status: 'failed',
        error: String(graphMessage).slice(0, 1000),
        recipients: [recipient],
        messageId: '',
      };
    }

    const messageId = body?.messages?.[0]?.id || '';
    logger.info('WhatsApp notification sent', { messageId, recipients: 1 });
    return {
      status: 'sent',
      error: '',
      recipients: [recipient],
      messageId: String(messageId),
    };
  } catch (error) {
    const message =
      error?.name === 'AbortError'
        ? `WhatsApp request timed out after ${config.whatsapp.timeoutMs} ms.`
        : error?.message || 'WhatsApp request failed.';
    logger.error('WhatsApp notification failed', { error: message });
    return {
      status: 'failed',
      error: String(message).slice(0, 1000),
      recipients: [recipient],
      messageId: '',
    };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  isConfigured,
  configurationNote,
  normalizeWhatsAppNumber,
  sendWhatsAppAlert,
};

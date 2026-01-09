export {};
/**
 * MercadoPago - Pagos únicos (checkout preferences)
 */

const MP_API_BASE = 'https://api.mercadopago.com';

function getAccessToken() {
  const token =
    process.env.MP_CO_ACCESS_TOKEN ||
    process.env.MERCADOPAGO_ACCESS_TOKEN ||
    process.env.MP_ACCESS_TOKEN;
  if (!token) {
    throw new Error('Falta MP_CO_ACCESS_TOKEN (o MERCADOPAGO_ACCESS_TOKEN) en variables de entorno');
  }
  return token;
}

function getDashboardBaseUrl() {
  const url = process.env.DASHBOARD_BASE_URL;
  if (!url) throw new Error('Falta DASHBOARD_BASE_URL en variables de entorno');
  return url.replace(/\/+$/, '');
}

/**
 * Crea una preferencia de pago único y retorna init_point.
 * @param {{ title: string, amount: number, externalReference: string, planId: number }} params
 */
async function createOneTimePreference({ title, amount, externalReference, planId }) {
  const token = getAccessToken();
  const dashboardBase = getDashboardBaseUrl();

  const success = `${dashboardBase}/membresia/success?mode=one_time&provider=mercadopago&planId=${encodeURIComponent(String(planId))}`;
  const pending = `${dashboardBase}/membresia/pending?mode=one_time&provider=mercadopago&planId=${encodeURIComponent(String(planId))}`;
  const failure = `${dashboardBase}/membresia/cancel?mode=one_time&provider=mercadopago&planId=${encodeURIComponent(String(planId))}`;

  // MercadoPago valida estrictamente auto_return: en algunos entornos rechaza URLs no públicas/no-https.
  // Para desarrollo local, omitimos auto_return para que el checkout funcione igual (el usuario verá botón "Volver al sitio").
  const canAutoReturn = /^https:\/\//i.test(dashboardBase);

  // MercadoPago (preferences) exige unit_price numérico válido.
  // En COP normalmente se usa entero (sin centavos). Además, desde DB puede venir como string con separadores.
  const rawAmount = amount as any;
  const parsedAmount = (() => {
    if (typeof rawAmount === 'number') return rawAmount;
    if (typeof rawAmount === 'string') {
      // soportar "15,990" y "15990.00"
      const cleaned = rawAmount.replace(/,/g, '').trim();
      return Number(cleaned);
    }
    return Number(rawAmount);
  })();
  const unitPrice = Math.round(Number.isFinite(parsedAmount) ? parsedAmount : NaN);
  if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
    throw new Error(
      `unit_price invalid (precio_mensual_cop). Valor recibido: ${JSON.stringify(rawAmount)}`
    );
  }

  const body = {
    items: [
      {
        title: title || `Plan ${planId}`,
        quantity: 1,
        currency_id: 'COP',
        unit_price: unitPrice,
      },
    ],
    external_reference: externalReference,
    back_urls: { success: success, pending: pending, failure: failure },
    ...(canAutoReturn ? { auto_return: 'approved' } : {}),
  };

  const res = await fetch(`${MP_API_BASE}/checkout/preferences`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.message || data?.error || `Error creando preference (${res.status})`;
    const details = data?.cause ? ` | cause=${JSON.stringify(data.cause)}` : '';
    throw new Error(`${msg}${details}`);
  }
  return {
    preference_id: data?.id || null,
    init_point: data?.init_point || null,
    sandbox_init_point: data?.sandbox_init_point || null,
  };
}

/**
 * Obtiene un pago por id.
 * @param {string} paymentId
 */
async function getPayment(paymentId) {
  if (!paymentId) throw new Error('paymentId requerido');
  const token = getAccessToken();
  const res = await fetch(`${MP_API_BASE}/v1/payments/${encodeURIComponent(String(paymentId))}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.message || data?.error || `Error consultando payment (${res.status})`;
    throw new Error(msg);
  }
  return data;
}

module.exports = { createOneTimePreference, getPayment };



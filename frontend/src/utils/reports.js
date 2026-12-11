// Resumen del día a partir de una lista de ventas, con la misma forma que
// GET /api/reports/stand (contrato §5.7). Lo usan el servidor simulado y el
// plan B del frontend mientras el backend real no tenga ese endpoint.

export function emptyByMethod() {
  return {
    DIVISA_USD: { currency: 'USD', in_cents: 0, change_cents: 0, net_cents: 0 },
    EFECTIVO_BS: { currency: 'BS', in_cents: 0, change_cents: 0, net_cents: 0 },
    PAGO_MOVIL: { currency: 'BS', in_cents: 0, change_cents: 0, net_cents: 0 },
  };
}

// Solo cuentan las ventas COMPLETED; los totales en Bs suman el total_bs_cents de
// cada venta (cada una con su tasa congelada), nunca se reconvierte el total en $.
export function summarizeSales(sales) {
  const by_method = emptyByMethod();
  let total_usd_cents = 0;
  let total_bs_cents = 0;
  let sales_count = 0;
  let conflicts_count = 0;
  const top = new Map();

  for (const s of sales) {
    if (s.status !== 'COMPLETED') {
      conflicts_count++;
      continue;
    }
    sales_count++;
    total_usd_cents += s.total_usd_cents;
    total_bs_cents += s.total_bs_cents;
    for (const p of s.payments) {
      const m = by_method[p.method];
      if (!m) continue;
      if (p.direction === 'IN') m.in_cents += p.amount_cents;
      else m.change_cents += p.amount_cents;
      m.net_cents = m.in_cents - m.change_cents;
    }
    for (const it of s.items) {
      const t = top.get(it.product_id) ?? {
        product_id: it.product_id,
        name: it.product_name_snapshot,
        quantity: 0,
        total_usd_cents: 0,
      };
      t.quantity += it.quantity;
      t.total_usd_cents += it.quantity * it.unit_price_usd_cents;
      top.set(it.product_id, t);
    }
  }
  const top_products = [...top.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5);
  return { sales_count, total_usd_cents, total_bs_cents, by_method, top_products, conflicts_count };
}

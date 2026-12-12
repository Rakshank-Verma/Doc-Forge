-- Demo data so you can try DocForge right away.
-- Demo API key (raw value):  df_demo_key_change_me
-- Only its SHA-256 hash is stored below.

INSERT INTO tenants (name, monthly_document_limit, requests_per_second, webhook_secret)
VALUES ('Demo Company', 1000, 5, 'demo_webhook_secret_change_me');

INSERT INTO api_keys (tenant_id, key_hash, label)
VALUES (1, '69efb92efc5549203f42b067273a982ae1cd10bc51276004388ada4125b3cca4', 'Demo key');

INSERT INTO templates (tenant_id, name, html) VALUES (1, 'invoice', $template$
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: "DejaVu Sans", sans-serif; color: #222; margin: 40px; }
    h1 { color: #1F3864; margin-bottom: 4px; }
    .muted { color: #777; }
    table { width: 100%; border-collapse: collapse; margin-top: 24px; }
    th, td { padding: 8px; border-bottom: 1px solid #ddd; text-align: left; }
    th { background: #1F3864; color: white; }
    .total { text-align: right; font-size: 18px; margin-top: 16px; }
    .logo { max-height: 60px; }
  </style>
</head>
<body>
  {% if logo_data_uri %}<img class="logo" src="{{ logo_data_uri }}">{% endif %}
  <h1>Invoice {{ invoice_number }}</h1>
  <p class="muted">Billed to: {{ customer_name }} &middot; Date: {{ date }}</p>

  <table>
    <tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr>
    {% set totals = namespace(amount=0) %}
    {% for item in items %}
    {% set line_amount = item.quantity * item.price %}
    {% set totals.amount = totals.amount + line_amount %}
    <tr>
      <td>{{ item.name }}</td>
      <td>{{ item.quantity }}</td>
      <td>{{ currency }} {{ "%.2f"|format(item.price) }}</td>
      <td>{{ currency }} {{ "%.2f"|format(line_amount) }}</td>
    </tr>
    {% endfor %}
  </table>

  <p class="total"><b>Total: {{ currency }} {{ "%.2f"|format(totals.amount) }}</b></p>
</body>
</html>
$template$);

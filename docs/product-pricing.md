# Product selling prices

In Admin → Products, enter the original **MRP** and optional **Discounted price**
(final selling price). The percentage is calculated automatically and displayed
rounded to a whole percentage, for example MRP ₹1,499 and selling price ₹999 gives
33% OFF. Product prices are displayed without decimal places as well. Clearing
the discounted price removes the product discount.

The selling price is stored directly as `products.sale_price`. It is never
reconstructed from the rounded display percentage. Prices must be positive,
no higher than the MRP, and have at most two decimal places. Original prices are
preserved; catalogue, cart and checkout share the same paise rounding. The
separate prepaid offer applies to the resulting merchandise subtotal.

Existing percentage discounts remain compatible. The editor shows their current
base selling price; saving it switches that product to an explicit selling price.
Clients sending legacy percentage writes clear an explicit selling price, and
clients sending selling-price writes clear the legacy percentage. Variant price
overrides keep the exact product selling-price/MRP ratio, rounded per unit.

Apply migration `032_product_sale_prices` before deploying the new product editor
and API. It adds one nullable constrained column without changing existing product
prices or discount values. Local and production migration state are independent.

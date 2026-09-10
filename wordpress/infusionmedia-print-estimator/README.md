# Infusionmedia Print Estimator (WordPress plugin)

A prospect-facing book print cost estimator. Visitors pick binding, interior, trim size, page count, and quantity and see a per-copy price and run total. A quote form composes an email to support with the specs.

The math: printer cost per copy is `unit + perPage × pages` from the rate table; our price per copy is `cost + max($1.00, 20% × cost)`. Neither the printer's name nor the markup appears on the page.

## Install

1. Zip the `infusionmedia-print-estimator` folder (or upload it as-is to `wp-content/plugins/`).
2. Plugins → Add New → Upload Plugin → activate.
3. Put `[print_estimator]` on any page. Optional attributes:

```
[print_estimator email="support@infusion.media" heading="What will it cost to print your book?" intro="..."]
```

## Before going live

Open `assets/estimator.js` and replace the `RATES` block with the current printer card (unit cost and per-page cost by binding, interior, and trim group), then set `placeholder: false`. Until you do, logged-in editors see an orange notice above the estimator; visitors never see it.

`TRIMS` maps each trim size to a pricing group (`small`, `medium`, `large`). Adjust the groupings if the printer prices a size differently.

## Styling

Everything is scoped under `.im-estimator`, so it won't restyle your theme and your theme won't restyle it. To match brand colors, redefine the custom properties in Appearance → Customize → Additional CSS:

```css
.im-estimator { --imx-accent: #b0413e; --imx-accent-soft: #f5e0de; }
```

Fonts (Fraunces and Public Sans) load from Google Fonts. Swap `--imx-display` and `--imx-body` to use the theme's faces instead.

## Lead capture

The "Email us these specs" button opens the visitor's mail client with a prefilled message. To route leads into a form plugin or HubSpot instead, replace the `submit` handler in `assets/estimator.js` with a call that fills a hidden field on your form with `summaryText()`.

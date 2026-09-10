<?php
/**
 * Plugin Name: Infusionmedia Print Estimator
 * Description: Prospect-facing book print cost estimator. Add [print_estimator] to any page or post.
 * Version:     0.1.0
 * Author:      Infusionmedia
 * License:     GPL-2.0-or-later
 * Text Domain: im-print-estimator
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'IMPE_VERSION', '0.1.0' );
define( 'IMPE_URL', plugin_dir_url( __FILE__ ) );

/**
 * Register assets. Nothing is printed on the page unless the shortcode is used.
 */
function impe_register_assets() {
	wp_register_style(
		'impe-fonts',
		'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Public+Sans:ital,wght@0,400;0,500;0,600;1,400&display=swap',
		array(),
		null
	);
	wp_register_style( 'impe-estimator', IMPE_URL . 'assets/estimator.css', array( 'impe-fonts' ), IMPE_VERSION );
	wp_register_script( 'impe-estimator', IMPE_URL . 'assets/estimator.js', array(), IMPE_VERSION, true );
}
add_action( 'wp_enqueue_scripts', 'impe_register_assets' );

/**
 * Enqueue early (in <head>) on singular views that contain the shortcode, so there is no flash of unstyled form.
 */
function impe_maybe_enqueue() {
	if ( is_singular() ) {
		$post = get_post();
		if ( $post && has_shortcode( $post->post_content, 'print_estimator' ) ) {
			wp_enqueue_style( 'impe-estimator' );
			wp_enqueue_script( 'impe-estimator' );
		}
	}
}
add_action( 'wp_enqueue_scripts', 'impe_maybe_enqueue', 20 );

/**
 * [print_estimator email="support@infusion.media" heading="What will it cost to print your book?"]
 */
function impe_shortcode( $atts ) {
	$atts = shortcode_atts(
		array(
			'email'   => 'support@infusion.media',
			'heading' => 'What will it cost to print your book?',
			'intro'   => 'Choose your size, page count, and binding, and we’ll show you a per-copy price for a short print run. No account, no upload, no salesperson.',
		),
		$atts,
		'print_estimator'
	);

	// Fallback for widgets, page builders, or archives where has_shortcode() did not run.
	wp_enqueue_style( 'impe-estimator' );
	wp_enqueue_script( 'impe-estimator' );

	ob_start();
	?>
<div class="im-estimator" data-quote-email="<?php echo esc_attr( $atts['email'] ); ?>">
  <div class="imx-admin-banner" data-role="admin-banner" hidden>
    Placeholder rates. Edit the <code>RATES</code> block at the top of <code>assets/estimator.js</code> with the current printer card and set <code>placeholder: false</code> before this page goes live. Only logged-in editors see this notice.
  </div>

  <header class="imx-intro">
    <p class="imx-eyebrow">Book printing</p>
    <h2 class="imx-title"><?php echo esc_html( $atts['heading'] ); ?></h2>
    <p class="imx-lede"><?php echo esc_html( $atts['intro'] ); ?></p>
  </header>

  <div class="imx-grid">
    <form class="imx-specs" data-role="specs" autocomplete="off">

      <fieldset class="imx-fieldset">
        <legend class="imx-legend">Binding</legend>
        <p class="imx-hint">Paperback is the default for most trade books. Hardcover adds a case-bound board cover.</p>
        <div class="imx-choices" data-role="binding-choices"></div>
      </fieldset>

      <fieldset class="imx-fieldset">
        <legend class="imx-legend">Inside pages</legend>
        <p class="imx-hint">Black and white covers text and simple line art. Choose color if you have photographs or illustrations on the inside pages.</p>
        <div class="imx-choices" data-role="interior-choices"></div>
      </fieldset>

      <fieldset class="imx-fieldset">
        <legend class="imx-legend">Size and length</legend>
        <p class="imx-hint">Trim size is the finished size of the book. Page count is the total number of pages in the interior file, front and back.</p>
        <div class="imx-row">
          <label class="imx-field">Trim size
            <select data-role="trim"></select>
          </label>
          <label class="imx-field">Page count <span class="imx-sub">(even number)</span>
            <input data-role="pages" type="number" inputmode="numeric" min="18" max="1200" step="2" value="240">
            <span class="imx-field-note" data-role="pages-note"></span>
          </label>
        </div>
      </fieldset>

      <fieldset class="imx-fieldset">
        <legend class="imx-legend">How many copies?</legend>
        <p class="imx-hint">Print-on-demand means there’s no minimum. Many authors start with 25 to 100 copies for launch events and family.</p>
        <label class="imx-field">Quantity
          <input data-role="qty" type="number" inputmode="numeric" min="1" max="5000" step="1" value="100">
        </label>
        <div class="imx-qty-presets" data-role="qty-presets" role="group" aria-label="Quantity presets"></div>
      </fieldset>
    </form>

    <aside class="imx-estimate" aria-live="polite">
      <h3 class="imx-estimate-title">Your estimate</h3>
      <div class="imx-price-block">
        <div class="imx-per-copy"><span data-role="per-copy">$—</span><small>per copy</small></div>
        <div class="imx-price-caption">Printing and handling, before shipping.</div>
      </div>
      <div class="imx-lines">
        <div class="imx-line"><span class="imx-k" data-role="run-label">100 copies</span><span class="imx-v" data-role="run-total">$—</span></div>
        <div class="imx-line imx-muted"><span class="imx-k">Shipping</span><span class="imx-v">Quoted at order</span></div>
        <div class="imx-line imx-total"><span class="imx-k">Estimated total</span><span class="imx-v" data-role="grand-total">$—</span></div>
      </div>
      <div class="imx-spec-summary" data-role="spec-summary"></div>
      <div class="imx-invalid-note" data-role="invalid-note" hidden></div>
      <a class="imx-cta" href="#imx-quote">Get an exact quote</a>
    </aside>
  </div>

  <section class="imx-quote" id="imx-quote">
    <h3 class="imx-quote-title">Want the real number, with shipping?</h3>
    <p class="imx-quote-lede">Send us your specs and we’ll reply with a firm quote, shipping to your door, and a delivery date. Most quotes go out the same business day.</p>
    <form class="imx-quote-form" data-role="quote-form">
      <div class="imx-row">
        <label class="imx-field">Your name
          <input data-role="q-name" type="text" autocomplete="name" required>
        </label>
        <label class="imx-field">Email
          <input data-role="q-email" type="email" autocomplete="email" required>
        </label>
      </div>
      <label class="imx-field">Book title <span class="imx-sub">(working title is fine)</span>
        <input data-role="q-title" type="text">
      </label>
      <label class="imx-field">Anything else? <span class="imx-sub">Deadline, shipping city and state, whether you already have print-ready files.</span>
        <textarea data-role="q-notes"></textarea>
      </label>
      <div class="imx-actions">
        <button class="imx-cta" type="submit">Email us these specs</button>
        <button class="imx-cta imx-secondary" type="button" data-role="copy">Copy summary</button>
        <span class="imx-copied" data-role="copied" hidden>Copied.</span>
      </div>
    </form>
  </section>

  <section class="imx-fine">
    <h4 class="imx-fine-title">How this estimate works</h4>
    <ul>
      <li>Prices cover printing, our order handling, and quality checks on the printed copies. Shipping and any sales tax are added at order time.</li>
      <li>Books ship by UPS Ground. Plan on 8 to 14 days from order to delivery for paperbacks, and up to four weeks for hardcovers. Rush printing is available on request.</li>
      <li>Your files must be print-ready PDFs. Layout, cover design, and editing are separate services, and we’re happy to quote those too.</li>
      <li>Print costs are set by our printer and change about once a year. Your quote is confirmed before we invoice, so what you see here is an estimate, not a contract.</li>
    </ul>
    <span class="imx-stamp" data-role="rate-stamp">Rates current as of —</span>
  </section>
</div>
	<?php
	return ob_get_clean();
}
add_shortcode( 'print_estimator', 'impe_shortcode' );

/**
 * Tell the script whether the viewer can edit, so the placeholder-rates banner only shows to editors.
 */
function impe_inline_config() {
	if ( wp_script_is( 'impe-estimator', 'registered' ) ) {
		$cfg = array( 'canEdit' => current_user_can( 'edit_pages' ) );
		wp_add_inline_script( 'impe-estimator', 'window.IMPE_CONFIG = ' . wp_json_encode( $cfg ) . ';', 'before' );
	}
}
add_action( 'wp_enqueue_scripts', 'impe_inline_config', 30 );

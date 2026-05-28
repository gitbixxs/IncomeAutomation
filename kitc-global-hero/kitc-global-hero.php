<?php
/**
 * Plugin Name: KI-ToolCheck Global Hero Injector
 * Description: Injects the Startseite Hero Block into all Single Posts with dynamic title/subtitle.
 */

if (!defined('ABSPATH')) {
    exit;
}

// 1. Remove the default Kadence Customizer Title Above Content
add_action('wp', function() {
    if (is_single()) {
        add_filter('kadence_post_layout', function($layout) {
            // Force title layout to be hidden or standard, we will inject our own above content
            return 'incontent'; // Move default title back to in-content so we can hide it via CSS, or just hide it
        });
    }
});

// Hide the default title in content via CSS since we inject a hero
add_action('wp_head', function() {
    if (is_single()) {
        echo '<style>.entry-header { display: none !important; }</style>';
    }
});

// 2. Inject the Startseite Hero Block into the 'kadence_before_content' hook
add_action('kadence_before_content', function() {
    if (!is_single()) {
        return; // Only on single posts
    }

    // Get Startseite (ID 6)
    $homepage = get_post(6);
    if (!$homepage) return;

    $content = $homepage->post_content;

    // Find the first Kadence Row Layout block
    $start_tag = '<!-- wp:kadence/rowlayout';
    $end_tag = '<!-- /wp:kadence/rowlayout -->';
    
    $start_pos = strpos($content, $start_tag);
    if ($start_pos === false) return;
    
    // Find the end of the first row layout
    $end_pos = strpos($content, $end_tag, $start_pos);
    if ($end_pos === false) return;
    
    $end_pos += strlen($end_tag);
    
    $hero_block = substr($content, $start_pos, $end_pos - $start_pos);

    // Replace the static text with the current post's dynamic text
    // The exact text from the homepage hero:
    $search_title = 'Die besten KI-Tools im Test';
    $search_subtitle = 'Ehrliche Reviews, Vergleiche und Tests für KI-Schreibtools, Videogeneratoren und Produktivitäts-Apps.';
    
    // Use the post title and the newly generated SEO excerpt
    $post_title = get_the_title();
    $post_excerpt = get_the_excerpt();
    if (empty($post_excerpt)) {
        // Fallback if excerpt is empty
        $post_excerpt = wp_trim_words(get_the_content(), 20);
    }

    $hero_block = str_replace($search_title, esc_html($post_title), $hero_block);
    $hero_block = str_replace($search_subtitle, esc_html($post_excerpt), $hero_block);

    // Render the modified block
    echo do_blocks($hero_block);
});

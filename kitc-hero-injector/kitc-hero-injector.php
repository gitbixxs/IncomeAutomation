<?php
/**
 * Plugin Name: KI-ToolCheck SaaS Hero Injector
 * Description: Injects a premium SaaS Hero Header (blue/green gradient + dashboard graphic) on all Single Posts. Optimized for GeneratePress.
 * Version: 1.0.4
 */

if (!defined('ABSPATH')) {
    exit;
}

function kitc_go_get_map() {
    $raw = get_option('kitc_go_map', '');
    if (is_array($raw)) return $raw;
    if (!is_string($raw) || $raw === '') return array();
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : array();
}

function kitc_go_set_map($map) {
    $out = array();
    if (is_array($map)) {
        foreach ($map as $k => $v) {
            $slug = sanitize_title($k);
            $url = is_string($v) ? trim($v) : '';
            if ($slug === '' || $url === '') continue;
            if (!preg_match('#^https?://#i', $url)) continue;
            $out[$slug] = esc_url_raw($url);
        }
    }
    update_option('kitc_go_map', wp_json_encode($out), false);
    return $out;
}

function kitc_go_log_click_local($slug, $target) {
    $slug = sanitize_title($slug);
    if ($slug === '') return;
    $counts = get_option('kitc_go_click_counts', array());
    if (!is_array($counts)) $counts = array();
    $cur = isset($counts[$slug]) ? intval($counts[$slug]) : 0;
    $counts[$slug] = $cur + 1;
    update_option('kitc_go_click_counts', $counts, false);

    update_option('kitc_go_last_click', array(
        'slug' => $slug,
        'target' => esc_url_raw($target),
        'referrer' => isset($_SERVER['HTTP_REFERER']) ? esc_url_raw($_SERVER['HTTP_REFERER']) : '',
        'ua' => isset($_SERVER['HTTP_USER_AGENT']) ? substr(sanitize_text_field($_SERVER['HTTP_USER_AGENT']), 0, 255) : '',
        'ts' => gmdate('c'),
    ), false);
}

function kitc_go_log_click_baserow($slug, $target) {
    $base = get_option('kitc_baserow_url', '');
    $token = get_option('kitc_baserow_token', '');
    $table = get_option('kitc_baserow_click_table_id', '');
    if (!is_string($base) || trim($base) === '') return;
    if (!is_string($token) || trim($token) === '') return;
    if (!is_string($table) || trim($table) === '') return;

    $base = rtrim(trim($base), '/');
    $tableId = intval($table);
    if ($tableId <= 0) return;

    $endpoint = $base . '/api/database/rows/table/' . $tableId . '/?user_field_names=true';
    $payload = array(
        'Slug' => sanitize_title($slug),
        'Target URL' => esc_url_raw($target),
        'Referrer' => isset($_SERVER['HTTP_REFERER']) ? esc_url_raw($_SERVER['HTTP_REFERER']) : '',
        'User Agent' => isset($_SERVER['HTTP_USER_AGENT']) ? substr(sanitize_text_field($_SERVER['HTTP_USER_AGENT']), 0, 255) : '',
        'Clicked At' => gmdate('c'),
    );

    wp_remote_post($endpoint, array(
        'timeout' => 2,
        'headers' => array(
            'Authorization' => 'Token ' . trim($token),
            'Content-Type' => 'application/json',
        ),
        'body' => wp_json_encode($payload),
    ));
}

function kitc_go_register_routes() {
    register_rest_route('kitc/v1', '/go-map', array(
        'methods' => 'POST',
        'permission_callback' => function() { return current_user_can('manage_options'); },
        'callback' => function($request) {
            $data = $request->get_json_params();
            $map = isset($data['map']) ? $data['map'] : array();
            $out = kitc_go_set_map($map);
            return rest_ensure_response(array('ok' => true, 'count' => count($out)));
        }
    ));

    register_rest_route('kitc/v1', '/go-map', array(
        'methods' => 'GET',
        'permission_callback' => function() { return current_user_can('manage_options'); },
        'callback' => function() {
            $map = kitc_go_get_map();
            return rest_ensure_response(array('ok' => true, 'count' => count($map)));
        }
    ));

    register_rest_route('kitc/v1', '/version', array(
        'methods' => 'GET',
        'permission_callback' => '__return_true',
        'callback' => function() {
            return rest_ensure_response(array(
                'plugin' => 'kitc-hero-injector',
                'version' => '1.0.4',
                'features' => array('go', 'go-map', 'tools-redirect', 'numeric-slug-redirect'),
            ));
        }
    ));

    register_rest_route('kitc/v1', '/baserow-config', array(
        'methods' => 'POST',
        'permission_callback' => function() { return current_user_can('manage_options'); },
        'callback' => function($request) {
            $data = $request->get_json_params();
            $url = isset($data['url']) ? esc_url_raw($data['url']) : '';
            $token = isset($data['token']) ? sanitize_text_field($data['token']) : '';
            $tableId = isset($data['clickTableId']) ? intval($data['clickTableId']) : 0;

            if ($url !== '') update_option('kitc_baserow_url', rtrim($url, '/'), false);
            if ($token !== '') update_option('kitc_baserow_token', $token, false);
            if ($tableId > 0) update_option('kitc_baserow_click_table_id', strval($tableId), false);

            return rest_ensure_response(array('ok' => true));
        }
    ));
}

add_action('rest_api_init', 'kitc_go_register_routes');

function kitc_go_add_rewrite() {
    add_rewrite_rule('^go/([^/]+)/?$', 'index.php?kitc_go=$matches[1]', 'top');
}

add_action('init', 'kitc_go_add_rewrite');

function kitc_tools_add_rewrite() {
    add_rewrite_rule('^tools/?$', 'index.php?kitc_tools_redirect=1', 'top');
}

add_action('init', 'kitc_tools_add_rewrite');

add_action('init', function() {
    $want = '1.0.4';
    $cur = get_option('kitc_rewrite_flushed_version', '');
    if ($cur === $want) return;
    flush_rewrite_rules(false);
    update_option('kitc_rewrite_flushed_version', $want, false);
}, 20);

add_filter('query_vars', function($vars) {
    $vars[] = 'kitc_go';
    $vars[] = 'kitc_tools_redirect';
    return $vars;
});

register_activation_hook(__FILE__, function() {
    kitc_go_add_rewrite();
    kitc_tools_add_rewrite();
    flush_rewrite_rules();
});

register_deactivation_hook(__FILE__, function() {
    flush_rewrite_rules();
});

add_action('template_redirect', function() {
    $slug = get_query_var('kitc_go');
    if (!$slug) return;

    $slug = sanitize_title($slug);
    $map = kitc_go_get_map();
    $target = isset($map[$slug]) ? $map[$slug] : '';
    if (!is_string($target) || $target === '') {
        $target = home_url('/?s=' . rawurlencode($slug));
    }

    kitc_go_log_click_local($slug, $target);
    kitc_go_log_click_baserow($slug, $target);

    wp_redirect($target, 302);
    exit;
});

add_action('template_redirect', function() {
    $path = isset($_SERVER['REQUEST_URI']) ? (string) $_SERVER['REQUEST_URI'] : '';
    $path = strtok($path, '?');
    if ($path !== '/tools' && $path !== '/tools/') {
        if (!get_query_var('kitc_tools_redirect')) return;
    }
    wp_redirect(home_url('/ki-toolfinder/'), 301);
    exit;
}, 1);

add_action('template_redirect', function() {
    if (!is_singular('post')) return;
    global $post, $wpdb;
    if (!$post || empty($post->post_name)) return;

    $slug = (string) $post->post_name;
    if (!preg_match('/^(.*?)-([0-9]+)$/', $slug, $m)) return;
    $base = (string) $m[1];
    if ($base === '') return;

    $basePost = get_page_by_path($base, OBJECT, 'post');
    if ($basePost && isset($basePost->ID) && $basePost->ID && $basePost->post_status === 'publish') {
        if ((int) $basePost->ID !== (int) $post->ID) {
            wp_redirect(get_permalink((int) $basePost->ID), 301);
            exit;
        }
        return;
    }

    $like = $wpdb->esc_like($base . '-') . '%';
    $rows = $wpdb->get_results($wpdb->prepare(
        "SELECT ID, post_name FROM {$wpdb->posts} WHERE post_type='post' AND post_status='publish' AND post_name LIKE %s",
        $like
    ));
    if (!is_array($rows) || count($rows) === 0) return;

    $bestId = 0;
    $bestNum = PHP_INT_MAX;
    $baseQuoted = preg_quote($base, '/');
    foreach ($rows as $r) {
        $name = isset($r->post_name) ? (string) $r->post_name : '';
        if (!preg_match('/^' . $baseQuoted . '-([0-9]+)$/', $name, $mm)) continue;
        $n = intval($mm[1]);
        if ($n < $bestNum) {
            $bestNum = $n;
            $bestId = intval($r->ID);
        }
    }

    if ($bestId > 0 && $bestId !== (int) $post->ID) {
        wp_redirect(get_permalink($bestId), 301);
        exit;
    }
}, 9);

add_action('parse_request', function($wp) {
    if (!isset($wp->request)) return;
    if ($wp->request !== 'tools') return;
    status_header(301);
    wp_redirect(home_url('/ki-toolfinder/'), 301);
    exit;
}, 0);

add_action('init', function() {
    if (is_admin()) return;
    if (defined('REST_REQUEST') && REST_REQUEST) return;
    $uri = isset($_SERVER['REQUEST_URI']) ? (string) $_SERVER['REQUEST_URI'] : '';
    $path = strtok($uri, '?');
    if ($path !== '/tools' && $path !== '/tools/') return;
    status_header(301);
    wp_redirect(home_url('/ki-toolfinder/'), 301);
    exit;
}, 0);

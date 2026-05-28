<?php
/**
 * Plugin Name: KI-ToolCheck SaaS Hero Injector
 * Description: Injects a premium SaaS Hero Header (blue/green gradient + dashboard graphic) on all Single Posts. Optimized for GeneratePress.
 * Version: 1.0.0
 */

if (!defined('ABSPATH')) {
    exit;
}

// 1. Inject the CSS into the <head>
add_action('wp_head', function() {
    if (!is_single()) return;
    ?>
    <style>
    /* === SaaS Hero Header Styles === */
    .kitc-saas-hero {
        background: linear-gradient(135deg, #0575E6 0%, #00F260 100%);
        padding: 80px 20px;
        color: white;
        position: relative;
        overflow: hidden;
        font-family: 'Inter', system-ui, sans-serif;
        margin-bottom: 40px;
    }
    .kitc-saas-hero::after {
        content: '';
        position: absolute;
        top: -50%; left: -50%;
        width: 200%; height: 200%;
        background: radial-gradient(circle, rgba(255,255,255,0.1) 0%, transparent 60%);
        pointer-events: none;
    }
    .kitc-saas-hero-container {
        max-width: 1200px;
        margin: 0 auto;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 60px;
        position: relative;
        z-index: 2;
    }
    .kitc-saas-hero-content {
        flex: 1.2;
    }
    .kitc-saas-title {
        font-size: 3rem;
        font-weight: 800;
        line-height: 1.2;
        margin-bottom: 20px;
        color: #fff;
        text-shadow: 0 4px 10px rgba(0,0,0,0.1);
    }
    .kitc-saas-subtitle {
        font-size: 1.25rem;
        opacity: 0.9;
        line-height: 1.6;
        color: #f0f0f0;
    }
    
    /* Dashboard Glassmorphism Mockup */
    .kitc-saas-dashboard-mockup {
        flex: 1;
        background: rgba(255,255,255,0.1);
        backdrop-filter: blur(16px);
        -webkit-backdrop-filter: blur(16px);
        border: 1px solid rgba(255,255,255,0.3);
        border-radius: 16px;
        padding: 24px;
        box-shadow: 0 20px 50px rgba(0,0,0,0.2);
        transform: perspective(1000px) rotateY(-10deg) rotateX(5deg);
        transition: transform 0.4s ease, box-shadow 0.4s ease;
    }
    .kitc-saas-dashboard-mockup:hover {
        transform: perspective(1000px) rotateY(0deg) rotateX(0deg) translateY(-10px);
        box-shadow: 0 30px 60px rgba(0,0,0,0.3);
    }
    .kitc-dash-header {
        display: flex;
        gap: 8px;
        margin-bottom: 24px;
    }
    .kitc-dash-dot {
        width: 12px; height: 12px; border-radius: 50%;
    }
    .kitc-dash-dot.red { background: #ff5f56; }
    .kitc-dash-dot.yellow { background: #ffbd2e; }
    .kitc-dash-dot.green { background: #27c93f; }
    .kitc-dash-line {
        height: 12px; background: rgba(255,255,255,0.2); border-radius: 6px; margin-bottom: 16px;
    }
    .kitc-dash-line.short { width: 40%; }
    .kitc-dash-line.long { width: 85%; }
    .kitc-dash-chart {
        display: flex; gap: 12px; align-items: flex-end; height: 120px; margin-top: 30px;
    }
    .kitc-dash-bar {
        flex: 1; background: rgba(255,255,255,0.2); border-radius: 6px 6px 0 0;
        transition: height 1s ease-out;
    }
    .kitc-dash-bar:hover { background: rgba(255,255,255,0.5); }
    .kitc-dash-bar.h-1 { height: 40%; }
    .kitc-dash-bar.h-2 { height: 65%; }
    .kitc-dash-bar.h-3 { height: 50%; }
    .kitc-dash-bar.h-4 { height: 90%; background: #fff; box-shadow: 0 0 20px rgba(255,255,255,0.4); }

    /* Hide the default GeneratePress title so we don't have duplicates */
    .single .entry-header { display: none !important; }

    /* Responsive */
    @media (max-width: 768px) {
        .kitc-saas-hero-container { flex-direction: column; text-align: center; }
        .kitc-saas-dashboard-mockup { width: 100%; transform: none; margin-top: 20px; }
        .kitc-saas-title { font-size: 2.2rem; }
    }
    </style>
    <?php
});

// 2. Inject the Hero Header HTML via Kadence Hook
add_action('kadence_before_content', function() {
    if (!is_single()) return;

    $post_title = get_the_title();
    $post_excerpt = get_the_excerpt();
    if (empty($post_excerpt)) {
        $post_excerpt = wp_trim_words(get_the_content(), 25);
    }
    ?>
    <div class="kitc-saas-hero">
        <div class="kitc-saas-hero-container">
            <div class="kitc-saas-hero-content">
                <h1 class="kitc-saas-title"><?php echo esc_html($post_title); ?></h1>
                <p class="kitc-saas-subtitle"><?php echo esc_html($post_excerpt); ?></p>
            </div>
            <div class="kitc-saas-dashboard-mockup">
                <div class="kitc-dash-header">
                    <span class="kitc-dash-dot red"></span>
                    <span class="kitc-dash-dot yellow"></span>
                    <span class="kitc-dash-dot green"></span>
                </div>
                <div class="kitc-dash-line short"></div>
                <div class="kitc-dash-line long"></div>
                <div class="kitc-dash-line long" style="width:70%"></div>
                <div class="kitc-dash-chart">
                    <div class="kitc-dash-bar h-1"></div>
                    <div class="kitc-dash-bar h-2"></div>
                    <div class="kitc-dash-bar h-3"></div>
                    <div class="kitc-dash-bar h-4"></div>
                </div>
            </div>
        </div>
    </div>
    <?php
});

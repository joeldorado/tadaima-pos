<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'tadaima_loyalty' => [
        'url'         => env('TADAIMA_SUPABASE_URL'),
        'service_key' => env('TADAIMA_SUPABASE_SERVICE_KEY'),
    ],

    // Stock en vivo (Supabase Realtime del proyecto del POS, 2026-12-03).
    // `jwt_secret` firma el token de los canales privados: SOLO en Secret Manager.
    // Sin estas tres variables el endpoint /realtime/token responde enabled=false.
    'supabase_realtime' => [
        'url'             => env('SUPABASE_REALTIME_URL'),
        'publishable_key' => env('SUPABASE_REALTIME_KEY'),
        'jwt_secret'      => env('SUPABASE_REALTIME_JWT_SECRET'),
    ],

    // Impresión silenciosa (QZ Tray): PEM en base64 UNA línea. La privada firma
    // los requests de impresión; el certificado se instala en cada caja.
    'qz' => [
        'certificate' => env('QZ_CERTIFICATE_B64'),
        'private_key' => env('QZ_PRIVATE_KEY_B64'),
    ],

];

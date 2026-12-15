# Pujalo — Subastas en vivo

Plataforma web de subastas con pujas pagas en pesos argentinos (ARS), autenticación, billetera de prueba y administración.

## Stack
- Frontend estático: HTML, CSS y JavaScript ES Modules.
- Backend: Supabase PostgreSQL, Auth y Realtime.
- Cliente: `@supabase/supabase-js` fijado a `2.57.0`.

## Funcionalidad implementada
- Registro e inicio de sesión con Supabase Auth.
- Creación automática de perfil y billetera con saldo inicial cero.
- Catálogo de subastas y actualización en tiempo real.
- Puja atómica en PostgreSQL: descuenta el costo, incrementa el precio y reinicia el reloj.
- Historial contable de débitos de puja.
- Panel administrativo para productos, subastas y créditos de prueba.
- RLS habilitado en todas las tablas expuestas.

## Configuración
La URL del proyecto y la publishable key se configuran en `app.js`. La publishable key es pública y está protegida por las políticas RLS. Nunca colocar una secret/service-role key en el frontend.

## Rol administrador
El panel requiere que un usuario tenga `app_metadata.role = admin`, asignado desde un entorno administrativo confiable de Supabase. No usar `user_metadata` para autorización. Después de cambiar los metadatos, cerrar sesión y volver a entrar para renovar el JWT.

## Dinero y pruebas
Esta versión usa importes enteros en centavos ARS y créditos de prueba. No procesa depósitos, retiros ni pagos reales. El administrador puede acreditar saldo de prueba y queda un movimiento contable. Antes de habilitar dinero real se requiere revisión legal/regulatoria, proveedor de pagos, webhooks verificados, conciliación, política de devoluciones y controles antifraude.

## Publicación
Se puede publicar como sitio estático (por ejemplo GitHub Pages). Configurar en Supabase Auth la URL del sitio y sus redirect URLs. Para producción, utilizar un dominio HTTPS propio y configurar límites de autenticación/CAPTCHA.

## Base de datos
Migraciones aplicadas en el proyecto Supabase `subastas-ars`:
- `initial_auction_platform_schema`
- `tighten_admin_rls_policies`
- `optimize_remaining_rls_policies`
- `admin_test_wallet_credit`

La función `place_paid_bid` es SECURITY DEFINER de forma intencional para ejecutar el débito, el registro de puja y la actualización de subasta dentro de una única transacción. Tiene `search_path` vacío, valida `auth.uid()` y no permite ejecución a `anon`/PUBLIC. Solo `authenticated` puede invocarla.

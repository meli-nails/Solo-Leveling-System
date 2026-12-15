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
- `auction_expiration_and_minimal_table_grants`

La función `place_paid_bid` es SECURITY DEFINER de forma intencional para ejecutar el débito, el registro de puja y la actualización de subasta dentro de una única transacción. Tiene `search_path` vacío, valida `auth.uid()` y no permite ejecución a `anon`/PUBLIC. Solo `authenticated` puede invocarla.


Las subastas vencidas se cierran automáticamente mediante `pg_cron` (cada minuto), que ejecuta una función privada y marca `status = 'ended'`. El identificador del último pujador válido queda guardado en `winner_id`. Los permisos SQL de las tablas públicas se limitaron a las operaciones necesarias; las políticas RLS siguen controlando qué filas puede ver o modificar cada usuario.

## Registro, inicio de sesión y recuperación

- El registro crea la cuenta en Supabase Auth. El trigger `on_auth_user_created` crea automáticamente el perfil y la billetera inicial con saldo cero.
- Si la confirmación de correo está habilitada, el usuario debe abrir el enlace recibido antes de iniciar sesión.
- El inicio de sesión usa correo y contraseña mediante Supabase Auth.
- “¿Olvidaste tu contraseña?” envía un enlace de recuperación y permite guardar una contraseña nueva al regresar al sitio.
- En Supabase Dashboard → Authentication → URL Configuration, agregar la URL de GitHub Pages como Redirect URL permitida: `https://meli-nails.github.io/Solo-Leveling-System/`. Confirmar que sea la URL de publicación efectiva antes de probar los correos.

## Acceso de administrador

El panel se muestra únicamente cuando el usuario tiene el claim seguro `app_metadata.role = admin`. No se utiliza `user_metadata`, porque el usuario puede modificar sus propios metadatos.

Para habilitar la cuenta administradora inicial:
1. Registrarse normalmente en la web y confirmar el correo si Supabase lo solicita.
2. Compartir únicamente el correo electrónico de esa cuenta con el responsable del proyecto.
3. El responsable asigna el rol desde un entorno administrativo seguro de Supabase (nunca desde el navegador). Luego cerrar sesión y volver a ingresar para renovar el JWT.

El panel permite crear productos, publicar subastas, acreditar saldo de prueba, consultar métricas y revisar las últimas pujas. El crédito es simulado: no habilita depósitos ni pagos reales.

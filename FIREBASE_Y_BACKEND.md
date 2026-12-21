# Firebase, backend y costos: guía práctica

## Qué usa Firebase en este proyecto

Firebase no guarda aquí las tiendas, categorías ni productos. El catálogo,
usuarios y pedidos pertenecen a la API GraphQL configurada en la web. Firebase
se usa para notificaciones web push (FCM); `measurementId` solo identifica
Analytics y no es necesario para mostrar el catálogo.

La app móvil multivendedor actualmente tiene como valor predeterminado un
servidor Enatega distinto al backend Django local de este repositorio. La web
local apunta a `http://127.0.0.1:8000`. Por eso no comparten automáticamente
las mismas tiendas o productos.

Para usar datos propios en local:

1. Inicia el backend siguiendo [backend/README.md](./backend/README.md).
2. Ejecuta las migraciones y carga el catálogo demo multivendedor:

   ```powershell
   cd backend
   python manage.py migrate
   python manage.py seed_multivendor_demo
   ```

3. La web debe apuntar al backend de Django con `NEXT_PUBLIC_SERVER_URL` y
   `NEXT_PUBLIC_WS_SERVER_URL` en `enatega-multivendor-web/.env.local`.
4. Para que móvil y web vean los mismos datos, agrega a
   `enatega-multivendor-app/.env` las URLs de tu backend:

   ```dotenv
   EXPO_PUBLIC_GRAPHQL_URL=http://<IP-DE-TU-PC>:8000/graphql
   EXPO_PUBLIC_WS_GRAPHQL_URL=ws://<IP-DE-TU-PC>:8000/graphql
   EXPO_PUBLIC_SERVER_URL=http://<IP-DE-TU-PC>:8000/graphql
   EXPO_PUBLIC_REST_URL=http://<IP-DE-TU-PC>:8000/
   EXPO_PUBLIC_SINGLE_VENDOR_GRAPHQL_URL=http://<IP-DE-TU-PC>:8000/graphql
   EXPO_PUBLIC_SINGLE_VENDOR_WS_GRAPHQL_URL=ws://<IP-DE-TU-PC>:8000/graphql
   EXPO_PUBLIC_SINGLE_VENDOR_REST_URL=http://<IP-DE-TU-PC>:8000/
   ```

   Sustituye `<IP-DE-TU-PC>` por `127.0.0.1` si usas simulador web, por
   `10.0.2.2` en emulador Android o por la IP LAN de la PC en un teléfono. Para
   un teléfono, `127.0.0.1` apunta al teléfono, no a la PC. Las variables
   móviles se leen en `enatega-multivendor-app/environment.config.js`.

Si quieres ver exactamente los datos que ahora muestra la app móvil, ambas
apps deben usar el mismo backend. No cambies la URL de la web al servidor demo
de Enatega para producción. El backend Django del repositorio todavía no
implementa todos los flujos de catálogo, pedidos y pagos; revisa
[BACKEND_FALTANTES.md](./BACKEND_FALTANTES.md) antes de migrar una app.
Para una prueba temporal, usa en la web el mismo host que aparece en la URL
GraphQL multivendedor de móvil, pero sin el sufijo `/graphql`:

```dotenv
NEXT_PUBLIC_SERVER_URL=https://<HOST-DEL-BACKEND>/
NEXT_PUBLIC_WS_SERVER_URL=wss://<HOST-DEL-BACKEND>/
```

La web agrega `/graphql` por sí misma. Para trabajar con datos propios, apunta
ambas apps al backend Django y carga allí tu catálogo.

## Configuración de Firebase Web Push

Solo necesitas esta sección si quieres notificaciones push en el navegador.
Los valores se obtienen en Firebase Console:

1. Crea o selecciona un proyecto Firebase y registra una aplicación **Web**
   (icono `</>`).
2. En **Project settings → General → Your apps → SDK setup and configuration**,
   copia la configuración web.
3. En **Project settings → Cloud Messaging → Web configuration**, crea o copia
   el certificado **Web Push** y usa su clave pública VAPID.
4. En la configuración `StoreConfiguration` del backend local guarda los
   valores de la tabla. No pegues aquí la clave privada de una cuenta de
   servicio; la web solo necesita los valores públicos de cliente y la clave
   pública VAPID.

| Campo en la configuración Django | Valor de Firebase |
| --- | --- |
| `firebase_key` | `apiKey` |
| `auth_domain` | `authDomain` |
| `project_id` | `projectId` |
| `storage_bucket` | `storageBucket` |
| `msg_sender_id` | `messagingSenderId` |
| `app_id` | `appId` |
| `measurement_id` | `measurementId` (opcional; Analytics) |
| `firebase_vapid_key` | clave pública VAPID de Web Push |

Ejemplo de referencia (reemplaza todos los textos `REEMPLAZAR_*` por los
valores de **tu** proyecto):

```text
firebase_key=REEMPLAZAR_apiKey
auth_domain=REEMPLAZAR_projectId.firebaseapp.com
project_id=REEMPLAZAR_projectId
storage_bucket=REEMPLAZAR_storageBucket
msg_sender_id=REEMPLAZAR_messagingSenderId
app_id=REEMPLAZAR_appId
measurement_id=REEMPLAZAR_measurementId
firebase_vapid_key=REEMPLAZAR_clave_publica_VAPID
```

Para guardarlos en la base de datos local, abre una consola Django desde
`backend` y ejecuta el siguiente ejemplo, sustituyendo los valores:

```powershell
python manage.py shell
```

```python
from catalog.models import StoreConfiguration

StoreConfiguration.objects.update_or_create(
    pk=1,
    defaults={
        "firebase_key": "REEMPLAZAR_apiKey",
        "auth_domain": "REEMPLAZAR_authDomain",
        "project_id": "REEMPLAZAR_projectId",
        "storage_bucket": "REEMPLAZAR_storageBucket",
        "msg_sender_id": "REEMPLAZAR_messagingSenderId",
        "app_id": "REEMPLAZAR_appId",
        "measurement_id": "REEMPLAZAR_measurementId",
        "firebase_vapid_key": "REEMPLAZAR_clave_publica_VAPID",
    },
)
```

Aplica primero la migración `0005_storeconfiguration_firebase_web_push` con
`python manage.py migrate`. Luego reinicia backend y web. Las notificaciones
requieren HTTPS (excepto `localhost`), permisos del navegador, un service worker
activo y que el usuario haya iniciado sesión. Los valores `apiKey`, `appId` y
VAPID son identificadores/valores públicos de cliente, no sustituyen reglas de
seguridad. Nunca publiques secretos de pagos, correo, SMS ni cuentas de
servicio.

Si no quieres usar Firebase, deja esos campos vacíos: tiendas y productos
seguirán usando Django. En ese caso no habrá FCM push hasta integrar otro
proveedor de notificaciones. Para web se puede implementar Web Push estándar;
para notificaciones móviles, iOS y Android siguen necesitando sus servicios de
entrega push del sistema operativo. Además, el backend Django de este
repositorio ya guarda el token Expo del repartidor durante el inicio de sesión
y puede enviar solicitudes de pedido mediante Expo Push. Los campos Firebase
configuran el cliente web FCM; el backend Django no reemplaza por sí mismo el
modelo de servicio, certificado o cuenta privada que corresponda a la
infraestructura de producción.

Con los campos Firebase vacíos, la web omite la inicialización de notificaciones
sin mostrar una advertencia en la consola. Una configuración parcial se reporta
como error porque dejaría desactivadas las notificaciones de primer plano.

## Alternativa económica a Firebase

Para este código, la opción con menos costo de migración es continuar con el
backend Django + PostgreSQL que ya existe:

- **Desarrollo:** Django y PostgreSQL en Docker en tu PC no tienen tarifa de
  servicio; solo consumen los recursos de tu equipo.
- **Producción de bajo costo:** alojar Django y PostgreSQL en un servidor/VPS
  pequeño puede costar menos que una plataforma BaaS al crecer, pero tú te
  encargas de actualizaciones, copias de seguridad, HTTPS, monitoreo y
  recuperación ante fallas.
- **Supabase:** ofrece PostgreSQL administrado, Auth, Storage y Realtime, pero
  es otro servicio administrado y no reemplaza directamente esta API Django.
  Adoptarlo exige migrar autenticación, permisos, consultas, archivos y
  realtime; compara sus límites y precios vigentes antes de elegir.
- **Notificaciones:** FCM suele ser la opción de menor costo para push móvil.
  Quitar Firebase del catálogo no ahorra costos de base de datos porque el
  catálogo ya vive en Django/PostgreSQL.

Uber Eats y DiDi operan infraestructura propia a gran escala; replicar esa
infraestructura no es el camino más barato para iniciar. Para empezar,
mantén un único backend Django/PostgreSQL, limita servicios externos a lo que
realmente necesites y migra componentes solo cuando haya una razón concreta.

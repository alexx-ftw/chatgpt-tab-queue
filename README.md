# ChatGPT Queue · Tab

Queue messages with **Tab**, using ChatGPT's own composer and attachment controls.
Independent queues, a minimal in-page list only when needed, draft protection and
signed **browser-native automatic updates**. No subscription, API key, telemetry,
local updater, native host, background operating-system service or remote code.

## Install the auto-updating release (Linux)

Download **chatgpt-queue.crx** from
[the latest release](https://github.com/alexx-ftw/chatgpt-tab-queue/releases/latest).
Open `brave://extensions` or `chrome://extensions`, enable developer mode, and drag
the **CRX file itself** onto that page. Accept the browser's installation prompt.
Do **not** unzip it or select Load unpacked: that developer installation does not
receive native package updates. A normal browser confirmation may be required.

The signed extension ID is `bkodbagbbldhccflpidamkccjgacbpid`.
Future versions are signed with the same key and delivered by the browser using
`updates.xml` from GitHub Releases. No scheduled local download or file-copy code
is installed. The browser chooses when to check; checks are not instantaneous.

This distribution path targets Chromium/Brave on Linux. Standard Chrome on
Windows/macOS restricts off-store installation; a Chrome Web Store release is the
normal cross-platform alternative. This project does not modify browser policies.

## Moving from an older unpacked copy (once)

The signed release has a different cryptographic extension ID from a path-derived
unpacked installation, so their browser storage is separate. Keep the old copy
until any pending data is transferred. `ui/transfer.html` can export/import queued
text, captured attachment bytes and draft backups to a local `.cqbackup` file.

In the old copy, export first. Disable it, install the signed release, and open
**All queues → Export/import queue** to import. Imported messages are held individually for review and
never overwrite an existing queue. Reload ChatGPT once during this initial move
so the old extension's listeners are no longer running. Later signed-to-signed
updates reattach their own scripts without navigating the chat.

The browser-only transfer screen is compatible with v0.5.1. Its three files are
`ui/transfer.html`, `ui/transfer.js` and `core/backup.mjs`, alongside the existing
v0.5.1 database/client modules. It is a data-transfer tool, not an updater.
Transfer files contain private data: never upload them to this repository.
The transfer screen currently caps total attachment data at 256 MiB.

## v1.7.4 · Pausa solo manual

Solo «Pausar esta cola» y «Pausar todo» ponen la cola en pausa. Detener una
respuesta en ChatGPT, editar, importar, reiniciar, recibir preguntas o ver
respuestas repetidas ya no activa la pausa. Se elimina «Pausar después del siguiente».

Un mensaje con error o recuperado para revisión queda apartado y los siguientes
pueden avanzar. La edición reserva el mensaje hasta que guardes o canceles.
Un envío incierto sigue esperando confirmación en ese chat para evitar duplicados.
Se mantienen los horarios, los límites de los flujos y la protección del borrador.

## v1.7.3 · Anotaciones con vista previa

Tab reconoce el contador accesible cuando ChatGPT muestra también el comentario y una cita abreviada. La cola sigue leyendo el contenido completo del desplegable. Si no puede verificarlo, conserva el borrador.

## v1.7.2 · Actualización automática

Si dos comprobaciones coinciden, la extensión solo solicita una recarga. Si la recarga falla, puede volver a intentarlo.

## v1.7.1 · Protección del orden y de las copias

Los nodos relacionados mantienen su orden dentro de cada chat. Las respuestas actualizan la revisión que usan las copias automáticas. Los cambios de otra ventana se detectan antes de guardar diseños y variables. Recuperar mensajes e importar una cola son operaciones mutuamente excluyentes. Si falta un nodo, revisa la retirada o cancela el flujo. Antes de volver manualmente a una versión anterior a 1.7, cancela los flujos paralelos. La 1.6 desconoce sus dependencias.

## v1.7.0 · Flujos paralelos y recuperación individual

En **Todas las colas → Flujos paralelos** puedes crear un flujo de hasta 24 nodos. El ejemplo inicial prepara dos consultas independientes y una comparación.

1. Selecciona cada nodo y escribe su mensaje y su URL de conversación estándar. En chats distintos pueden trabajar en paralelo según el límite de simultaneidad. En el mismo chat mantienen el orden de la cola.
2. En **Esperar a**, marca los nodos anteriores necesarios. Cada conexión espera un turno verificado. Solo se inserta texto de otras conversaciones cuando incluyes un marcador como `{{respuesta_1}}`. Los contenidos introducidos por las respuestas no se interpretan como variables.
3. Para filtrar ramas, puedes exigir que cada entrada contenga o excluya un texto. Si alguna incumple la condición, esa rama queda bloqueada y se puede cancelar desde Supervisión. Las demás ramas independientes continúan. Revisa los destinos antes de confirmar.
4. Guarda el diseño si quieres reutilizarlo. Las variables `{{global:tema}}` se comparten entre diseños paralelos en el mismo perfil del navegador. Evita guardar secretos. Las respuestas solo se comparten dentro de la ejecución que las produjo.

En **Supervisión → Recuperar mensaje**, elige una copia local y un mensaje. Se validan sus archivos y se guardan junto con el mensaje en una sola transacción. Aparecerá para revisión, sin automatizaciones ni envío automático. No se recuperan destinos nuevos sin URL. Si ya hay una copia pendiente del mismo mensaje, se evita duplicarla. Revisa el historial antes de reactivar un mensaje antiguo.

El gestor permite fijar chats y plantillas, abrir hasta ocho pestañas ausentes en segundo plano previa confirmación, comprobar referencias y adjuntos, y limpiar archivos sin uso de más de siete días. El progreso global muestra los elementos que han salido del lote actual, incluidas las retiradas. Se aplaza el renderizado de grupos fuera de pantalla. El modo mínimo se expande al pasar el puntero. Los fallos temporales de acceso a la página se consultan con esperas crecientes. Un envío sin confirmar sigue requiriendo revisión.

La prueba de actualización usa una cola sintética generada con 1.6.0, con una pausa manual, un envío en curso y una secuencia pendiente. Las pruebas de navegador se ejecutan sin contactar con ChatGPT.

## v1.6.0 · Probar y controlar los envíos

- En **Flujos → Simular sin enviar**, escribe respuestas de prueba separadas por una línea con `---`. Se muestran los pasos y el texto resultante. No se consulta ningún modelo ni se modifica la cola. La simulación comprueba las ramas y los turnos, no la disponibilidad del navegador.
- Usa `{{respuesta_2}}` para reutilizar la última respuesta verificada del paso 2, incluso en otro chat. También puedes usar `{{respuesta}}`, `{{fecha}}`, `{{hora}}`, `{{proyecto}}` y `{{campo:tema}}`. Los campos se piden al simular o iniciar. Las plantillas también admiten campos y proyecto.
- Configura franjas horarias locales por chat, incluso de noche. Los flujos admiten hasta 50 turnos y límites opcionales de minutos y fallos detectados. El reloj corre también durante las pausas desde el inicio programado. El límite impide nuevos envíos sin cancelar respuestas en curso.
- En **Supervisión** revisa el último paso confirmado y renueva los límites sin añadir turnos. Si un envío queda sin confirmar, revísalo antes de continuar. **Ver envío** muestra el texto preparado y los adjuntos. Los enlaces a respuestas requieren verificar el turno en una pestaña abierta.
- Activa Ctrl+K en Ajustes si quieres sustituir el buscador de ChatGPT por el de colas. Usa Mayús+clic en las casillas para seleccionar un intervalo. El gestor se compacta en ventanas estrechas. Si el sistema admite botones, las notificaciones individuales permiten abrir el chat o cambiar su pausa. Los casos que requieren revisión abren el gestor.
- Los borradores locales opcionales requieren un identificador de cuenta visible y una única cuenta verificable para recuperarlos. Las copias antiguas sin identificador quedan ocultas. Tras pulsar Intro se comprueba que el turno nuevo coincide antes de borrar el texto guardado. La cola sigue siendo compartida por el perfil del navegador.
- Se comprueba el espacio disponible cuando el navegador ofrece una estimación. Las copias automáticas opcionales conservan hasta tres versiones locales, con hasta 16 MiB de archivos por copia. Se recuperan en pausa, sin reactivar automatizaciones. Desactivar las copias elimina las tres.
- La publicación ejecuta las pruebas de navegador en Chromium con datos simulados antes de firmar.

## v1.5.0 · Revisión antes de enviar

Las funciones nuevas son opcionales. Se activan en **Todas las colas → Ajustes y herramientas**.

- **Margen para pausar** añade 5, 10 o 30 segundos cuando el siguiente envío automático ya está listo. Pausar conserva el mensaje. Reanudar vuelve a contar. El margen no afecta a Enter nativo ni a una redirección manual. El navegador puede alargar la espera.
- **Modo concentración** oculta el panel durante la generación y lo muestra si hace falta intervenir. **Omitir sugerencias opcionales** afina la pausa ante preguntas con reglas locales en español e inglés. Ante dudas, deja desactivada esta última opción.
- **Guardar borradores locales** conserva hasta 20 textos de hasta 100 000 caracteres durante 24 horas en el perfil del navegador. Se guardan al escribir, con un margen de 600 ms, y se intenta guardar al ocultar o cerrar la pestaña. Puede perderse la última pulsación ante un cierre brusco. No incluye adjuntos ni selecciones. Los textos se comparten entre cuentas del mismo perfil, quedan fuera de las exportaciones y se recuperan manualmente desde **Ver borradores locales**. Desactivar la opción borra los textos guardados.
- En **Flujos**, elige si la respuesta contiene el texto, no lo contiene, empieza por él o coincide por completo. Las comparaciones no distinguen mayúsculas. **Detectar bucles** pausa el flujo si un mismo paso repite una respuesta, ignorando mayúsculas y espacios, dentro de los 24 pasos anteriores. Reanudar permite avanzar una vez.
- **Supervisión** muestra mediana y percentil 90 por conversación, modelo y esfuerzo detectados para los últimos 100 envíos. El tiempo incluye esperas del navegador. El monitor opcional resume los editores no reconocidos, contenido incompatible y pestañas suspendidas cada cinco minutos.
- **Comparar versiones con GitHub** solicita acceso opcional a github.com y release-assets.githubusercontent.com para consultar el archivo público updates.xml al activar la opción y cada seis horas. No envía mensajes, adjuntos ni cookies. Si hay una versión posterior solicita al navegador una comprobación nativa y, si habilitaste los avisos, te informa. El navegador decide cuándo descargar e instalar el CRX. Al desactivar la opción se retiran los permisos opcionales de esos dominios.
- Correcciones de la 1.4.0 incluidas en esta entrega. Deshacer restaura orden y dependencias, admite pendientes retenidos sin intento y rechaza cambios posteriores de contenido. Se evitan dobles acciones de lote, se conserva la versión previa a un prefijo, se señalan todas las órdenes contradictorias y se reinicia el progreso al cambiar de cola. También se traducen los encabezados del tablero y se prueban el contenido de sus columnas y el plazo exacto de caducidad.

## v1.4.0 · Revisión y control de envíos

- En **Ajustes y herramientas**, activa **Pausar ante preguntas** para revisar el último turno de los chats estándar antes de enviar. Una pregunta final, una solicitud de confirmación reconocida o una respuesta ilegible detienen esa cola. Reanuda el chat individual para aceptar ese turno. Reanudar todo conserva las pausas por pregunta. El detector local en español e inglés puede equivocarse y no interpreta el significado completo.
- **Avisar de instrucciones opuestas** señala pares sencillos como «Publica el informe» y «No publiques el informe». Solo avisa. Ambos detectores son opcionales y funcionan sin servicios externos.
- Elige prioridad baja, normal, alta o urgente en **Perfil**. El orden se aplica cuando hay un límite de conversaciones simultáneas. Arrastra el número de un pendiente a otro chat para moverlo con confirmación, junto con los demás seleccionados si forma parte del grupo. El menú contextual permite editar.
- **Caducidad** establece 15 minutos, 1, 4 o 24 horas desde ahora. El pendiente vencido conserva su lugar e impide adelantar los siguientes. Renueva o quita el plazo para continuar. Si caducó durante una preparación, revisa el borrador y reintenta antes de cambiar el plazo.
- **Deshacer** recupera la última operación compatible de orden, fusión o lote durante 60 segundos (15 para retiradas). Solo está disponible mientras las colas afectadas sigan intactas, sin intentos activos y con una instantánea de hasta tres millones de caracteres. Las colas recuperadas quedan pausadas. Vaciar toda la cola sigue siendo irreversible.
- **Versiones** ofrece hasta cinco textos previos de cada pendiente editado, de hasta 100 000 caracteres por versión. No restaura adjuntos ni formato enriquecido. Las versiones y la instantánea para deshacer se excluyen de la exportación.
- **Tablero** agrupa chats por estado y permite abrirlos. **Usar respuesta en otro chat** lee la última respuesta verificable de una única pestaña abierta y prepara un nuevo borrador. Revisa el contenido y elige el destino. Las dependencias entre colas siguen disponibles en el planificador.
- Los atajos para encolar y abrir comandos admiten Ctrl o Alt, opcionalmente Mayús, con una letra, número o Enter. Algunos atajos los reserva el navegador. Tab conserva su función de aceptación de sugerencias. El gestor registra la última consulta manual de actualizaciones y la versión comunicada por el navegador cuando está disponible.
- El gestor agrupa notificaciones cercanas y muestra progreso por conversación. Con más de 120 mensajes y más de cinco chats muestra un pendiente por chat hasta expandirlo. La búsqueda recorre toda la cola y la lista se pagina en bloques de 40.
- Se amplía la detección del editor y la protección frente a avisos de cuota durante la preparación. El navegador controla la suspensión de pestañas y las comprobaciones de actualizaciones.

## v1.3.0 · Control de la cola y recuperación

- El orden secuencial sigue activo por defecto. En **Todas las colas**, selecciona varios mensajes de un chat y usa **Fusionar** o **Híbrido**. Comprueba los textos y el número de envíos antes de aplicar. El modo híbrido separa adjuntos, pasos enlazados, formato enriquecido y algunas dependencias detectadas por palabras clave. Revisa siempre el significado. Reducir los envíos no garantiza un ahorro de cuota.
- **Perfil** agrupa chats por nombre de proyecto local, permite definir modelo y esfuerzo para nuevos planes sin selección explícita y ofrece comprobaciones de cuenta y contexto. La extensión no cambia el modelo en un editor abierto. El modo estricto espera si ChatGPT no muestra un identificador de cuenta estable. Es una protección de envío. Las colas comparten el almacenamiento del perfil del navegador.
- Puedes posponer un pendiente 5, 15, 30 o 60 minutos, pausar tras el próximo envío confirmado o saltar al siguiente aviso. Si cambió el último turno con la protección activa, revisa el chat antes de aceptar el contexto nuevo. Una respuesta con una señal explícita de truncamiento detiene el avance.
- **Redirigir respuesta** requiere un control nativo inequívoco durante una generación manual, el editor vacío y un primer pendiente de texto compatible. No se pulsa Detener. Si falta la función, se conserva la cola normal.
- El gestor añade un registro local de cambios de estado (hasta 250 eventos), búsqueda en plantillas, flujos e historial disponible, y vistas previas de PDF (32 MiB) y texto o código (2 MiB). El PDF requiere el visor del navegador. Se pueden activar el contador reducido y los controles principales en inglés se seleccionan automáticamente según el navegador. Algunos avisos y ayudas siguen en español.
- Se comprueban los identificadores y el orden al actualizar. Un envío sin confirmar queda pendiente de revisión. La restauración verifica las firmas de los adjuntos cuando existen. El estudio recuerda las 200 solicitudes recientes para evitar duplicados ante reintentos.
- Las pruebas locales incluyen 600 mensajes en 40 chats con desconexiones y reinicios simulados, comprobaciones de cambio de cuenta, vista previa obsoleta y una prueba de extensión en Chromium con la red bloqueada.

## v1.2.0 · Flujos, importación y supervisión

La versión que muestra Brave procede de `manifest.version`. La 1.1.0 llevaba una
etiqueta de la 1.0.0. Se eliminó ese campo y se comprueba en cada publicación.

### Flujos entre chats

En **Todas las colas → Flujos**, elige una conversación estándar por paso.
Escribe instrucciones, modelo opcional y una frase para decidir la ruta.
Elige el siguiente paso de cada rama o Terminar. La comparación es literal y
no distingue mayúsculas. Se admiten 24 pasos y hasta 50 turnos por ejecución,
incluidos los ciclos. Guarda el diseño localmente para reutilizarlo.

![Editor de flujos con dos conversaciones de prueba](docs/flows-v120.png)

Solo se comparte el texto de la respuesta anterior si incluyes `{{respuesta}}`
en el paso receptor. Verifica los destinos y evita transferir datos privados o
instrucciones de terceros a chats con permisos adicionales. La extensión
comprueba el turno y su identificador antes de continuar. Si el turno cambia,
la secuencia se cancela. Revisa las acciones sensibles antes de autorizarlas.
Para detener el flujo, retira el pendiente o cancela los pasos futuros desde
**Supervisión** mientras se completa una respuesta.

### Mensajes y controles

- En **+ Nuevo mensaje**, pega contenido con Ctrl+V, revisa Markdown básico o
  recupera texto del historial opcional. En la edición de un pendiente puedes
  deshacer y rehacer cambios antes de guardar.
- **Importar y repetir** admite hasta 200 mensajes de texto. Usa una línea por
  entrada en TXT, separadores `---` en Markdown, filas de CSV con la columna
  texto, mensaje, prompt o text, o una lista JSON de cadenas u objetos con
  text o prompt. La división por tamaño mantiene los bloques de código. Si un
  bloque o una línea supera el límite, aumenta el tamaño antes de continuar.
- Las repeticiones admiten de 2 a 365 envíos por intervalos de minutos, 24 h
  o 7 días. El siguiente se programa después de la respuesta. Se omiten los
  intervalos perdidos y se conserva el orden de la cola.
- **Comandos** abre la búsqueda de acciones y el panel lateral en navegadores
  compatibles. Configura Ctrl+K o Ctrl+Mayús+K en Ajustes del gestor.
  El indicador opcional del título muestra actividad y número de pendientes.

### Recuperación y recursos

**Supervisión** muestra los tiempos de espera y respuesta, las colas sin
progreso, el tiempo medio por ciclo del coordinador y el espacio usado por
adjuntos y almacenamiento local. Los ciclos incluyen esperas del navegador.
El diagnóstico de compatibilidad periódico y los avisos se activan en Ajustes.
Tras tres minutos sin progreso, con recuperación activada, se vuelve a buscar
el editor disponible sin repetir clics de envío inciertos.

La copia automática opcional conserva en el navegador la última cola estable
con hasta 16 MiB de archivos únicos. Sobrevive al vaciado de la cola. Desactiva
la opción para borrarla. Descarga la copia y usa Transferir cola para restaurarla
en una instalación vacía. Revisa los pendientes antes de reanudar, en especial
los que ya se enviaron después de la copia. Los diseños de flujo y calendarios
recurrentes no se reactivan al importar. La pérdida del perfil elimina también
sus copias locales. Los adjuntos nuevos se verifican por bloques al leerlos.
Los pendientes pueden compartir archivos iguales en nombre, tipo, tamaño y contenido.

## v1.1.0 · Secuencias y gestión de varias colas

En **Todas las colas → + Nuevo mensaje → Automatización y otros destinos**,
elige de 1 a 10 turnos en total. El primero lleva el texto y los archivos.
Cada turno adicional muestra «Continúa» en la cola y comprueba la respuesta
anterior en ese chat. Las repeticiones se detienen ante una frase configurada,
una pregunta reconocida o dos respuestas consecutivas iguales tras normalizar
espacios y mayúsculas. Estas señales locales pueden equivocarse. Para tareas
con efectos externos, revisa las acciones antes de continuar.

- Marca otros destinos para copiar allí el mensaje inicial y los adjuntos.
  «Esperar a que termine» exige la finalización de otra cola activa. Evita las
  dependencias circulares. Las respuestas permanecen en su chat.
- Las plantillas aceptan `{{fecha}}`, `{{hora}}`, `{{contador}}` (por destino),
  `{{seleccion}}` (texto que confirmas al planificar) y `{{respuesta}}`.
- Selecciona pendientes para añadir un prefijo, retirar, copiar o mover.
  Arrastra el número de un pendiente a otro chat de la lista o usa el clic
  derecho para mostrar los controles de orden. La estrella prioriza un chat
  cuando configuras un límite simultáneo. Los turnos en curso no se interrumpen.
- El progreso indica la copia local de cada archivo. Durante la subida nativa,
  se muestra el porcentaje cuando ChatGPT identifica el archivo y expone una
  barra de progreso numérica.

En **Ajustes y herramientas** puedes cambiar el atajo, la densidad de la lista,
el panel flotante, los contadores laterales, la advertencia de duplicados y
el límite de conversaciones simultáneas. Las siguientes opciones empiezan apagadas.

- Recuperación de turnos. Solo actúa una vez sobre un botón reconocido de
  continuación o reintento de generación, con el último mensaje confirmado
  de la cola y el editor vacío. Si aparece un aviso de cuota espera a que se
  retire. Tras reiniciar se vuelven a comprobar las respuestas pendientes.
  Los envíos inciertos requieren revisión.
- Diagnóstico cada cinco minutos. Activa también las notificaciones para recibir
  un aviso tras dos comprobaciones consecutivas fallidas en una pestaña activa
  del navegador. La extensión no envía datos de diagnóstico a un servidor.
- Recuperación local de enviados y retirados durante 24 horas. Incluye texto
  y adjuntos. Usa **Recuperar mensajes** para restaurar una copia en pausa.
  Al vaciar una cola también se eliminan sus copias recuperables. El historial
  de recuperación queda fuera del archivo de transferencia.

## v1.0.0 · Planificación y recuperación

En **Todas las colas**, abre **+ Nuevo mensaje** o **Planificar** en un pendiente.
Selecciona una conversación o pega el enlace de un chat existente. Puedes cambiar
los adjuntos, duplicar o mover el mensaje y guardar su texto como plantilla local.
Con **Conservar modelo y esfuerzo**, las vistas internas intentan reproducir la
configuración. En una pestaña visible elige el modelo y el esfuerzo en ChatGPT.

![Planificador en Chromium con datos de prueba](docs/planner-v100.png)

- **Enviar a partir de** establece la hora local mínima. Se conserva el orden de cada cola.
  Un mensaje futuro al principio retrasa los siguientes. Mantén el navegador abierto
  y al menos una pestaña de ChatGPT disponible y con sesión iniciada.
- **Condiciones y respuesta anterior** comprueba si la última respuesta contiene o
  excluye una frase literal, sin distinguir mayúsculas. Usa `{{respuesta}}` para
  insertar el texto de esa respuesta. Solo se admite el turno anterior verificado
  de la misma cola de un chat estándar, hasta 100 000 caracteres. Si cambia el turno
  o falla la condición, revisa el pendiente en **Planificar** y reanuda la cola.
- **Ajustes y herramientas** permite comprobar los editores abiertos, activar avisos
  sin contenido del chat y usar otra pestaña disponible como anfitriona cuando
  la del chat está suspendida. Los avisos y el modo desatendido son opcionales.
- La cola espera si falta conexión antes de escribir. Si se desconoce el resultado
  de un envío, queda pendiente de revisión para evitar duplicados.
- El gestor calcula una estimación con la mediana de hasta 30 tiempos por chat
  cuando hay al menos tres muestras y la cola está activa sin condiciones ni fechas.

## v0.9.0 · Control de mensajes

[Panel compacto](docs/panel-v090.png) · [Gestor de colas](docs/manager-v090.png)

- Arrastra el número de un pendiente dentro del mismo chat. También puedes pulsarlo y elegir Subir o Bajar, o usar Alt + ↑ / ↓ con el número enfocado. Quita los filtros para ver el orden completo.
- El avión de papel da prioridad al mensaje y solicita el envío cuando el chat esté libre. Respeta las pausas, los turnos en curso, las revisiones y los borradores.
- Al retirar un pendiente sin intento de envío, pulsa Deshacer en 15 segundos para recuperarlo con sus adjuntos. Vaciar una cola descarta también las recuperaciones de esa cola. Los envíos iniciados y las retiradas en bloque quedan fuera de Deshacer.
- Pulsa un archivo PNG, JPEG, WebP, GIF o AVIF de hasta 12 MiB para ver una miniatura local. Se muestran el tiempo en cola y la configuración del modelo cuando está disponible.
- El panel recuerda si lo plegaste. En Ajustes y herramientas puedes elegir Tab, Alt + Enter o Ctrl + Mayús + Enter. Enter conserva el envío habitual.
- Historial muestra hasta 100 eventos recientes, con fecha, conversación y resultado. Los fallos empiezan a registrarse en esta versión. Los eventos no guardan textos, imágenes ni nombres de archivo.

## v0.8.0 · Panel de colas

La flecha pliega los mensajes sin pausar los envíos. «Ver más» despliega las vistas previas largas. Los controles de edición, copia y retirada permanecen visibles. Si un mensaje bloquea la reanudación, revisa su aviso y comprueba el historial antes de reintentar o confirmar.

[Ver el panel de ChatGPT](docs/panel-v080.png) · [Ver todas las colas](docs/manager-v080.png)

## v0.7.10 · Reanudación con sugerencias

Al preparar un envío sobre una sugerencia provisional, la cola espera a que desaparezca y comprueba el texto antes de pulsar Enviar. Si falla la restauración, el aviso incluye el motivo disponible.

## v0.7.9 · Sugerencias tras encolar

Si ChatGPT vuelve a mostrar una sugerencia al vaciar el editor, la cola reconoce que el borrador está vacío. El texto provisional queda fuera del mensaje. Los pendientes ya retenidos requieren revisión.

## v0.7.8 · Segundo Tab en sugerencias

Si el primer Tab deja la sugerencia provisional en un editor vacío, el segundo convierte la misma sugerencia de un párrafo en borrador y comprueba el texto antes de encolarlo. Una sugerencia distinta necesita una nueva aceptación.

## v0.7.7 · Sugerencias con Tab

Cuando ChatGPT muestra una sugerencia en el editor, el primer Tab permite aceptarla. Puedes editarla antes de pulsar Tab de nuevo para encolar el borrador.

## v0.7.6 · Selecciones sin botón de apertura

Tab reconoce también las tarjetas con etiqueta estática «Selection» o «Selección». Las vistas previas ambiguas siguen conservando el borrador.

## v0.7.5 · Tarjetas de selección

Tab vuelve a usar el formato de selección que ChatGPT puede mostrar como una tarjeta separada de la petición. Se mantienen los mensajes anteriores y los pendientes. Si la tarjeta oculta la cita y la cola queda en pausa, comprueba el envío completo antes de pulsar «Ya está enviado».

## v0.7.4: cola de anotaciones nativas

- Tab en el editor de una conversación existente abre temporalmente la tarjeta de anotaciones, captura las filas numeradas y vuelve a cerrar el desplegable. Las citas se transportan como Markdown ordinario bajo `Annotated context`, manteniendo su orden, los saltos de línea y los duplicados. Los campos de comentario de texto plano explícitamente reconocibles se incluyen por separado. También se conserva la solicitud escrita, las selecciones ordinarias y los archivos originales.
- Antes de retirar la tarjeta se vuelve a abrir y verificar su contenido completo contra el mensaje ya persistido. Una discrepancia, un campo desconocido, un diálogo ajeno, un cambio de conversación o una intervención del usuario interrumpen la operación; nunca se pulsa Edit/Delete de las filas ni se envía un mensaje incompleto. Si ya hay un pendiente guardado, queda retenido para revisión. No se recrean los anclajes nativos al mensaje original.
- Durante esta captura no se despachan otros mensajes de esa conversación; las demás colas continúan independientemente. Enter, menús y otras acciones nativas no se interceptan. No se añaden permisos ni se cambia el canal de auto-update.
- El HTML recibido contiene dos filas de texto seleccionado sin comentarios. Las pruebas utilizan su estructura reproducida con texto sintético; el caso de comentarios usa un campo explícito de prueba, no una confirmación del formato real de todos los comentarios de ChatGPT. La sesión real no ha sido consultada ni modificada.

## v0.7.3: protección de anotaciones nativas

- Reconoce la tarjeta de anotaciones nativas (`1 annotation`, `Remove annotations attachment`) como contexto opaco, no como archivo subido. El contador visible no proporciona el texto anotado ni los comentarios. El transporte completo de estas anotaciones sigue pendiente.
- Mientras el borrador tenga anotaciones, Tab conserva la navegación nativa, explica la limitación y no inicia una captura parcial. Enter y Enviar conservan su comportamiento. También se protegen los borradores que combinan anotaciones, citas y archivos, y se indica por qué esperan los pendientes de ese chat.
- Los diagnósticos incluyen únicamente un contador acotado y la categoría de bloqueo. Se mantienen los permisos, la cola persistente y el canal de actualización.
- Pruebas aisladas con una reproducción estructural sintética de la tarjeta cerrada; no se ha consultado ni modificado la sesión real.

## v0.7.2: detección de turnos completados

- Compatibilidad con el nuevo historial de turnos agrupados: identifica `data-talvt-turn-state="complete"` y una respuesta final visible con ID explícito, situada después del último mensaje del usuario. Ya no depende del botón Regenerate response en esta estructura. Conserva la detección anterior para otros diseños y para dots.
- Distingue los mensajes agrupados mediante sus IDs aceptados; ignora copias ocultas y respuestas intermedias. Un estado incompleto, contradictorio o sin respuesta final verificable no permite enviar prematuramente.
- Los cambios de estado final en el historial activan una comprobación sin esperar al sondeo periódico. El diagnóstico incluye una categoría de la señal de finalización, sin copiar contenido del chat.
- Pruebas con estructuras sintéticas derivadas de los selectores observados, no con el historial privado ni una sesión real. No se pulsa ningún control de revisión o aprobación de herramientas.

## v0.7.1: confirmación y limpieza de la cola

- Las nuevas selecciones se transportan como citas Markdown ordinarias con los encabezados `Quoted context`, `Excerpt` y `Request`, evitando la envoltura anterior `Selected text` / `My request` que puede mostrarse como una tarjeta de selección nativa y ocultar parte del texto a la confirmación DOM. Se conservan todas las citas y su orden. Los pendientes existentes no se reescriben.
- Una nueva burbuja propia en el historial provoca una comprobación de la cola incluso si el estado de actividad del compositor no ha cambiado. La confirmación sigue exigiendo el contenido completo y el anclaje anterior; ni el contador de selecciones ni una respuesta por sí solos bastan.
- Si un envío de una conversación ya vinculada queda incierto, el botón «Ya está enviado» permite retirarlo individualmente después de que el usuario compruebe el mensaje completo y su respuesta terminada. No se reenvía, no se inventa un ID de confirmación y no se retiran otros pendientes. Solo se libera la pausa automática correspondiente; las pausas manuales permanecen, incluso si ocurre un timeout después de pulsar Pausa.

Se preservan los permisos, la firma, la base de datos y el canal nativo de actualizaciones. El cambio de formato es una mitigación de la presentación observada en la captura; no se ha podido inspeccionar la burbuja real de esa sesión. Las pruebas de navegador se ejecutan con páginas sintéticas y mensajería/almacenamiento simulados, no con la cuenta real.

## v0.7.0: cola para dots y Replies

**Estado de distribución:** publicada con paquete CRX firmado y auto-update nativo.
[Versión 0.7.0](https://github.com/alexx-ftw/chatgpt-tab-queue/releases/tag/v0.7.0).

La cola reconoce el compositor de mensajes de `/dots/` además del compositor de
conversaciones normales. El chat principal y cada hilo Replies tienen destinos
separados. La identidad del hilo se vuelve a verificar antes de escribir, adjuntar,
enviar o restaurar un borrador; cambiar de hilo nunca redirige un pendiente.

- Tab encola texto y archivos capturados desde los controles nativos. Enter sigue
  enviando de forma nativa; no hay un segundo adjuntador.
- El panel del perfil y el panel Replies conocidos no se confunden con menús o
  diálogos modales. Los menús, permisos y otros diálogos conservan Tab y bloquean
  el envío automático.
- Thinking, Working, escritura activa, tareas en curso y el compositor ocupado
  impiden enviar. Un botón Send disponible o los puntos de escritura apagados no
  prueban que el dot haya terminado. Se requiere un estado de disponibilidad
  explícito y estable; sin señal reconocida la cola conserva los pendientes.
- Las confirmaciones leen solo los mensajes propios del mismo transcript, sin
  incluir marcas de tiempo ni controles. No se reintentan envíos inciertos.
- Se mantiene el borrador siguiente, también ante una limpieza nativa tardía.
  Guardar o cancelar una edición conserva la reanudación automática de 0.6.9.
- Un cambio entre el chat principal y Replies actualiza el destino y el panel.
  Una pestaña que cambió de hilo no impide usar otra pestaña ya abierta en el
  destino correcto.

**Alcance de dots:** la vista del dot o el mismo hilo Replies debe seguir cargado
 en alguna pestaña, que puede estar en segundo plano. Si se cierra o se navega a
 otro destino, los pendientes esperan sin abrir pestañas, cambiar la conversación
 visible ni inventar una URL para un hilo. El mensaje raíz debe estar cargado para
 reconocer Replies. El estado global Thinking puede mantener la espera aunque
 otra tarea del mismo dot sea la que está trabajando. Las conversaciones normales
 conservan su transporte interno existente.

Sin permisos nuevos, servicios locales ni cambio del canal de auto-update. Los
mensajes, adjuntos y pausas existentes no se borran al actualizar. La distribución
firmada de esta versión está publicada; no necesitas reinstalar ni importar la cola.

Validación: pruebas de modelo, destinos, actividad, confirmación y protección del
borrador; navegadores aislados con red interceptada y comunicación/almacenamiento
simulados. No es una validación dentro de una cuenta real. Los bytes de adjuntos
se comprueban en Chromium; el entorno aislado de Camoufox bloquea el acceso entre
contextos a File, por lo que esos dos casos se registran como omitidos, no aprobados.

## v0.6.9: edición con pausa temporal

**Estado de distribución:** publicada como versión estable con paquete CRX firmado y auto-update nativo.
[Versión 0.6.9](https://github.com/alexx-ftw/chatgpt-tab-queue/releases/tag/v0.6.9).

Editar un pendiente ya no crea una pausa manual permanente. La conversación se
reserva mientras se edita; al guardar o cancelar, vuelve a su estado anterior.

- Una cola activa continúa automáticamente, sin pulsar Play. Si ChatGPT sigue
  respondiendo, espera normalmente antes del siguiente envío.
- Conserva las pausas manuales previas, globales y añadidas durante la edición.
  Guardar un error o un borrador retenido no lo reintenta.
- Varias ediciones abiertas mantienen ese chat detenido hasta cerrar la última.
  Las otras conversaciones pueden continuar independientemente.
- Guardado atómico y reservas por edición: los cambios simultáneos no se pisan.
  Si falla el guardado, conserva el texto editado y no libera la cola.
- Guardar sin cambiar el texto conserva el documento nativo. Se mantienen los
  adjuntos, el orden y los atajos Ctrl/Cmd+Enter y Escape.
- La interfaz muestra «Editando» y vuelve al estado normal al terminar. Cerrar
  normalmente la vista cancela sus reservas; un reinicio completo durante una
  edición interrumpida mantiene ese chat pausado para revisión.
- Una confirmación tardía no puede saltarse una edición abierta.
- Las vistas de extensión tienen propietarios por documento; si se cierran sin
  entregar el evento de salida, se liberan sus reservas sin borrar mensajes.
  La limpieza de navegación se serializa con el inicio de la edición.
- Una respuesta perdida después de guardar se recupera con el mismo token sin
  guardar dos veces; la confirmación se conserva hasta que la vista la reconoce.
- Durante la edición se puede elegir mantener la pausa o reanudar al terminar.
  El estado «Editando» también aparece al editar un pendiente retenido o con error.
- El auto-update espera a que terminen las reservas persistentes de edición.
  Una actualización forzada deja la edición interrumpida para revisión, sin
  conservar un bloqueo de editor inexistente.

**Pausas antiguas:** hasta 0.6.8, editar se registraba como «Pausa manual», sin
indicar su origen. No se borran esas pausas al actualizar: puede ser necesario
pulsar Play una vez para quitar la ya existente. Las nuevas ediciones recuperan
su estado automáticamente al guardar o cancelar.

Se conservan la identidad pública, los permisos, la base de datos y el canal nativo
de auto-update. El paquete firmado está publicado. No se abren
pestañas, no se cambia el chat visible ni se vacía o reenvía la cola al actualizar.

Verificación local: 328 pruebas Node y 136 comprobaciones de navegador (99 en
Chromium y 37 en Camoufox). Incluye 38 regresiones de edición y 29 casos de interfaz
repetidos en ambos motores, pausas manuales, concurrencia, fallos de guardado y
un envío único después de guardar. Perfiles aislados, solicitudes interceptadas,
almacenamiento en memoria y comunicación de extensión simulada; no es una
validación dentro de una cuenta real de ChatGPT ni del ciclo real de auto-update.

## v0.6.8: selecciones numeradas y respuestas en lista

Corrige el rechazo de tarjetas nativas con etiquetas «Selection 1», «Selection 2»
y sus equivalentes en español. El detector anterior solo aceptaba «Selection»
sin sufijo. Cada etiqueta numerada se comprueba contra el botón de retirada de
su propia tarjeta; no se confunden selecciones, archivos ni referencias opacas.

- Conserva las selecciones en orden, incluso si las etiquetas se renumeran o
  la última vuelve al formato antiguo durante la retirada nativa.
- Conserva los números y viñetas de la respuesta, incluidos inicio, valores
  individuales, orden inverso y listas anidadas. El documento nativo se conserva
  cuando está disponible; las selecciones siguen transportándose como citas.
- Verifica también las listas del mensaje enviado, sin confundir una numeración
  distinta ni dejar de confirmar por los estilos de texto del editor.
- Si cambia la numeración durante el guardado, el borrador modificado se conserva.
  Una lista vacía no se convierte en un mensaje compuesto solo por un marcador.

No cambian coordinador, base de datos, pausas, permisos, identidad firmada ni
canal de actualizaciones. No se abren pestañas ni se reenvían mensajes inciertos.
No se recrean los chips o anclajes internos de selección ni se habilita transporte
universal de referencias opacas.

Verificación local: 288 pruebas Node y 79 comprobaciones de navegador
(71 en Chromium y 8 en Camoufox). Incluye 24 regresiones unitarias nuevas,
7 nuevos casos de selección y una reproducción con el fragmento del compositor
aportado por el usuario, mantenido fuera del repositorio. Se comprobaron Tab,
retirada nativa, bytes de archivos, envío único, confirmación y borrador siguiente.
Son perfiles aislados con solicitudes interceptadas y mensajería simulada;
no es una prueba dentro de una cuenta real de ChatGPT.

## v0.6.7: confirmar los mensajes ya enviados sin repetirlos

Corrige fallos reproducidos en la lectura de la confirmación: solo se leía el
primer bloque de texto y solo se comparaba el último mensaje del chat. Una cita
formateada o un mensaje manual posterior podían dejar el envío como incierto.

- Lee la burbuja completa sin duplicar bloques anidados ni incluir controles.
- Admite texto íntegro y reconstrucción conservadora de Markdown; nunca confirma
  por una coincidencia parcial ni por el mero hecho de existir una respuesta.
- Comprueba el sucesor inmediato del mensaje anterior guardado al enviar, aunque
  después haya otros mensajes. Si ese anclaje conocido falta o es ambiguo, conserva
  el pendiente para revisión. Los chats nuevos no necesitan un anclaje anterior.
- Una confirmación válida retira el pendiente sin pulsar Enviar de nuevo y levanta
  solo su pausa automática por timeout, si no hay otros pendientes para revisión.
  Las pausas manuales, globales e importadas permanecen intactas.
- El diagnóstico indica coincidencias y presencia del anclaje sin revelar textos,
  nombres de archivos ni identificadores de los mensajes del historial.

No cambian identidad firmada, permisos, base de datos, auto-update, captura de
adjuntos o selecciones ni controles nativos. No abre ni navega pestañas para
confirmar. Los límites anteriores del envío en segundo plano no cambian.

Verificado con 264 pruebas Node y 8 pruebas en Camoufox, usando el adaptador DOM,
modelo y coordinador de producción. Perfil aislado, almacenamiento en memoria y
mensajería simulada; todas las solicitudes interceptadas. Se comprobó que el panel
desaparece al confirmar, el borrador se conserva y hay cero clics en Enviar, también
con mensajes posteriores y en vistas de 1080 y 390 px. No es validación dentro de
una cuenta real de ChatGPT ni del ciclo real de actualización del navegador.

## v0.6.6: selecciones de texto, no archivos inexistentes

Corrige la clasificación de la tarjeta nativa «Selection / Remove selected text»
como si fuera un archivo local. Tab conserva el texto que esa tarjeta expone en
el DOM como una cita identificada dentro del mensaje, seguida de la petición.
No inventa un File ni pide volver a adjuntar una selección.

- Varias selecciones conservan orden, espacios y saltos de línea; el recorte visual
  CSS no recorta el texto disponible en el DOM.
- Las selecciones pueden acompañar archivos locales; estos conservan sus bytes y
  siguen pasando por la comprobación de originales.
- La retirada usa los botones nativos, solo después de guardar el mensaje y
  comprobar que la selección, los archivos y el borrador no han cambiado.
- Si cambia el contenido durante el guardado, el pendiente queda para revisión;
  no se sobrescribe el nuevo borrador ni se libera un envío parcial.
- Corregida la lectura de párrafos vacíos en el editor alternativo: una cita
  multilínea no añade saltos de línea al verificarse.

**Alcance:** el transporte de selecciones es una cita de texto. No recrea el chip
nativo ni sus anclajes o metadatos internos. Solo utiliza texto expuesto por la
tarjeta, no contenido que la aplicación no proporcione. Referencias opacas,
selecciones ilegibles y contexto adicional desconocido siguen bloqueándose.
Enter conserva el envío nativo. No cambian permisos, identidad, almacenamiento,
canal de actualizaciones ni la corrección del arranque automático de 0.6.5.

Verificación: 238 pruebas Node y 63 comprobaciones de navegador, incluidas 26
regresiones unitarias nuevas y 13 pruebas de selección. El navegador usa DOM real
en un perfil de prueba, solicitudes interceptadas y comunicación de extensión
simulada. No se ha probado esta revisión en una cuenta real de ChatGPT.

## v0.6.5: inicio automático, sin pausa heredada al reiniciar

Corrige una pausa global que las versiones anteriores guardaban cada vez que
se reiniciaba el navegador con pendientes o con una respuesta todavía en curso.
Esa pausa podía quedarse activa incluso al crear una cola nueva.

- Los pendientes normales conservan su ejecución automática tras reiniciar.
- La actualización elimina la pausa automática heredada que se identifique
  exactamente como recuperación tras reinicio; no borra mensajes ni archivos.
- Las pausas manuales (incluida la de editar) y las importaciones siguen pausadas.
  Una pausa de origen desconocido no se elimina.
- Preparaciones interrumpidas, borradores sin confirmar y posibles envíos quedan
  para revisión solo en su conversación. No se reintentan ni bloquean otros chats.
- Se conservan las esperas de respuesta: nunca se envía sobre una generación activa.
- Sin pestañas nuevas, navegación automática, permisos nuevos ni cambios de identidad.

Verificado con 212 pruebas Node (25 regresiones nuevas), incluida la ejecución del
coordinador después del reinicio sin pulsar Play: espera al terminar la respuesta,
envía una sola vez y conserva el borrador. Pruebas de almacenamiento y navegador
simuladas; no se ha reproducido el ciclo completo en una sesión real de ChatGPT.
Los límites existentes del transporte en segundo plano no cambian.

## v0.6.4: decorated web links are not attachments

Fixes a false rejection of literal HTTP(S) links decorated with noneditable
favicons or rendered as inline URL nodes. Capturing and final Send verification
now distinguish a self-contained URL from opaque file/connector references.
The visible URL remains exact, including query parameters and fragments; the
native editor document is retained when available. Link node views are read
again after editor transactions, so atomic-link text cannot disappear during
verification. Mixed messages keep their original text, link order and files.

The guard still rejects unknown references, resource identifiers, conflicting
link labels/destinations, unrelated images and selected context above the editor.
Its warning no longer incorrectly refers to opening another browser tab.
No tabs, permissions, queue storage, signing identity or update channel changed.

Verification uses unit tests and an isolated Chromium fixture with mocked
extension messaging. The link tests exercise Tab, native Enter, one Send after
response completion, draft restoration and exact native PDF bytes. This is not
validation of the current live ChatGPT DOM; existing background-transport limits
remain. No personal profile or real chat was used for these tests.

## v0.6.3: UI más nativa y estable

- Panel compacto con estado claro y todos los mensajes desplegados.
- Acciones de copiar, editar y retirar al pasar el cursor o enfocar; visibles en pantallas táctiles/estrechas y en mensajes que requieren revisión.
- Edición con Ctrl+Enter / Cmd+Enter para guardar y Esc para cancelar. Editar pausa esa conversación; guardar no la reanuda automáticamente.
- Las filas no se reconstruyen en cada refresco: se conservan el foco, la selección y el texto en edición mientras se actualizan otras filas.
- Buscador por conversación, mensaje o archivo y filtros por botones: Todas / En pausa / Revisar. Los filtros no alteran la cola.
- Adjuntos en etiquetas con icono, nombre y tamaño. Sin adjuntador adicional.
- Ajustes, actualizaciones, diagnóstico e importación en una zona secundaria.
- Vaciado global con confirmación, sin detener respuestas ni borrar el historial.
- Una edición eliminada desde otra vista se conserva para copiarla; nunca se vuelve a encolar por sí sola.

Actualización de interfaz únicamente. Mismos permisos, firma, canal de actualización, motor de envío y almacenamiento. Se distribuye como actualización firmada normal: no hace falta reinstalar ni importar la cola.

**Validación:** 162 pruebas Node y 40 comprobaciones Chromium aisladas (23 UI/UX, 5 de seguridad de edición y controles accesibles, 12 regresiones del panel). Temas claro y oscuro, escritorio, anchuras de 390/320 px, entrada táctil y movimiento reducido. Las páginas de prueba usan RPC simulado, no una sesión real de ChatGPT. Las limitaciones existentes del envío en segundo plano permanecen.

Pruebas de interfaz (Playwright y Chromium ya instalados):

```sh
CQ_PLAYWRIGHT=/ruta/a/playwright/index.mjs node tests/ui-ux.browser.mjs
CQ_PLAYWRIGHT=/ruta/a/playwright/index.mjs node tests/view-safety.browser.mjs
CQ_PLAYWRIGHT=/ruta/a/playwright/index.mjs node tests/panel-lifecycle.browser.mjs
```

## v0.6.2: queue panel recovery

Fixes a reproducible mismatch where the sender recognized the active composer but the
panel rejected the page because another, hidden composer was present. The panel now
uses the same read-only composer selection as the sender. It remounts after page DOM
replacement, reconciles missed state notifications on visibility/navigation and the
existing heartbeat, and ignores late responses from a disposed script version.

Diagnostics now distinguish active/hidden composers and panel presence from sender
readiness. They do not include message text or attachments. No changes to queue
storage, the sending coordinator, signing identity or permissions.

Verified with 161 Node tests and 12 isolated Chromium UI regressions, including a
separate ISOLATED execution world, native draft preservation, and desktop/mobile
screenshots. Tests use an intercepted fixture and mocked extension RPC, not a live
ChatGPT account. Existing limitations of background transport still apply.

## v0.6.0

* Native signed-package update URL and reproducible CRX3 packaging.
* Apply downloaded updates at safe boundaries, not during an active send/capture.
* Reattach existing pages, clean up old listeners, preserve draft text and prevent
  duplicate Tab handlers after subsequent updates.
* Immediate page injection and expiring commands: a timed-out browser request
  must not send a message unexpectedly when it finally gets scheduled.
* Clear stale reconnection notices after recovery; compact status in the composer,
  stable queue scroll position and neutral styling in the global manager.
* Keep the original safety behavior for unconfirmed sends; never retry blindly.

## Remaining limits

The site DOM is not a public API. Background conversations still rely on an
internal same-origin iframe when they are not open elsewhere. ChatGPT or the
browser can refuse or suspend that frame. This release does **not** claim that
all background sending failures or every native ChatGPT mode are solved.
It never opens/navigates a browser tab as a fallback for automatic queue sending.
Frozen pages cannot execute while frozen; closed browsers cannot send.

Local files are captured from native selection, paste and drag-and-drop. Native
Library/connector references, selected text context and newly introduced modes
are not universally transportable. Unsupported context is not silently omitted.
The normal Enter path remains available; file submission may briefly reserve the
composer to avoid mixing queued files with a manually written message.

## Development / release

Node 22+, Python 3 and OpenSSL are used for tests and release packaging only.

```sh
npm install --ignore-scripts
npm test
npm run check
python3 scripts/package_release.py --source . --key /secure/path/release.pem --out dist
python3 scripts/package_release.py --verify dist/chatgpt-queue.crx
```

Publish a **draft** GitHub release matching `v<manifest.version>`, attach the CRX,
ZIP, `updates.xml`, `release.json` and `SHA256SUMS`, then publish it as latest only
after all assets are present. Never regenerate the signing key for a new version.
The private key stays outside the repository and release assets. A signing tool
is run by the maintainer at release time; it is not part of the installed extension.

Tests separate queue logic/API simulations, real Chromium DOM fixtures (mocked
location and RPC), CRX3 signature verification and live-site behavior. This build
has not been validated as a complete installed extension against a live ChatGPT
account. See `docs/VERIFICATION.md` for the evidence and restrictions.

[Chrome: self-hosted updates](https://developer.chrome.com/docs/extensions/how-to/distribute/host-on-linux)
· [Update lifecycle](https://developer.chrome.com/docs/extensions/develop/concepts/extensions-update-lifecycle)

Unofficial project, not affiliated with OpenAI. MIT license.

## Signed releases on GitHub Actions

The `Publish signed extension` workflow runs on `main` only, with an explicit version and publish flag. It runs the full tests, checks the version, signs on a clean hosted runner using the maintainer-configured `CRX_SIGNING_KEY` environment secret in `crx-release`, checks every file and the public identity, and uploads a draft before verifying its asset digests and making it latest. The browser-native auto-update URL and extension ID are unchanged. A dry run does not use a production key or publish.

One-time setup by the repository owner: configure the environment to allow only the `main` branch; enter the existing signing key as its encrypted Actions secret. Never commit the private key, paste it in a chat, or store it in an artifact. This is an optional change to where the key is entrusted; if the owner prefers keeping it exclusively local, the existing local signing procedure remains supported. No workflow can sign with an absent or mismatched key. Review changes on `main` carefully: a trusted workflow with access to the environment can use its secrets. A failed draft is intentionally not overwritten automatically.

(()=>{
 const en=chrome.i18n?.getUILanguage?.().toLowerCase().startsWith('en');
 const labels=new Map(`Modo concentración|Focus mode
Detectar bucles en flujos|Detect loops in flows
Guardar borradores locales|Save local drafts
Ver borradores locales|View local drafts
Borradores locales|Local drafts
Revisar texto|Review text
Eliminar|Delete
No hay borradores guardados.|No drafts saved.
Comparar versiones con GitHub|Compare versions on GitHub
Omitir sugerencias opcionales|Ignore optional suggestions
Margen para pausar antes del envío|Time to pause before sending
Sin demora|No delay
Tablero|Board
Completadas|Completed
Pendientes|Pending
En curso|In progress
Revisar|Review
Editar texto|Edit text
Pausar ante preguntas|Pause on questions
Avisar de instrucciones opuestas|Warn about opposite instructions
Personalizar|Customize
Anterior|Previous
Siguiente|Next
Versiones|Versions
Usar respuesta en otro chat|Use reply in another chat
Prioridad entre chats|Chat priority
Baja|Low
Alta|High
Urgente|Urgent
Todas las colas|All queues
Ajustes y herramientas|Settings and tools
+ Nuevo mensaje|+ New message
Nuevo mensaje|New message
Comandos|Commands
Historial|History
Pausar todo|Pause all
Reanudar todo|Resume all
Vaciar toda la cola|Clear all queues
Flujos|Flows
Importar y repetir|Import and repeat
Supervisión|Monitor
Ir al siguiente aviso|Next issue
Filtrar por proyecto|Filter by project
Todos los proyectos|All projects
Actividad reciente|Recent activity
Registro de eventos|Event log
Actualizaciones|Updates
Buscar actualización|Check for updates
Datos y diagnóstico|Data and diagnostics
Copiar diagnóstico|Copy diagnostics
Exportar o importar cola|Export or import queue
Conservar modelo y esfuerzo|Keep model and reasoning
Conversaciones simultáneas|Concurrent conversations
Sin límite|Unlimited
Comandos del gestor|Manager commands
Sin atajo|No shortcut
Solo contador en ChatGPT|Only show the count on ChatGPT
Mostrar progreso en el título de la pestaña|Show progress in tab titles
Continuar o reintentar una vez un turno interrumpido de la cola|Continue or retry an interrupted turn once
Comprobar el editor cada 5 min. Activa los avisos para recibir alertas.|Check the editor every 5 minutes. Enable notifications to receive alerts.
Guardar enviados y retirados con adjuntos durante 24 h en este navegador|Keep sent and removed messages with attachments for 24 hours in this browser
Preguntar antes de repetir un pendiente|Ask before repeating a pending message
Contador en la barra lateral|Sidebar counter
Lista compacta|Compact list
Panel flotante · arrastra la cabecera y ajusta la esquina|Floating panel · drag the header and resize from the corner
Recuperar mensajes|Restore messages
Atajo para encolar|Queue shortcut
Modo desatendido|Unattended mode
Notificar al terminar o necesitar revisión|Notify on completion or when review is needed
Las notificaciones no incluyen texto del chat.|Notifications exclude chat content.
Buscar en las colas|Search queues
Buscar conversación, mensaje o archivo|Find chats, prompts, files and flows
Borrar búsqueda|Clear search
Todas|All
Todos|All
Pausados|Paused
En pausa|Paused
Revisión|Review
Revisar|Review
Pendiente|Pending
Preparando|Preparing
Confirmando envío|Confirming delivery
Esperando respuesta|Waiting for response
Respuesta en curso|Response in progress
Envío incierto|Unconfirmed delivery
Esperando|Waiting
Requiere revisión|Needs review
Revisar borrador|Review draft
Pausar esta cola|Pause this queue
Reanudar esta cola|Resume this queue
Plegar cola|Collapse queue
Desplegar cola|Expand queue
Planificar|Plan
Planificar pendiente|Plan message
Posponer…|Snooze…
Perfil|Profile
Proyecto|Project
Pausar después del siguiente|Pause after next send
Cancelar pausa programada|Cancel scheduled pause
Aceptar nuevo contexto|Accept new context
Agrupa chats con el mismo nombre|Group chats under the same name
Modelo para nuevos mensajes del gestor|Default model for new manager messages
Actual del chat|Current chat setting
Exigir identificador de cuenta visible antes de enviar|Require a visible account ID before sending
Revisar si cambia el último mensaje tras pulsar Tab|Review changes to the last message after pressing Tab
Si ChatGPT no muestra un identificador de cuenta, el modo estricto deja este chat en espera.|Strict mode waits if ChatGPT does not expose an account ID.
Guardar perfil|Save profile
Vista previa de envíos|Preview messages
Aplicar cambios|Apply changes
Fusionar|Merge
Híbrido|Hybrid
Mover|Move
Copiar|Copy
Añadir prefijo|Add prefix
Retirar|Remove
Elegir chat…|Select chat…
Cancelar|Cancel
Cerrar|Close
Buscar acción…|Search actions…
Conversación|Conversation
Enlace del chat|Chat URL
Pegar enlace de ChatGPT…|Paste ChatGPT URL…
Guardar plantilla|Save template
Usar plantilla…|Use template…
Eliminar|Delete
Mensaje|Message
Escribe el mensaje|Write a message
Usar mensaje reciente|Reuse recent message
Vista previa Markdown|Markdown preview
Adjuntar archivos|Attach files
Enviar a partir de|Send after
Modelo|Model
Razonamiento|Reasoning
Automatización y otros destinos|Automation and other destinations
Esperar a que termine|Wait for completion
Sin dependencia|No dependency
Turnos totales (1–10)|Total turns (1–10)
Parar si aparece esta frase|Stop on this phrase
Condiciones y respuesta anterior|Conditions and previous response
Enviar si la respuesta|Send if the response
Contiene|Contains
No contiene|Does not contain
Texto a comprobar|Text to match
Sin condición|No condition
Duplicar|Duplicate
Guardar cambios|Save changes
Mover a este chat|Move to this chat
Encolar|Queue
Editar pendiente|Edit pending message
Retirar pendiente|Remove pending message
Copiar texto|Copy text
Enviar ahora|Send now
Reintentar pendiente|Retry message
Abrir chat|Open chat
Vaciar este chat|Clear this chat
Ver más|Show more
Ver menos|Show less
Guardar|Save
Copiar edición|Copy draft
Deshacer cambio|Undo change
Rehacer cambio|Redo change
Subir|Move up
Bajar|Move down
Sin coincidencias|No matches
Todo despejado|Queue empty
Limpiar filtros|Clear filters
Flujos y mensajes|Flows and messages
← Todas las colas|← All queues
Flujo entre chats|Cross-chat flow
Secuencias locales|Local sequences
Guardar como…|Save as…
+ Añadir paso|+ Add step
Máximo de turnos|Maximum turns
Quitar paso|Remove step
Insertar respuesta anterior|Insert previous response
Modelo y razonamiento|Model and reasoning
Nombre exacto del modelo|Exact model name
Si la respuesta contiene (opcional)|If the response contains (optional)
Continuar en|Continue at
Si no coincide|Otherwise
Terminar|Finish
Destino|Destination
Archivo local|Local file
Formato|Format
Un solo mensaje|Single message
Un mensaje por línea|One message per line
Dividir por párrafos y código|Split by paragraphs and code
Caracteres por parte|Characters per part
Texto o datos|Text or data
Frecuencia|Frequency
Una vez|Once
Cada 24 horas|Every 24 hours
Cada 7 días|Every 7 days
Intervalo en minutos|Interval in minutes
Envíos totales|Total sends
Minutos entre envíos|Minutes between sends
Vista previa|Preview
Estado de las colas|Queue status
Actividad local|Local activity
Comprobar compatibilidad|Check compatibility
Copia de seguridad|Backup
Guardar la última cola estable en este navegador|Save the latest stable queue in this browser
Descargar copia|Download backup
Transferir cola|Transfer queue
Empezar a partir de|Start after
Encolar flujo|Queue flow
Encolar mensajes|Queue messages
Panel lateral|Side panel
Flujos entre chats|Cross-chat flows
Buscar pendientes|Search pending messages
Ajustes|Settings
Supervisión y copias|Monitoring and backups`.split('\n').map(l=>l.split('|')));
 const tr=v=>!en||typeof v!=='string'?v:(labels.get(v)||v.replace(/^(\d+) en cola · (.*)$/,(_,n,label)=>n+' queued · '+(labels.get(label)||label))
  .replace(/^(\d+) mensajes? pendientes? · (\d+) conversaci(?:ón|ones)(.*)$/,(_,n,k,p)=>n+' queued · '+k+' chats'+(p?' · Paused':''))
  .replace(/^Paso (\d+)$/,'Step $1').replace(/^(\d+) en curso$/,'$1 running').replace(/^(\d+) seleccionados$/,'$1 selected'));
 globalThis.CQTranslate=tr;
 if(!en||location.protocol!=='chrome-extension:')return;
 document.documentElement.lang='en';
 const ui='button,h1,h2,h3,label,label span,summary,nav a,header a,small,option,#summary,.subtitle,.cq-phase span,.empty h2,.batch>span,.step-head strong,#command-list strong';
 function translate(root){
  if(root.nodeType!==1||root.closest('#local-entries,#timing-list,#board,#versions-list,#library,#md-content,#preview,#prompt-list,#merge-output,#project-filter,#destination,#chats,#after,#extra,#archive-list,.cq-file,#profile-title,.conversation-title,h3[id],textarea'))return;
  if(root.matches(ui))for(const n of root.childNodes)if(n.nodeType===3&&n.data.trim()){
   const t=n.data.trim(),value=tr(t);if(value!==t)n.data=n.data.replace(t,()=>value);
  }
  for(const key of ['aria-label','placeholder','title']){
   const v=root.getAttribute(key);if(v&&tr(v)!==v)root.setAttribute(key,tr(v));
  }
 }
 const scan=node=>{if(node.nodeType!==1)return;translate(node);for(const e of node.querySelectorAll(ui+',input,textarea,[aria-label]'))translate(e);};
 scan(document.body);
 new MutationObserver(records=>{
  for(const r of records){translate(r.target);for(const child of r.addedNodes)scan(child);}
 }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-label','title']});
})();

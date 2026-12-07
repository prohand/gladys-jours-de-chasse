# Jours de chasse (días de caza)

Saber dónde y cuándo se caza cerca de casa, para planificar sus paseos por el bosque sin sorpresas. Para cada una de sus zonas (un municipio, un bosque, el monte detrás de casa), la integración calcula si hay caza hoy, mañana y cuál es el próximo día de caza. También lee el calendario en línea de las batidas cuando la asociación de caza local, el municipio o la ONF publican uno.

Se siguen las reglas de Francia (temporada fijada por decreto de la prefectura, festivos franceses).

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Jours de chasse** y haga clic en **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** de la integración.

- **Temporada de caza**: fechas generales de apertura y cierre, en formato día/mes (`15/09`, `28/02`). Cambian cada año y según el departamento: copie las del decreto de su prefectura. La fecha de cierre es el último día de caza, incluido.
- **Caza en días festivos**: si está marcada, los festivos de la temporada (1 y 11 de noviembre, Navidad, Año Nuevo…) cuentan como días de caza en todas las zonas.
- **Zona horaria**: Francia metropolitana por defecto; elija su departamento de ultramar si es necesario.
- **Zonas 1 a 3**: para cada zona, un **nombre**, los **días de caza** de la semana (miércoles, sábado y domingo por defecto; pregunte a la asociación de caza o al ayuntamiento) y, si lo tiene, el **calendario de batidas**. Deje el nombre vacío para desactivar una zona.
- **Actualización de calendarios**: horas entre dos descargas de los calendarios en línea (6 h por defecto).

### Calendario de batidas (opcional)

Pegue la dirección ICS (iCal) de un calendario que anuncie las batidas: un calendario de Google compartido (**Configuración del calendario** → **Dirección pública en formato iCal**), Outlook, Nextcloud o un enlace `webcal://` publicado por una sociedad de caza. Cada evento del calendario se convierte en un día de **batida** en la zona, incluso fuera de temporada (batidas administrativas). Se tienen en cuenta los eventos recurrentes y cancelados.

Si el calendario deja de responder, la integración conserva las batidas de la última descarga, lo indica en el dispositivo (punto naranja) y en el estado de conexión, y lo reintenta cada 15 minutos.

## Dispositivos

Haga clic en **Descubrir** y añada las zonas. Cada zona (`Chasse – <nombre>`) tiene cuatro funciones:

| Función                                                 | Valor                                      |
| ------------------------------------------------------- | ------------------------------------------ |
| Chasse aujourd'hui (caza hoy)                           | Nivel: 0 sin caza, 1 día de caza, 2 batida |
| Chasse demain (caza mañana)                             | Mismo nivel, para mañana                   |
| Jours avant la prochaine chasse (días hasta la próxima) | 0 si se caza hoy (400: ninguna en el año)  |
| Prochain jour de chasse (próximo día de caza)           | Texto, p. ej. «sam. 13/12 – Battue»        |

Los valores se recalculan cada minuto; el día cambia a medianoche.

## Escenas y paneles

### Disparadores

- **Estado de caza cambiado**: el estado de una zona para hoy cambió (empieza un día de caza a medianoche, termina, o se anunció una batida para hoy). Filtros: la zona y el nuevo estado. Variables: `zone`, `level` (`none`, `hunting`, `driven_hunt`), `level_value`, `previous_level`, `reason`, `next_day`.
- **Batida anunciada**: una nueva batida apareció en el calendario en línea de una zona. Filtro: la zona. Variables: `zone`, `date`, `date_label`, `days_until`, `title`, `location`, `starts_at`. La primera descarga de un calendario sirve de referencia y no anuncia nada.
- **Apertura o cierre de la caza**: la temporada general acaba de abrir o cerrar. Variables: `state` (`open`, `closed`), `changes_on` (fecha de cierre o de la próxima apertura).

### Acciones

- **Comprobar un día de caza**: para una zona y un día (número de días desde hoy, o una fecha `DD/MM`, `DD/MM/AAAA`, `AAAA-MM-DD`), devuelve `hunting`, `driven_hunt`, `level`, `level_label`, `reason`, `driven_hunt_title`, `next_hunting_day`, `days_until_next` y `next_quiet_day`. Ejemplo: cada sábado a las 8, comprobar el bosque y enviarse «batida hoy, próximo día tranquilo: …».
- **Actualizar calendarios de batidas**: descarga los calendarios al momento. Devuelve `downloaded`, `failed` y `upcoming_driven_hunts` (batidas de los próximos 7 días).

### Widget

**Días de caza**: el estado de cada zona hoy, la temporada y los días de caza de los próximos 7 días (batidas en rojo, con título, hora y lugar). Elija una zona en los ajustes del widget para añadir el próximo día de caza y el próximo día tranquilo. El botón **Actualizar** descarga los calendarios.

## Límites

La información es orientativa: depende de las fechas y días que introduzca y de calendarios publicados por terceros. Puede haber batidas sin anunciar. En el bosque durante la temporada, lleve un color vivo y respete los carteles de «caza en curso».

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra una issue en el [repositorio de GitHub](https://github.com/prohand/gladys-jours-de-chasse/issues).

# Auditoría UX/UI · Farmacia Glosar

- **Fecha:** 23 de diciembre de 2026
- **Versión revisada:** `06e03d0` (Fase 9). La compilación local produce los mismos archivos que la de producción.
- **Estado:** Fases 1 y 2 terminadas. Los 52 puntos están resueltos, con un commit por etapa, y publicados el 23 de diciembre de 2026. Falta probarla en un iPhone real.

Salvo que se indique otra cosa, las rutas parten de `dashboard-web/frontend/src/`. Los números de línea son los de la versión revisada: después de los cambios ya no coinciden.

## En una mirada

Así estaba la app antes de los cambios. La base es buena: los pagos aparecen en menos de un segundo, los textos cumplen el contraste AA y el cierre cabe completo en un monitor. Lo que falla está en tres frentes:

1. **El cierre puede perderse o guardarse mal** sin que la app diga nada.
2. **La tarea principal está escondida.** Confirmar un pago exige deslizar y escribir, y a veces la respuesta es falsa.
3. **La app no siempre dice la verdad sobre sí misma**: sin internet sigue diciendo «Recibiendo pagos», y cada mañana da una falsa alarma.

| Severidad | Qué significa | Cuántos |
|---|---|---|
| Crítica | Puede dejar mal un cierre, borrar lo escrito o hacerle creer a Gloria algo falso sobre un pago | 7 |
| Alta | Estorba una de las tres tareas clave o rompe una pantalla, pero hay otra forma de seguir | 14 |
| Media | Confunde, obliga a repetir o cuesta leerlo | 16 |
| Baja | Detalle de pulido | 15 |

## Cómo quedó

La versión anterior y la nueva se probaron lado a lado, con los mismos datos inventados y a la misma hora, en los tres equipos y los dos modos.

### Las tareas clave

| Tarea | iPhone, antes → ahora | PC, antes → ahora | Qué cambió |
|---|---|---|---|
| Ver el último pago | 1.274 px más abajo → a la vista | 632 px más abajo → a la vista | Es lo primero que se ve al abrir |
| Confirmar otro pago desde Resumen | unos 8 s → 6 s | unos 5 s → 4 s | Ya no hay que bajar; en PC la tecla «/» lleva al buscador |
| Confirmar un pago desde Pagos | unos 3 s, igual | unos 3 s, igual | Ya era corto |
| Anotar un faltante | unos 13 s, igual | unos 11 s, igual | Ya era corto |
| Anotar un fiado | unos 21 s, igual | unos 18 s → 17 s | Enter guarda |
| Cierre con efectivo y un egreso | unos 24 s, igual | unos 21 s → 17 s | El cursor cae solo donde sigue. Lo más importante no son los segundos: si la interrumpen, no pierde nada |

Los segundos se estimaron igual que en «Las tres tareas clave».

### Los totales no cambiaron

| Qué se comparó | Resultado |
|---|---|
| Respuestas de la API en 7 situaciones | 681 de 681 iguales |
| El mismo cierre hecho en las dos versiones, con base, efectivo, egresos y datáfono corregido | 4 de 4 iguales en lo que se envía, lo que se guarda y el neto en pantalla |
| Montos que se ven en pantalla | 969 de 974 siguen a la vista. De los otros 5, 4 son «Transferencia $ 0», que no decía nada, y 1 es un pago que en el iPhone pasó a «Ver los 30 de hoy» |
| Fechas escritas a mano, en Pagos y en la gráfica, contra la API | 24 de 24 correctas |
| Código del servidor | Cambió una línea: la del punto 12 |

Ya publicada, se revisó con los datos reales y solo leyendo: 24 de 24 comprobaciones bien en iPhone, Full HD y 2K. El último pago, el total de hoy y el neto coinciden con la API, y las listas de 7 y 30 días llegan completas.

### Las medidas

| Qué se midió | Antes | Ahora |
|---|---|---|
| Último pago al abrir la app, en los seis tamaños | Entre 177 y 1.382 px por debajo de la pantalla | A la vista en los seis |
| Buscador en el teléfono | Cortado por el menú, o 83 px más abajo en Safari | A la vista |
| Texto de menos de 14 px en la primera pantalla de Resumen | 71 % en iPhone, 64 % en Full HD y 69 % en 2K | 14 %, 0 % y 9 % |
| Tamaños de letra distintos | 19 | 8 |
| Ancho que ocupa el contenido en 2K | 1.416 de 2.313 px | 2.176 de 2.313 px |
| Largo de Resumen | 2,06 pantallas en Full HD y 1,49 en 2K | 1,49 y 1 |
| Áreas táctiles de menos de 44 px en iPhone, sumando las siete pantallas | 84 | 0 |
| Borde de un campo contra la tarjeta | 1,5 a 1 en claro y 1,6 en oscuro | 3,5 y 3,8 a 1 |
| Espacio en blanco al final de Fiados | Hasta 3.597 px | 0 |
| Fallas de contraste y de axe-core | Una de contraste y las del punto 48 | 0 en las siete pantallas |
| Pruebas automáticas del proyecto | 26 | 107 |

Además pasaron unas 500 comprobaciones hechas en pantalla: tocar, escribir, cortar el internet, dejar pasar la medianoche, recibir pagos en vivo. El proyecto compila y no tiene lint; en su lugar se revisó que no quedaran clases, animaciones, importaciones ni variables sin usar.

### Lo que costó

- **Las pantallas del iPhone quedaron un poco más largas**, porque la letra es más grande: Pagos pasó de 3,4 a 3,7 pantallas y Faltantes de 3,2 a 3,6. Fiados se acortó.
- **En Safari, sin instalar la app, el total del día queda 70 px por debajo de la primera pantalla.** Ese sitio lo tomó el último pago. En la app instalada los dos se ven.
- **«Agregar egreso» queda 12 px por debajo en el iPhone.** Antes se veía a medias.
- **En Full HD la gráfica y «Por banco» siguen abajo.** Los pagos, el total y lo pendiente sí caben.
- **La app pesa 35 kB más** antes de comprimir. Con una red 4G y un procesador lento, simulados, el último pago aparece en 1,11 s y antes en 1,03 s (el valor del medio de cinco arranques).

### Lo que apareció por el camino

Ya estaba y no salió en la auditoría:

- Si la meta no se podía guardar, el número escrito se borraba.
- Sin internet, el tema escogido se devolvía solo.
- Al tocar dos ajustes seguidos, el primero volvía atrás un instante.
- Si ningún día del periodo tenía cierre, «Por medio de pago» decía «$ 0» de efectivo. Ahora dice «—», porque todavía no se sabe.
- Los nombres largos en Fiados se cortaban con «…». Ahora pasan a otro renglón.
- Con la pantalla del iPhone ampliada (320 px de ancho), «Registrar abono» y la fecha «Hasta» se salían por la derecha.

Lo trajo el rediseño y se corrigió antes de terminar:

- El indicador del menú de abajo quedaba en la sección equivocada. Al presionar, el botón se encoge con `transform`, y eso cambia el punto desde el que el navegador mide lo que lleva adentro.
- A 1200 y a 2000 px de ancho, el campo del producto en Faltantes quedaba en unos 120 px: su forma dependía del ancho de la ventana y no del de su tarjeta.
- Con montos de ocho cifras, las tablas de días se salían 2 o 3 px.

## Cómo se probó

- App en local, con una base de datos de prueba y personas inventadas. No se escribió nada en producción.
- Chrome real imitando cada equipo: iPhone 15 Pro instalado (393 × 852) y en Safari (393 × 659); Full HD en navegador (1920 × 945) e instalado (1920 × 1040); 2K en navegador (2560 × 1305) e instalado (2560 × 1400). Entre esos tamaños: 375, 440, 768, 1024, 1280, 1366 y 1600 px de ancho.
- En la fase 2 se sumaron 320, 600, 900, 1200 y 2000 px, el iPhone acostado y el iPad.
- Las siete pantallas y todas las ventanas y formularios, en claro y oscuro.
- Nueve situaciones: 7:30 a. m., media tarde, captura detenida, 9 p. m., 12:30 a. m., sin datos, con muchos datos, cargando, y con error o sin conexión.
- Contraste, tamaños y áreas táctiles se midieron en pantalla; la accesibilidad, además, con axe-core.

Los puntos que dicen *(código)* se comprobaron leyendo el código, no viéndolos en pantalla.

## Las observaciones iniciales

| Observación | Resultado | Lo medido |
|---|---|---|
| La mayoría de los textos mide entre 11 y 13 px | Confirmada | Menos de 14 px en la primera pantalla de Resumen: 69 % en 2K, 64 % en Full HD y 71 % en iPhone. Hay 19 tamaños distintos |
| El contenido ocupa unos 1420 px y sobra a los lados | Confirmada | 1416 de 2313 px disponibles: unos 450 px vacíos a cada lado |
| «¿Ya llegó el pago?» queda casi vacía | Confirmada | El 55 % de la tarjeta está en blanco |
| Sin pagos, Resumen se llena de «$ 0» y «Sin comparación» | Confirmada, y es peor | Pasa cada mañana. Si ayer a esa hora ya había pagos, salen además tres «↓ 100,0 %» en rojo |
| Filtros de 36 px y «cambiar meta» de 18 px | Confirmada | En iPhone los filtros miden 38 px; el enlace solo existe en pantallas grandes |
| «Sin cierre» no muestra una acción | Confirmada | La fila sí abre el día, pero nada lo indica. En el teléfono pasa igual |
| A las 12:30 a. m. dice «Buenos días» | Confirmada | Lo dice desde la medianoche |

## Las tres tareas clave

| Tarea | iPhone | PC | Qué la frena |
|---|---|---|---|
| Confirmar un pago desde Resumen | 1 toque, 5 teclas y 1 deslizada: unos 8 s | 1 clic y 5 teclas: unos 5 s | El buscador no se ve al abrir la app |
| Confirmar un pago desde Pagos | 1 toque: unos 3 s | 1 clic: unos 3 s | Es el camino corto, pero la app abre en Resumen |
| Anotar un faltante | 3 toques y el nombre: unos 13 s | 3 clics: unos 11 s | Nada importante |
| Anotar un fiado a alguien conocido | 5 toques y el texto: unos 21 s | 5 clics: unos 18 s | Enter no guarda |
| Cierre con efectivo y un egreso | 6 toques y 1 deslizada: unos 24 s | 7 clics: unos 21 s | En PC sobra un clic: el cursor no cae en el egreso |

Los segundos son **estimados** con el modelo KLM, que suma tiempos promedio por gesto: 1,3 s por toque, 0,28 s por tecla (0,4 s en teléfono), 1,5 s por deslizada y 1,35 s por decisión. No incluyen contar la plata. La app responde en menos de 0,1 s: lo que se demora son los pasos.

**Alcance del pulgar (iPhone).** El menú, «Nuevo fiado» y «Guardar cierre» quedan abajo, donde llega el pulgar. El buscador de Pagos y el campo de Faltantes quedan en el tercio de arriba.

## Problemas

### Críticos

| # | Problema | Ubicación | Dispositivo | Impacto para Gloria | Severidad | Solución | Estado |
|---|---|---|---|---|---|---|---|
| 1 | **El cierre a medio llenar se borra sin avisar** al ir a otra sección, abrir «Ventas totales», mirar otro día o pasar la medianoche | `pages/Reportes.jsx:27`, `pages/Reportes.jsx:64`, `components/reportes/CierreDia.jsx:438-449`, `components/reportes/CierreDia.jsx:464-473` | Todos | Cuenta la caja, alguien pregunta por un pago, va a mirar y al volver tiene que contar otra vez | Crítica | Conservar el borrador en el equipo hasta guardar el cierre y recuperarlo al volver. A medianoche, seguir en el día que estaba cerrando | Resuelto (etapa 3) |
| 2 | **Un egreso escrito sin tocar «Agregar» queda fuera** y el cierre se guarda sin decirlo (probado: «Recibo de la luz, $ 45.000» quedó en 0 egresos) | `components/reportes/EgresoForm.jsx:24-34`, `components/reportes/CierreDia.jsx:516-523` | PC y tablet | El neto queda inflado y la caja no cuadra | Crítica | Al guardar, avisar que falta agregarlo, con el botón «Agregarlo y guardar» | Resuelto (etapa 3) |
| 3 | **Los montos raros pasan sin aviso**: con la base vacía el efectivo sube de $ 300.000 a $ 500.000; con un cero de más, $ 610.000 se vuelve $ 6.100.000 | `components/reportes/CierreDia.jsx:94-102`, `components/reportes/CierreDia.jsx:516-523` | Todos | Las ventas del día quedan mal, y también Ventas totales y el PDF | Crítica | Si falta la base o el efectivo se sale de lo normal frente a los últimos cierres, mostrar las cifras y pedir confirmación. La fórmula no cambia | Resuelto (etapa 3) |
| 4 | **Un doble toque en «Guardar cierre» lo guarda sin efectivo**: «Guardar así» aparece justo debajo del dedo | `components/reportes/CuadreCard.jsx:84-94`, `components/reportes/CuadreCard.jsx:115` | iPhone | Cree que la app le va a preguntar y ya quedó guardado con $ 0 | Crítica | Preguntar en una ventana aparte y dejar la opción segura donde estaba el dedo | Resuelto (etapa 3) |
| 5 | **Dice «Recibiendo pagos» cuando no es cierto**: sin internet, con el servidor caído y de madrugada («hace 9 h»). Mientras carga o si falla, dice «Sin pagos hoy» y «Ninguno todavía» | `components/Navegacion.jsx:35-47`, `App.jsx:161`, `lib/api.js:39`, `pages/Configuracion.jsx:88-89` | PC en el menú; todos en Ajustes | Un pago que no aparece parece «no llegó», cuando en realidad la pantalla está congelada | Crítica | Un solo estado para toda la app: al día, sin internet, el servidor no responde, sin pagos hace rato. Visible también en el teléfono | Resuelto (etapa 4) |
| 6 | **Falsa alarma cada mañana**: a las 7:30 dice «No llegan pagos hace 16 h. Puede que el correo no se esté revisando», pero la farmacia estaba cerrada | `components/Navegacion.jsx:36-37`, `pages/Resumen.jsx:426-436` | Todos | Aprende a ignorar el único aviso que sirve cuando la captura falla de verdad | Crítica | Contar las 2 horas desde la apertura, no desde el último pago de ayer | Resuelto (etapa 4) |
| 7 | **El buscador da respuestas falsas o se queda callado.** Con 19 pagos de $ 5.000 muestra 3 y no dice que hay más; «nequi» responde «Aún no llega»; pasada la medianoche niega un pago de la tarde; cargando o con error no dice nada; con «10» marca con ✓ pagos de otros montos | `pages/Resumen.jsx:221-233`, `pages/Resumen.jsx:281-286` | Todos | Puede decirle a un cliente que no pagó cuando sí pagó | Crítica | Montos exactos primero, «y 16 más», buscar también por banco, mirar ayer si hoy no aparece, y decir «Buscando…» o «No pudimos buscar» | Resuelto (etapa 4) |

### Altos

| # | Problema | Ubicación | Dispositivo | Impacto para Gloria | Severidad | Solución | Estado |
|---|---|---|---|---|---|---|---|
| 8 | El buscador no se ve al abrir: el menú lo corta (app instalada) o queda 83 px más abajo (Safari). En PC se ve, pero la tarjeta está vacía | `pages/Resumen.jsx:457-462`, `pages/Resumen.jsx:465-468` | iPhone y PC | La pregunta que más repite es la que más pasos pide | Alta | Que sea lo primero: buscador y pagos recientes en una sola tarjeta | Resuelto (etapa 4) |
| 9 | «Últimos pagos» es el último bloque: 1.932 px abajo en iPhone y 1.460 px en PC. El resaltado de un pago nuevo ocurre donde no se ve | `pages/Resumen.jsx:477-487` | Todos | El pago ya llegó y la pantalla no lo muestra | Alta | El último pago arriba, con el monto grande | Resuelto (etapa 4) |
| 10 | El aviso de pago nuevo tapa 7 s el buscador o el campo «Qué se llevó». Tocarlo no abre el pago, y si llegan tres seguidos solo dice el último monto | `estilos.css:661-686`, `App.jsx:70-76`, `components/ui/Toast.jsx:48-76` | iPhone sobre todo | Le tapa el resultado justo cuando llega | Alta | En el teléfono, arriba y con el monto grande; se toca para ver el pago; las ráfagas se suman: «3 pagos nuevos, $ 137.400» | Resuelto (etapa 4) |
| 11 | **Fiados se desliza hasta quedar en blanco**: sobran 425 px con 11 personas y 3.597 px con 54 (121 y 2.954 en PC). También en la ficha de cada persona | `components/fiados/Formularios.jsx:418`, `components/fiados/FichaDeudor.jsx:42`, `estilos.css:102-105`, `estilos.css:206-213` | Todos | Parece que la app se dañó | Alta | Una línea de CSS: que el texto oculto quede dentro de la zona que se desliza | Resuelto (etapa 2) |
| 12 | **«Ver más pagos» no hace nada** si la página termina en una venta del datáfono: ayer se queda en 50 de 78 y 7 días en 400 de 643. Tampoco avisa | `dashboard-web/rutas/pagos.js:119`, `pages/Pagos.jsx:165-171` | Todos | No encuentra pagos que sí están y el botón parece dañado | Alta | Aceptar ids negativos en el cursor. **Es la API: necesita permiso.** Probado en una copia: salen todos | Resuelto (etapa 5), con permiso para tocar la API |
| 13 | Los días «Sin cierre» no dicen cómo completarlos. «6 días sin cierre… Ciérralos» no trae botón y sale hasta con la base vacía. Desde el cierre solo se llega cinco días atrás | `components/reportes/CierreDia.jsx:340-341`, `components/reportes/CierreDia.jsx:368`, `components/reportes/CierreDia.jsx:400`, `components/reportes/VentasTotales.jsx:157-161`, `components/reportes/VentasTotales.jsx:276` | Todos | Quedan días sin efectivo y los totales salen incompletos | Alta | Botón «Cerrar este día» en cada pendiente y flechas para pasar de un día a otro | Resuelto (etapa 3) |
| 14 | Quitar un egreso no tiene vuelta atrás (probado con uno de $ 480.000) | `components/reportes/CierreDia.jsx:282` | Todos | Un roce cambia el neto y no se nota | Alta | «Egreso quitado» con «Deshacer» | Resuelto (etapa 3) |
| 15 | Al corregir un monto por la mitad, el cursor salta al final: de 123.456 sale 12.394.568 y no 12.398.456. Al pegar «37.500,00» queda 3.750.000 | `components/ui/index.jsx:203-206` | Todos | Corrige una cifra y queda otra | Alta | Conservar el cursor en su sitio y entender los decimales al pegar | Resuelto (etapa 2) |
| 16 | Los errores se ven como éxitos: «No pudimos…» sale con el ✓ verde. Si falla el PDF del cierre en el teléfono, no sale nada | `components/ui/Toast.jsx:60`, `pages/Fiados.jsx:116`, `pages/Faltantes.jsx:242`, `components/reportes/CierreDia.jsx:533`, `components/reportes/CuadreCard.jsx:95-104` | Todos | Cree que quedó guardado o descargado | Alta | Aviso de error con su propio ícono y color, que no se va solo y dice qué hacer | Resuelto (etapa 2) |
| 17 | Tocar fuera o Escape borra un fiado a medio escribir, sin preguntar | `components/ui/index.jsx:287-291`, `components/ui/index.jsx:324` | Todos | Pierde lo que el cliente le acaba de decir | Alta | Si hay algo escrito, preguntar antes de descartarlo | Resuelto (etapa 2) |
| 18 | Con la captura detenida de verdad, «Ver estado» lleva a una tarjeta que no dice qué hacer | `pages/Resumen.jsx:432`, `pages/Configuracion.jsx:94-109` | Todos | Sabe que algo falla, pero no cómo seguir atendiendo | Alta | Decir el paso siguiente: confirmar en la app del banco y a quién avisarle | Resuelto (etapa 4) |
| 19 | Letra pequeña: menú y etiquetas de 11 px, notas y avisos de 12, encabezados de tabla en mayúsculas de 11 | `estilos.css:258`, `estilos.css:379`, `estilos.css:499`, `estilos.css:686`, `estilos.css:711-715`, `estilos.css:770`, `estilos.css:796-798`, `estilos.css:865-870` | Todos | Cuesta leer de pie, detrás del mostrador | Alta | Escala de 16, 14 y 12 px, y montos más grandes | Resuelto (etapa 1) |
| 20 | En pantallas grandes sobra espacio y falta información: Resumen pide 2,06 pantallas en Full HD y 1,49 en 2K con los lados vacíos. Configuración usa 880 px pegados a la izquierda | `estilos.css:217`, `estilos.css:1134` | 2K y Full HD | Tiene que bajar para ver lo que cabría de una vez | Alta | Repartir en dos columnas en Full HD y tres en 2K | Resuelto (etapa 6). En Full HD la gráfica sigue abajo |
| 21 | Áreas táctiles de menos de 44 px: teléfono de la persona 20, día en Ventas 22, «¿No coincide…?» 32, interruptores 32, anular 36, filtros 36 y 38, botones de Faltantes 40 | `estilos.css:459`, `estilos.css:468`, `estilos.css:580`, `estilos.css:994`, `estilos.css:1195-1198`, `estilos.css:1208`, `estilos.css:1223`, `estilos.css:1274`, `estilos.css:1285`, `components/reportes/VentasTotales.jsx:199` | iPhone | Toca al lado o no le responde | Alta | Área de 44 px aunque el dibujo sea más pequeño | Resuelto (etapa 2) |

### Medios

| # | Problema | Ubicación | Dispositivo | Impacto para Gloria | Severidad | Solución | Estado |
|---|---|---|---|---|---|---|---|
| 22 | El día empieza con «$ 0» y «—» por toda la pantalla, y con «↓ 100,0 %» en rojo si ayer a esa hora ya había pagos | `pages/Resumen.jsx:69-85`, `pages/Resumen.jsx:114-164` | Todos | Parece un mal día cuando apenas abrió | Media | Un solo mensaje: «Todavía no llega el primer pago», y lo útil: el total de ayer y lo pendiente | Resuelto (etapa 4) |
| 23 | En Safari la barra de guardar tapa medio campo «Contado». Barra y menú ocupan cerca del 22 % de la pantalla | `estilos.css:271-276`, `estilos.css:246-256` | iPhone (Safari) | Escribe el efectivo sin ver bien el campo | Media | Barra más baja y el campo siempre a la vista | Resuelto (etapa 3) |
| 24 | Pasada la medianoche, Reportes abre el día nuevo en $ 0 y no dice que el de ayer quedó abierto | `pages/Reportes.jsx:27` | Todos | Puede anotar el efectivo en el día equivocado | Media | Ofrecer «Cerrar el martes 22» arriba | Resuelto (etapa 3) |
| 25 | El recordatorio de las 9 p. m. no tiene botón, usa el ✓ verde y repite la franja de Resumen | `App.jsx:100`, `pages/Resumen.jsx:438-445` | Todos | Parece que ya cerró | Media | Uno solo a la vez y siempre con «Cerrar caja»: la franja en Resumen, el aviso en las demás secciones | Resuelto (etapa 3) |
| 26 | Enter no guarda en «Nuevo fiado» ni en «Registrar abono» | `components/fiados/Formularios.jsx:190-196`, `components/fiados/Formularios.jsx:245-252` | PC | Tiene que soltar el teclado y buscar el botón | Media | Que Enter guarde | Resuelto (etapa 2) |
| 27 | Los errores de los formularios son un texto pequeño al final. El campo no se marca ni recibe el cursor | `components/fiados/Formularios.jsx:87-92`, `components/fiados/Formularios.jsx:195`, `components/reportes/EgresoForm.jsx:26-27`, `estilos.css:1022` | Todos | No ve qué falta y vuelve a tocar | Media | Mensaje junto al campo, borde rojo y cursor ahí | Resuelto (etapa 2) |
| 28 | «Agregar egreso» no pone el cursor en el campo, ni al abrir ni para el siguiente | `components/reportes/EgresoForm.jsx:59`, `components/reportes/CierreDia.jsx:262-267` | PC | Un clic de más por cada egreso | Media | Cursor en «Qué se pagó» y seguir agregando con Enter | Resuelto (etapa 3) |
| 29 | Las ventanas salen pegadas al borde de abajo, con la rayita de arrastrar del teléfono | `estilos.css:624`, `estilos.css:631`, `components/ui/index.jsx:326` | PC | Quedan lejos de donde hizo clic | Media | En PC, centradas y sin rayita | Resuelto (etapa 2) |
| 30 | En el detalle de un pago, «Copiar referencia» y «Ver correo original» quedan en el píxel 1.985 de una pantalla de 945 | `estilos.css:961` | PC | No sabe que existen | Media | Botones junto a los datos y panel fijo al bajar | Resuelto (etapa 5) |
| 31 | Las filas de «Últimos pagos» se iluminan al pasar el mouse, pero no abren nada | `pages/Resumen.jsx:357`, `estilos.css:722` | PC | Hace clic y no pasa nada | Media | Que abran el detalle, como en el teléfono | Resuelto (etapa 4) |
| 32 | Si falla un cambio en Ajustes, el interruptor se devuelve solo y no explica nada | `pages/Configuracion.jsx:127`, `lib/consultas.js:79-81` | Todos | Cree que lo tocó mal | Media | Decir que no se guardó y ofrecer otro intento | Resuelto (etapa 6) |
| 33 | Cifras y etiquetas que no caben: «$ 17.899.593» se sale 24 px y «Atrasados (36)» 10 px en iPhone; el Neto, 32 px a 1024. En tablet la tabla de Ventas esconde Neto y Estado | `estilos.css:795-797`, `estilos.css:1114`, `estilos.css:1124`, `pages/Fiados.jsx:159-163` | iPhone, tablet y portátil | No ve la cifra que busca | Media | Que el tamaño se ajuste al espacio y la tabla se reordene | Resuelto (etapa 6); 320 y 2000 px, en la 7 |
| 34 | Hay controles que no responden al tocarlos: filas de Fiados, filtros, interruptores y días de Ventas | `estilos.css:444-449`, `estilos.css:579-587`, `estilos.css:738`, `estilos.css:1171-1173` | Todos | Duda si tocó y vuelve a tocar | Media | La misma respuesta de presión en todos | Resuelto (etapa 2) |
| 35 | Modo oscuro plano: fondo y tarjeta casi iguales (1,09 a 1). Bordes de campos, interruptores apagados y barras de días pasados por debajo de 3 a 1; en claro también | `estilos.css:43-47`, `estilos.css:18`, `estilos.css:27`, `estilos.css:53`, `components/GraficaVentas.jsx:116` | Todos | Cuesta ver dónde empieza un campo | Media | Tres niveles de fondo y 3 a 1 en campos, interruptores y barras | Resuelto (etapa 1) |
| 36 | El foco del teclado no se ve en «Te deben» ni en «Por pedir»: la sombra de la tarjeta lo tapa | `estilos.css:99`, `estilos.css:362` | PC | Con el teclado se pierde en la pantalla | Media | Anillo de foco que gane sobre la sombra | Resuelto (etapa 2) |
| 37 | En Faltantes el nombre queda en 162 px junto a «3 veces» y el botón. Hay renglones de hasta 179 px de alto | `pages/Faltantes.jsx:135-149`, `estilos.css:1276-1285` | iPhone | Caben pocos productos y cuesta leerlos | Media | El nombre a todo el ancho y «3 veces» debajo | Resuelto (etapa 5) |

### Bajos

| # | Problema | Ubicación | Dispositivo | Impacto para Gloria | Severidad | Solución | Estado |
|---|---|---|---|---|---|---|---|
| 38 | «↑ 0,0 %» en verde cuando no cambió nada | `lib/format.js:51-55` | Todos | Celebra un cambio que no hubo | Baja | «Igual que ayer» | Resuelto (etapa 4) |
| 39 | «Buenos días» a las 12:30 a. m. | `lib/format.js:128-132` | Todos | Suena raro | Baja | «Buenas noches» hasta las 5 a. m. | Resuelto (etapa 4) |
| 40 | El total de hoy sale dos veces seguidas: en el saludo y en la tarjeta | `pages/Resumen.jsx:395-399` | PC | Ocupa el mejor sitio con algo repetido | Baja | Usar esa línea para el estado de la captura | Resuelto (etapa 4) |
| 41 | «58 días» no dice de qué, y «Desde 21 oct · abonó 25 oct» se parte en dos renglones | `components/fiados/Formularios.jsx:417`, `pages/Fiados.jsx:65-67` | iPhone | Tiene que adivinar | Baja | «58 días sin abonar» y una sola fecha | Resuelto (etapa 5) |
| 42 | En «Por día» y «Cierres anteriores» el monto grande no dice que es el neto | `components/reportes/VentasTotales.jsx:203`, `components/reportes/CierreDia.jsx:367` | iPhone | Lo confunde con las ventas | Baja | Ponerle «Neto» | Resuelto (etapa 3) |
| 43 | Campos de una misma fila con 4 px de diferencia (48 y 44; 44 y 40 en PC) | `estilos.css:509-512`, `estilos.css:531-533` | Todos | Se ve descuidado | Baja | Una sola altura para todos los campos | Resuelto (etapa 1) |
| 44 | Las pestañas no se mueven con las flechas | `components/ui/index.jsx:59-91` | PC | Más clics | Baja | Flechas, Inicio y Fin | Resuelto (etapa 2) |
| 45 | Hay que pulsar Tab 11 veces para llegar al buscador, y cada fila de Pagos tiene dos paradas | `pages/Pagos.jsx:272`, `pages/Pagos.jsx:280` | PC | El teclado no sirve de atajo | Baja | Una parada por fila y una tecla para buscar | Resuelto (etapa 5). Los 11 Tab siguen, pero «/» los salta |
| 46 | Textos técnicos o inexactos: «Descargar CSV»; la captura no menciona Bold; el celular «debe tener 10 dígitos» pero acepta 7 *(código)*; en iPhone promete vibrar y iOS no lo permite *(código)* | `pages/Pagos.jsx:224`, `pages/Configuracion.jsx:96`, `components/fiados/Formularios.jsx:24`, `components/fiados/Formularios.jsx:90`, `pages/Configuracion.jsx:148` | Todos | Lee algo que no entiende o que no se cumple | Baja | «Descargar para Excel» y textos que digan lo que pasa | Resuelto (etapa 6). Falta verlo en un iPhone real |
| 47 | El ejemplo dentro de «Qué se llevó» no llega a AA en oscuro: 3,58 de 4,5 | `estilos.css:100` | Todos (oscuro) | Casi no se lee | Baja | El mismo color que los demás campos | Resuelto (etapa 1) |
| 48 | Lector de pantalla: nombres que no coinciden con lo que se ve, un salto de nivel en los títulos y una barra fuera de región | `components/Navegacion.jsx:79-93`, `pages/Faltantes.jsx:137`, `components/reportes/VentasTotales.jsx:187`, `components/reportes/CuadreCard.jsx:107` | Todos | No le afecta hoy | Baja | Corregir nombres y títulos | Resuelto (etapa 6) |
| 49 | Al cargar salen tres barras grises que no se parecen a lo que viene | `components/ui/index.jsx:253-262` | Todos | La pantalla brinca cuando llegan los datos | Baja | Siluetas con la forma de cada tarjeta | Resuelto (etapa 2) |
| 50 | La × del buscador es la del navegador: azul y pequeña | `estilos.css:568` | Todos | Se ve ajena a la app | Baja | Una × propia, de 44 px | Resuelto (etapa 2) |
| 51 | «No hay pagos en este periodo» no sugiere nada | `pages/Pagos.jsx:151-156` | Todos | Se queda sin siguiente paso | Baja | Ofrecer «Ver ayer» o «Ver 7 días» | Resuelto (etapa 5) |
| 52 | Con el iPhone acostado y en iPad los campos bajan a 15 y 14 px, y por debajo de 16 iOS hace zoom *(código)* | `estilos.css:532-533`, `estilos.css:570` | iPhone acostado e iPad | La pantalla se agranda sola al escribir | Baja | 16 px en todos los campos | Resuelto (etapa 1). Falta verlo en un iPhone real |

## Lo que ya funciona bien y no debe tocarse

- **Los pagos en vivo.** Aparecen entre 0,47 y 0,69 s después de entrar a la base. Si había una búsqueda pendiente, se resuelve sola.
- **El contraste de los textos.** Cero fallas AA en las siete pantallas, en los tres equipos y los dos modos. La única excepción está en el punto 47.
- **El cierre en el monitor.** Ingresos, egresos y cuadre caben en la primera pantalla de Full HD y 2K.
- **Las cuentas del cierre** y su protección cuando otra pestaña lo cambió primero.
- **Un pago que llega mientras escribe el cierre no le borra nada.**
- **Anotar faltantes seguidos.** Enter agrega y el cursor vuelve al campo.
- **El abono.** «Paga todo», cuánto queda debiendo y el aviso si se pasa.
- **Preguntar antes** de guardar sin efectivo y de anular un fiado, y avisar si el contado es menor que la base.
- **Los campos en iPhone.** 16 px, teclado numérico y pesos con puntos mientras escribe.
- **Los errores de carga.** Mensaje claro y «Intentar de nuevo» en todas las secciones.
- **Sin internet.** Franja visible y recuperación automática.
- **Los colores nunca van solos.** Cada banco y cada estado llevan su nombre.
- **Cifras alineadas**, de ancho fijo.
- **El tema** se aplica antes de pintar: no hay destello blanco.
- **La celebración de la meta.** Una vez al día y nunca con «reducir movimiento».
- **El teclado en las ventanas.** El foco no se escapa y vuelve a donde estaba.
- **El arranque.** Primera pantalla en 1,9 s con una red 4G y un procesador cuatro veces más lento, simulados. Esa vez se midió una sola vez y con otras pruebas al tiempo; en la fase 2, repetida cinco veces y sola, dio 0,8 s.

## Lo que no se pudo verificar

- **Un iPhone real.** Todo se probó en Chrome imitando el teléfono. Falta ver si el teclado tapa campos, la barra de estado en oscuro, la pantalla de arranque, el sonido, la hoja de compartir, cómo dibuja iOS los campos de fecha y que ya no haga zoom al escribir (punto 52).
- **La app instalada en Windows.** Se imitó su tamaño de ventana, sin barras del navegador, pero no se instaló esta versión.
- **Los tiempos de Gloria.** Son estimaciones; lo ideal es verla usar la app cinco minutos.
- **El volumen real de datos.** Se probó con 180 pagos al día y 54 personas con fiados, inventados.
- **La captura real de correos con esta versión.** El programa que los lee no cambió; los pagos en vivo se probaron metiéndolos en la base de prueba.

## Plan de mejora (aprobado y terminado)

### La idea

Gloria mira la pantalla de reojo, de pie y atendiendo. Por eso el centro de la app deja de ser el total del día y pasa a ser **el último pago, con un monto que se lee desde el mostrador**. Todo lo demás baja el volumen. Se conservan el verde, Manrope, la tarjeta oscura del total y los tres modos.

1. **Primero la respuesta.** Lo último que entró se ve sin tocar nada.
2. **El estado nunca miente.**
3. **Nada de lo escrito se pierde.**
4. **Un solo elemento llamativo por pantalla.**

Los dibujos son los de la propuesta. Al construirla cambiaron dos detalles: el estado quedó a la derecha de la fecha, debajo del saludo, y en 2K «Por banco» pasó a la tercera columna.

### Resumen en iPhone

```text
┌──────────────────────────────────┐
│ ✚ Farmacia Glosar          ⚙  ☾  │
│ ● Al día, último pago hace 2 min │
│ ┌──────────────────────────────┐ │
│ │ ¿Ya llegó el pago?           │ │
│ │ [ Monto, nombre o banco    ] │ │
│ │                              │ │
│ │ $ 37.500                     │ │  el último, grande
│ │ Fabián Castañeda             │ │
│ │ Nequi, hace 2 min            │ │
│ │ ──────────────────────────── │ │
│ │ Iván Bohórquez     $ 103.000 │ │
│ │ Rosalba Fajardo     $ 56.000 │ │
│ │ Ver los 30 de hoy            │ │
│ └──────────────────────────────┘ │
│ ┌ Recaudado hoy ───────────────┐ │
│ │ $ 1.970.300       Meta 100 % │ │
├──────────────────────────────────┤
│ Resumen Pagos Fiados Falt. Repor.│
└──────────────────────────────────┘
```

### Resumen en 2K

```text
┌──────┬───────────────────────────┬──────────────────┬─────────────────┐
│ Menú │ ¿Ya llegó el pago?        │ Recaudado hoy    │ Te deben        │
│      │ [ Buscar                ] │ $ 1.970.300      │ $ 927.000       │
│      │                           │ Bre-B, Datáfono  │ 7 atrasadas     │
│      │ $ 37.500                  │ Meta 100 %       ├─────────────────┤
│      │ Fabián Castañeda, Nequi   │ Pagos, promedio  │ Por pedir: 9    │
│      │ ───────────────────────── ├──────────────────┴─────────────────┤
│      │ 15:00 Iván B.   $ 103.000 │ Ventas de los últimos 7 días       │
│      │ 14:47 Rosalba F. $ 56.000 │ ▂ ▃ ▅ ▃ ▁ ▄ █                      │
│      │ … diez pagos a la vista   │ Por banco                          │
└──────┴───────────────────────────┴────────────────────────────────────┘
```

En Full HD son dos columnas: los pagos a la izquierda, y el total con lo pendiente a la derecha.

### Bases de diseño

| Base | Cómo quedó |
|---|---|
| Verdes | Verde Glosar `#047857` y menta `#34D399`, como hoy |
| Claro | Fondo `#F3F5F7`, tarjetas blancas y la del total en azul noche `#0B1220` |
| Oscuro | Fondo `#0F131A`, tarjetas `#1A202B`, realce `#262E3B` y la del total en verde botella `#12332B`, para que se distinga |
| Bordes de campos | `#808A9A` en claro y `#727B8A` en oscuro: 3,5 y 3,8 a 1 contra la tarjeta |
| Barras de la gráfica | `#4FA089` en claro y `#3F7F66` en oscuro los días pasados, y el verde de la marca hoy: 3,1 y 3,5 a 1 |
| Letra | Manrope para todo. 16 px el texto, 14 el apoyo y 12 solo etiquetas breves; títulos de 20 y 28; montos de 18, 28, 40 y 56. IBM Plex Mono, solo en referencias |
| Movimiento | 120 ms al tocar, 160 al cambiar de estado, 240 al abrir una ventana y 200 al cerrarla |
| Anchos | Teléfono hasta 767 px (cabe desde 320), tableta hasta 1023 y escritorio desde 1024. El contenido crece hasta 1.480 px, y hasta 2.240 desde 2000 px de ventana |

### Botones

| Tipo | Al pasar | Al presionar |
|---|---|---|
| Primario | Verde más oscuro | Se hunde y se oscurece otro poco |
| Secundario | Fondo suave y borde más marcado | Se hunde y el fondo se marca |
| Ícono | Círculo de fondo | Se hunde más, porque es pequeño |
| Destructivo | Rojo más oscuro | Se hunde y se oscurece otro poco |
| Filtro | Fondo suave | Se hunde y el fondo se marca; al soltar toma el verde de elegido |

En modo oscuro, el verde y el rojo se aclaran al pasar: oscurecerlos los acercaría al fondo. Todos comparten el mismo anillo de foco. Los que guardan muestran además «Guardando…» y un ✓ al terminar, sin cambiar de tamaño.

### Etapas, con un commit cada una

| Etapa | Qué incluye | Resuelve | Por qué va ahí |
|---|---|---|---|
| 1. Bases | Letra, colores de los dos modos, espacios y movimiento | 19, 35, 43, 47, 52 | Todo lo demás se apoya en ellas |
| 2. Piezas compartidas | Botones, filtros, campos, ventanas y avisos | 11, 15, 16, 17, 21, 26, 27, 29, 34, 36, 44, 49, 50 | Se arreglan una vez y mejoran todas las pantallas |
| 3. Cierre del día | Borrador que no se pierde, revisión antes de guardar, deshacer y días pendientes | 1, 2, 3, 4, 13, 14, 23, 24, 25, 28, 42 | Es donde un error cuesta plata |
| 4. Resumen y estado | El último pago como centro, buscador confiable, estado honesto y avisos arriba | 5, 6, 7, 8, 9, 10, 18, 22, 31, 38, 39, 40 | Es la tarea que más repite |
| 5. Pagos, Fiados y Faltantes | Detalle a la vista, lista completa y renglones que se leen | 12, 30, 37, 41, 45, 51 | Usa las piezas de la etapa 2 |
| 6. Ventas, Ajustes y pantallas grandes | Full HD en dos columnas y 2K en tres, tablas que se adaptan y textos | 20, 32, 33, 46, 48 | Necesita las piezas ya terminadas |
| 7. Verificación | Mismo recorrido, capturas de antes y después, pruebas y totales iguales | Estado de cada punto | Se repiten las mismas medidas para poder comparar |

La lógica nueva (estado, buscador, borrador y montos raros) quedó en funciones aparte, con sus pruebas en `dashboard-web/test`.

### Lo que se aprobó antes de empezar

1. **Punto 12.** Una línea en la API de Pagos. Es la única excepción a «no cambies la API».
2. **Punto 1.** El borrador del cierre se guarda en el teléfono o el PC donde se escribe, no en la base de datos, y se borra al guardar el cierre.
3. **Ayudas que no existían:** «Cerrar este día» y flechas entre días (13), aviso de montos raros (3), «Deshacer» al quitar un egreso (14) y una tecla para ir al buscador (45).
4. **Quitar dos cosas que sobraban:** los ejemplos que salían debajo del buscador (un monto, un apellido y una referencia de hoy) y el total repetido en el saludo.

### Ideas que quedaron por fuera

No se programaron porque no estaban en el plan:

- «Deshacer» después de «Ya lo pedí», en Faltantes.
- En PC, abrir Faltantes con el cursor ya puesto en el producto.

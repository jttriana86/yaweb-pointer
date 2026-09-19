<p align="center">
  <img src="assets/icons/icon-128.png" width="96" alt="YaWeb Pointer">
</p>

<h1 align="center">YaWeb Pointer</h1>

<p align="center">
  Overlay de anotación en pantalla para Windows.<br>
  Dibuja encima de cualquier aplicación durante presentaciones, demos y reuniones.
</p>

---

## Qué hace

Un botón flotante con el león queda siempre encima de todo. Un clic lo abre y
desde ahí se elige todo —láser, lápiz, marcador, goma, formas, color, grosor—
sin necesidad de ningún atajo. Se arrastra a cualquier pantalla y recuerda dónde
lo dejaste.

Mientras no estés dibujando, los clics atraviesan el lienzo y sigues usando tu
PC con normalidad.

## El botón

| | |
|---|---|
| Clic | abre / cierra la paleta |
| Arrastrar | lo mueve; la paleta se abre hacia el lado donde hay espacio |
| Aro rojo | estás dibujando |
| Aro ámbar | láser encendido o tinta congelada |

Vive en su propia ventana, por encima del lienzo: pulsar un botón nunca deja un
garabato. Para grabar sin él en cuadro, `H` lo esconde mientras dibujas (o
bandeja → **Mostrar botón flotante**). Abrir la app otra vez lo trae de vuelta.

## Modos

| Modo | Qué hace |
|---|---|
| **Ratón** | nada captura el clic. La tinta se esconde, pero **no se borra** |
| **Láser** | un punto con estela sigue al cursor. Los clics pasan a través. Usa el color y el grosor elegidos |
| **Dibujo** | elegir cualquier herramienta entra aquí |
| **Congelar** | la tinta se queda a la vista y el clic vuelve a las apps de abajo |

Salir no borra: solo la papelera (y «Limpiar pantalla» en la bandeja) borran, y
hasta eso se puede deshacer.

## Herramientas

| Herramienta | Tecla |
|---|---|
| Lápiz | `P` |
| Marcador | `M` |
| Goma (se lleva el trazo que toques) | `E` |
| Flecha | `F` |
| Rectángulo | `R` |
| Círculo | `C` |
| Texto | `T` |

6 colores (`1`–`6`) y 5 grosores (`-` / `+`). El grosor también controla el
tamaño del texto, el de la goma y el del láser. Mantén `Shift` al arrastrar para
cuadrados y círculos perfectos, y flechas alineadas a 45°.

Las teclas de una letra solo funcionan mientras dibujas. Todo está también en la
paleta.

## Atajos globales (opcionales)

| Tecla | Acción |
|---|---|
| `Alt+D` | activa / desactiva el modo dibujo |
| `Alt+L` | activa / desactiva el láser |
| `Alt+Shift+D` | congela / descongela la tinta |
| `Alt+P` | activa / desactiva el desvanecido |
| `Ctrl+Z` · `Ctrl+Y` | deshacer · rehacer |
| `Esc` | sale del modo dibujo **sin borrar** |
| `Alt+Q` | cierra la app |

`Ctrl+Z`, `Ctrl+Y` y `Esc` se registran **solo** mientras el modo dibujo está
activo, para no secuestrar esas teclas en el resto del sistema. Por lo mismo el
láser no usa `Esc`: se apaga con `Alt+L` o desde la paleta.

## El desvanecido

Apagado por defecto: la tinta se queda hasta que la borres. Al encenderlo (el
reloj de la paleta o `Alt+P`), cada trazo desaparece 5 segundos después de
terminarlo. El contador arranca cuando levantas el lápiz, no cuando empiezas a
dibujar, así que un trazo lento y cuidadoso nunca se borra a medias.

Apagarlo **rescata lo que hubiera en pantalla en ese momento** — si un dibujo
estaba a punto de irse, se salva sin tener que repetirlo.

El tiempo se cambia en `fadeDelay` (milisegundos) dentro de
`%APPDATA%\yaweb-pointer\settings.json`.

## Multi-monitor

Crea un lienzo por pantalla: dibujas en el monitor donde esté el cursor, y el
láser pasa de uno a otro. Cada pantalla tiene su propio historial, y deshacer
actúa sobre la última en la que dibujaste. Enchufar o desconectar un monitor en
caliente se maneja solo.

## Instalación

```
npm run dist
```

Genera `dist/YaWeb Pointer <versión> Setup.exe`. El instalador deja elegir la
carpeta y crea accesos en el escritorio y el menú de inicio.

> El ejecutable no está firmado digitalmente, así que Windows SmartScreen
> mostrará un aviso la primera vez: **Más información → Ejecutar de todas
> formas**. Firmarlo requiere un certificado de pago.

## Correr en desarrollo

```
npm install
npm start
```

### Si arrancas desde una terminal dentro de VSCode

VSCode es una app Electron y exporta `ELECTRON_RUN_AS_NODE=1` a sus terminales
integradas. Esa variable hace que el binario de Electron arranque como Node puro:
`require('electron')` devuelve la ruta del `.exe` en vez del módulo, y el proceso
muere con `Cannot read properties of undefined (reading 'whenReady')`.

Límpiala antes de arrancar:

```powershell
# PowerShell
$env:ELECTRON_RUN_AS_NODE = $null; npm start
```

```bash
# bash
env -u ELECTRON_RUN_AS_NODE npm start
```

Desde una terminal normal de Windows no hace falta.

### Regenerar los iconos

```
npm run icons
```

Rasteriza `assets/lion.svg` a PNG usando el propio Chromium de Electron, así que
el proyecto no necesita ninguna dependencia de imágenes.

## Estructura

```
src/
  main/       proceso principal: lienzos por monitor, botón flotante, tray, hotkeys
  preload/    puentes IPC con contextIsolation
  renderer/
    overlay/  lienzo transparente: motor de dibujo, goma, láser
    palette/  el botón flotante y su paleta
scripts/      generador de iconos
assets/       logo y PNG generados
```

## Limitaciones conocidas

- **Compartir pantalla**: el overlay se ve si compartes *pantalla completa* en
  Zoom o Meet, pero no si compartes una ventana o pestaña concreta. Es cómo
  funciona la captura por ventana en Windows, no un fallo de la app.
- **El láser no oculta el cursor de Windows**: una ventana que deja pasar los
  clics no puede esconderlo, así que el punto acompaña al cursor.
- **Aplicaciones en pantalla completa exclusiva** (algunos juegos) pueden quedar
  por encima del overlay.

## Licencia

MIT — ver [LICENSE](LICENSE).
